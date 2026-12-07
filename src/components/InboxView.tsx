import React from 'react';
import { CheckCheck } from 'lucide-react';
import { NotificationItem } from '../lib/api';

interface Props {
  notifications: NotificationItem[];
  isDemo: boolean;
  onMarkRead: (id?: string) => void;
}

export const InboxView: React.FC<Props> = ({ notifications, isDemo, onMarkRead }) => {
  const unreadCount = notifications.filter((n) => !n.readAt).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A261E] dark:text-[#EFF3EE]">
            Kindness Inbox
          </h1>
          <p className="mt-1 text-sm text-[#526358] dark:text-[#A2B3A7]">
            Anonymous updates when your seeds sprout or a Full Circle returns to you.
          </p>
        </div>

        {!isDemo && unreadCount > 0 && (
          <button
            type="button"
            onClick={() => onMarkRead()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DDE3DC] bg-[#F2F4EF] px-4 py-2 text-sm font-medium text-[#1A261E] hover:bg-[#E7EBE4] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE]"
          >
            <CheckCheck className="h-4 w-4 text-[#1F6B4B] dark:text-[#34A877]" aria-hidden="true" />
            Mark all read ({unreadCount})
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-8 text-center text-sm text-[#526358] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#A2B3A7]">
          No updates yet. When someone redeems your seed or a kindness circles back to you, it will appear here.
        </div>
      ) : (
        <ul className="space-y-3">
          {notifications.map((n) => {
            const isFullCircle = n.type === 'full_circle';
            const isUnread = !n.readAt;
            return (
              <li
                key={n.id}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 ${
                  isFullCircle
                    ? 'border-[#C88A1E]/40 bg-[#FEF8EC] dark:border-[#E6AD3E]/35 dark:bg-[#241C0D]'
                    : 'border-[#DDE3DC] bg-[#F2F4EF] dark:border-[#26362D] dark:bg-[#18231D]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#526358] dark:text-[#A2B3A7]">
                    <span className="font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
                      {isFullCircle ? 'Full Circle' : 'Seed Redeemed'}
                    </span>
                    {n.hops ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{n.hops} {n.hops === 1 ? 'hop' : 'hops'}</span>
                      </>
                    ) : null}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{n.createdAt.slice(0, 10)}</span>
                    {isUnread && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#1F6B4B] dark:text-[#34A877]">Unread</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                    {isFullCircle
                      ? 'A kindness from your chain has come back to you.'
                      : 'Someone received your kindness seed and joined your chain.'}
                  </p>
                </div>

                {!isDemo && isUnread && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n.id)}
                    className="min-h-[40px] rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] px-3.5 text-xs font-medium text-[#1A261E] hover:bg-[#E8ECE6] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                  >
                    Mark read
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
