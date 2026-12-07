import React, { useEffect, useState } from 'react';
import { api, GlobalReviewResponse } from '../lib/api';

export const GlobalReview: React.FC = () => {
  const [data, setData] = useState<GlobalReviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getGlobalReview()
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load global stats.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-8 text-center text-sm text-[#526358] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#A2B3A7]">
        Loading anonymous global kindness review...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-8 text-center text-sm text-[#B42318] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#F97066]">
        {error ?? 'Global summary unavailable.'}
      </div>
    );
  }

  const maxWeekly = Math.max(1, ...data.weeklyActivity.map((w) => w.acts));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A261E] dark:text-[#EFF3EE]">
          Global Kindness Year in Review
        </h1>
        <p className="mt-1 text-sm text-[#526358] dark:text-[#A2B3A7]">
          Aggregate anonymous counts across real chains worldwide. No locations, no identities, and sample demo data is excluded.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Active Chains', value: data.totalChains.toLocaleString() },
          { label: 'Active People', value: data.totalActivePeople.toLocaleString() },
          { label: 'Deepest Chain', value: `${data.deepestChain} gen` },
          { label: 'Full Circles', value: data.totalFullCircles.toLocaleString() },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] p-5 dark:border-[#26362D] dark:bg-[#18231D]"
          >
            <p className="text-xs font-medium text-[#526358] dark:text-[#A2B3A7]">{metric.label}</p>
            <p className="mt-1 font-display text-3xl font-semibold tabular-nums text-[#1A261E] dark:text-[#EFF3EE]">
              {metric.value}
            </p>
          </div>
        ))}
      </div>

      <section
        aria-labelledby="weekly-activity-heading"
        className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-6 dark:border-[#26362D] dark:bg-[#18231D]"
      >
        <h2
          id="weekly-activity-heading"
          className="font-display text-lg font-semibold text-[#1A261E] dark:text-[#EFF3EE]"
        >
          Kindness Activity by Week
        </h2>

        {data.weeklyActivity.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-6 text-center text-sm text-[#526358] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#A2B3A7]">
            No real-world chains recorded yet on this deployment. Create an account and plant the first seed!
          </p>
        ) : (
          <div className="mt-4 flex h-44 items-end gap-2 rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-4 dark:border-[#26362D] dark:bg-[#0F1713]">
            {data.weeklyActivity.map((w) => {
              const pct = Math.max(10, Math.round((w.acts / maxWeekly) * 100));
              return (
                <div key={w.week} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="font-mono-tabular text-[11px] text-[#526358] dark:text-[#A2B3A7]">
                    {w.acts}
                  </span>
                  <div
                    style={{ height: `${pct}%` }}
                    className="w-full max-w-[36px] rounded-t-lg bg-[#1F6B4B] dark:bg-[#34A877]"
                    title={`Week of ${w.week}: ${w.acts} seeds`}
                  />
                  <span className="font-mono-tabular text-[10px] text-[#526358] dark:text-[#A2B3A7]">
                    {w.week.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
