import React, { useMemo, useState } from 'react';
import {
  AnonTreeNode,
  buildOrganicTreeGeometry,
  computeTreeCounts,
  TreeStatsSnapshot,
} from '../shared/treeEngine';

interface Props {
  nodes: AnonTreeNode[];
  stats: TreeStatsSnapshot;
  isDemo?: boolean;
  reducedMotion?: boolean;
  emptyLine: string;
  sampleLabel: string;
}

export const OrganicTreeIllustration: React.FC<Props> = ({
  nodes,
  stats,
  isDemo = false,
  reducedMotion = false,
  emptyLine,
  sampleLabel,
}) => {
  const [selectedBranch, setSelectedBranch] = useState<{
    branchId: string;
    x: number;
    y: number;
    reach: number;
  } | null>(null);

  const geometry = useMemo(
    () =>
      buildOrganicTreeGeometry(
        nodes,
        stats.fullCircles,
        stats.generation,
        stats.biggerTreeSize
      ),
    [nodes, stats.fullCircles, stats.generation, stats.biggerTreeSize]
  );

  const treeCounts = useMemo(() => computeTreeCounts(nodes), [nodes]);
  const displayReach = stats.totalReach || treeCounts.totalReach;
  const displayBranches = stats.directBranches || treeCounts.directBranches;
  const displayDepth = stats.deepestChain || treeCounts.deepestChain;

  const accessibleSummary = geometry.isEmpty
    ? `Your kindness tree is a sapling with 0 branches yet. ${emptyLine}`
    : `Your tree has ${displayBranches} direct ${
        displayBranches === 1 ? 'branch' : 'branches'
      }, reaches ${displayReach} ${
        displayReach === 1 ? 'person' : 'people'
      }, is ${displayDepth} ${
        displayDepth === 1 ? 'generation' : 'generations'
      } deep, and has ${stats.fullCircles} Full ${
        stats.fullCircles === 1 ? 'Circle' : 'Circles'
      }.`;

  const branchHotspots = geometry.mainBranchSummaries;

  return (
    <section
      aria-labelledby="organic-tree-heading"
      className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-5 sm:p-7 dark:border-[#26362D] dark:bg-[#18231D]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2
            id="organic-tree-heading"
            className="font-display text-xl font-semibold tracking-tight text-[#1A261E] dark:text-[#EFF3EE]"
          >
            Your Kindness Tree
          </h2>
          <p className="mt-0.5 text-sm text-[#526358] dark:text-[#A2B3A7]">
            Generation {stats.generation} · Part of a {stats.biggerTreeSize.toLocaleString()}-person tree
            {isDemo ? ` · ${sampleLabel}` : ''}
          </p>
        </div>

        {/* Unboxed legend with clean typographic separators */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#526358] dark:text-[#A2B3A7]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#2E8B57] dark:bg-[#4CC38A]" aria-hidden="true" />
            Active branch
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#8FC7A2] dark:bg-[#7BB895]" aria-hidden="true" />
            New bud
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#9AA59E] opacity-60" aria-hidden="true" />
            Ghost twig
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#C88A1E] dark:bg-[#E6AD3E]" aria-hidden="true" />
            Full Circle
          </span>
        </div>
      </div>

      {/* Accessible summary figure */}
      <figure
        role="img"
        aria-label={accessibleSummary}
        className="relative mt-4 overflow-hidden rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] dark:border-[#26362D] dark:bg-[#0F1713]"
      >
        <p className="sr-only" data-testid="tree-accessible-summary">
          {accessibleSummary}
        </p>

        <svg
          aria-hidden="true"
          viewBox={`0 0 ${geometry.viewBoxWidth} ${geometry.viewBoxHeight}`}
          className="block h-auto w-full max-h-[460px] select-none"
          data-testid="organic-tree-svg"
        >
          <defs>
            <radialGradient id="groveCanopyGlow" cx="50%" cy="42%" r="48%">
              <stop offset="0%" stopColor="#34A877" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#34A877" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="groveGroundFade" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#1F6B4B" stopOpacity="0.09" />
              <stop offset="100%" stopColor="#1F6B4B" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle ambient atmosphere behind canopy */}
          <rect
            x="0"
            y="0"
            width={geometry.viewBoxWidth}
            height={geometry.groundY}
            fill="url(#groveCanopyGlow)"
          />
          <rect
            x="0"
            y={geometry.groundY}
            width={geometry.viewBoxWidth}
            height={geometry.viewBoxHeight - geometry.groundY}
            fill="url(#groveGroundFade)"
          />

          {/* Subterranean roots representing generation & bigger tree */}
          <g className="stroke-[#7D6E5D] opacity-45 dark:stroke-[#8E8272]">
            {geometry.roots.map((root) => (
              <path
                key={root.id}
                d={root.pathD}
                fill="none"
                strokeWidth={root.strokeWidth}
                strokeLinecap="round"
              />
            ))}
          </g>

          {/* Ground horizon */}
          <path
            d={`M 70 ${geometry.groundY} Q 400 ${geometry.groundY - 8} 730 ${geometry.groundY}`}
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
            className="stroke-[#C7D2C8] dark:stroke-[#2D4035]"
          />

          {/* Trunk */}
          <path
            d={geometry.trunkPathD}
            fill="none"
            strokeWidth={geometry.isEmpty ? 7 : 15}
            strokeLinecap="round"
            className={`stroke-[#5C4938] dark:stroke-[#A89179] ${
              reducedMotion ? '' : 'grove-branch-anim'
            }`}
          />

          {/* Branches */}
          <g>
            {geometry.branches.map((branch, idx) => {
              const isGhost = branch.state === 'ghost';
              const delayMs = reducedMotion ? 0 : Math.min(900, branch.depth * 95 + (idx % 6) * 20);
              return (
                <path
                  key={branch.id}
                  d={branch.pathD}
                  fill="none"
                  strokeWidth={branch.strokeWidth}
                  strokeLinecap="round"
                  style={reducedMotion ? undefined : { animationDelay: `${delayMs}ms` }}
                  className={`${
                    isGhost
                      ? 'stroke-[#9BA69F] opacity-45 dark:stroke-[#637067]'
                      : 'stroke-[#5C4938] dark:stroke-[#A89179]'
                  } ${reducedMotion ? '' : 'grove-branch-anim'}`}
                />
              );
            })}
          </g>

          {/* Leaves & buds */}
          <g>
            {geometry.leaves.map((leaf, idx) => {
              const delayMs = reducedMotion ? 0 : Math.min(480, 120 + leaf.depth * 55 + (idx % 6) * 12);
              const transform = `translate(${leaf.x.toFixed(1)}, ${leaf.y.toFixed(1)}) rotate(${leaf.angleDeg.toFixed(1)}) scale(${leaf.scale.toFixed(2)})`;
              if (leaf.state === 'bud') {
                return (
                  <g key={leaf.id} transform={transform}>
                    <g
                      style={reducedMotion ? undefined : { animationDelay: `${delayMs}ms` }}
                      className={reducedMotion ? '' : 'grove-leaf-anim'}
                    >
                      <path
                        d="M 0 0 C -4.5 -4.5 -4.5 -11 0 -14 C 4.5 -11 4.5 -4.5 0 0 Z"
                        className="fill-[#8FC7A2] dark:fill-[#7BB895]"
                      />
                    </g>
                  </g>
                );
              }

              if (leaf.state === 'overflow') {
                return (
                  <g key={leaf.id} transform={transform}>
                    <g
                      style={reducedMotion ? undefined : { animationDelay: `${delayMs}ms` }}
                      className={reducedMotion ? '' : 'grove-leaf-anim'}
                    >
                      <circle cx="0" cy="-8" r="10.5" className="fill-[#1F6B4B] opacity-90 dark:fill-[#34A877]" />
                      <circle cx="-7" cy="-4" r="7.5" className="fill-[#2E8B57] opacity-85 dark:fill-[#4CC38A]" />
                      <circle cx="7" cy="-4" r="7.5" className="fill-[#2E8B57] opacity-85 dark:fill-[#4CC38A]" />
                    </g>
                  </g>
                );
              }

              return (
                <g key={leaf.id} transform={transform}>
                  <g
                    style={reducedMotion ? undefined : { animationDelay: `${delayMs}ms` }}
                    className={reducedMotion ? '' : 'grove-leaf-anim'}
                  >
                    <path
                      d="M 0 0 C -6.5 -5.5 -7.5 -15 0 -20 C 7.5 -15 6.5 -5.5 0 0 Z"
                      className="fill-[#2E8B57] opacity-90 dark:fill-[#4CC38A]"
                    />
                    <path
                      d="M 0 -2 C -4.5 -6 -10.5 -7 -12.5 -11.5 C -7 -11.5 -2 -8 0 -2 Z"
                      className="fill-[#1F6B4B] opacity-80 dark:fill-[#34A877]"
                    />
                  </g>
                </g>
              );
            })}
          </g>

          {/* Golden blossoms/fruits near trunk for Full Circles */}
          <g>
            {geometry.blossoms.map((b, idx) => (
              <g
                key={b.id}
                transform={`translate(${b.x.toFixed(1)}, ${b.y.toFixed(1)}) rotate(${b.angleDeg.toFixed(1)}) scale(${b.scale.toFixed(2)})`}
              >
                <g
                  style={reducedMotion ? undefined : { animationDelay: `${260 + idx * 70}ms` }}
                  className={reducedMotion ? '' : 'grove-leaf-anim'}
                >
                  <circle cx="0" cy="0" r="10" className="fill-[#E6AD3E] opacity-35" />
                  <circle cx="0" cy="0" r="6" className="fill-[#C88A1E] dark:fill-[#E6AD3E]" />
                  <circle cx="-1.6" cy="-1.6" r="2" className="fill-[#FFF7DF]" />
                </g>
              </g>
            ))}
          </g>

          {/* Subtle ground numeric callout inside drawing (no personal IDs) */}
          <text
            x="400"
            y={geometry.groundY + 48}
            textAnchor="middle"
            className="fill-[#526358] text-[12px] font-medium dark:fill-[#A2B3A7]"
          >
            Generation {stats.generation} · Bigger tree: {stats.biggerTreeSize.toLocaleString()}
          </text>
        </svg>

        {/* Interactive counts-only branch tap targets (positioned over main branches) */}
        {!geometry.isEmpty && branchHotspots.length > 0 && (
          <div className="pointer-events-none absolute inset-0">
            {branchHotspots.map((b, idx) => {
              const leftPct = (b.x / geometry.viewBoxWidth) * 100;
              const topPct = (b.y / geometry.viewBoxHeight) * 100;
              const isSelected = selectedBranch?.branchId === b.branchId;
              return (
                <button
                  key={b.branchId}
                  type="button"
                  onClick={() => setSelectedBranch(isSelected ? null : b)}
                  aria-label={`Branch ${idx + 1}: reached ${b.reach} ${b.reach === 1 ? 'person' : 'people'}`}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 h-8 w-8 rounded-full border border-transparent bg-transparent hover:bg-[#1F6B4B]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F6B4B] dark:hover:bg-[#34A877]/20"
                />
              );
            })}
          </div>
        )}

        {/* Counts-only branch tooltip */}
        {selectedBranch && (
          <div
            role="status"
            className="absolute bottom-3 start-1/2 -translate-x-1/2 flex items-center gap-3 rounded-xl border border-[#DDE3DC] bg-[#FBFBF8]/95 px-4 py-2 text-xs font-medium text-[#1A261E] shadow-sm backdrop-blur-sm dark:border-[#26362D] dark:bg-[#18231D]/95 dark:text-[#EFF3EE]"
          >
            <span>
              This branch reached <strong className="tabular-nums">{selectedBranch.reach}</strong>{' '}
              {selectedBranch.reach === 1 ? 'person' : 'people'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedBranch(null)}
              className="text-[#526358] underline hover:text-[#1A261E] dark:text-[#A2B3A7] dark:hover:text-[#EFF3EE]"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Empty state caption */}
        {geometry.isEmpty && (
          <div className="border-t border-[#DDE3DC] bg-[#F2F4EF]/70 px-4 py-3 text-center text-sm text-[#526358] dark:border-[#26362D] dark:bg-[#18231D]/70 dark:text-[#A2B3A7]">
            {emptyLine}
          </div>
        )}
      </figure>
    </section>
  );
};
