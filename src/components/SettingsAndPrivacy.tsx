import React, { useState } from 'react';
import { Download, Eye, EyeOff, LogOut, Trash2 } from 'lucide-react';
import { AccountDetails, api, ApiError } from '../lib/api';
import { UserPrefs } from '../lib/storage';
import { LocaleCode, SUPPORTED_LOCALES } from '../shared/i18n';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  account: AccountDetails | null;
  isDemo: boolean;
  prefs: UserPrefs;
  onUpdatePrefs: (patch: Partial<UserPrefs>) => void;
  onAccountUpdated: () => void;
  onLoggedOut: () => void;
}

export const PrivacyPolicyContent: React.FC = () => (
  <div className="space-y-4 text-sm leading-relaxed text-[#526358] dark:text-[#A2B3A7]">
    <p>
      KindLoop is designed around public anonymity and data minimization. We collect only what is necessary to operate your account and connect anonymous kindness chains.
    </p>
    <div>
      <h3 className="font-semibold text-[#1A261E] dark:text-[#EFF3EE]">1. What we store</h3>
      <ul className="mt-1 list-disc space-y-1 ps-5">
        <li>
          <strong>Account details (private table):</strong> your first name or nickname, normalized email address, and a salted cryptographic hash (<code className="font-mono-tabular">scrypt</code>) of your password.
        </li>
        <li>
          <strong>Anonymous tree node:</strong> a randomly generated 4-character ID visible only to you, a hashed one-way recovery key, and timestamped links showing parent-to-child tree edges, seed redemptions, and Full Circle hop counts.
        </li>
      </ul>
    </div>
    <div>
      <h3 className="font-semibold text-[#1A261E] dark:text-[#EFF3EE]">2. What other users can see</h3>
      <p className="mt-1">
        Other users can never see your name, email, or random ID. Tree charts, illustrations, notifications, and Year in Kindness recap cards contain counts and anonymous structure only.
      </p>
    </div>
    <div>
      <h3 className="font-semibold text-[#1A261E] dark:text-[#EFF3EE]">3. Who can access data at the system level</h3>
      <p className="mt-1">
        All data is encrypted in transit (HTTPS). At the infrastructure level, the app operator (and the Netlify Database / Functions hosting environment) has system-level administrative access solely to operate, maintain, and secure the service. We never sell personal data, show no ads, and include no third-party tracking scripts.
      </p>
    </div>
    <div>
      <h3 className="font-semibold text-[#1A261E] dark:text-[#EFF3EE]">4. Retention & deletion</h3>
      <p className="mt-1">
        We keep your account details until you delete your account. When you click <strong>Delete account</strong> in Settings, your private profile row (name, email, password hash) and notifications are permanently deleted, your open seeds are expired, and your tree node becomes an anonymous “ghost” so downstream kindness chains remain intact without breaking.
      </p>
    </div>
  </div>
);

export const SettingsAndPrivacy: React.FC<Props> = ({
  account,
  isDemo,
  prefs,
  onUpdatePrefs,
  onAccountUpdated,
  onLoggedOut,
}) => {
  const [nameInput, setNameInput] = useState(account?.firstName ?? '');
  const [savingName, setSavingName] = useState(false);
  const [nameMsg, setNameMsg] = useState<string | null>(null);

  // Legacy anonymous user attach-profile state
  const [attachName, setAttachName] = useState('');
  const [attachEmail, setAttachEmail] = useState('');
  const [attachPassword, setAttachPassword] = useState('');
  const [showAttachPw, setShowAttachPw] = useState(false);
  const [attachOver13, setAttachOver13] = useState(false);
  const [attachPrivacy, setAttachPrivacy] = useState(false);
  const [attachLoading, setAttachLoading] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    setNameMsg(null);
    try {
      await api.updateName(nameInput.trim());
      setNameMsg('Name updated.');
      onAccountUpdated();
    } catch (err) {
      setNameMsg(err instanceof ApiError ? err.message : 'Unable to update name.');
    } finally {
      setSavingName(false);
    }
  };

  const handleAttachDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttachError(null);
    setAttachLoading(true);
    try {
      await api.attachProfile({
        firstName: attachName.trim(),
        email: attachEmail.trim(),
        password: attachPassword,
        isOver13: attachOver13,
        acceptedPrivacy: attachPrivacy,
      });
      onAccountUpdated();
    } catch (err) {
      setAttachError(err instanceof ApiError ? err.message : 'Unable to save details.');
    } finally {
      setAttachLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteAccount();
      onLoggedOut();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Unable to delete account.');
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A261E] dark:text-[#EFF3EE]">
          Settings & Privacy
        </h1>
        <p className="mt-1 text-sm text-[#526358] dark:text-[#A2B3A7]">
          Manage your private details, accessibility options, and review how KindLoop protects your data.
        </p>
      </div>

      {/* Account section */}
      {!isDemo && account && (
        <section
          aria-labelledby="account-settings-heading"
          className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-6 dark:border-[#26362D] dark:bg-[#18231D]"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2
                id="account-settings-heading"
                className="font-display text-lg font-semibold text-[#1A261E] dark:text-[#EFF3EE]"
              >
                Your Account
              </h2>
              <p className="mt-0.5 text-sm text-[#526358] dark:text-[#A2B3A7]">
                Private random ID:{' '}
                <strong className="font-mono-tabular text-[#1A261E] dark:text-[#EFF3EE]">
                  {account.publicCode}
                </strong>{' '}
                (visible only to you)
              </p>
            </div>

            <button
              type="button"
              onClick={() => void api.logout().then(onLoggedOut)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] px-4 py-2 text-sm font-medium text-[#1A261E] hover:bg-[#E7EBE4] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>

          {account.hasProfile ? (
            <form onSubmit={handleSaveName} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="settings-name" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                  First name or nickname
                </label>
                <input
                  id="settings-name"
                  type="text"
                  required
                  maxLength={60}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 text-sm text-[#1A261E] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
                />
              </div>

              <div>
                <p className="text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">Email</p>
                <p className="mt-1 rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] px-3.5 py-2.5 text-sm text-[#526358] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#A2B3A7]">
                  {account.email}
                </p>
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={savingName}
                  className="min-h-[44px] rounded-xl bg-[#1F6B4B] px-5 py-2 text-sm font-medium text-white hover:bg-[#18573C] dark:bg-[#34A877] dark:text-[#0F1713]"
                >
                  {savingName ? 'Saving...' : 'Save name'}
                </button>
                {nameMsg && (
                  <span className="text-sm text-[#1F6B4B] dark:text-[#4CC38A]">{nameMsg}</span>
                )}
              </div>
            </form>
          ) : (
            <form onSubmit={handleAttachDetails} className="mt-5 space-y-4 rounded-2xl border border-[#DDE3DC] bg-[#FBFBF8] p-5 dark:border-[#26362D] dark:bg-[#0F1713]">
              <h3 className="text-sm font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
                Add your details to secure this anonymous account
              </h3>
              {attachError && (
                <p role="alert" className="text-xs text-[#B42318] dark:text-[#F97066]">
                  {attachError}
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="First name or nickname"
                  value={attachName}
                  onChange={(e) => setAttachName(e.target.value)}
                  className="rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 text-sm dark:border-[#26362D] dark:bg-[#18231D]"
                />
                <input
                  type="email"
                  required
                  placeholder="Email address"
                  value={attachEmail}
                  onChange={(e) => setAttachEmail(e.target.value)}
                  className="rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 text-sm dark:border-[#26362D] dark:bg-[#18231D]"
                />
              </div>
              <div className="relative">
                <input
                  type={showAttachPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  placeholder="Password (min 8 chars)"
                  value={attachPassword}
                  onChange={(e) => setAttachPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#DDE3DC] bg-white pe-12 ps-3.5 py-2.5 text-sm dark:border-[#26362D] dark:bg-[#18231D]"
                />
                <button
                  type="button"
                  onClick={() => setShowAttachPw((s) => !s)}
                  aria-label={showAttachPw ? 'Hide password' : 'Show password'}
                  className="absolute end-1 top-1/2 -translate-y-1/2 p-2 text-[#526358]"
                >
                  {showAttachPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="flex items-center gap-2">
                  <input type="checkbox" required checked={attachOver13} onChange={(e) => setAttachOver13(e.target.checked)} className="accent-[#1F6B4B]" />
                  I am 13 or older
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" required checked={attachPrivacy} onChange={(e) => setAttachPrivacy(e.target.checked)} className="accent-[#1F6B4B]" />
                  I have read the Privacy Notice
                </label>
              </div>
              <button
                type="submit"
                disabled={attachLoading}
                className="min-h-[44px] rounded-xl bg-[#1F6B4B] px-4 py-2 text-sm font-medium text-white dark:bg-[#34A877] dark:text-[#0F1713]"
              >
                {attachLoading ? 'Saving...' : 'Secure account'}
              </button>
            </form>
          )}

          {/* Delete Account */}
          <div className="mt-6 border-t border-[#DDE3DC] pt-5 dark:border-[#26362D]">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#F04438]/40 px-4 py-2 text-sm font-medium text-[#B42318] hover:bg-[#FEF3F2] dark:text-[#F97066] dark:hover:bg-[#2A1412]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete my account
              </button>
            ) : (
              <div className="space-y-3 rounded-2xl border border-[#F04438]/40 bg-[#FEF3F2] p-4 dark:bg-[#2A1412]">
                <p className="text-sm font-medium text-[#B42318] dark:text-[#F97066]">
                  Delete your name, email, and password? Your tree node will become an anonymous ghost twig so chains below you stay connected.
                </p>
                {deleteError && <p className="text-xs text-[#B42318]">{deleteError}</p>}
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteAccount}
                    className="min-h-[44px] rounded-xl bg-[#B42318] px-4 py-2 text-sm font-medium text-white hover:bg-[#912018]"
                  >
                    {deleting ? 'Deleting...' : 'Confirm permanent deletion'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[44px] rounded-xl border border-[#DDE3DC] bg-white px-4 py-2 text-sm font-medium text-[#1A261E] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Display, Language, Accessibility & PWA Install */}
      <section
        aria-labelledby="accessibility-heading"
        className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-6 dark:border-[#26362D] dark:bg-[#18231D]"
      >
        <h2
          id="accessibility-heading"
          className="font-display text-lg font-semibold text-[#1A261E] dark:text-[#EFF3EE]"
        >
          Display, Language & Accessibility
        </h2>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pref-theme" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
              Color theme
            </label>
            <select
              id="pref-theme"
              value={prefs.theme}
              onChange={(e) => onUpdatePrefs({ theme: e.target.value as 'light' | 'dark' })}
              className="mt-1 w-full rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 text-sm text-[#1A261E] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
            >
              <option value="light">Warm daylight (Light)</option>
              <option value="dark">Woodland night (Dark)</option>
            </select>
          </div>

          <div>
            <label htmlFor="pref-locale" className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]">
              Language & layout direction
            </label>
            <select
              id="pref-locale"
              value={prefs.locale}
              onChange={(e) => onUpdatePrefs({ locale: e.target.value as LocaleCode })}
              className="mt-1 w-full rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 text-sm text-[#1A261E] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <option key={loc.code} value={loc.code}>
                  {loc.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-4">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[#1A261E] dark:text-[#EFF3EE]">
            <input
              type="checkbox"
              checked={prefs.largeText}
              onChange={(e) => onUpdatePrefs({ largeText: e.target.checked })}
              className="h-4 w-4 accent-[#1F6B4B]"
            />
            Large text
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[#1A261E] dark:text-[#EFF3EE]">
            <input
              type="checkbox"
              checked={prefs.highContrast}
              onChange={(e) => onUpdatePrefs({ highContrast: e.target.checked })}
              className="h-4 w-4 accent-[#1F6B4B]"
            />
            High contrast
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[#1A261E] dark:text-[#EFF3EE]">
            <input
              type="checkbox"
              checked={prefs.reducedMotion}
              onChange={(e) => onUpdatePrefs({ reducedMotion: e.target.checked })}
              className="h-4 w-4 accent-[#1F6B4B]"
            />
            Reduced motion
          </label>
        </div>

        {!isInstalled && (isInstallable || isIOS) && (
          <div className="mt-5 border-t border-[#DDE3DC] pt-4 dark:border-[#26362D]">
            {isInstallable ? (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1F6B4B] px-4 py-2 text-sm font-medium text-white dark:bg-[#34A877] dark:text-[#0F1713]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Install KindLoop App (PWA)
              </button>
            ) : (
              <p className="text-xs text-[#526358] dark:text-[#A2B3A7]">
                On iOS Safari: tap <strong>Share</strong> → <strong>Add to Home Screen</strong> to install KindLoop for offline use.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Full Privacy Policy */}
      <section
        id="privacy-policy-section"
        aria-labelledby="privacy-policy-heading"
        className="rounded-3xl border border-[#DDE3DC] bg-[#F2F4EF] p-6 dark:border-[#26362D] dark:bg-[#18231D]"
      >
        <h2
          id="privacy-policy-heading"
          className="font-display text-lg font-semibold text-[#1A261E] dark:text-[#EFF3EE]"
        >
          Privacy Policy
        </h2>
        <div className="mt-4">
          <PrivacyPolicyContent />
        </div>
      </section>
    </div>
  );
};
