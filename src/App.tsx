import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarHeart,
  Globe,
  HandHeart,
  Settings,
  TreePine,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AccountDetails,
  api,
  ApiError,
  MyStatsResponse,
  MyTreeResponse,
  NotificationItem,
  YearInReviewResponse,
} from './lib/api';
import {
  loadOfflineQueue,
  loadPendingSeedCode,
  loadPrefs,
  removeFromOfflineQueue,
  savePendingSeedCode,
  savePrefs,
  UserPrefs,
} from './lib/storage';
import { parseCodeInput } from './shared/codes';
import { SUPPORTED_LOCALES, t } from './shared/i18n';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { AuthScreen } from './components/AuthScreen';
import { OrganicTreeIllustration } from './components/OrganicTreeIllustration';
import { TreeHierarchyChart } from './components/TreeHierarchyChart';
import { YearInKindness } from './components/YearInKindness';
import { GlobalReview } from './components/GlobalReview';
import { InboxView } from './components/InboxView';
import { PrivacyPolicyContent, SettingsAndPrivacy } from './components/SettingsAndPrivacy';
import {
  CreateSeedModal,
  RecoveryAndInstallModal,
  RedeemSeedModal,
} from './components/KindnessModals';

type AppTab = 'tree' | 'year' | 'global' | 'inbox' | 'settings';

export default function App() {
  const isOnline = useOnlineStatus();
  const [prefs, setPrefs] = useState<UserPrefs>(() => loadPrefs());
  const [booting, setBooting] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('tree');
  const [showPublicGlobal, setShowPublicGlobal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const [pendingSeedCode, setPendingSeedCode] = useState<string | null>(null);
  const [account, setAccount] = useState<AccountDetails | null>(null);
  const [myStats, setMyStats] = useState<MyStatsResponse | null>(null);
  const [myTree, setMyTree] = useState<MyTreeResponse | null>(null);
  const [yearReview, setYearReview] = useState<YearInReviewResponse | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [createSeedOpen, setCreateSeedOpen] = useState(false);
  const [redeemSeedOpen, setRedeemSeedOpen] = useState(false);
  const [postSignupWelcome, setPostSignupWelcome] = useState<{
    publicCode: string;
    recoveryKey: string;
  } | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const systemReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);
  const effectiveReducedMotion = prefs.reducedMotion || systemReducedMotion;

  // Apply theme, RTL direction, and accessibility classes to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', prefs.theme === 'dark');
    root.classList.toggle('high-contrast', prefs.highContrast);
    root.classList.toggle('large-text', prefs.largeText);
    root.classList.toggle('reduced-motion', prefs.reducedMotion);
    const loc = SUPPORTED_LOCALES.find((l) => l.code === prefs.locale);
    root.lang = prefs.locale;
    root.dir = loc?.dir ?? 'ltr';
  }, [prefs]);

  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePrefs(next);
      return next;
    });
  }, []);

  const loadAuthenticatedWorkspace = useCallback(async () => {
    const [acc, stats, tree, review, notifs] = await Promise.all([
      api.getAccount(),
      api.getMyStats(),
      api.getMyTree(),
      api.getYearInReview(),
      api.getNotifications(),
    ]);
    setAccount(acc);
    setMyStats(stats);
    setMyTree(tree);
    setYearReview(review);
    setNotifications(notifs.notifications);
    setIsDemo(false);
  }, []);

  const enterDemoMode = useCallback(async () => {
    setBooting(true);
    try {
      const demo = await api.getDemo();
      setIsDemo(true);
      setAccount({
        publicCode: demo.publicCode,
        generation: demo.tree.stats.generation,
        hasProfile: false,
        firstName: null,
        email: null,
        profileCreatedAt: null,
      });
      setMyStats({
        publicCode: demo.publicCode,
        isActivated: true,
        stats: demo.tree.stats,
        openSeeds: [],
      });
      setMyTree(demo.tree);
      setYearReview(demo.yearInReview);
      setNotifications(demo.notifications);
      setActiveTab('tree');
      setShowPublicGlobal(false);
    } catch (err) {
      setBannerMessage(err instanceof Error ? err.message : 'Unable to load demo.');
    } finally {
      setBooting(false);
    }
  }, []);

  // Boot: capture /s/<SEED-CODE> deep links, check existing session cookie, or ?demo=1
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const pathname = window.location.pathname;
        const seedPathMatch = pathname.match(/^\/s\/([A-Za-z0-9\-_]+)/i);
        if (seedPathMatch && seedPathMatch[1]) {
          const parsed = parseCodeInput(seedPathMatch[1]);
          const codeToStore = parsed.formattedSeed ?? parsed.clean;
          if (codeToStore) {
            await savePendingSeedCode(codeToStore);
            if (active) setPendingSeedCode(codeToStore);
          }
          window.history.replaceState({}, '', '/');
        } else {
          const savedSeed = await loadPendingSeedCode();
          if (active && savedSeed) setPendingSeedCode(savedSeed);
        }

        const params = new URLSearchParams(window.location.search);
        if (params.get('demo') === '1') {
          await enterDemoMode();
          return;
        }

        const session = await api.getSession();
        if (session.authenticated) {
          await loadAuthenticatedWorkspace();
        } else if (active) {
          setAccount(null);
        }
      } finally {
        if (active) setBooting(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [enterDemoMode, loadAuthenticatedWorkspace]);

  // Flush offline redemption queue automatically when back online and signed in
  useEffect(() => {
    if (!isOnline || !account || isDemo) return;
    const queued = loadOfflineQueue();
    if (queued.length === 0) return;

    let cancelled = false;
    const flush = async () => {
      let redeemedAny = false;
      for (const item of queued) {
        if (cancelled) break;
        try {
          await api.redeemSeed(item.code);
          removeFromOfflineQueue(item.id);
          redeemedAny = true;
        } catch (err) {
          if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
            // Invalid or already used offline code: remove from queue
            removeFromOfflineQueue(item.id);
          }
        }
      }
      if (redeemedAny && !cancelled) {
        setBannerMessage('Your offline kindness seed was synced!');
        void loadAuthenticatedWorkspace();
      }
    };
    void flush();
    return () => {
      cancelled = true;
    };
  }, [isOnline, account, isDemo, loadAuthenticatedWorkspace]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.readAt).length,
    [notifications]
  );

  const handleExitDemoOrLogout = () => {
    setIsDemo(false);
    setAccount(null);
    setMyStats(null);
    setMyTree(null);
    setYearReview(null);
    setNotifications([]);
    setActiveTab('tree');
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FBFBF8] text-sm text-[#526358] dark:bg-[#0F1713] dark:text-[#A2B3A7]">
        Loading KindLoop...
      </div>
    );
  }

  // Unauthenticated / Public View
  if (!account && !isDemo) {
    return (
      <div className="min-h-screen bg-[#FBFBF8] text-[#1A261E] dark:bg-[#0F1713] dark:text-[#EFF3EE]">
        <header className="border-b border-[#DDE3DC] bg-[#FBFBF8]/90 backdrop-blur-md dark:border-[#26362D] dark:bg-[#0F1713]/90">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={() => setShowPublicGlobal(false)}
              className="inline-flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight text-[#1A261E] whitespace-nowrap shrink-0 dark:text-[#EFF3EE]"
            >
              <img
                src="/kindloop-logo.png"
                alt=""
                aria-hidden="true"
                className="h-8 w-11 rounded-lg bg-white object-contain p-0.5 ring-1 ring-[#DDE3DC] dark:ring-[#26362D]"
              />
              <span>{t(prefs.locale, 'appName')}</span>
            </button>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#526358] dark:text-[#A2B3A7]">
              <button
                type="button"
                onClick={() => setShowPublicGlobal(false)}
                className="hover:text-[#1A261E] whitespace-nowrap shrink-0 dark:hover:text-[#EFF3EE]"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => setShowPublicGlobal(true)}
                className="hover:text-[#1A261E] whitespace-nowrap shrink-0 dark:hover:text-[#EFF3EE]"
              >
                Global Review
              </button>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(true)}
                className="hover:text-[#1A261E] whitespace-nowrap shrink-0 dark:hover:text-[#EFF3EE]"
              >
                Privacy
              </button>
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => void enterDemoMode()}
                className="min-h-[40px] rounded-xl bg-[#1F6B4B] px-4 py-2 text-xs font-medium text-white hover:bg-[#18573C] whitespace-nowrap shrink-0 dark:bg-[#34A877] dark:text-[#0F1713]"
              >
                {t(prefs.locale, 'ctaTryDemo')}
              </button>
            </div>
          </div>
        </header>

        {!isOnline && (
          <div className="border-b border-[#C88A1E]/40 bg-[#FEF7E6] px-4 py-2 text-center text-xs text-[#8C5E08] dark:bg-[#2B200B] dark:text-[#F6C86E]">
            {t(prefs.locale, 'offlineBanner')}
          </div>
        )}

        <main>
          {showPublicGlobal ? (
            <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
              <button
                type="button"
                onClick={() => setShowPublicGlobal(false)}
                className="mb-4 text-sm font-medium text-[#1F6B4B] underline dark:text-[#34A877]"
              >
                Back to sign up / sign in
              </button>
              <GlobalReview />
            </div>
          ) : (
            <AuthScreen
              locale={prefs.locale}
              pendingSeedCode={pendingSeedCode}
              onClearPendingSeed={() => {
                setPendingSeedCode(null);
                void savePendingSeedCode(null);
              }}
              onSetPendingSeed={(code) => {
                const parsed = parseCodeInput(code);
                const val = parsed.formattedSeed ?? parsed.clean;
                setPendingSeedCode(val);
                void savePendingSeedCode(val);
              }}
              onTryDemo={() => void enterDemoMode()}
              onOpenPrivacy={() => setShowPrivacyModal(true)}
              onOpenGlobalReview={() => setShowPublicGlobal(true)}
              onRegistered={({ publicCode, recoveryKey }) => {
                setPostSignupWelcome({ publicCode, recoveryKey });
                void loadAuthenticatedWorkspace();
              }}
              onLoggedIn={() => {
                setPendingSeedCode(null);
                void savePendingSeedCode(null);
                void loadAuthenticatedWorkspace();
              }}
            />
          )}
        </main>

        {showPrivacyModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="public-privacy-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#DDE3DC] bg-[#FBFBF8] p-6 shadow-xl dark:border-[#26362D] dark:bg-[#18231D]">
              <div className="flex items-center justify-between gap-4">
                <h2 id="public-privacy-title" className="font-display text-xl font-semibold">
                  KindLoop Privacy Policy
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(false)}
                  aria-label="Close privacy policy"
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#526358]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4">
                <PrivacyPolicyContent />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Authenticated or Demo Workspace
  return (
    <div className="min-h-screen bg-[#FBFBF8] pb-20 text-[#1A261E] md:pb-8 dark:bg-[#0F1713] dark:text-[#EFF3EE]">
      {/* Top Bar Contract: 3 zones (wordmark — 4 concise links — 1 primary CTA) */}
      <header className="sticky top-0 z-30 border-b border-[#DDE3DC] bg-[#FBFBF8]/92 backdrop-blur-md dark:border-[#26362D] dark:bg-[#0F1713]/92">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('tree')}
            className="inline-flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight text-[#1A261E] whitespace-nowrap shrink-0 dark:text-[#EFF3EE]"
          >
            <img
              src="/kindloop-logo.png"
              alt=""
              aria-hidden="true"
              className="h-8 w-11 rounded-lg bg-white object-contain p-0.5 ring-1 ring-[#DDE3DC] dark:ring-[#26362D]"
            />
            <span>{t(prefs.locale, 'appName')}</span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#526358] dark:text-[#A2B3A7]"
          >
            {[
              { id: 'tree' as const, label: t(prefs.locale, 'navTree') },
              { id: 'year' as const, label: t(prefs.locale, 'navYear') },
              { id: 'global' as const, label: t(prefs.locale, 'navGlobal') },
              {
                id: 'inbox' as const,
                label: unreadCount > 0 ? `${t(prefs.locale, 'navInbox')} (${unreadCount})` : t(prefs.locale, 'navInbox'),
              },
              { id: 'settings' as const, label: t(prefs.locale, 'navSettings') },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === item.id
                    ? 'font-semibold text-[#1F6B4B] underline underline-offset-4 dark:text-[#34A877]'
                    : 'hover:text-[#1A261E] dark:hover:text-[#EFF3EE]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            {isDemo ? (
              <button
                type="button"
                onClick={handleExitDemoOrLogout}
                className="min-h-[40px] rounded-xl border border-[#DDE3DC] bg-[#F2F4EF] px-4 py-2 text-xs font-medium text-[#1A261E] hover:bg-[#E7EBE4] whitespace-nowrap shrink-0 dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE]"
              >
                Exit demo
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCreateSeedOpen(true)}
                className="min-h-[40px] rounded-xl bg-[#1F6B4B] px-4 py-2 text-xs font-medium text-white hover:bg-[#18573C] whitespace-nowrap shrink-0 dark:bg-[#34A877] dark:text-[#0F1713]"
              >
                {t(prefs.locale, 'ctaDidKind')}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Non-intrusive contextual banners */}
      {!isOnline && (
        <div
          role="status"
          className="border-b border-[#C88A1E]/40 bg-[#FEF7E6] px-4 py-2 text-center text-xs text-[#8C5E08] dark:bg-[#2B200B] dark:text-[#F6C86E]"
        >
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            {t(prefs.locale, 'offlineBanner')}
          </span>
        </div>
      )}

      {isDemo && (
        <div
          data-testid="demo-sample-banner"
          className="border-b border-[#DDE3DC] bg-[#F2F4EF] px-4 py-2 text-center text-xs font-medium text-[#526358] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#A2B3A7]"
        >
          {t(prefs.locale, 'sampleDataBadge')} · Exploring a 275-person kindness tree with 3 Full Circles
        </div>
      )}

      {bannerMessage && (
        <div
          role="status"
          className="mx-auto mt-4 flex max-w-6xl items-center justify-between gap-4 rounded-2xl border border-[#1F6B4B]/30 bg-[#EBF4EE] px-4 py-3 text-sm text-[#1F6B4B] sm:px-6 dark:border-[#34A877]/30 dark:bg-[#13291E] dark:text-[#4CC38A]"
        >
          <span>{bannerMessage}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            aria-label="Dismiss notification banner"
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Optional dismissible prompt for legacy anonymous accounts */}
      {account && !account.hasProfile && !isDemo && !prefs.legacyPromptDismissed && (
        <div className="mx-auto mt-4 flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] px-4 py-3 text-sm sm:px-6 dark:border-[#26362D] dark:bg-[#18231D]">
          <div>
            <p className="font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
              {t(prefs.locale, 'legacyPromptTitle')}
            </p>
            <p className="text-xs text-[#526358] dark:text-[#A2B3A7]">
              {t(prefs.locale, 'legacyPromptBody')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="min-h-[38px] rounded-xl bg-[#1F6B4B] px-3.5 text-xs font-medium text-white dark:bg-[#34A877] dark:text-[#0F1713]"
            >
              Add details
            </button>
            <button
              type="button"
              onClick={() => updatePrefs({ legacyPromptDismissed: true })}
              className="min-h-[38px] rounded-xl px-3 text-xs font-medium text-[#526358] hover:text-[#1A261E] dark:text-[#A2B3A7]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {activeTab === 'tree' && myTree && myStats && (
          <div className="space-y-6">
            {/* Action Header + 4 Stat Cards */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#526358] dark:text-[#A2B3A7]">
                  {isDemo
                    ? 'Sample data · Your anonymous ID: DEMO'
                    : `${account?.firstName ? `Welcome, ${account.firstName} · ` : ''}Your private ID: ${myStats.publicCode} (visible only to you)`}
                </p>
                <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A261E] dark:text-[#EFF3EE]">
                  Your Kindness Canopy
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCreateSeedOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1F6B4B] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#18573C] dark:bg-[#34A877] dark:text-[#0F1713]"
                >
                  <HandHeart className="h-4 w-4" aria-hidden="true" />
                  {t(prefs.locale, 'ctaDidKind')}
                </button>
                <button
                  type="button"
                  onClick={() => setRedeemSeedOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DDE3DC] bg-[#F2F4EF] px-4 py-2.5 text-sm font-medium text-[#1A261E] hover:bg-[#E7EBE4] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE]"
                >
                  {t(prefs.locale, 'ctaReceivedKind')}
                </button>
              </div>
            </div>

            {/* 4 Key Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {[
                { label: 'Total Reach', val: myStats.stats.totalReach.toLocaleString() },
                { label: 'Deepest Chain', val: `${myStats.stats.deepestChain} gen` },
                { label: 'Direct Branches', val: myStats.stats.directBranches.toLocaleString() },
                { label: 'Full Circles', val: myStats.stats.fullCircles.toLocaleString() },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] p-4 dark:border-[#26362D] dark:bg-[#18231D]"
                >
                  <p className="text-xs font-medium text-[#526358] dark:text-[#A2B3A7]">{stat.label}</p>
                  <p className="mt-1 font-display text-2xl sm:text-3xl font-semibold tabular-nums text-[#1A261E] dark:text-[#EFF3EE]">
                    {stat.val}
                  </p>
                </div>
              ))}
            </div>

            {/* TOP: Organic Illustrated Tree */}
            <OrganicTreeIllustration
              nodes={myTree.nodes}
              stats={myStats.stats}
              isDemo={isDemo}
              reducedMotion={effectiveReducedMotion}
              emptyLine={t(prefs.locale, 'emptyTreeLine')}
              sampleLabel="Sample data"
            />

            {/* BELOW: Keyboard-friendly d3-hierarchy chart */}
            <TreeHierarchyChart
              nodes={myTree.nodes}
              stats={myStats.stats}
              isCapped={myTree.isCapped}
              totalUncappedCount={myTree.totalUncappedCount}
            />
          </div>
        )}

        {activeTab === 'year' && yearReview && myTree && (
          <YearInKindness
            data={yearReview}
            nodes={myTree.nodes}
            isDemo={isDemo}
            reducedMotion={effectiveReducedMotion}
            onOpenGlobalReview={() => setActiveTab('global')}
          />
        )}

        {activeTab === 'global' && <GlobalReview />}

        {activeTab === 'inbox' && (
          <InboxView
            notifications={notifications}
            isDemo={isDemo}
            onMarkRead={(id) => {
              void api.markNotificationsRead(id).then(() => loadAuthenticatedWorkspace());
            }}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsAndPrivacy
            account={account}
            isDemo={isDemo}
            prefs={prefs}
            onUpdatePrefs={updatePrefs}
            onAccountUpdated={() => void loadAuthenticatedWorkspace()}
            onLoggedOut={handleExitDemoOrLogout}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (<= 15% combined sticky height) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 start-0 end-0 z-40 grid grid-cols-5 border-t border-[#DDE3DC] bg-[#FBFBF8]/95 backdrop-blur-md md:hidden dark:border-[#26362D] dark:bg-[#0F1713]/95"
      >
        {[
          { id: 'tree' as const, label: 'Tree', icon: TreePine },
          { id: 'year' as const, label: 'Year', icon: CalendarHeart },
          { id: 'global' as const, label: 'Global', icon: Globe },
          { id: 'inbox' as const, label: unreadCount > 0 ? `Inbox (${unreadCount})` : 'Inbox', icon: Bell },
          { id: 'settings' as const, label: 'Settings', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active
                  ? 'text-[#1F6B4B] dark:text-[#34A877]'
                  : 'text-[#526358] dark:text-[#A2B3A7]'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <CreateSeedModal
        open={createSeedOpen}
        onClose={() => setCreateSeedOpen(false)}
        isDemo={isDemo}
        onCreated={() => {
          if (!isDemo) void loadAuthenticatedWorkspace();
        }}
      />

      <RedeemSeedModal
        open={redeemSeedOpen}
        onClose={() => setRedeemSeedOpen(false)}
        isOnline={isOnline}
        isDemo={isDemo}
        onRedeemed={({ message }) => {
          setBannerMessage(message);
          if (!isDemo) void loadAuthenticatedWorkspace();
        }}
      />

      <RecoveryAndInstallModal
        open={Boolean(postSignupWelcome)}
        publicCode={postSignupWelcome?.publicCode ?? ''}
        recoveryKey={postSignupWelcome?.recoveryKey ?? ''}
        pendingSeedCode={pendingSeedCode}
        onClose={() => {
          setPostSignupWelcome(null);
          setPendingSeedCode(null);
          void savePendingSeedCode(null);
        }}
      />
    </div>
  );
}
