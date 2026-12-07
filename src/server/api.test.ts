import test from 'node:test';
import assert from 'node:assert/strict';

process.env.PGLITE_MEMORY = '1';

import { handleApiRequest, HttpRequestContext } from './handlers';
import { getDb, resetDbForTests } from './db';
import { ensureDemoSeeded } from './seedDemo';
import { hashSecret } from './crypto';

function makeCtx(
  method: string,
  body?: unknown,
  cookie?: string,
  ip = '10.0.0.1'
): HttpRequestContext {
  return {
    method,
    url: '/api/test',
    headers: {
      cookie,
      'x-requested-with': 'GroveApp',
    },
    body,
    ip,
    isSecure: false,
  };
}

function extractCookieToken(setCookie: string | undefined): string | undefined {
  if (!setCookie) return undefined;
  return setCookie.split(';')[0];
}

test('full end-to-end backend flows: registration, pending seed, race condition, Full Circle, privacy isolation, legacy user, and ghost deletion', async () => {
  await resetDbForTests();
  const db = await getDb();
  await ensureDemoSeeded(db);

  // 1. Register User A (root)
  const regA = await handleApiRequest(
    'register',
    makeCtx('POST', {
      firstName: 'Amina',
      email: 'amina@example.org',
      password: 'warmkindness99',
      isOver13: true,
      acceptedPrivacy: true,
    })
  );
  assert.equal(regA.status, 201);
  const bodyA = regA.body as { publicCode: string; recoveryKey: string; linkedToSeed: boolean };
  assert.equal(bodyA.linkedToSeed, false);
  assert.equal(bodyA.publicCode.length, 4);
  const cookieA = extractCookieToken(regA.setCookie);
  assert.ok(cookieA);

  // Duplicate email returns non-enumerating 409
  const regDup = await handleApiRequest(
    'register',
    makeCtx('POST', {
      firstName: 'Amina2',
      email: 'AMINA@example.org',
      password: 'warmkindness99',
      isOver13: true,
      acceptedPrivacy: true,
    })
  );
  assert.equal(regDup.status, 409);

  // 2. User A creates a seed (activating A)
  const seedA1Res = await handleApiRequest('create-seed', makeCtx('POST', {}, cookieA));
  assert.equal(seedA1Res.status, 201);
  const seedA1 = (seedA1Res.body as { seedCode: string }).seedCode;

  // Self-redemption is blocked
  const selfRedeem = await handleApiRequest('redeem-seed', makeCtx('POST', { code: seedA1 }, cookieA));
  assert.equal(selfRedeem.status, 400);

  // 3. Register User B using User A's pending seed link (with URL wrapper & lowercase)
  const regB = await handleApiRequest(
    'register',
    makeCtx(
      'POST',
      {
        firstName: 'Bram',
        email: 'bram@example.org',
        password: 'kindpassword88',
        isOver13: true,
        acceptedPrivacy: true,
        pendingSeedCode: `https://grove.app/s/${seedA1.toLowerCase()}`,
      },
      undefined,
      '10.0.0.2'
    )
  );
  assert.equal(regB.status, 201);
  const bodyB = regB.body as { publicCode: string; generation: number; linkedToSeed: boolean };
  assert.equal(bodyB.linkedToSeed, true);
  assert.equal(bodyB.generation, 2);
  const cookieB = extractCookieToken(regB.setCookie);

  // User B generates a seed -> activates B's branch
  const seedB1Res = await handleApiRequest('create-seed', makeCtx('POST', {}, cookieB));
  assert.equal(seedB1Res.status, 201);
  const seedB1 = (seedB1Res.body as { seedCode: string }).seedCode;

  // 4. Register User C via User B's seed
  const regC = await handleApiRequest(
    'register',
    makeCtx(
      'POST',
      {
        firstName: 'Chidi',
        email: 'chidi@example.org',
        password: 'anothersecret77',
        isOver13: true,
        acceptedPrivacy: true,
        pendingSeedCode: seedB1,
      },
      undefined,
      '10.0.0.3'
    )
  );
  assert.equal(regC.status, 201);
  const bodyC = regC.body as { publicCode: string; generation: number };
  assert.equal(bodyC.generation, 3);
  const cookieC = extractCookieToken(regC.setCookie);

  // User C generates two seeds: one for race condition check, one for Full Circle
  const seedC1 = ((await handleApiRequest('create-seed', makeCtx('POST', {}, cookieC))).body as { seedCode: string }).seedCode;
  const seedC2 = ((await handleApiRequest('create-seed', makeCtx('POST', {}, cookieC))).body as { seedCode: string }).seedCode;

  // 5. Full Circle: User A (ancestor) redeems User C's seed!
  // Test 1-character typo tolerance on last character
  const lastChar = seedC1.slice(-1);
  const altChar = lastChar === '2' ? '3' : '2';
  const typoCode = seedC1.slice(0, -1) + altChar;
  const fcRedeem = await handleApiRequest('redeem-seed', makeCtx('POST', { code: typoCode }, cookieA));
  assert.equal(fcRedeem.status, 200);
  const fcBody = fcRedeem.body as { fullCircle: boolean; hops: number };
  assert.equal(fcBody.fullCircle, true);
  assert.equal(fcBody.hops, 2);

  // Verify both A and C received anonymous Full Circle notifications
  const notifA = (await handleApiRequest('notifications', makeCtx('GET', undefined, cookieA))).body as {
    notifications: Array<{ type: string; hops: number }>;
  };
  assert.ok(notifA.notifications.some((n) => n.type === 'full_circle' && n.hops === 2));
  const notifC = (await handleApiRequest('notifications', makeCtx('GET', undefined, cookieC))).body as {
    notifications: Array<{ type: string; hops: number }>;
  };
  assert.ok(notifC.notifications.some((n) => n.type === 'full_circle' && n.hops === 2));

  // 6. Race condition test: User B & User A try to redeem seedC2 concurrently
  const [race1, race2] = await Promise.all([
    handleApiRequest('redeem-seed', makeCtx('POST', { code: seedC2 }, cookieB)),
    handleApiRequest('redeem-seed', makeCtx('POST', { code: seedC2 }, cookieA)),
  ]);
  const statuses = [race1.status, race2.status].sort();
  assert.deepEqual(statuses, [200, 409]);

  // 7. Strict privacy isolation check on tree, stats, year-in-review, global-review, and demo
  const treeA = await handleApiRequest('my-tree', makeCtx('GET', undefined, cookieA));
  const treeJson = JSON.stringify(treeA.body);
  assert.ok(!treeJson.includes('Amina'));
  assert.ok(!treeJson.includes('Bram'));
  assert.ok(!treeJson.includes('Chidi'));
  assert.ok(!treeJson.includes('example.org'));
  assert.ok(!treeJson.includes(bodyB.publicCode));
  assert.ok(!treeJson.includes(bodyC.publicCode));

  // Global review excludes demo (275+ nodes) and reflects only real users (3 real active users, 2 Full Circles)
  const globalRes = await handleApiRequest('global-review', makeCtx('GET'));
  const globalBody = globalRes.body as { totalActivePeople: number; totalFullCircles: number };
  assert.equal(globalBody.totalActivePeople, 3);
  assert.equal(globalBody.totalFullCircles, 2);

  // 8. Legacy anonymous user (no user_profiles row) can sign in via recovery key
  const legacyKey = 'GROVE-2345-6789-ABCD';
  const legacyHash = await hashSecret(legacyKey);
  const cryptoMod = await import('node:crypto');
  const legacyDigest = cryptoMod.createHash('sha256').update(legacyKey).digest('hex');
  await db.query(
    `INSERT INTO users (public_code, generation, recovery_key_hash, recovery_key_digest, status, is_demo)
     VALUES ('LG7M', 1, $1, $2, 'active', false)`,
    [legacyHash, legacyDigest]
  );
  const legacyLogin = await handleApiRequest(
    'login-with-recovery-key',
    makeCtx('POST', { recoveryKey: 'grove 2345 6789 abcd' })
  );
  assert.equal(legacyLogin.status, 200);
  assert.equal((legacyLogin.body as { hasProfile: boolean }).hasProfile, false);

  // 9. Account deletion ghosts User B while keeping User C's chain intact under User A
  const delB = await handleApiRequest('delete-account', makeCtx('POST', {}, cookieB));
  assert.equal(delB.status, 200);
  const profileCheckB = await db.query(
    `SELECT * FROM user_profiles WHERE email_normalized = 'bram@example.org'`
  );
  assert.equal(profileCheckB.rows.length, 0);

  // User A's tree now has 1 ghost node (B) and 1 active node (C)
  const treeAAfter = (await handleApiRequest('my-tree', makeCtx('GET', undefined, cookieA))).body as {
    nodes: Array<{ state: string }>;
  };
  assert.ok(treeAAfter.nodes.some((n) => n.state === 'ghost'));
  assert.ok(treeAAfter.nodes.some((n) => n.state === 'active'));

  // Deleted user B's cookie is now rejected
  const statsB = await handleApiRequest('my-stats', makeCtx('GET', undefined, cookieB));
  assert.equal(statsB.status, 401);
});
