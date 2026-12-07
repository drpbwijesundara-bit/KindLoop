export type NodeVisualState = 'self' | 'active' | 'bud' | 'ghost' | 'overflow';

export interface AnonTreeNode {
  nodeId: string;
  parentNodeId: string | null;
  depth: number;
  state: NodeVisualState;
  createdOrder: number;
  overflowCount?: number;
}

export interface TreeCounts {
  totalReach: number;
  directBranches: number;
  deepestChain: number;
  activeCount: number;
  budCount: number;
  ghostCount: number;
}

export interface TreeStatsSnapshot {
  totalReach: number;
  directBranches: number;
  deepestChain: number;
  fullCircles: number;
  kindActsLogged: number;
  kindnessesDelivered: number;
  kindnessesReceived: number;
  generation: number;
  biggerTreeSize: number;
}

export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashTreeSignature(nodes: AnonTreeNode[], fullCircles: number, generation: number): number {
  let h = 2166136261 ^ fullCircles ^ (generation << 6);
  for (let i = 0; i < Math.min(nodes.length, 64); i++) {
    const n = nodes[i];
    h = Math.imul(h ^ (n.depth + 1) ^ (n.createdOrder + 3), 16777619);
    h ^= n.state.charCodeAt(0);
  }
  return h >>> 0;
}

/**
 * Caps a tree to at most `maxNodes` nodes using breadth-first traversal so
 * upper branches stay visible, collapsing overflow descendants into "+N more"
 * summary nodes per parent while keeping total reach exact.
 */
export function capTreeNodes(rawNodes: AnonTreeNode[], maxNodes = 500): AnonTreeNode[] {
  if (rawNodes.length <= maxNodes) {
    return rawNodes;
  }

  const byParent = new Map<string | null, AnonTreeNode[]>();
  for (const n of rawNodes) {
    const arr = byParent.get(n.parentNodeId) ?? [];
    arr.push(n);
    byParent.set(n.parentNodeId, arr);
  }
  for (const arr of byParent.values()) {
    arr.sort((a, b) => a.createdOrder - b.createdOrder);
  }

  const root = rawNodes.find((n) => n.parentNodeId === null || n.depth === 0);
  if (!root) return rawNodes.slice(0, maxNodes);

  // Count total descendants under any node
  const subtreeCountCache = new Map<string, number>();
  const getSubtreeSize = (nodeId: string): number => {
    const cached = subtreeCountCache.get(nodeId);
    if (cached !== undefined) return cached;
    const children = byParent.get(nodeId) ?? [];
    let total = 1;
    for (const c of children) {
      total += getSubtreeSize(c.nodeId);
    }
    subtreeCountCache.set(nodeId, total);
    return total;
  };

  const kept: AnonTreeNode[] = [root];
  const keptIds = new Set<string>([root.nodeId]);
  const queue: AnonTreeNode[] = [root];
  const overflowByParent = new Map<string, { count: number; depth: number; maxOrder: number }>();

  const addOverflow = (parentId: string, count: number, depth: number, maxOrder: number) => {
    const existing = overflowByParent.get(parentId);
    if (existing) {
      existing.count += count;
      existing.maxOrder = Math.max(existing.maxOrder, maxOrder);
      return;
    }
    if (kept.length + overflowByParent.size < maxNodes) {
      overflowByParent.set(parentId, { count, depth, maxOrder });
      return;
    }
    // Roll into root overflow if slot budget is full
    const rootOverflow = overflowByParent.get(root.nodeId);
    if (rootOverflow) {
      rootOverflow.count += count;
      rootOverflow.maxOrder = Math.max(rootOverflow.maxOrder, maxOrder);
    } else {
      // Evict one leaf from kept if strictly needed to fit root overflow
      if (kept.length + overflowByParent.size >= maxNodes && kept.length > 1) {
        const evicted = kept.pop()!;
        keptIds.delete(evicted.nodeId);
        overflowByParent.set(root.nodeId, { count: count + 1, depth: 1, maxOrder });
      } else {
        overflowByParent.set(root.nodeId, { count, depth: 1, maxOrder });
      }
    }
  };

  while (queue.length > 0 && kept.length + overflowByParent.size < maxNodes - 1) {
    const current = queue.shift()!;
    const children = byParent.get(current.nodeId) ?? [];
    for (const child of children) {
      const potentialSlots = kept.length + overflowByParent.size + 1;
      if (potentialSlots < maxNodes) {
        kept.push(child);
        keptIds.add(child.nodeId);
        queue.push(child);
      } else {
        addOverflow(current.nodeId, getSubtreeSize(child.nodeId), child.depth, child.createdOrder);
      }
    }
  }

  for (const unexpanded of queue) {
    const children = byParent.get(unexpanded.nodeId) ?? [];
    let totalHidden = 0;
    let maxOrder = unexpanded.createdOrder;
    for (const c of children) {
      if (!keptIds.has(c.nodeId)) {
        totalHidden += getSubtreeSize(c.nodeId);
        maxOrder = Math.max(maxOrder, c.createdOrder);
      }
    }
    if (totalHidden > 0) {
      addOverflow(unexpanded.nodeId, totalHidden, unexpanded.depth + 1, maxOrder);
    }
  }

  let idx = 0;
  for (const [parentId, info] of overflowByParent.entries()) {
    kept.push({
      nodeId: `overflow-${idx++}`,
      parentNodeId: parentId,
      depth: info.depth,
      state: 'overflow',
      createdOrder: info.maxOrder + 1,
      overflowCount: info.count,
    });
  }

  return kept;
}

/**
 * Computes consistent counts from the anonymized tree representation so the
 * illustrated tree and the chart always report identical figures.
 */
export function computeTreeCounts(nodes: AnonTreeNode[]): TreeCounts {
  let totalReach = 0;
  let directBranches = 0;
  let deepestChain = 0;
  let activeCount = 0;
  let budCount = 0;
  let ghostCount = 0;

  for (const node of nodes) {
    if (node.depth === 0) continue;
    const weight = node.state === 'overflow' ? (node.overflowCount ?? 1) : 1;
    if (node.state !== 'ghost') {
      totalReach += weight;
    }
    if (node.depth === 1 && node.state !== 'overflow') {
      directBranches += 1;
    }
    if (node.depth > deepestChain) {
      deepestChain = node.depth;
    }
    if (node.state === 'active') activeCount += 1;
    else if (node.state === 'bud') budCount += 1;
    else if (node.state === 'ghost') ghostCount += 1;
  }

  return {
    totalReach,
    directBranches,
    deepestChain,
    activeCount,
    budCount,
    ghostCount,
  };
}

export interface OrganicBranch {
  id: string;
  parentId: string | null;
  depth: number;
  pathD: string;
  strokeWidth: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  angleRad: number;
  state: NodeVisualState;
  subtreeReach: number;
  overflowCount?: number;
}

export interface OrganicLeaf {
  id: string;
  x: number;
  y: number;
  angleDeg: number;
  scale: number;
  state: 'active' | 'bud' | 'overflow';
  depth: number;
}

export interface OrganicBlossom {
  id: string;
  x: number;
  y: number;
  scale: number;
  angleDeg: number;
}

export interface OrganicRoot {
  id: string;
  pathD: string;
  strokeWidth: number;
}

export interface OrganicTreeGeometry {
  viewBoxWidth: number;
  viewBoxHeight: number;
  groundY: number;
  isEmpty: boolean;
  trunkPathD: string;
  trunkTopX: number;
  trunkTopY: number;
  branches: OrganicBranch[];
  leaves: OrganicLeaf[];
  blossoms: OrganicBlossom[];
  roots: OrganicRoot[];
  mainBranchSummaries: Array<{
    branchId: string;
    x: number;
    y: number;
    reach: number;
  }>;
}

export function buildOrganicTreeGeometry(
  nodes: AnonTreeNode[],
  fullCircles: number,
  userGeneration: number,
  biggerTreeSize: number
): OrganicTreeGeometry {
  const width = 800;
  const height = 560;
  const groundY = 486;
  const trunkBaseX = 400;
  const trunkBaseY = groundY;

  const descendants = nodes.filter((n) => n.depth > 0);
  const isEmpty = descendants.length === 0;
  const rng = mulberry32(hashTreeSignature(nodes, fullCircles, userGeneration));

  // Scale trunk height and spread organically based on tree size
  const totalCount = descendants.length;
  const scaleFactor = totalCount === 0 ? 0.52 : Math.min(1, 0.56 + Math.log10(totalCount + 1) * 0.22);
  const trunkHeight = isEmpty ? 120 : 128 + scaleFactor * 40;
  const trunkTopX = trunkBaseX + (rng() - 0.5) * 8;
  const trunkTopY = trunkBaseY - trunkHeight;

  const trunkCtrlX = trunkBaseX + (rng() - 0.5) * 14;
  const trunkCtrlY = (trunkBaseY + trunkTopY) / 2;
  const trunkPathD = `M ${trunkBaseX} ${trunkBaseY} Q ${trunkCtrlX.toFixed(1)} ${trunkCtrlY.toFixed(1)} ${trunkTopX.toFixed(1)} ${trunkTopY.toFixed(1)}`;

  // Build roots proportional to generation & bigger tree size
  const roots: OrganicRoot[] = [];
  const rootCount = Math.min(8, Math.max(3, 2 + userGeneration));
  for (let i = 0; i < rootCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tier = Math.floor(i / 2);
    const spread = (34 + tier * 26 + Math.min(40, Math.log10(biggerTreeSize + 1) * 14)) * side;
    const drop = 16 + tier * 9 + rng() * 10;
    const startX = trunkBaseX + side * (4 + tier * 2);
    const endX = trunkBaseX + spread;
    const endY = groundY + drop;
    const cx = trunkBaseX + spread * 0.45;
    const cy = groundY + drop * 0.25;
    roots.push({
      id: `root-${i}`,
      pathD: `M ${startX.toFixed(1)} ${groundY} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`,
      strokeWidth: Math.max(1.4, 4.5 - tier * 0.9),
    });
  }

  const branches: OrganicBranch[] = [];
  const leaves: OrganicLeaf[] = [];
  const mainBranchSummaries: Array<{ branchId: string; x: number; y: number; reach: number }> = [];

  if (!isEmpty) {
    // Build adjacency map
    const childrenMap = new Map<string, AnonTreeNode[]>();
    for (const n of nodes) {
      if (n.parentNodeId) {
        const list = childrenMap.get(n.parentNodeId) ?? [];
        list.push(n);
        childrenMap.set(n.parentNodeId, list);
      }
    }
    for (const list of childrenMap.values()) {
      list.sort((a, b) => a.createdOrder - b.createdOrder);
    }

    const subtreeReachMap = new Map<string, number>();
    const calcSubtreeReach = (node: AnonTreeNode): number => {
      const cached = subtreeReachMap.get(node.nodeId);
      if (cached !== undefined) return cached;
      const children = childrenMap.get(node.nodeId) ?? [];
      let total = node.depth > 0 && node.state !== 'ghost' ? (node.overflowCount ?? 1) : 0;
      for (const c of children) {
        total += calcSubtreeReach(c);
      }
      subtreeReachMap.set(node.nodeId, total);
      return total;
    };

    const rootNode = nodes.find((n) => n.depth === 0 || n.parentNodeId === null) ?? nodes[0];
    if (rootNode) {
      calcSubtreeReach(rootNode);
    }

    const occupied: Array<{ x: number; y: number }> = [];
    const maxRenderBranches = 260;

    interface QueueItem {
      parentNode: AnonTreeNode;
      originX: number;
      originY: number;
      parentAngle: number;
      depth: number;
    }

    const bfsQueue: QueueItem[] = [];
    if (rootNode) {
      bfsQueue.push({
        parentNode: rootNode,
        originX: trunkTopX,
        originY: trunkTopY,
        parentAngle: -Math.PI / 2,
        depth: 1,
      });
    }

    while (bfsQueue.length > 0 && branches.length < maxRenderBranches) {
      const { parentNode, originX, originY, parentAngle, depth } = bfsQueue.shift()!;
      const children = childrenMap.get(parentNode.nodeId) ?? [];
      if (children.length === 0) continue;

      const count = children.length;
      const maxSpread =
        depth === 1
          ? Math.min(2.25, 0.85 + count * 0.25)
          : Math.min(1.55, 0.55 + count * 0.22);

      for (let i = 0; i < count; i++) {
        if (branches.length >= maxRenderBranches) break;
        const child = children[i];
        const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
        const baseOffset = t * (maxSpread / 2);
        const jitter = (rng() - 0.5) * 0.18;

        let angle =
          depth === 1
            ? -Math.PI / 2 + t * (maxSpread / 2) + (rng() - 0.5) * 0.1
            : parentAngle + baseOffset + jitter;

        angle = Math.max(-Math.PI + 0.28, Math.min(-0.28, angle));

        const baseLen = depth === 1 ? 98 : Math.max(24, 76 * Math.pow(0.76, depth - 1));
        const len = baseLen * (0.85 + rng() * 0.3) * (0.85 + scaleFactor * 0.2);

        let endX = originX + Math.cos(angle) * len;
        let endY = originY + Math.sin(angle) * len;

        for (const pt of occupied) {
          const dx = endX - pt.x;
          const dy = endY - pt.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.1 && dist < 26) {
            endX += (dx / dist) * (26 - dist) * 0.42;
            endY += (dy / dist) * (26 - dist) * 0.42;
          }
        }

        endX = Math.max(46, Math.min(width - 46, endX));
        endY = Math.max(40, Math.min(groundY - 28, endY));

        occupied.push({ x: endX, y: endY });

        const midX = (originX + endX) / 2;
        const midY = (originY + endY) / 2;
        const perpX = -(endY - originY) * 0.13 * (i % 2 === 0 ? 1 : -1);
        const perpY = (endX - originX) * 0.13 * (i % 2 === 0 ? 1 : -1);
        const ctrlX = midX + perpX;
        const ctrlY = midY + perpY;

        const strokeWidth = Math.max(1.5, 11.5 * Math.pow(0.66, depth - 1));
        const reach = subtreeReachMap.get(child.nodeId) ?? 1;

        branches.push({
          id: child.nodeId,
          parentId: parentNode.nodeId,
          depth,
          pathD: `M ${originX.toFixed(1)} ${originY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`,
          strokeWidth,
          startX: originX,
          startY: originY,
          endX,
          endY,
          angleRad: angle,
          state: child.state,
          subtreeReach: reach,
          overflowCount: child.overflowCount,
        });

        if (depth === 1) {
          mainBranchSummaries.push({
            branchId: child.nodeId,
            x: (originX + endX) / 2,
            y: (originY + endY) / 2,
            reach,
          });
        }

        const grandChildren = childrenMap.get(child.nodeId) ?? [];
        const hasSpaceForChildren = grandChildren.length > 0 && depth < 9;

        // Place leaf/bud at tips, or along outer branches (depth >= 2) for rich canopy density
        if (child.state !== 'ghost' && (!hasSpaceForChildren || depth >= 2)) {
          const leafState: 'active' | 'bud' | 'overflow' =
            child.state === 'overflow' ? 'overflow' : child.state === 'bud' ? 'bud' : 'active';
          leaves.push({
            id: `leaf-${child.nodeId}`,
            x: endX,
            y: endY,
            angleDeg: (angle * 180) / Math.PI + 90,
            scale: Math.max(0.68, 1.15 - depth * 0.08),
            state: leafState,
            depth,
          });
        }

        if (hasSpaceForChildren) {
          bfsQueue.push({
            parentNode: child,
            originX: endX,
            originY: endY,
            parentAngle: angle,
            depth: depth + 1,
          });
        }
      }
    }
  } else {
    // Empty state sapling: two gentle starter leaves
    leaves.push(
      {
        id: 'sapling-left',
        x: trunkTopX - 16,
        y: trunkTopY - 6,
        angleDeg: -38,
        scale: 0.95,
        state: 'bud',
        depth: 1,
      },
      {
        id: 'sapling-right',
        x: trunkTopX + 18,
        y: trunkTopY - 14,
        angleDeg: 32,
        scale: 1.05,
        state: 'active',
        depth: 1,
      }
    );
  }

  // Golden blossoms/fruits near the trunk fork for Full Circles
  const blossoms: OrganicBlossom[] = [];
  const blossomTotal = Math.min(12, Math.max(0, fullCircles));
  for (let i = 0; i < blossomTotal; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tier = Math.floor(i / 2);
    const offsetX = side * (16 + (tier % 3) * 14 + rng() * 6);
    const offsetY = trunkTopY + 14 + tier * 16 + (rng() - 0.5) * 6;
    blossoms.push({
      id: `blossom-${i}`,
      x: trunkBaseX + offsetX,
      y: Math.min(groundY - 34, offsetY),
      scale: 0.88 + rng() * 0.25,
      angleDeg: side * (18 + tier * 12),
    });
  }

  return {
    viewBoxWidth: width,
    viewBoxHeight: height,
    groundY,
    isEmpty,
    trunkPathD,
    trunkTopX,
    trunkTopY,
    branches,
    leaves,
    blossoms,
    roots,
    mainBranchSummaries,
  };
}
