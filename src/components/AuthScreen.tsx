import React, { useState } from 'react';
import { Eye, EyeOff, ArrowRight, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { LocaleCode, t } from '../shared/i18n';

interface Props {
  locale: LocaleCode;
  pendingSeedCode: string | null;
  onClearPendingSeed: () => void;
  onSetPendingSeed: (code: string) => void;
  onTryDemo: () => void;
  onOpenPrivacy: () => void;
  onOpenGlobalReview: () => void;
  onRegistered: (payload: { publicCode: string; recoveryKey: string }) => void;
  onLoggedIn: (payload: { hasProfile: boolean }) => void;
}

export const AuthScreen: React.FC<Props> = ({
  locale,
  pendingSeedCode,
  onClearPendingSeed,
  onSetPendingSeed,
  onTryDemo,
  onOpenPrivacy,
  onOpenGlobalReview,
  onRegistered,
  onLoggedIn,
}) => {
  const [mode, setMode] = useState<'register' | 'login' | 'recovery'>('register');
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isOver13, setIsOver13] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState('');
  const [manualSeedInput, setManualSeedInput] = useState('');
  const [showManualSeedField, setShowManualSeedField] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.register({
        firstName: firstName.trim(),
        email: email.trim(),
        password,
        isOver13,
        acceptedPrivacy,
        pendingSeedCode: pendingSeedCode ?? undefined,
      });
      onRegistered({ publicCode: res.publicCode, recoveryKey: res.recoveryKey });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.login({
        email: email.trim(),
        password,
        pendingSeedCode: pendingSeedCode ?? undefined,
      });
      onLoggedIn({ hasProfile: res.hasProfile });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoveryLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.loginWithRecoveryKey(recoveryKey.trim());
      onLoggedIn({ hasProfile: res.hasProfile });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid recovery key.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
        {/* Left column: Calm editorial introduction + instant demo entry */}
        <div className="space-y-6 lg:col-span-6 lg:pt-4">
          <p className="text-sm font-medium text-[#1F6B4B] dark:text-[#34A877]">
            Anonymous pay-it-forward kindness tree
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#1A261E] dark:text-[#EFF3EE] [text-wrap:balance]">
            Pass kindness forward, and watch your forest grow.
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-[#526358] dark:text-[#A2B3A7]">
            When someone helps you, you don’t pay it back—you pass it on to someone new. KindLoop records each anonymous link and turns your year of generosity into a living illustrated tree.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onTryDemo}
              data-testid="try-demo-button"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#1F6B4B] px-6 py-3 text-sm font-medium text-white hover:bg-[#18573C] dark:bg-[#34A877] dark:text-[#0F1713] dark:hover:bg-[#2C9368]"
            >
              {t(locale, 'ctaTryDemo')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenGlobalReview}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[#DDE3DC] bg-[#F2F4EF] px-5 py-3 text-sm font-medium text-[#1A261E] hover:bg-[#E7EBE4] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE]"
            >
              Global Year in Review
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-3">
            {[
              { title: 'Zero public profiles', desc: 'Other people never see your name, email, or personal ID.' },
              { title: 'Full Circles', desc: 'Get notified when kindness from your chain returns to you.' },
              { title: 'Year in Kindness', desc: 'Replay how your tree grew month by month and save your recap.' },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] p-4 dark:border-[#26362D] dark:bg-[#18231D]"
              >
                <h2 className="text-sm font-semibold text-[#1A261E] dark:text-[#EFF3EE]">{item.title}</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#526358] dark:text-[#A2B3A7]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right column: Registration / Sign In card */}
        <div className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-6 sm:p-8 lg:col-span-6 dark:border-[#26362D] dark:bg-[#18231D]">
          {/* Pending seed capture banner */}
          {pendingSeedCode ? (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-[#1F6B4B]/30 bg-[#EBF4EE] px-4 py-3 text-xs dark:border-[#34A877]/30 dark:bg-[#13291E]">
              <div>
                <p className="font-semibold text-[#1F6B4B] dark:text-[#4CC38A]">
                  Kindness seed ready to link
                </p>
                <p className="mt-0.5 font-mono-tabular text-[#1A261E] dark:text-[#EFF3EE]">
                  Code: {pendingSeedCode}
                </p>
              </div>
              <button
                type="button"
                onClick={onClearPendingSeed}
                className="text-xs font-medium text-[#526358] underline hover:text-[#1A261E] dark:text-[#A2B3A7]"
              >
                Clear
              </button>
            </div>
          ) : (
            <div className="mb-5">
              {!showManualSeedField ? (
                <button
                  type="button"
                  onClick={() => setShowManualSeedField(true)}
                  className="text-xs font-medium text-[#1F6B4B] underline hover:text-[#18573C] dark:text-[#34A877]"
                >
                  Have a kindness seed code from someone? Enter it here
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manualSeedInput}
                    onChange={(e) => setManualSeedInput(e.target.value)}
                    placeholder="e.g. K7M2-9QXR"
                    aria-label="Pending seed code"
                    className="flex-1 rounded-xl border border-[#DDE3DC] bg-white px-3 py-2 font-mono-tabular text-xs text-[#1A261E] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (manualSeedInput.trim()) {
                        onSetPendingSeed(manualSeedInput.trim());
                        setShowManualSeedField(false);
                      }
                    }}
                    className="min-h-[38px] rounded-xl bg-[#1F6B4B] px-3 text-xs font-medium text-white dark:bg-[#34A877] dark:text-[#0F1713]"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Auth mode tabs */}
          <div className="flex items-center gap-1 rounded-xl bg-[#E6EAE3] p-1 dark:bg-[#0F1713]" role="tablist">
            {[
              { id: 'register' as const, label: 'Create account' },
              { id: 'login' as const, label: 'Sign in' },
              { id: 'recovery' as const, label: 'Recovery key' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mode === tab.id}
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                }}
                className={`min-h-[40px] flex-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === tab.id
                    ? 'bg-[#FBFBF8] text-[#1A261E] shadow-xs dark:bg-[#18231D] dark:text-[#EFF3EE]'
                    : 'text-[#526358] hover:text-[#1A261E] dark:text-[#A2B3A7]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-[#F04438]/30 bg-[#FEF3F2] px-3.5 py-2.5 text-xs text-[#B42318] dark:bg-[#2A1412] dark:text-[#F97066]"
            >
              {error}
            </div>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="mt-5 space-y-4">
              <div>
                <label htmlFor="reg-name" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                  First name or nickname
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  maxLength={60}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="How you'd like us to greet you"
                  className="mt-1 w-full rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 text-sm text-[#1A261E] focus:border-[#1F6B4B] focus:outline-none focus:ring-2 focus:ring-[#1F6B4B]/20 dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                  Email (for sign-in & recovery only)
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 text-sm text-[#1A261E] focus:border-[#1F6B4B] focus:outline-none focus:ring-2 focus:ring-[#1F6B4B]/20 dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                />
              </div>

              <div>
                <label htmlFor="reg-password" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                  Password (at least 8 characters)
                </label>
                <div className="relative mt-1">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#DDE3DC] bg-white pe-12 ps-3.5 py-2.5 text-sm text-[#1A261E] focus:border-[#1F6B4B] focus:outline-none focus:ring-2 focus:ring-[#1F6B4B]/20 dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute end-1 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#526358] hover:text-[#1A261E] dark:text-[#A2B3A7]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <label className="flex min-h-[40px] cursor-pointer items-start gap-2.5 text-sm text-[#1A261E] dark:text-[#EFF3EE]">
                <input
                  type="checkbox"
                  required
                  checked={isOver13}
                  onChange={(e) => setIsOver13(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-[#DDE3DC] accent-[#1F6B4B]"
                />
                <span>I am 13 or older</span>
              </label>

              {/* Privacy notice directly above submit button */}
              <div className="rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-3.5 text-xs leading-relaxed text-[#526358] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#A2B3A7]">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1F6B4B] dark:text-[#34A877]" aria-hidden="true" />
                  Privacy Notice
                </div>
                <p>{t(locale, 'privacyNoticeShort')}</p>
              </div>

              <label className="flex min-h-[40px] cursor-pointer items-start gap-2.5 text-sm text-[#1A261E] dark:text-[#EFF3EE]">
                <input
                  type="checkbox"
                  required
                  checked={acceptedPrivacy}
                  onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-[#DDE3DC] accent-[#1F6B4B]"
                />
                <span>
                  I have read the{' '}
                  <button
                    type="button"
                    onClick={onOpenPrivacy}
                    className="font-medium text-[#1F6B4B] underline dark:text-[#34A877]"
                  >
                    Privacy Notice
                  </button>
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1F6B4B] px-5 py-3 text-sm font-medium text-white hover:bg-[#18573C] disabled:opacity-50 dark:bg-[#34A877] dark:text-[#0F1713]"
              >
                {submitting ? 'Creating account...' : t(locale, 'ctaCreateAccount')}
              </button>
            </form>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 text-sm text-[#1A261E] focus:border-[#1F6B4B] focus:outline-none focus:ring-2 focus:ring-[#1F6B4B]/20 dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                  Password
                </label>
                <div className="relative mt-1">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[#DDE3DC] bg-white pe-12 ps-3.5 py-2.5 text-sm text-[#1A261E] focus:border-[#1F6B4B] focus:outline-none focus:ring-2 focus:ring-[#1F6B4B]/20 dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute end-1 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#526358]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1F6B4B] px-5 py-3 text-sm font-medium text-white hover:bg-[#18573C] disabled:opacity-50 dark:bg-[#34A877] dark:text-[#0F1713]"
              >
                {submitting ? 'Signing in...' : t(locale, 'ctaSignIn')}
              </button>
            </form>
          )}

          {mode === 'recovery' && (
            <form onSubmit={handleRecoveryLogin} className="mt-5 space-y-4">
              <div>
                <label htmlFor="rec-key" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                  Recovery key
                </label>
                <input
                  id="rec-key"
                  type="text"
                  required
                  value={recoveryKey}
                  onChange={(e) => setRecoveryKey(e.target.value)}
                  placeholder="GROVE-XXXX-XXXX-XXXX"
                  className="mt-1 w-full rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 font-mono-tabular text-sm text-[#1A261E] focus:border-[#1F6B4B] focus:outline-none focus:ring-2 focus:ring-[#1F6B4B]/20 dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                />
                <p className="mt-1.5 text-xs text-[#526358] dark:text-[#A2B3A7]">
                  Works for both registered accounts and legacy anonymous accounts.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1F6B4B] px-5 py-3 text-sm font-medium text-white hover:bg-[#18573C] disabled:opacity-50 dark:bg-[#34A877] dark:text-[#0F1713]"
              >
                {submitting ? 'Checking key...' : 'Sign in with Recovery Key'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
