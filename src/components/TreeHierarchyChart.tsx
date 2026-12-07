import React, { useMemo, useState } from 'react';
import { hierarchy, tree } from 'd3-hierarchy';
import { ChevronDown, ChevronRight, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { AnonTreeNode, computeTreeCounts, TreeStatsSnapshot } from '../shared/treeEngine';

interface Props {
  nodes: AnonTreeNode[];
  stats: TreeStatsSnapshot;
  isCapped: boolean;
  totalUncappedCount: number;
}

interface HierarchyDatum {
  node: AnonTreeNode;
  children: HierarchyDatum[];
}

export const TreeHierarchyChart: React.FC<Props> = ({
  nodes,
  stats,
  isCapped,
  totalUncappedCount,
}) => {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [zoom, setZoom] = useState<number>(1);
  const [focusedId, setFocusedId] = useState<string>('n0');

  const counts = useMemo(() => computeTreeCounts(nodes), [nodes]);
  const displayReach = stats.totalReach || counts.totalReach;
  const displayBranches = stats.directBranches || counts.directBranches;
  const displayDepth = stats.deepestChain || counts.deepestChain;

  const { layoutNodes, layoutLinks, svgWidth, svgHeight, flatRows } = useMemo(() => {
    const byParent = new Map<string | null, AnonTreeNode[]>();
    for (const n of nodes) {
      const list = byParent.get(n.parentNodeId) ?? [];
      list.push(n);
      byParent.set(n.parentNodeId, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.createdOrder - b.createdOrder);
    }

    const rootNode = nodes.find((n) => n.parentNodeId === null || n.depth === 0) ?? nodes[0];
    if (!rootNode) {
      return { layoutNodes: [], layoutLinks: [], svgWidth: 720, svgHeight: 220, flatRows: [] };
    }

    const buildDatum = (n: AnonTreeNode): HierarchyDatum => {
      const children = collapsedIds.has(n.nodeId)
        ? []
        : (byParent.get(n.nodeId) ?? []).map(buildDatum);
      return { node: n, children };
    };

    const root = hierarchy<HierarchyDatum>(buildDatum(rootNode), (d) => d.children);
    const leafCount = Math.max(1, root.leaves().length);
    const maxDepth = Math.max(1, root.height);

    const width = Math.max(700, leafCount * 28 + 120);
    const height = Math.max(260, (maxDepth + 1) * 76 + 80);

    const treeLayout = tree<HierarchyDatum>().size([width - 80, height - 90]);
    const laidOut = treeLayout(root);

    const lNodes = laidOut.descendants().map((d) => ({
      id: d.data.node.nodeId,
      depth: d.data.node.depth,
      state: d.data.node.state,
      overflowCount: d.data.node.overflowCount,
      hasChildren: (byParent.get(d.data.node.nodeId)?.length ?? 0) > 0,
      isCollapsed: collapsedIds.has(d.data.node.nodeId),
      x: d.x + 40,
      y: d.y + 45,
    }));

    const lLinks = laidOut.links().map((link, idx) => ({
      id: `link-${idx}`,
      x1: link.source.x + 40,
      y1: link.source.y + 45,
      x2: link.target.x + 40,
      y2: link.target.y + 45,
      isGhost: link.target.data.node.state === 'ghost',
    }));

    // Build flat accessible outline for keyboard screen-reader traversal (capped to first 80 rows for DOM speed)
    const rows: Array<{
      id: string;
      depth: number;
      state: AnonTreeNode['state'];
      childCount: number;
      overflowCount?: number;
    }> = [];
    const walk = (n: AnonTreeNode) => {
      if (rows.length >= 80) return;
      const children = byParent.get(n.nodeId) ?? [];
      rows.push({
        id: n.nodeId,
        depth: n.depth,
        state: n.state,
        childCount: children.length,
        overflowCount: n.overflowCount,
      });
      if (!collapsedIds.has(n.nodeId)) {
        for (const c of children) walk(c);
      }
    };
    walk(rootNode);

    return { layoutNodes: lNodes, layoutLinks: lLinks, svgWidth: width, svgHeight: height, flatRows: rows };
  }, [nodes, collapsedIds]);

  const toggleCollapse = (nodeId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  return (
    <section
      aria-labelledby="tree-chart-heading"
      className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-5 sm:p-7 dark:border-[#26362D] dark:bg-[#18231D]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            id="tree-chart-heading"
            className="font-display text-lg font-semibold text-[#1A261E] dark:text-[#EFF3EE]"
          >
            Detailed Tree Structure
          </h2>
          <p className="mt-0.5 text-sm text-[#526358] dark:text-[#A2B3A7] tabular-nums" data-testid="chart-matching-counts">
            Reach: {displayReach} · Branches: {displayBranches} · Depth: {displayDepth} · Full Circles: {stats.fullCircles}
            {isCapped ? ` · Showing ${nodes.length} of ${totalUncappedCount} nodes` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
            aria-label="Zoom out chart"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] text-[#1A261E] hover:bg-[#E8ECE6] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE] dark:hover:bg-[#223128]"
          >
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
            aria-label="Zoom in chart"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] text-[#1A261E] hover:bg-[#E8ECE6] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE] dark:hover:bg-[#223128]"
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setCollapsedIds(new Set());
            }}
            aria-label="Reset chart zoom and collapsed branches"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] px-3 text-xs font-medium text-[#1A261E] hover:bg-[#E8ECE6] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE] dark:hover:bg-[#223128]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {/* Scrollable d3-hierarchy SVG chart */}
      <div className="mt-4 overflow-x-auto rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-3 dark:border-[#26362D] dark:bg-[#0F1713]">
        <svg
          width={Math.round(svgWidth * zoom)}
          height={Math.round(svgHeight * zoom)}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="group"
          aria-label="Interactive anonymized tree hierarchy chart"
          className="mx-auto block"
          data-testid="d3-tree-chart"
        >
          <g>
            {layoutLinks.map((link) => {
              const midY = (link.y1 + link.y2) / 2;
              return (
                <path
                  key={link.id}
                  d={`M ${link.x1} ${link.y1} C ${link.x1} ${midY}, ${link.x2} ${midY}, ${link.x2} ${link.y2}`}
                  fill="none"
                  strokeWidth={link.isGhost ? 1.2 : 1.7}
                  strokeDasharray={link.isGhost ? '4 4' : undefined}
                  className={
                    link.isGhost
                      ? 'stroke-[#9BA69F] opacity-55 dark:stroke-[#637067]'
                      : 'stroke-[#8FA696] dark:stroke-[#3D5949]'
                  }
                />
              );
            })}
          </g>

          <g>
            {layoutNodes.map((node) => {
              const isSelf = node.state === 'self';
              const isGhost = node.state === 'ghost';
              const isBud = node.state === 'bud';
              const isOverflow = node.state === 'overflow';
              const isFocused = focusedId === node.id;

              const fillClass = isSelf
                ? 'fill-[#1F6B4B] dark:fill-[#34A877]'
                : isGhost
                  ? 'fill-[#9BA69F] opacity-50 dark:fill-[#637067]'
                  : isBud
                    ? 'fill-[#8FC7A2] dark:fill-[#7BB895]'
                    : isOverflow
                      ? 'fill-[#C88A1E] dark:fill-[#E6AD3E]'
                      : 'fill-[#2E8B57] dark:fill-[#4CC38A]';

              const label = isSelf
                ? 'You'
                : isOverflow
                  ? `+${node.overflowCount ?? 1} more`
                  : isGhost
                    ? `Gen +${node.depth} (former)`
                    : isBud
                      ? `Gen +${node.depth} (bud)`
                      : `Gen +${node.depth} (active)`;

              return (
                <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                  <circle
                    r={isSelf ? 10 : isOverflow ? 9 : 6.5}
                    tabIndex={0}
                    role="button"
                    aria-label={`${label}${node.hasChildren ? (node.isCollapsed ? ', collapsed, press Enter to expand' : ', press Enter to collapse') : ''}`}
                    onFocus={() => setFocusedId(node.id)}
                    onClick={() => node.hasChildren && toggleCollapse(node.id)}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && node.hasChildren) {
                        e.preventDefault();
                        toggleCollapse(node.id);
                      }
                    }}
                    className={`${fillClass} cursor-pointer outline-none ${
                      isFocused ? 'stroke-[#1A261E] stroke-2 dark:stroke-[#EFF3EE]' : ''
                    }`}
                  />
                  {(isSelf || isOverflow || node.depth <= 1 || node.isCollapsed) && (
                    <text
                      y={isSelf ? -15 : 19}
                      textAnchor="middle"
                      className="pointer-events-none fill-[#1A261E] text-[11px] font-medium dark:fill-[#EFF3EE]"
                    >
                      {isSelf
                        ? 'You'
                        : isOverflow
                          ? `+${node.overflowCount ?? 1} more`
                          : node.isCollapsed
                            ? 'Collapsed'
                            : `Branch`}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Keyboard-accessible branch outline */}
      <details className="mt-4 rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] px-4 py-3 dark:border-[#26362D] dark:bg-[#0F1713]">
        <summary className="cursor-pointer text-sm font-medium text-[#1A261E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F6B4B] dark:text-[#EFF3EE]">
          Keyboard-friendly outline view ({flatRows.length} visible entries)
        </summary>
        <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto text-xs text-[#526358] dark:text-[#A2B3A7]">
          {flatRows.map((row) => (
            <li
              key={row.id}
              style={{ paddingInlineStart: `${Math.min(row.depth, 6) * 14}px` }}
              className="flex items-center justify-between py-1"
            >
              <span>
                {row.depth === 0
                  ? 'You (Root of your view)'
                  : row.state === 'overflow'
                    ? `+${row.overflowCount ?? 1} more descendants`
                    : `Generation +${row.depth} · ${
                        row.state === 'ghost'
                          ? 'Ghost node'
                          : row.state === 'bud'
                            ? 'Sprouting bud (new user)'
                            : 'Active kindness node'
                      }`}
              </span>
              {row.childCount > 0 && (
                <button
                  type="button"
                  onClick={() => toggleCollapse(row.id)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#1F6B4B] hover:bg-[#E9EFEA] dark:text-[#34A877] dark:hover:bg-[#1E2D24]"
                >
                  {collapsedIds.has(row.id) ? (
                    <>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      Expand
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      Collapse ({row.childCount})
                    </>
                  )}
                </button>
              )}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
};
