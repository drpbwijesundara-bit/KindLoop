import crypto from 'node:crypto';
import { DbAdapter, DbClient, getDb } from './db';
import {
  buildClearSessionCookieHeader,
  buildSessionSetCookieHeader,
  extractSessionToken,
  hashSecret,
  signSessionToken,
  verifySecret,
  verifySessionToken,
} from './crypto';
import { checkRateLimit } from './rateLimit';
import { ensureDemoSeeded } from './seedDemo';
import {
  editDistance,
  generatePublicCode,
  generateRecoveryKey,
  generateSeedCode,
  normalizeRecoveryKey,
  parseCodeInput,
} from '../shared/codes';
import {
  AnonTreeNode,
  capTreeNodes,
  TreeStatsSnapshot,
} from '../shared/treeEngine';

export interface HttpRequestContext {
  method: string;
  url: string;
  headers: Record<string, string | undefined>;
  body: unknown;
  ip: string;
  isSecure: boolean;
}

export interface HttpResponsePayload {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
  setCookie?: string;
}

interface AuthUser {
  id: string;
  publicCode: string;
  generation: number;
  rootId: string | null;
  status: 'active' | 'ghost';
  isDemo: boolean;
  tokenVersion: number;
  activatedAt: string | null;
}

function digestKey(normalizedKey: string): string {
  return crypto.createHash('sha256').update(normalizedKey).digest('hex');
}

function jsonResponse(
  status: number,
  body: unknown,
  extra?: { setCookie?: string; headers?: Record<string, string> }
): HttpResponsePayload {
  return {
    status,
    body,
    setCookie: extra?.setCookie,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
      ...(extra?.headers ?? {}),
    },
  };
}

function errorResponse(status: number, code: string, message: string): HttpResponsePayload {
  return jsonResponse(status, { error: { code, message } });
}

function getHeader(headers: Record<string, string | undefined>, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function verifyMutationCsrf(ctx: HttpRequestContext): boolean {
  if (ctx.method === 'GET' || ctx.method === 'HEAD' || ctx.method === 'OPTIONS') {
    return true;
  }
  const xReq = getHeader(ctx.headers, 'x-requested-with');
  if (xReq === 'KindLoopApp' || xReq === 'GroveApp') return true;
  const origin = getHeader(ctx.headers, 'origin');
  const host = getHeader(ctx.headers, 'x-forwarded-host') ?? getHeader(ctx.headers, 'host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return !origin; // Non-browser CLI / direct server test call without Origin
}

async function authenticateRequest(db: DbAdapter, ctx: HttpRequestContext): Promise<AuthUser | null> {
  const token = extractSessionToken(getHeader(ctx.headers, 'cookie'));
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const res = await db.query<{
    id: string;
    public_code: string;
    generation: number;
    root_id: string | null;
    status: 'active' | 'ghost';
    is_demo: boolean;
    token_version: number;
    activated_at: string | null;
  }>(
    `SELECT id, public_code, generation, root_id, status, is_demo, token_version, activated_at
     FROM users
     WHERE id = $1 AND status = 'active'
     LIMIT 1`,
    [payload.userId]
  );

  const row = res.rows[0];
  if (!row || row.token_version !== payload.tokenVersion) {
    return null;
  }
  return {
    id: row.id,
    publicCode: row.public_code,
    generation: row.generation,
    rootId: row.root_id,
    status: row.status,
    isDemo: row.is_demo,
    tokenVersion: row.token_version,
    activatedAt: row.activated_at,
  };
}

async function generateUniquePublicCode(client: DbClient): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const candidate = generatePublicCode();
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE public_code = $1 LIMIT 1`,
      [candidate]
    );
    if (existing.rows.length === 0) return candidate;
  }
  throw new Error('Failed to allocate unique public code');
}

async function resolveOpenSeedForRedemption(
  client: DbClient,
  rawCodeInput: string
): Promise<
  | {
      ok: true;
      seed: {
        id: string;
        giver_id: string;
        seed_code: string;
        expires_at: string;
        status: string;
        redeemed_by: string | null;
      };
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const parsed = parseCodeInput(rawCodeInput);
  if (parsed.ambiguousChars.length > 0) {
    return {
      ok: false,
      status: 400,
      code: 'AMBIGUOUS_CHARACTERS',
      message: `Codes never use ${parsed.ambiguousChars.join(', ')} (to avoid confusion with 0/O or 1/I/L). Please check those characters and try again.`,
    };
  }

  if (parsed.kind === 'invalid') {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CODE_FORMAT',
      message: 'Please enter an 8-character seed code (like K7M2-9QXR), paste a seed link, or enter a 4-character giver ID.',
    };
  }

  if (parsed.kind === 'seed' && parsed.formattedSeed) {
    const exact = await client.query<{
      id: string;
      giver_id: string;
      seed_code: string;
      expires_at: string;
      status: string;
      redeemed_by: string | null;
    }>(
      `SELECT id, giver_id, seed_code, expires_at, status, redeemed_by
       FROM seeds
       WHERE seed_code = $1
       FOR UPDATE`,
      [parsed.formattedSeed]
    );
    if (exact.rows[0]) {
      return { ok: true, seed: exact.rows[0] };
    }

    // Typo tolerance: look for open unexpired seeds from the same 4-char giver prefix within edit distance 1
    const giverPrefix = parsed.clean.slice(0, 4);
    const candidates = await client.query<{
      id: string;
      giver_id: string;
      seed_code: string;
      expires_at: string;
      status: string;
      redeemed_by: string | null;
    }>(
      `SELECT s.id, s.giver_id, s.seed_code, s.expires_at, s.status, s.redeemed_by
       FROM seeds s
       JOIN users u ON u.id = s.giver_id
       WHERE u.public_code = $1 AND s.status = 'open' AND s.expires_at > now()
       FOR UPDATE OF s`,
      [giverPrefix]
    );
    const matches = candidates.rows.filter(
      (c) => editDistance(c.seed_code.replace('-', ''), parsed.clean) <= 1
    );
    if (matches.length === 1) {
      return { ok: true, seed: matches[0] };
    }

    return {
      ok: false,
      status: 404,
      code: 'SEED_NOT_FOUND',
      message: 'We could not find a kindness seed matching that code. Double-check the letters and numbers.',
    };
  }

  // Fallback: 4-character giver public ID -> redeem giver's most recent open unexpired seed
  const giverRes = await client.query<{ id: string; status: string }>(
    `SELECT id, status FROM users WHERE public_code = $1 AND is_demo = false LIMIT 1`,
    [parsed.clean]
  );
  if (!giverRes.rows[0] || giverRes.rows[0].status !== 'active') {
    return {
      ok: false,
      status: 404,
      code: 'GIVER_NOT_FOUND',
      message: 'No active account matched that 4-character ID.',
    };
  }
  const openSeed = await client.query<{
    id: string;
    giver_id: string;
    seed_code: string;
    expires_at: string;
    status: string;
    redeemed_by: string | null;
  }>(
    `SELECT id, giver_id, seed_code, expires_at, status, redeemed_by
     FROM seeds
     WHERE giver_id = $1 AND status = 'open' AND expires_at > now()
     ORDER BY created_at DESC
     LIMIT 1
     FOR UPDATE`,
    [giverRes.rows[0].id]
  );
  if (!openSeed.rows[0]) {
    return {
      ok: false,
      status: 404,
      code: 'NO_OPEN_SEED_FOR_GIVER',
      message: 'That person has not generated an open seed yet. Ask them to tap "I did something kind" or share their 8-character seed code.',
    };
  }

  return { ok: true, seed: openSeed.rows[0] };
}

async function computeStatsForUser(db: DbAdapter, userId: string): Promise<TreeStatsSnapshot> {
  const userRes = await db.query<{ generation: number; root_id: string | null }>(
    `SELECT generation, root_id FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );
  const userRow = userRes.rows[0];
  const generation = userRow?.generation ?? 1;
  const rootId = userRow?.root_id ?? userId;

  const [descStats, fcStats, seedsStats, receivedStats, biggerTreeRes] = await Promise.all([
    db.query<{
      total_reach: string;
      direct_branches: string;
      deepest_chain: string;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE tc.depth >= 1 AND u.status = 'active')::text AS total_reach,
         COUNT(*) FILTER (WHERE tc.depth = 1)::text AS direct_branches,
         COALESCE(MAX(tc.depth) FILTER (WHERE tc.depth >= 1), 0)::text AS deepest_chain
       FROM tree_closure tc
       JOIN users u ON u.id = tc.descendant_id
       WHERE tc.ancestor_id = $1`,
      [userId]
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM full_circle_events WHERE receiver_id = $1`,
      [userId]
    ),
    db.query<{ total_seeds: string; delivered: string }>(
      `SELECT
         COUNT(*)::text AS total_seeds,
         COUNT(*) FILTER (WHERE status = 'redeemed')::text AS delivered
       FROM seeds
       WHERE giver_id = $1`,
      [userId]
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM redemptions WHERE receiver_id = $1`,
      [userId]
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM users WHERE root_id = $1 AND status = 'active'`,
      [rootId]
    ),
  ]);

  const d = descStats.rows[0];
  const s = seedsStats.rows[0];
  return {
    totalReach: Number(d?.total_reach ?? 0),
    directBranches: Number(d?.direct_branches ?? 0),
    deepestChain: Number(d?.deepest_chain ?? 0),
    fullCircles: Number(fcStats.rows[0]?.cnt ?? 0),
    kindActsLogged: Number(s?.total_seeds ?? 0),
    kindnessesDelivered: Number(s?.delivered ?? 0),
    kindnessesReceived: Number(receivedStats.rows[0]?.cnt ?? 0),
    generation,
    biggerTreeSize: Math.max(1, Number(biggerTreeRes.rows[0]?.cnt ?? 1)),
  };
}

async function fetchAnonymizedTreeForUser(db: DbAdapter, userId: string): Promise<{
  nodes: AnonTreeNode[];
  stats: TreeStatsSnapshot;
  isCapped: boolean;
  totalUncappedCount: number;
}> {
  const stats = await computeStatsForUser(db, userId);

  const rawRows = await db.query<{
    id: string;
    parent_id: string | null;
    depth: number;
    status: 'active' | 'ghost';
    activated_at: string | null;
    created_at: string;
  }>(
    `SELECT u.id, u.parent_id, tc.depth, u.status, u.activated_at, u.created_at
     FROM tree_closure tc
     JOIN users u ON u.id = tc.descendant_id
     WHERE tc.ancestor_id = $1
     ORDER BY tc.depth ASC, u.created_at ASC`,
    [userId]
  );

  // Map real UUIDs -> ephemeral anonymous tree-local IDs ("n0", "n1", ...)
  // Zero user UUIDs, public_codes, names, or emails ever enter the response!
  const idMap = new Map<string, string>();
  rawRows.rows.forEach((row, idx) => {
    idMap.set(row.id, `n${idx}`);
  });

  const anonNodes: AnonTreeNode[] = rawRows.rows.map((row, idx) => {
    let state: AnonTreeNode['state'] = 'active';
    if (row.depth === 0) {
      state = 'self';
    } else if (row.status === 'ghost') {
      state = 'ghost';
    } else if (!row.activated_at) {
      state = 'bud';
    } else {
      state = 'active';
    }

    return {
      nodeId: idMap.get(row.id)!,
      parentNodeId: row.depth === 0 || !row.parent_id ? null : (idMap.get(row.parent_id) ?? 'n0'),
      depth: row.depth,
      state,
      createdOrder: idx,
    };
  });

  const totalUncappedCount = anonNodes.length;
  const capped = capTreeNodes(anonNodes, 500);

  return {
    nodes: capped,
    stats,
    isCapped: totalUncappedCount > capped.length,
    totalUncappedCount,
  };
}

async function buildYearInReviewForUser(db: DbAdapter, userId: string) {
  const stats = await computeStatsForUser(db, userId);

  const timelineRes = await db.query<{
    month: string;
    new_nodes: string;
  }>(
    `SELECT
       TO_CHAR(DATE_TRUNC('month', u.created_at), 'YYYY-MM') AS month,
       COUNT(*) FILTER (WHERE u.status = 'active')::text AS new_nodes
     FROM tree_closure tc
     JOIN users u ON u.id = tc.descendant_id
     WHERE tc.ancestor_id = $1 AND tc.depth >= 1
     GROUP BY DATE_TRUNC('month', u.created_at)
     ORDER BY DATE_TRUNC('month', u.created_at) ASC`,
    [userId]
  );

  let runningTotal = 0;
  const monthlyTimeline = timelineRes.rows.map((r) => {
    const newNodes = Number(r.new_nodes);
    runningTotal += newNodes;
    return {
      period: r.month,
      newNodes,
      cumulativeReach: runningTotal,
    };
  });

  const fcTimeline = await db.query<{ hops: number; created_at: string }>(
    `SELECT hops, created_at
     FROM full_circle_events
     WHERE receiver_id = $1
     ORDER BY created_at ASC`,
    [userId]
  );

  return {
    stats,
    monthlyTimeline,
    fullCircleEvents: fcTimeline.rows.map((r) => ({
      hops: r.hops,
      createdAt: r.created_at,
    })),
  };
}

export async function handleApiRequest(
  endpointName: string,
  ctx: HttpRequestContext
): Promise<HttpResponsePayload> {
  const db = await getDb();

  if (!verifyMutationCsrf(ctx)) {
    return errorResponse(403, 'CSRF_BLOCKED', 'Cross-origin request blocked.');
  }

  try {
    switch (endpointName) {
      case 'health': {
        return jsonResponse(200, { ok: true, netlifyDb: db.isNetlifyDatabase });
      }

      case 'session': {
        const token = extractSessionToken(getHeader(ctx.headers, 'cookie'));
        const payload = verifySessionToken(token);
        if (!payload) {
          return jsonResponse(200, { authenticated: false });
        }
        const auth = await authenticateRequest(db, ctx);
        if (!auth) {
          return jsonResponse(200, { authenticated: false });
        }
        return jsonResponse(200, { authenticated: true, publicCode: auth.publicCode });
      }

      case 'register': {
        if (ctx.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
        const rl = await checkRateLimit(db, `reg:${ctx.ip}`, 12, 900);
        if (!rl.allowed) {
          return errorResponse(429, 'RATE_LIMITED', 'Too many registration attempts. Please wait a few minutes.');
        }

        const body = (ctx.body ?? {}) as Record<string, unknown>;
        const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
        const emailRaw = typeof body.email === 'string' ? body.email.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const isOver13 = body.isOver13 === true;
        const acceptedPrivacy = body.acceptedPrivacy === true;
        const pendingSeedCode = typeof body.pendingSeedCode === 'string' ? body.pendingSeedCode.trim() : '';

        if (!firstName || firstName.length > 60) {
          return errorResponse(400, 'INVALID_NAME', 'Please enter your first name or nickname (1 to 60 characters).');
        }
        const emailNormalized = emailRaw.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized) || emailNormalized.length > 254) {
          return errorResponse(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
        }
        if (password.length < 8 || password.length > 128) {
          return errorResponse(400, 'INVALID_PASSWORD', 'Password must be between 8 and 128 characters.');
        }
        if (!isOver13) {
          return errorResponse(400, 'AGE_REQUIRED', 'Please confirm you are 13 or older.');
        }
        if (!acceptedPrivacy) {
          return errorResponse(400, 'PRIVACY_REQUIRED', 'Please confirm you have read the Privacy Notice.');
        }

        const passwordHash = await hashSecret(password);
        const recoveryKey = generateRecoveryKey();
        const recoveryKeyHash = await hashSecret(recoveryKey);
        const recoveryKeyDigest = digestKey(recoveryKey);

        const result = await db.withTransaction(async (tx) => {
          // Non-enumerating duplicate email check
          const dupEmail = await tx.query<{ user_id: string }>(
            `SELECT user_id FROM user_profiles WHERE email_normalized = $1 LIMIT 1`,
            [emailNormalized]
          );
          if (dupEmail.rows.length > 0) {
            return {
              ok: false as const,
              status: 409,
              code: 'REGISTRATION_UNAVAILABLE',
              message: 'Unable to create an account with those details. If you already have an account, please sign in.',
            };
          }

          let parentId: string | null = null;
          let rootId: string | null = null;
          let generation = 1;
          let seedToRedeemId: string | null = null;

          if (pendingSeedCode) {
            const resolved = await resolveOpenSeedForRedemption(tx, pendingSeedCode);
            if (!resolved.ok) {
              return {
                ok: false as const,
                status: resolved.status,
                code: resolved.code,
                message: resolved.message,
              };
            }
            const seed = resolved.seed;
            if (seed.status !== 'open') {
              return {
                ok: false as const,
                status: 409,
                code: 'SEED_ALREADY_REDEEMED',
                message: 'That seed code has already been redeemed. Clear it to start a new tree or ask for a fresh seed.',
              };
            }
            if (new Date(seed.expires_at).getTime() <= Date.now()) {
              await tx.query(`UPDATE seeds SET status = 'expired' WHERE id = $1`, [seed.id]);
              return {
                ok: false as const,
                status: 410,
                code: 'SEED_EXPIRED',
                message: 'That kindness seed has expired. Clear it to start a new tree or enter a fresh code.',
              };
            }

            const giverRes = await tx.query<{ id: string; root_id: string | null; generation: number }>(
              `SELECT id, root_id, generation FROM users WHERE id = $1 LIMIT 1`,
              [seed.giver_id]
            );
            const giver = giverRes.rows[0];
            if (giver) {
              parentId = giver.id;
              rootId = giver.root_id ?? giver.id;
              generation = giver.generation + 1;
              seedToRedeemId = seed.id;
            }
          }

          const newUserId = crypto.randomUUID();
          const publicCode = await generateUniquePublicCode(tx);
          const finalRootId = rootId ?? newUserId;

          await tx.query(
            `INSERT INTO users (id, public_code, parent_id, root_id, generation, recovery_key_hash, recovery_key_digest, status, is_demo)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', false)`,
            [newUserId, publicCode, parentId, finalRootId, generation, recoveryKeyHash, recoveryKeyDigest]
          );

          await tx.query(
            `INSERT INTO user_profiles (user_id, first_name, email_normalized, password_hash)
             VALUES ($1, $2, $3, $4)`,
            [newUserId, firstName, emailNormalized, passwordHash]
          );

          // Self closure row
          await tx.query(
            `INSERT INTO tree_closure (ancestor_id, descendant_id, depth) VALUES ($1, $1, 0)`,
            [newUserId]
          );

          if (parentId && seedToRedeemId) {
            await tx.query(
              `INSERT INTO tree_closure (ancestor_id, descendant_id, depth)
               SELECT ancestor_id, $1, depth + 1
               FROM tree_closure
               WHERE descendant_id = $2`,
              [newUserId, parentId]
            );

            const upd = await tx.query<{ id: string }>(
              `UPDATE seeds SET status = 'redeemed', redeemed_by = $1, redeemed_at = now()
               WHERE id = $2 AND status = 'open'
               RETURNING id`,
              [newUserId, seedToRedeemId]
            );
            if (upd.rows.length === 0) {
              throw new Error('CONCURRENT_SEED_REDEMPTION');
            }

            await tx.query(
              `INSERT INTO redemptions (seed_id, receiver_id, created_new_user) VALUES ($1, $2, true)`,
              [seedToRedeemId, newUserId]
            );

            await tx.query(
              `INSERT INTO notifications (user_id, type) VALUES ($1, 'seed_redeemed')`,
              [parentId]
            );
          }

          return {
            ok: true as const,
            userId: newUserId,
            publicCode,
            generation,
            linkedToSeed: Boolean(parentId),
          };
        });

        if (!result.ok) {
          return errorResponse(result.status, result.code, result.message);
        }

        const token = signSessionToken(result.userId, 1);
        return jsonResponse(
          201,
          {
            publicCode: result.publicCode,
            recoveryKey,
            generation: result.generation,
            linkedToSeed: result.linkedToSeed,
            hasProfile: true,
          },
          { setCookie: buildSessionSetCookieHeader(token, ctx.isSecure) }
        );
      }

      case 'login': {
        if (ctx.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
        const rl = await checkRateLimit(db, `login:${ctx.ip}`, 20, 900);
        if (!rl.allowed) {
          return errorResponse(429, 'RATE_LIMITED', 'Too many sign-in attempts. Please wait a few minutes.');
        }

        const body = (ctx.body ?? {}) as Record<string, unknown>;
        const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const pendingSeedCode = typeof body.pendingSeedCode === 'string' ? body.pendingSeedCode.trim() : '';

        if (!emailRaw || !password) {
          return errorResponse(400, 'MISSING_CREDENTIALS', 'Please enter your email and password.');
        }

        const rowRes = await db.query<{
          id: string;
          public_code: string;
          token_version: number;
          status: string;
          password_hash: string;
        }>(
          `SELECT u.id, u.public_code, u.token_version, u.status, p.password_hash
           FROM user_profiles p
           JOIN users u ON u.id = p.user_id
           WHERE p.email_normalized = $1
           LIMIT 1`,
          [emailRaw]
        );

        const user = rowRes.rows[0];
        if (!user || user.status !== 'active' || !(await verifySecret(password, user.password_hash))) {
          return errorResponse(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
        }

        let seedRedemptionResult: unknown = null;
        if (pendingSeedCode) {
          seedRedemptionResult = await redeemForExistingUser(db, user.id, pendingSeedCode, ctx.ip);
        }

        const token = signSessionToken(user.id, user.token_version);
        return jsonResponse(
          200,
          {
            publicCode: user.public_code,
            hasProfile: true,
            seedRedemptionResult,
          },
          { setCookie: buildSessionSetCookieHeader(token, ctx.isSecure) }
        );
      }

      case 'login-with-recovery-key': {
        if (ctx.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
        const rl = await checkRateLimit(db, `reckey:${ctx.ip}`, 15, 900);
        if (!rl.allowed) {
          return errorResponse(429, 'RATE_LIMITED', 'Too many recovery attempts. Please wait a few minutes.');
        }

        const body = (ctx.body ?? {}) as Record<string, unknown>;
        const rawKey = typeof body.recoveryKey === 'string' ? body.recoveryKey : '';
        const normalized = normalizeRecoveryKey(rawKey);
        if (!normalized || normalized.length < 10) {
          return errorResponse(400, 'INVALID_RECOVERY_KEY', 'Please enter your full recovery key (for example GROVE-XXXX-XXXX-XXXX).');
        }

        const digest = digestKey(normalized);
        const res = await db.query<{
          id: string;
          public_code: string;
          recovery_key_hash: string;
          token_version: number;
          status: string;
          has_profile: boolean;
        }>(
          `SELECT u.id, u.public_code, u.recovery_key_hash, u.token_version, u.status,
                  EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id = u.id) AS has_profile
           FROM users u
           WHERE u.recovery_key_digest = $1 AND u.status = 'active' AND u.is_demo = false
           LIMIT 1`,
          [digest]
        );

        const user = res.rows[0];
        if (!user || !(await verifySecret(normalized, user.recovery_key_hash))) {
          return errorResponse(401, 'INVALID_RECOVERY_KEY', 'Invalid recovery key.');
        }

        const token = signSessionToken(user.id, user.token_version);
        return jsonResponse(
          200,
          {
            publicCode: user.public_code,
            hasProfile: user.has_profile,
          },
          { setCookie: buildSessionSetCookieHeader(token, ctx.isSecure) }
        );
      }

      case 'logout': {
        if (ctx.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
        return jsonResponse(
          200,
          { ok: true },
          { setCookie: buildClearSessionCookieHeader(ctx.isSecure) }
        );
      }

      case 'create-seed': {
        if (ctx.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
        const auth = await authenticateRequest(db, ctx);
        if (!auth) return errorResponse(401, 'UNAUTHORIZED', 'Please sign in first.');
        if (auth.isDemo) return errorResponse(403, 'DEMO_READ_ONLY', 'Demo mode is read-only. Create a free account to generate real seeds.');

        const rl = await checkRateLimit(db, `seed:${auth.id}`, 30, 3600);
        if (!rl.allowed) {
          return errorResponse(429, 'RATE_LIMITED', 'You have reached the hourly limit for generating kindness seeds.');
        }

        const result = await db.withTransaction(async (tx) => {
          let seedCode = generateSeedCode(auth.publicCode);
          for (let attempt = 0; attempt < 8; attempt++) {
            const exists = await tx.query<{ id: string }>(
              `SELECT id FROM seeds WHERE seed_code = $1 LIMIT 1`,
              [seedCode]
            );
            if (exists.rows.length === 0) break;
            seedCode = generateSeedCode(auth.publicCode);
          }

          const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
          const inserted = await tx.query<{
            id: string;
            seed_code: string;
            expires_at: string;
            created_at: string;
          }>(
            `INSERT INTO seeds (giver_id, seed_code, expires_at, status)
             VALUES ($1, $2, $3::timestamptz, 'open')
             RETURNING id, seed_code, expires_at, created_at`,
            [auth.id, seedCode, expiresAt]
          );

          // Activate branch if this is the user's very first kindness seed
          await tx.query(
            `UPDATE users SET activated_at = COALESCE(activated_at, now()) WHERE id = $1`,
            [auth.id]
          );

          return inserted.rows[0];
        });

        return jsonResponse(201, {
          seedCode: result.seed_code,
          giverPublicCode: auth.publicCode,
          expiresAt: result.expires_at,
          createdAt: result.created_at,
        });
      }

      case 'redeem-seed': {
        if (ctx.method !== 'POST') return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
        const auth = await authenticateRequest(db, ctx);
        if (!auth) return errorResponse(401, 'UNAUTHORIZED', 'Please sign in first.');
        if (auth.isDemo) return errorResponse(403, 'DEMO_READ_ONLY', 'Demo mode is read-only.');

        const rl = await checkRateLimit(db, `redeem:${auth.id}`, 20, 900);
        if (!rl.allowed) {
          return errorResponse(429, 'RATE_LIMITED', 'Too many redemption attempts. Please try again later.');
        }

        const body = (ctx.body ?? {}) as Record<string, unknown>;
        const code = typeof body.code === 'string' ? body.code.trim() : '';
        if (!code) {
          return errorResponse(400, 'MISSING_CODE', 'Please enter a kindness seed code or giver ID.');
        }

        const outcome = await redeemForExistingUser(db, auth.id, code, ctx.ip);
        if (!outcome.ok) {
          return errorResponse(outcome.status, outcome.code, outcome.message);
        }
        return jsonResponse(200, outcome.data);
      }

      case 'my-stats': {
        const auth = await authenticateRequest(db, ctx);
        if (!auth) return errorResponse(401, 'UNAUTHORIZED', 'Please sign in first.');
        const stats = await computeStatsForUser(db, auth.id);
        const openSeeds = await db.query<{ seed_code: string; expires_at: string }>(
          `SELECT seed_code, expires_at FROM seeds
           WHERE giver_id = $1 AND status = 'open' AND expires_at > now()
           ORDER BY created_at DESC LIMIT 5`,
          [auth.id]
        );
        return jsonResponse(200, {
          publicCode: auth.publicCode,
          isActivated: Boolean(auth.activatedAt),
          stats,
          openSeeds: openSeeds.rows.map((s) => ({
            seedCode: s.seed_code,
            expiresAt: s.expires_at,
          })),
        });
      }

      case 'my-tree': {
        const auth = await authenticateRequest(db, ctx);
        if (!auth) return errorResponse(401, 'UNAUTHORIZED', 'Please sign in first.');
        const treeData = await fetchAnonymizedTreeForUser(db, auth.id);
        return jsonResponse(200, treeData);
      }

      case 'year-in-review': {
        const auth = await authenticateRequest(db, ctx);
        if (!auth) return errorResponse(401, 'UNAUTHORIZED', 'Please sign in first.');
        const review = await buildYearInReviewForUser(db, auth.id);
        return jsonResponse(200, review);
      }

      case 'global-review': {
        // Strictly excludes demo records (is_demo = false)
        const [summaryRes, depthRes, fcRes, weeklyRes] = await Promise.all([
          db.query<{ total_chains: string; active_people: string }>(
            `SELECT
               COUNT(*) FILTER (WHERE parent_id IS NULL AND status = 'active')::text AS total_chains,
               COUNT(*) FILTER (WHERE status = 'active')::text AS active_people
             FROM users
             WHERE is_demo = false`
          ),
          db.query<{ max_depth: string }>(
            `SELECT COALESCE(MAX(tc.depth), 0)::text AS max_depth
             FROM tree_closure tc
             JOIN users u ON u.id = tc.descendant_id
             WHERE u.is_demo = false AND u.status = 'active'`
          ),
          db.query<{ total_fc: string }>(
            `SELECT COUNT(*)::text AS total_fc
             FROM full_circle_events f
             JOIN users u ON u.id = f.receiver_id
             WHERE u.is_demo = false`
          ),
          db.query<{ week: string; acts: string }>(
            `SELECT
               TO_CHAR(DATE_TRUNC('week', s.created_at), 'YYYY-MM-DD') AS week,
               COUNT(*)::text AS acts
             FROM seeds s
             JOIN users u ON u.id = s.giver_id
             WHERE u.is_demo = false
             GROUP BY DATE_TRUNC('week', s.created_at)
             ORDER BY DATE_TRUNC('week', s.created_at) ASC
             LIMIT 52`
          ),
        ]);

        return jsonResponse(200, {
          totalChains: Number(summaryRes.rows[0]?.total_chains ?? 0),
          totalActivePeople: Number(summaryRes.rows[0]?.active_people ?? 0),
          deepestChain: Number(depthRes.rows[0]?.max_depth ?? 0),
          totalFullCircles: Number(fcRes.rows[0]?.total_fc ?? 0),
          weeklyActivity: weeklyRes.rows.map((w) => ({
            week: w.week,
            acts: Number(w.acts),
          })),
        });
      }

      case 'notifications': {
        const auth = await authenticateRequest(db, ctx);
        if (!auth) return errorResponse(401, 'UNAUTHORIZED', 'Please sign in first.');

        if (ctx.method === 'GET') {
          const rows = await db.query<{
            id: string;
            type: 'full_circle' | 'seed_redeemed' | 'branch_activated';
            hops: number | null;
            created_at: string;
            read_at: string | null;
          }>(
            `SELECT id, type, hops, created_at, read_at
             FROM notifications
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 40`,
            [auth.id]
          );
          return jsonResponse(200, {
            notifications: rows.rows.map((r) => ({
              id: r.id,
              type: r.type,
              hops: r.hops,
              createdAt: r.created_at,
              readAt: r.read_at,
            })),
          });
        }

        if (ctx.method === 'POST') {
          const body = (ctx.body ?? {}) as Record<string, unknown>;
          const notificationId = typeof body.id === 'string' ? body.id : null;
          if (notificationId) {
            await db.query(
              `UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2`,
              [notificationId, auth.id]
            );
          } else {
            await db.query(
              `UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE user_id = $1 AND read_at IS NULL`,
              [auth.id]
            );
          }
          return jsonResponse(200, { ok: true });
        }

        return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use GET or POST.');
      }

      case 'account': {
        const auth = await authenticateRequest(db, ctx);
        if (!auth) return errorResponse(401, 'UNAUTHORIZED', 'Please sign in first.');

        if (ctx.method === 'GET') {
          const prof = await db.query<{
            first_name: string;
            email_normalized: string;
            created_at: string;
          }>(
            `SELECT first_name, email_normalized, created_at
             FROM user_profiles
             WHERE user_id = $1
             LIMIT 1`,
            [auth.id]
          );
          const p = prof.rows[0];
          return jsonResponse(200, {
            publicCode: auth.publicCode,
            generation: auth.generation,
            hasProfile: Boolean(p),
            firstName: p?.first_name ?? null,
            email: p?.email_normalized ?? null,
            profileCreatedAt: p?.created_at ?? null,
          });
        }

        if (ctx.method === 'PATCH') {
          if (auth.isDemo) return errorResponse(403, 'DEMO_READ_ONLY', 'Demo mode is read-only.');
          const body = (ctx.body ?? {}) as Record<string, unknown>;
          const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
          if (!firstName || firstName.length > 60) {
            return errorResponse(400, 'INVALID_NAME', 'Please enter a valid first name or nickname (1 to 60 characters).');
          }
          const updated = await db.query<{ first_name: string }>(
            `UPDATE user_profiles SET first_name = $1 WHERE user_id = $2 RETURNING first_name`,
            [firstName, auth.id]
          );
          if (updated.rows.length === 0) {
            return errorResponse(404, 'PROFILE_NOT_FOUND', 'Add your account details first before editing your name.');
          }
          return jsonResponse(200, { ok: true, firstName: updated.rows[0].first_name });
        }

        // POST /api/account: allows legacy anonymous recovery-key-only users to attach personal details
        if (ctx.method === 'POST') {
          if (auth.isDemo) return errorResponse(403, 'DEMO_READ_ONLY', 'Demo mode is read-only.');
          const body = (ctx.body ?? {}) as Record<string, unknown>;
          const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
          const emailNormalized = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
          const password = typeof body.password === 'string' ? body.password : '';
          const isOver13 = body.isOver13 === true;
          const acceptedPrivacy = body.acceptedPrivacy === true;

          if (!firstName || firstName.length > 60) {
            return errorResponse(400, 'INVALID_NAME', 'Please enter your first name or nickname (1 to 60 characters).');
          }
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized) || emailNormalized.length > 254) {
            return errorResponse(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
          }
          if (password.length < 8 || password.length > 128) {
            return errorResponse(400, 'INVALID_PASSWORD', 'Password must be between 8 and 128 characters.');
          }
          if (!isOver13 || !acceptedPrivacy) {
            return errorResponse(400, 'CONSENT_REQUIRED', 'Please confirm you are 13 or older and have read the Privacy Notice.');
          }

          const passwordHash = await hashSecret(password);
          const existingEmail = await db.query<{ user_id: string }>(
            `SELECT user_id FROM user_profiles WHERE email_normalized = $1 LIMIT 1`,
            [emailNormalized]
          );
          if (existingEmail.rows.length > 0) {
            return errorResponse(409, 'EMAIL_UNAVAILABLE', 'Unable to attach that email address.');
          }

          await db.query(
            `INSERT INTO user_profiles (user_id, first_name, email_normalized, password_hash)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (user_id) DO UPDATE SET first_name = EXCLUDED.first_name`,
            [auth.id, firstName, emailNormalized, passwordHash]
          );

          return jsonResponse(200, { ok: true, hasProfile: true, firstName, email: emailNormalized });
        }

        return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
      }

      case 'delete-account': {
        if (ctx.method !== 'POST' && ctx.method !== 'DELETE') {
          return errorResponse(405, 'METHOD_NOT_ALLOWED', 'Use POST or DELETE.');
        }
        const auth = await authenticateRequest(db, ctx);
        if (!auth) return errorResponse(401, 'UNAUTHORIZED', 'Please sign in first.');
        if (auth.isDemo) return errorResponse(403, 'DEMO_READ_ONLY', 'Demo account cannot be deleted.');

        await db.withTransaction(async (tx) => {
          await tx.query(`DELETE FROM user_profiles WHERE user_id = $1`, [auth.id]);
          await tx.query(
            `UPDATE users
             SET status = 'ghost',
                 token_version = token_version + 1,
                 recovery_key_hash = 'DELETED',
                 recovery_key_digest = NULL
             WHERE id = $1`,
            [auth.id]
          );
          await tx.query(
            `UPDATE seeds SET status = 'expired' WHERE giver_id = $1 AND status = 'open'`,
            [auth.id]
          );
          await tx.query(`DELETE FROM notifications WHERE user_id = $1`, [auth.id]);
        });

        return jsonResponse(
          200,
          { ok: true, status: 'ghost' },
          { setCookie: buildClearSessionCookieHeader(ctx.isSecure) }
        );
      }

      case 'demo': {
        const demoId = await ensureDemoSeeded(db);
        const [treeData, reviewData, notifRes] = await Promise.all([
          fetchAnonymizedTreeForUser(db, demoId),
          buildYearInReviewForUser(db, demoId),
          db.query<{ id: string; type: string; hops: number | null; created_at: string; read_at: string | null }>(
            `SELECT id, type, hops, created_at, read_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
            [demoId]
          ),
        ]);

        return jsonResponse(200, {
          isDemo: true,
          label: 'Sample data',
          publicCode: 'DEMO',
          tree: treeData,
          yearInReview: reviewData,
          notifications: notifRes.rows.map((n) => ({
            id: n.id,
            type: n.type,
            hops: n.hops,
            createdAt: n.created_at,
            readAt: n.read_at,
          })),
        });
      }

      default:
        return errorResponse(404, 'NOT_FOUND', `Unknown endpoint: ${endpointName}`);
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'CONCURRENT_SEED_REDEMPTION') {
      return errorResponse(409, 'SEED_ALREADY_REDEEMED', 'That seed code was just redeemed by someone else.');
    }
    console.error(`[API:${endpointName}] Error:`, err instanceof Error ? err.message : 'Unexpected error');
    return errorResponse(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
  }
}

async function redeemForExistingUser(
  db: DbAdapter,
  receiverId: string,
  rawCode: string,
  _ip: string
): Promise<
  | {
      ok: true;
      data: {
        redeemed: true;
        alreadyRedeemed: boolean;
        fullCircle: boolean;
        hops: number | null;
        message: string;
      };
    }
  | { ok: false; status: number; code: string; message: string }
> {
  return db.withTransaction(async (tx) => {
    const resolved = await resolveOpenSeedForRedemption(tx, rawCode);
    if (!resolved.ok) {
      return resolved;
    }

    const seed = resolved.seed;
    if (seed.giver_id === receiverId) {
      return {
        ok: false as const,
        status: 400,
        code: 'SELF_REDEMPTION_FORBIDDEN',
        message: 'You cannot redeem your own kindness seed.',
      };
    }

    // Idempotency: if the same user already redeemed this exact seed, return success cleanly
    if (seed.status === 'redeemed' && seed.redeemed_by === receiverId) {
      return {
        ok: true as const,
        data: {
          redeemed: true as const,
          alreadyRedeemed: true,
          fullCircle: false,
          hops: null,
          message: 'You already recorded this kindness seed.',
        },
      };
    }

    if (seed.status !== 'open') {
      return {
        ok: false as const,
        status: 409,
        code: 'SEED_ALREADY_REDEEMED',
        message: 'This kindness seed has already been redeemed.',
      };
    }

    if (new Date(seed.expires_at).getTime() <= Date.now()) {
      await tx.query(`UPDATE seeds SET status = 'expired' WHERE id = $1`, [seed.id]);
      return {
        ok: false as const,
        status: 410,
        code: 'SEED_EXPIRED',
        message: 'This kindness seed has expired (seeds stay open for 90 days).',
      };
    }

    // Prevent automated loop abuse (same pair redeeming > 2 times within 24 hours)
    const pairCountRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM redemptions r
       JOIN seeds s ON s.id = r.seed_id
       WHERE r.receiver_id = $1 AND s.giver_id = $2 AND r.created_at > now() - interval '24 hours'`,
      [receiverId, seed.giver_id]
    );
    if (Number(pairCountRes.rows[0]?.cnt ?? 0) >= 2) {
      return {
        ok: false as const,
        status: 429,
        code: 'PAIR_LIMIT_REACHED',
        message: 'Too many kindness redemptions between the same pair in 24 hours.',
      };
    }

    // Atomic single-use update
    const updated = await tx.query<{ id: string }>(
      `UPDATE seeds
       SET status = 'redeemed', redeemed_by = $1, redeemed_at = now()
       WHERE id = $2 AND status = 'open'
       RETURNING id`,
      [receiverId, seed.id]
    );
    if (updated.rows.length === 0) {
      return {
        ok: false as const,
        status: 409,
        code: 'SEED_ALREADY_REDEEMED',
        message: 'This kindness seed has already been redeemed.',
      };
    }

    await tx.query(
      `INSERT INTO redemptions (seed_id, receiver_id, created_new_user)
       VALUES ($1, $2, false)`,
      [seed.id, receiverId]
    );

    // Full Circle check: Is the giver a descendant of the receiver?
    const fcRes = await tx.query<{ depth: number }>(
      `SELECT depth
       FROM tree_closure
       WHERE ancestor_id = $1 AND descendant_id = $2 AND depth >= 1
       LIMIT 1`,
      [receiverId, seed.giver_id]
    );

    const isFullCircle = fcRes.rows.length > 0;
    const hops = fcRes.rows[0]?.depth ?? null;

    if (isFullCircle && hops !== null) {
      await tx.query(
        `INSERT INTO full_circle_events (receiver_id, giver_id, seed_id, hops)
         VALUES ($1, $2, $3, $4)`,
        [receiverId, seed.giver_id, seed.id, hops]
      );
      await tx.query(
        `INSERT INTO notifications (user_id, type, hops)
         VALUES ($1, 'full_circle', $2), ($3, 'full_circle', $2)`,
        [receiverId, hops, seed.giver_id]
      );
    } else {
      await tx.query(
        `INSERT INTO notifications (user_id, type)
         VALUES ($1, 'seed_redeemed')`,
        [seed.giver_id]
      );
    }

    return {
      ok: true as const,
      data: {
        redeemed: true as const,
        alreadyRedeemed: false,
        fullCircle: isFullCircle,
        hops,
        message: isFullCircle
          ? 'A kindness from your chain has come back to you!'
          : 'Kindness recorded! Your parent branch stays unchanged.',
      },
    };
  });
}
