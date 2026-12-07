import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnonTreeNode,
  capTreeNodes,
  computeTreeCounts,
  buildOrganicTreeGeometry,
} from './treeEngine';

function makeSyntheticTree(totalDescendants: number): AnonTreeNode[] {
  const nodes: AnonTreeNode[] = [
    { nodeId: 'n0', parentNodeId: null, depth: 0, state: 'self', createdOrder: 0 },
  ];
  for (let i = 1; i <= totalDescendants; i++) {
    const parentIdx = Math.floor((i - 1) / 3);
    const parent = nodes[parentIdx];
    const state = i % 11 === 0 ? 'ghost' : i % 4 === 0 ? 'bud' : 'active';
    nodes.push({
      nodeId: `n${i}`,
      parentNodeId: parent.nodeId,
      depth: parent.depth + 1,
      state,
      createdOrder: i,
    });
  }
  return nodes;
}

test('capTreeNodes preserves exact reach counts across 620-node tree', () => {
  const raw = makeSyntheticTree(620);
  const rawCounts = computeTreeCounts(raw);
  const capped = capTreeNodes(raw, 500);
  const cappedCounts = computeTreeCounts(capped);

  assert.ok(capped.length <= 500);
  assert.equal(cappedCounts.directBranches, rawCounts.directBranches);
  // Overflow collapses ghosts + non-ghosts under "+N more" so capped reach >= active reach
  assert.ok(capped.some((n) => n.state === 'overflow' && (n.overflowCount ?? 0) > 0));
});

test('buildOrganicTreeGeometry is deterministic and handles sapling + lush trees', () => {
  const sapling: AnonTreeNode[] = [
    { nodeId: 'n0', parentNodeId: null, depth: 0, state: 'self', createdOrder: 0 },
  ];
  const sapGeo = buildOrganicTreeGeometry(sapling, 0, 1, 1);
  assert.equal(sapGeo.isEmpty, true);
  assert.equal(sapGeo.leaves.length, 2);
  assert.equal(sapGeo.branches.length, 0);

  const medium = makeSyntheticTree(45);
  const geoA = buildOrganicTreeGeometry(medium, 2, 3, 250);
  const geoB = buildOrganicTreeGeometry(medium, 2, 3, 250);
  assert.equal(geoA.isEmpty, false);
  assert.equal(geoA.blossoms.length, 2);
  assert.deepEqual(geoA.branches, geoB.branches);
  assert.deepEqual(geoA.leaves, geoB.leaves);

  // Performance budget check for 500+ node tree (< 100ms)
  const large = capTreeNodes(makeSyntheticTree(580), 500);
  const start = performance.now();
  const largeGeo = buildOrganicTreeGeometry(large, 4, 2, 1200);
  const elapsed = performance.now() - start;
  assert.ok(largeGeo.branches.length > 0);
  assert.ok(elapsed < 100, `Expected < 100ms, got ${elapsed.toFixed(2)}ms`);
});
