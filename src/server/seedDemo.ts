import crypto from 'node:crypto';
import { DbAdapter } from './db';
import { hashSecret } from './crypto';
import { generatePublicCode, generateSeedCode } from '../shared/codes';

let demoSeedInFlight: Promise<string> | null = null;

function deterministicUuid(index: number): string {
  const hex = crypto
    .createHash('sha256')
    .update(`grove-demo-node-${index}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function ensureDemoSeeded(db: DbAdapter): Promise<string> {
  const existing = await db.query<{ id: string }>(
    `SELECT id FROM users WHERE is_demo = true AND public_code = 'DEMO' LIMIT 1`
  );
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  if (demoSeedInFlight) {
    return demoSeedInFlight;
  }

  demoSeedInFlight = (async () => {
    // Re-check inside lock
    const again = await db.query<{ id: string }>(
      `SELECT id FROM users WHERE is_demo = true AND public_code = 'DEMO' LIMIT 1`
    );
    if (again.rows[0]) {
      return again.rows[0].id;
    }

    const demoRecoveryHash = await hashSecret('GROVE-DEMO-READ-ONLY-KEY');
    const usedCodes = new Set<string>(['DEMO']);

    const nextUniqueCode = (): string => {
      let code = generatePublicCode();
      while (usedCodes.has(code)) {
        code = generatePublicCode();
      }
      usedCodes.add(code);
      return code;
    };

    const rootAncestorId = deterministicUuid(9001);
    const parentAncestorId = deterministicUuid(9002);
    const demoUserId = deterministicUuid(0);

    interface PlannedNode {
      id: string;
      publicCode: string;
      parentId: string | null;
      rootId: string;
      generation: number;
      status: 'active' | 'ghost';
      createdAt: string;
      activatedAt: string | null;
      depthFromDemo: number;
    }

    const nodes: PlannedNode[] = [
      {
        id: rootAncestorId,
        publicCode: nextUniqueCode(),
        parentId: null,
        rootId: rootAncestorId,
        generation: 1,
        status: 'active',
        createdAt: '2026-01-03T09:00:00.000Z',
        activatedAt: '2026-01-03T10:00:00.000Z',
        depthFromDemo: -2,
      },
      {
        id: parentAncestorId,
        publicCode: nextUniqueCode(),
        parentId: rootAncestorId,
        rootId: rootAncestorId,
        generation: 2,
        status: 'active',
        createdAt: '2026-01-06T14:20:00.000Z',
        activatedAt: '2026-01-06T16:00:00.000Z',
        depthFromDemo: -1,
      },
      {
        id: demoUserId,
        publicCode: 'DEMO',
        parentId: parentAncestorId,
        rootId: rootAncestorId,
        generation: 3,
        status: 'active',
        createdAt: '2026-01-10T11:00:00.000Z',
        activatedAt: '2026-01-12T15:30:00.000Z',
        depthFromDemo: 0,
      },
    ];

    // Add 24 sibling nodes under rootAncestor / parentAncestor so biggerTreeSize > demo subtree
    for (let s = 0; s < 24; s++) {
      const parent = s < 4 ? rootAncestorId : nodes[3 + (s % 4)].id;
      const gen = s < 4 ? 2 : 3;
      const day = Math.min(28, 5 + s);
      nodes.push({
        id: deterministicUuid(9100 + s),
        publicCode: nextUniqueCode(),
        parentId: parent,
        rootId: rootAncestorId,
        generation: gen,
        status: 'active',
        createdAt: `2026-02-${String(day).padStart(2, '0')}T12:00:00.000Z`,
        activatedAt: `2026-02-${String(day).padStart(2, '0')}T15:00:00.000Z`,
        depthFromDemo: -99,
      });
    }

    // Build 275 descendants under DEMO across 6 direct branches, up to depth 7,
    // distributed chronologically across Jan-Dec 2026 for Year in Kindness replay.
    const demoSubtree: PlannedNode[] = [nodes[2]];
    const directBranchCount = 6;
    const totalDescendants = 275;

    for (let i = 1; i <= totalDescendants; i++) {
      let parent: PlannedNode;
      if (i <= directBranchCount) {
        parent = demoSubtree[0];
      } else {
        // Weighted parent selection favoring shallower branches early, creating organic depth up to 7
        const candidates = demoSubtree.filter((n) => n.depthFromDemo >= 1 && n.depthFromDemo < 7);
        const pickIdx = (i * 7 + (i % 5) * 13) % candidates.length;
        parent = candidates[pickIdx];
      }

      const depthFromDemo = parent.depthFromDemo + 1;
      const month = Math.min(12, Math.max(1, Math.ceil((i / totalDescendants) * 11.5)));
      const day = 1 + ((i * 3) % 27);
      const hour = 8 + (i % 12);
      const createdAt = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:15:00.000Z`;

      const isGhost = i > 10 && i % 19 === 0;
      const isBud = !isGhost && i > 20 && i % 7 === 0;
      const activatedAt = isBud
        ? null
        : `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour + 2).padStart(2, '0')}:30:00.000Z`;

      const child: PlannedNode = {
        id: deterministicUuid(i),
        publicCode: nextUniqueCode(),
        parentId: parent.id,
        rootId: rootAncestorId,
        generation: 3 + depthFromDemo,
        status: isGhost ? 'ghost' : 'active',
        createdAt,
        activatedAt,
        depthFromDemo,
      };
      nodes.push(child);
      demoSubtree.push(child);
    }

    await db.withTransaction(async (tx) => {
      // Batch insert users
      const userChunkSize = 100;
      for (let i = 0; i < nodes.length; i += userChunkSize) {
        const chunk = nodes.slice(i, i + userChunkSize);
        const placeholders: string[] = [];
        const params: unknown[] = [];
        chunk.forEach((n, idx) => {
          const base = idx * 9;
          placeholders.push(
            `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, true, $${base + 8}::timestamptz, $${base + 9}::timestamptz)`
          );
          params.push(
            n.id,
            n.publicCode,
            n.parentId,
            n.rootId,
            n.generation,
            demoRecoveryHash,
            n.status,
            n.createdAt,
            n.activatedAt
          );
        });
        await tx.query(
          `INSERT INTO users (id, public_code, parent_id, root_id, generation, recovery_key_hash, status, is_demo, created_at, activated_at)
           VALUES ${placeholders.join(',')}
           ON CONFLICT (id) DO NOTHING`,
          params
        );
      }

      // Compute closure edges in JS so batch insert is ultra fast
      const parentById = new Map<string, string | null>();
      for (const n of nodes) {
        parentById.set(n.id, n.parentId);
      }

      const closureValues: Array<[string, string, number]> = [];
      for (const n of nodes) {
        closureValues.push([n.id, n.id, 0]);
        let curr = n.parentId;
        let d = 1;
        while (curr) {
          closureValues.push([curr, n.id, d]);
          curr = parentById.get(curr) ?? null;
          d += 1;
        }
      }

      const chunkSize = 200;
      for (let i = 0; i < closureValues.length; i += chunkSize) {
        const chunk = closureValues.slice(i, i + chunkSize);
        const placeholders: string[] = [];
        const params: unknown[] = [];
        chunk.forEach(([anc, desc, depth], idx) => {
          const base = idx * 3;
          placeholders.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
          params.push(anc, desc, depth);
        });
        await tx.query(
          `INSERT INTO tree_closure (ancestor_id, descendant_id, depth) VALUES ${placeholders.join(',')} ON CONFLICT DO NOTHING`,
          params
        );
      }

      // Batch insert redeemed seeds + redemptions for every node with a parent
      const codeById = new Map<string, string>();
      for (const n of nodes) {
        codeById.set(n.id, n.publicCode);
      }
      const seedRows: Array<{ id: string; giverId: string; seedCode: string; receiverId: string; createdAt: string }> = [];
      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        if (!n.parentId) continue;
        const giverCode = codeById.get(n.parentId)!;
        seedRows.push({
          id: deterministicUuid(20000 + i),
          giverId: n.parentId,
          seedCode: generateSeedCode(giverCode),
          receiverId: n.id,
          createdAt: n.createdAt,
        });
      }

      for (let i = 0; i < seedRows.length; i += userChunkSize) {
        const chunk = seedRows.slice(i, i + userChunkSize);
        const seedPlaceholders: string[] = [];
        const seedParams: unknown[] = [];
        const redPlaceholders: string[] = [];
        const redParams: unknown[] = [];

        chunk.forEach((s, idx) => {
          const sb = idx * 5;
          seedPlaceholders.push(
            `($${sb + 1}, $${sb + 2}, $${sb + 3}, '2027-03-01T00:00:00Z', 'redeemed', $${sb + 4}, $${sb + 5}::timestamptz, $${sb + 5}::timestamptz)`
          );
          seedParams.push(s.id, s.giverId, s.seedCode, s.receiverId, s.createdAt);

          const rb = idx * 3;
          redPlaceholders.push(`($${rb + 1}, $${rb + 2}, true, $${rb + 3}::timestamptz)`);
          redParams.push(s.id, s.receiverId, s.createdAt);
        });

        await tx.query(
          `INSERT INTO seeds (id, giver_id, seed_code, expires_at, status, redeemed_by, redeemed_at, created_at)
           VALUES ${seedPlaceholders.join(',')}
           ON CONFLICT DO NOTHING`,
          seedParams
        );
        await tx.query(
          `INSERT INTO redemptions (seed_id, receiver_id, created_new_user, created_at)
           VALUES ${redPlaceholders.join(',')}
           ON CONFLICT DO NOTHING`,
          redParams
        );
      }

      // Add 3 Full Circle events where deeper descendants returned kindness to DEMO
      const fcCandidates = demoSubtree.filter((n) => n.depthFromDemo >= 3 && n.status === 'active' && n.activatedAt !== null);
      const fcMonths = ['2026-05-18T14:00:00Z', '2026-08-22T17:30:00Z', '2026-11-14T11:15:00Z'];
      for (let f = 0; f < Math.min(3, fcCandidates.length); f++) {
        const giver = fcCandidates[(f * 17) % fcCandidates.length];
        const seedId = deterministicUuid(40000 + f);
        const seedCode = generateSeedCode(giver.publicCode);
        await tx.query(
          `INSERT INTO seeds (id, giver_id, seed_code, expires_at, status, redeemed_by, redeemed_at, created_at)
           VALUES ($1, $2, $3, '2027-03-01T00:00:00Z', 'redeemed', $4, $5::timestamptz, $5::timestamptz)
           ON CONFLICT DO NOTHING`,
          [seedId, giver.id, seedCode, demoUserId, fcMonths[f]]
        );
        await tx.query(
          `INSERT INTO redemptions (seed_id, receiver_id, created_new_user, created_at)
           VALUES ($1, $2, false, $3::timestamptz)
           ON CONFLICT DO NOTHING`,
          [seedId, demoUserId, fcMonths[f]]
        );
        await tx.query(
          `INSERT INTO full_circle_events (receiver_id, giver_id, seed_id, hops, created_at)
           VALUES ($1, $2, $3, $4, $5::timestamptz)`,
          [demoUserId, giver.id, seedId, giver.depthFromDemo, fcMonths[f]]
        );
        await tx.query(
          `INSERT INTO notifications (user_id, type, hops, created_at)
           VALUES ($1, 'full_circle', $2, $3::timestamptz)`,
          [demoUserId, giver.depthFromDemo, fcMonths[f]]
        );
      }

      // Add 2 extra open seeds for DEMO so demo UI shows active seed count cleanly
      for (let k = 0; k < 2; k++) {
        await tx.query(
          `INSERT INTO seeds (id, giver_id, seed_code, expires_at, status, created_at)
           VALUES ($1, $2, $3, '2027-03-01T00:00:00Z', 'open', '2026-12-01T10:00:00Z')
           ON CONFLICT DO NOTHING`,
          [deterministicUuid(50000 + k), demoUserId, generateSeedCode('DEMO')]
        );
      }
    });

    return demoUserId;
  })().finally(() => {
    demoSeedInFlight = null;
  });

  return demoSeedInFlight;
}
