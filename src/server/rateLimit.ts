import { DbAdapter } from './db';

export async function checkRateLimit(
  db: DbAdapter,
  bucketKey: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number }> {
  const nowMs = Date.now();
  const windowMs = windowSeconds * 1000;
  const windowStartIso = new Date(Math.floor(nowMs / windowMs) * windowMs).toISOString();

  const res = await db.query<{ count: number }>(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES ($1, $2::timestamptz, 1)
     ON CONFLICT (key, window_start)
     DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    [bucketKey, windowStartIso]
  );

  const count = res.rows[0]?.count ?? 1;
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
  };
}
