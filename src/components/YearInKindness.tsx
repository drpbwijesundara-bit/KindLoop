import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Pause, Play, Globe } from 'lucide-react';
import { YearInReviewResponse } from '../lib/api';
import { AnonTreeNode, buildOrganicTreeGeometry } from '../shared/treeEngine';

interface Props {
  data: YearInReviewResponse;
  nodes: AnonTreeNode[];
  isDemo: boolean;
  reducedMotion: boolean;
  onOpenGlobalReview: () => void;
}

export const YearInKindness: React.FC<Props> = ({
  data,
  nodes,
  isDemo,
  reducedMotion,
  onOpenGlobalReview,
}) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [replayIndex, setReplayIndex] = useState(() => Math.max(0, data.monthlyTimeline.length - 1));
  const [isPlaying, setIsPlaying] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const totalSlides = 5;

  const { stats, monthlyTimeline, fullCircleEvents } = data;

  // Replay timer for Slide 3 ("Your tree through the year")
  useEffect(() => {
    if (!isPlaying || monthlyTimeline.length <= 1 || reducedMotion) return;
    const timer = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= monthlyTimeline.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 850);
    return () => window.clearInterval(timer);
  }, [isPlaying, monthlyTimeline.length, reducedMotion]);

  const miniTreeGeometry = useMemo(
    () =>
      buildOrganicTreeGeometry(
        nodes.slice(0, 140),
        stats.fullCircles,
        stats.generation,
        stats.biggerTreeSize
      ),
    [nodes, stats.fullCircles, stats.generation, stats.biggerTreeSize]
  );

  // Render clean anonymous shareable recap card on <canvas>
  useEffect(() => {
    if (slideIdx !== 4) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 900;
    const H = 1080;
    canvas.width = W;
    canvas.height = H;

    // Warm botanical paper background
    ctx.fillStyle = '#FBFBF8';
    ctx.fillRect(0, 0, W, H);

    // Subtle botanical frame
    ctx.strokeStyle = '#DDE3DC';
    ctx.lineWidth = 4;
    ctx.strokeRect(32, 32, W - 64, H - 64);

    // Header
    ctx.fillStyle = '#1F6B4B';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('KINDLOOP · YEAR IN KINDNESS', 72, 98);

    ctx.fillStyle = '#1A261E';
    ctx.font = '600 48px Georgia, serif';
    ctx.fillText('Your Kindness Canopy', 72, 160);

    ctx.fillStyle = '#526358';
    ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      isDemo ? 'Sample data · Anonymous tree summary' : 'Anonymous tree summary · Numbers only',
      72,
      202
    );

    // Draw simplified organic tree silhouette centered in upper half
    ctx.save();
    ctx.translate(W / 2 - 400 * 0.72, 230);
    ctx.scale(0.72, 0.72);

    ctx.strokeStyle = '#5C4938';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(400, miniTreeGeometry.groundY);
    ctx.quadraticCurveTo(400, (miniTreeGeometry.groundY + miniTreeGeometry.trunkTopY) / 2, miniTreeGeometry.trunkTopX, miniTreeGeometry.trunkTopY);
    ctx.stroke();

    for (const br of miniTreeGeometry.branches.slice(0, 120)) {
      ctx.strokeStyle = br.state === 'ghost' ? 'rgba(155,166,159,0.5)' : '#5C4938';
      ctx.lineWidth = Math.max(2, br.strokeWidth);
      ctx.beginPath();
      ctx.moveTo(br.startX, br.startY);
      ctx.lineTo(br.endX, br.endY);
      ctx.stroke();
    }

    for (const leaf of miniTreeGeometry.leaves.slice(0, 120)) {
      ctx.fillStyle = leaf.state === 'bud' ? '#8FC7A2' : '#2E8B57';
      ctx.beginPath();
      ctx.arc(leaf.x, leaf.y, 7.5 * leaf.scale, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const bl of miniTreeGeometry.blossoms) {
      ctx.fillStyle = '#C88A1E';
      ctx.beginPath();
      ctx.arc(bl.x, bl.y, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Stats grid (numbers only, zero names or IDs)
    const cards = [
      { label: 'TOTAL REACH', value: stats.totalReach.toLocaleString() },
      { label: 'DEEPEST CHAIN', value: `${stats.deepestChain} gen` },
      { label: 'DIRECT BRANCHES', value: stats.directBranches.toLocaleString() },
      { label: 'FULL CIRCLES', value: stats.fullCircles.toLocaleString() },
      { label: 'KIND ACTS LOGGED', value: stats.kindActsLogged.toLocaleString() },
      { label: 'BIGGER TREE', value: `${stats.biggerTreeSize.toLocaleString()} (Gen ${stats.generation})` },
    ];

    cards.forEach((card, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 72 + col * 392;
      const y = 625 + row * 124;

      ctx.fillStyle = '#F2F4EF';
      ctx.fillRect(x, y, 364, 102);
      ctx.strokeStyle = '#DDE3DC';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, 364, 102);

      ctx.fillStyle = '#526358';
      ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(card.label, x + 22, y + 34);

      ctx.fillStyle = '#1A261E';
      ctx.font = '700 34px Georgia, serif';
      ctx.fillText(card.value, x + 22, y + 80);
    });

    // Footer
    ctx.fillStyle = '#526358';
    ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Every kind act starts a branch. No identities shared.', 72, 1022);
  }, [slideIdx, stats, miniTreeGeometry, isDemo]);

  const downloadCard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kindloop-year-in-kindness.png';
    a.click();
  };

  const activeTimelinePoint = monthlyTimeline[replayIndex] ?? {
    period: '2026',
    newNodes: 0,
    cumulativeReach: stats.totalReach,
  };

  const maxTimelineReach = Math.max(
    1,
    ...monthlyTimeline.map((m) => m.cumulativeReach)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A261E] dark:text-[#EFF3EE]">
            Your Year in Kindness
          </h1>
          <p className="mt-1 text-sm text-[#526358] dark:text-[#A2B3A7]">
            {isDemo
              ? 'Sample data · Swipe or use arrow keys to explore how this tree grew.'
              : 'Swipe or step through how your kindness moved through the world.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenGlobalReview}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DDE3DC] bg-[#F2F4EF] px-4 py-2 text-sm font-medium text-[#1A261E] hover:bg-[#E6EAE3] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE] dark:hover:bg-[#223128]"
        >
          <Globe className="h-4 w-4 text-[#1F6B4B] dark:text-[#34A877]" aria-hidden="true" />
          Global Year in Review
        </button>
      </div>

      {/* Progress dots */}
      <div className="flex items-center gap-2" role="tablist" aria-label="Year in Kindness story slides">
        {['Roots', 'Canopy', 'Timeline', 'Full Circles', 'Recap Card'].map((label, idx) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={slideIdx === idx}
            onClick={() => setSlideIdx(idx)}
            className={`min-h-[40px] flex-1 rounded-xl px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap truncate ${
              slideIdx === idx
                ? 'bg-[#1F6B4B] text-white dark:bg-[#34A877] dark:text-[#0F1713]'
                : 'bg-[#F2F4EF] text-[#526358] hover:text-[#1A261E] dark:bg-[#18231D] dark:text-[#A2B3A7] dark:hover:text-[#EFF3EE]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Swipeable Story Card */}
      <section
        aria-live="polite"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
          const diff = endX - touchStartX.current;
          touchStartX.current = null;
          if (diff < -45 && slideIdx < totalSlides - 1) setSlideIdx(slideIdx + 1);
          else if (diff > 45 && slideIdx > 0) setSlideIdx(slideIdx - 1);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' && slideIdx < totalSlides - 1) setSlideIdx(slideIdx + 1);
          if (e.key === 'ArrowLeft' && slideIdx > 0) setSlideIdx(slideIdx - 1);
        }}
        tabIndex={0}
        className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-6 sm:p-10 outline-none focus-visible:ring-2 focus-visible:ring-[#1F6B4B] dark:border-[#26362D] dark:bg-[#18231D]"
      >
        {slideIdx === 0 && (
          <div className="mx-auto max-w-2xl space-y-6 text-center">
            <p className="text-sm font-medium text-[#1F6B4B] dark:text-[#34A877]">
              Chapter 1 · Your Place in the Bigger Tree
            </p>
            <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#1A261E] dark:text-[#EFF3EE] [text-wrap:balance]">
              You are generation{' '}
              <span className="tabular-nums text-[#1F6B4B] dark:text-[#34A877]">
                {stats.generation}
              </span>{' '}
              in a living tree of{' '}
              <span className="tabular-nums">{stats.biggerTreeSize.toLocaleString()}</span> people.
            </h2>
            <p className="text-base text-[#526358] dark:text-[#A2B3A7]">
              Every branch grows from someone choosing to pass kindness onward rather than paying it back.
            </p>
          </div>
        )}

        {slideIdx === 1 && (
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="text-center">
              <p className="text-sm font-medium text-[#1F6B4B] dark:text-[#34A877]">
                Chapter 2 · What Grew From You
              </p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
                Your kindness reached {stats.totalReach.toLocaleString()}{' '}
                {stats.totalReach === 1 ? 'person' : 'people'}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: 'Total Reach', val: stats.totalReach.toLocaleString() },
                { label: 'Deepest Chain', val: `${stats.deepestChain} gen` },
                { label: 'Direct Branches', val: stats.directBranches.toLocaleString() },
                { label: 'Kind Acts Logged', val: stats.kindActsLogged.toLocaleString() },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-4 dark:border-[#26362D] dark:bg-[#0F1713]"
                >
                  <p className="text-xs text-[#526358] dark:text-[#A2B3A7]">{item.label}</p>
                  <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#1A261E] dark:text-[#EFF3EE]">
                    {item.val}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {slideIdx === 2 && (
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#1F6B4B] dark:text-[#34A877]">
                  Chapter 3 · Your Tree Through the Year
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
                  Growth across {monthlyTimeline.length || 1} active{' '}
                  {monthlyTimeline.length === 1 ? 'month' : 'months'}
                </h2>
              </div>

              {monthlyTimeline.length > 1 && !reducedMotion && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isPlaying && replayIndex >= monthlyTimeline.length - 1) {
                      setReplayIndex(0);
                    }
                    setIsPlaying((p) => !p);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1F6B4B] px-4 py-2 text-sm font-medium text-white hover:bg-[#18573C] dark:bg-[#34A877] dark:text-[#0F1713]"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      Pause replay
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Replay growth
                    </>
                  )}
                </button>
              )}
            </div>

            {monthlyTimeline.length === 0 ? (
              <p className="rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-6 text-center text-sm text-[#526358] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#A2B3A7]">
                Log your first kind act and share a seed to watch your timeline unfold here.
              </p>
            ) : (
              <div className="space-y-4 rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-5 dark:border-[#26362D] dark:bg-[#0F1713]">
                <div className="flex items-baseline justify-between">
                  <span className="font-mono-tabular text-sm font-medium text-[#1F6B4B] dark:text-[#34A877]">
                    {activeTimelinePoint.period}
                  </span>
                  <span className="text-sm text-[#1A261E] dark:text-[#EFF3EE] tabular-nums">
                    Cumulative reach: <strong>{activeTimelinePoint.cumulativeReach}</strong> (+
                    {activeTimelinePoint.newNodes} this month)
                  </span>
                </div>

                {/* Timeline bars */}
                <div
                  className="flex h-44 items-end gap-2 pt-4"
                  role="img"
                  aria-label="Monthly cumulative kindness reach bar chart"
                >
                  {monthlyTimeline.map((pt, idx) => {
                    const heightPct = Math.max(8, Math.round((pt.cumulativeReach / maxTimelineReach) * 100));
                    const isVisible = idx <= replayIndex;
                    const isCurrent = idx === replayIndex;
                    return (
                      <button
                        key={pt.period}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setReplayIndex(idx);
                        }}
                        aria-label={`${pt.period}: ${pt.cumulativeReach} cumulative reach`}
                        className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                      >
                        <div
                          style={{ height: isVisible ? `${heightPct}%` : '6%' }}
                          className={`w-full rounded-t-lg transition-all duration-300 ${
                            isCurrent
                              ? 'bg-[#C88A1E] dark:bg-[#E6AD3E]'
                              : isVisible
                                ? 'bg-[#1F6B4B] dark:bg-[#34A877]'
                                : 'bg-[#DDE3DC] opacity-40 dark:bg-[#26362D]'
                          }`}
                        />
                        <span className="font-mono-tabular text-[11px] text-[#526358] dark:text-[#A2B3A7]">
                          {pt.period.slice(5)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {slideIdx === 3 && (
          <div className="mx-auto max-w-2xl space-y-5 text-center">
            <p className="text-sm font-medium text-[#C88A1E] dark:text-[#E6AD3E]">
              Chapter 4 · Full Circles
            </p>
            <h2 className="font-display text-4xl sm:text-5xl font-semibold text-[#1A261E] dark:text-[#EFF3EE] tabular-nums">
              {stats.fullCircles} Full {stats.fullCircles === 1 ? 'Circle' : 'Circles'}
            </h2>
            <p className="text-base text-[#526358] dark:text-[#A2B3A7]">
              {stats.fullCircles > 0
                ? 'Someone far down your own chain passed a kindness back to you—without either of you ever knowing who.'
                : 'When someone you helped passes kindness onward and it eventually circles back to you, a golden blossom appears near your trunk.'}
            </p>
            {fullCircleEvents.length > 0 && (
              <div className="mx-auto max-w-md space-y-2 pt-2 text-start">
                {fullCircleEvents.map((ev, i) => (
                  <div
                    key={`${ev.createdAt}-${i}`}
                    className="flex items-center justify-between rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] px-4 py-2.5 text-sm dark:border-[#26362D] dark:bg-[#0F1713]"
                  >
                    <span className="font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                      Kindness returned across {ev.hops} {ev.hops === 1 ? 'hop' : 'hops'}
                    </span>
                    <span className="font-mono-tabular text-xs text-[#526358] dark:text-[#A2B3A7]">
                      {ev.createdAt.slice(0, 10)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {slideIdx === 4 && (
          <div className="mx-auto max-w-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#1F6B4B] dark:text-[#34A877]">
                  Chapter 5 · Shareable Recap Card
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
                  Save & share your anonymous summary
                </h2>
              </div>
              <button
                type="button"
                onClick={downloadCard}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1F6B4B] px-4 py-2 text-sm font-medium text-white hover:bg-[#18573C] dark:bg-[#34A877] dark:text-[#0F1713]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download PNG card
              </button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-3 dark:border-[#26362D] dark:bg-[#0F1713]">
              <canvas
                ref={canvasRef}
                data-testid="recap-canvas"
                aria-label="Shareable Year in Kindness summary image containing only anonymous counts and tree silhouette"
                className="mx-auto block h-auto w-full max-w-[420px] rounded-xl"
              />
            </div>
          </div>
        )}

        {/* Slide prev / next controls */}
        <div className="mt-8 flex items-center justify-between border-t border-[#DDE3DC] pt-5 dark:border-[#26362D]">
          <button
            type="button"
            disabled={slideIdx === 0}
            onClick={() => setSlideIdx((s) => Math.max(0, s - 1))}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] px-4 py-2 text-sm font-medium text-[#1A261E] disabled:opacity-40 dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </button>

          <span className="font-mono-tabular text-xs text-[#526358] dark:text-[#A2B3A7]">
            {slideIdx + 1} / {totalSlides}
          </span>

          <button
            type="button"
            disabled={slideIdx === totalSlides - 1}
            onClick={() => setSlideIdx((s) => Math.min(totalSlides - 1, s + 1))}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1F6B4B] px-4 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-[#34A877] dark:text-[#0F1713]"
          >
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
};
