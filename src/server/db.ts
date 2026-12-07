import fs from 'node:fs';
import path from 'node:path';
import { getDatabase } from '@netlify/database';
import { PGlite } from '@electric-sql/pglite';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface DbAdapter extends DbClient {
  withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T>;
  isNetlifyDatabase: boolean;
}

let cachedAdapterPromise: Promise<DbAdapter> | null = null;
let cachedPglite: PGlite | null = null;

function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'netlify/database/migrations'),
    path.resolve(process.cwd(), '../netlify/database/migrations'),
    path.resolve(process.cwd(), '../../netlify/database/migrations'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

async function applyLocalMigrations(pg: PGlite): Promise<void> {
  await pg.exec(`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const migrationsDir = resolveMigrationsDir();
  if (!fs.existsSync(migrationsDir)) return;

  const entries = fs.readdirSync(migrationsDir).sort();
  for (const entry of entries) {
    let sqlFile: string | null = null;
    const fullPath = path.join(migrationsDir, entry);
    const stat = fs.statSync(fullPath);
    if (stat.isFile() && entry.endsWith('.sql')) {
      sqlFile = fullPath;
    } else if (stat.isDirectory()) {
      const nested = path.join(fullPath, 'migration.sql');
      if (fs.existsSync(nested)) sqlFile = nested;
    }
    if (!sqlFile) continue;

    const existing = await pg.query<{ version: string }>(
      'SELECT version FROM _schema_migrations WHERE version = $1',
      [entry]
    );
    if (existing.rows.length > 0) continue;

    const sqlText = fs.readFileSync(sqlFile, 'utf8');
    await pg.transaction(async (tx) => {
      await tx.exec(sqlText);
      await tx.query('INSERT INTO _schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [entry]);
    });
  }
}

export async function getDb(): Promise<DbAdapter> {
  if (cachedAdapterPromise) return cachedAdapterPromise;

  cachedAdapterPromise = (async (): Promise<DbAdapter> => {
    const netlifyDbUrl = process.env.NETLIFY_DB_URL;

    if (netlifyDbUrl && netlifyDbUrl.trim().length > 0) {
      const db = getDatabase();
      return {
        isNetlifyDatabase: true,
        async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
          const res = await db.pool.query(sql, params);
          return {
            rows: (res.rows ?? []) as T[],
            rowCount: res.rowCount ?? (res.rows ? res.rows.length : 0),
          };
        },
        async withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
          const client = await db.pool.connect();
          try {
            await client.query('BEGIN');
            const wrapped: DbClient = {
              async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<R>> {
                const res = await client.query(sql, params);
                return {
                  rows: (res.rows ?? []) as R[],
                  rowCount: res.rowCount ?? (res.rows ? res.rows.length : 0),
                };
              },
            };
            const result = await fn(wrapped);
            await client.query('COMMIT');
            return result;
          } catch (err) {
            await client.query('ROLLBACK');
            throw err;
          } finally {
            client.release();
          }
        },
      };
    }

    // Local preview / test fallback using real PostgreSQL via PGlite
    const dataDir =
      process.env.PGLITE_MEMORY === '1'
        ? undefined
        : path.resolve(process.cwd(), '.local-pgdata');

    const initLocalPglite = async (dir?: string): Promise<PGlite> => {
      if (dir) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const instance = new PGlite(dir);
      await instance.waitReady;
      await applyLocalMigrations(instance);
      return instance;
    };

    const isCorruptionError = (err: unknown): boolean => {
      const msg = err instanceof Error ? err.message : String(err);
      return /unexpected zero page|invalid page|could not read block|index .* contains|corrupt/i.test(msg);
    };

    let pg: PGlite | null = null;
    try {
      pg = await initLocalPglite(dataDir);
      // Verify index integrity across core tables on boot
      await pg.query(
        `SELECT COALESCE(MAX(tc.depth), 0) AS d
         FROM tree_closure tc
         JOIN users u ON u.id = tc.descendant_id
         WHERE u.is_demo = false AND u.status = 'active'`
      );
      await pg.query('SELECT COUNT(*) AS c FROM users');
      await pg.query('SELECT COUNT(*) AS c FROM seeds');
    } catch (bootErr) {
      if (!dataDir) {
        if (pg) await pg.close().catch(() => {});
        throw bootErr;
      }

      const openedInstance = pg !== null;
      if (openedInstance && isCorruptionError(bootErr)) {
        console.warn('[DB] Detected local PGlite index corruption on boot, attempting REINDEX...');
        try {
          await pg!.exec('REINDEX SCHEMA public; CHECKPOINT;');
          await pg!.query(
            `SELECT COALESCE(MAX(tc.depth), 0) AS d
             FROM tree_closure tc
             JOIN users u ON u.id = tc.descendant_id
             WHERE u.is_demo = false AND u.status = 'active'`
          );
        } catch (reindexErr) {
          console.warn('[DB] REINDEX failed, rebuilding local PGlite data directory:', reindexErr instanceof Error ? reindexErr.message : reindexErr);
          await pg!.close().catch(() => {});
          pg = null;
        }
      } else {
        console.warn('[DB] Local PGlite boot failed, rebuilding local data directory:', bootErr instanceof Error ? bootErr.message : bootErr);
        if (pg) {
          await pg.close().catch(() => {});
          pg = null;
        }
      }

      if (!pg) {
        try {
          fs.rmSync(dataDir, { recursive: true, force: true });
          pg = await initLocalPglite(dataDir);
        } catch (rebuildErr) {
          console.warn('[DB] Disk PGlite rebuild failed, falling back to in-memory PGlite:', rebuildErr instanceof Error ? rebuildErr.message : rebuildErr);
          if (pg) {
            await pg.close().catch(() => {});
            pg = null;
          }
          pg = await initLocalPglite(undefined);
        }
      }
    }

    const activePg = pg;
    cachedPglite = activePg;
    let reindexInFlight: Promise<void> | null = null;

    const recoverIndexIfNeeded = async (err: unknown): Promise<boolean> => {
      if (!isCorruptionError(err)) return false;
      if (!reindexInFlight) {
        reindexInFlight = (async () => {
          console.warn('[DB] Recovering local PGlite index via REINDEX SCHEMA public...');
          await activePg.exec('REINDEX SCHEMA public; CHECKPOINT;');
        })().finally(() => {
          reindexInFlight = null;
        });
      }
      await reindexInFlight;
      return true;
    };

    return {
      isNetlifyDatabase: false,
      async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
        try {
          const res = await activePg.query<T>(sql, params);
          return {
            rows: res.rows,
            rowCount: res.affectedRows ?? res.rows.length,
          };
        } catch (err) {
          if (await recoverIndexIfNeeded(err)) {
            const res = await activePg.query<T>(sql, params);
            return {
              rows: res.rows,
              rowCount: res.affectedRows ?? res.rows.length,
            };
          }
          throw err;
        }
      },
      async withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
        return activePg.transaction(async (tx) => {
          const wrapped: DbClient = {
            async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<R>> {
              const res = await tx.query<R>(sql, params);
              return {
                rows: res.rows,
                rowCount: res.affectedRows ?? res.rows.length,
              };
            },
          };
          return fn(wrapped);
        });
      },
    };
  })();

  return cachedAdapterPromise;
}

export async function checkpointLocalDb(): Promise<void> {
  if (cachedPglite) {
    await cachedPglite.exec('CHECKPOINT;').catch(() => {});
  }
}

export async function closeDb(): Promise<void> {
  if (cachedPglite) {
    await cachedPglite.exec('CHECKPOINT;').catch(() => {});
    await cachedPglite.close().catch(() => {});
    cachedPglite = null;
  }
  cachedAdapterPromise = null;
}

export async function resetDbForTests(): Promise<void> {
  await closeDb();
}

