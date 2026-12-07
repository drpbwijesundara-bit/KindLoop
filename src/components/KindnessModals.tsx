import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Camera, Check, Copy, Download, QrCode, WifiOff, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { parseCodeInput } from '../shared/codes';
import { addToOfflineQueue } from '../lib/storage';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface CreateSeedModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  isDemo: boolean;
}

export const CreateSeedModal: React.FC<CreateSeedModalProps> = ({
  open,
  onClose,
  onCreated,
  isDemo,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seed, setSeed] = useState<{
    seedCode: string;
    giverPublicCode: string;
    expiresAt: string;
  } | null>(null);
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;

  useEffect(() => {
    if (!open) {
      setSeed(null);
      setQrUrl('');
      setError(null);
      setCopiedField(null);
      return;
    }
    if (isDemo) return;

    let active = true;
    setLoading(true);
    setError(null);
    api
      .createSeed()
      .then(async (res) => {
        if (!active) return;
        setSeed(res);
        const link = `${window.location.origin}/s/${res.seedCode}`;
        const url = await QRCode.toDataURL(link, {
          width: 240,
          margin: 2,
          color: { dark: '#1A261E', light: '#FBFBF8' },
        });
        if (active) setQrUrl(url);
        onCreatedRef.current();
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to create seed.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, isDemo]);

  if (!open) return null;

  const shareLink = seed ? `${window.location.origin}/s/${seed.seedCode}` : '';

  const copyText = async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(which);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-seed-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#DDE3DC] bg-[#FBFBF8] p-6 shadow-xl dark:border-[#26362D] dark:bg-[#18231D]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="create-seed-title" className="font-display text-xl font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
              Pass a Kindness Seed
            </h2>
            <p className="mt-1 text-sm text-[#526358] dark:text-[#A2B3A7]">
              Invite the person you helped to pass kindness onward. No pressure, no debt.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close seed dialog"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526358] hover:bg-[#F2F4EF] dark:text-[#A2B3A7] dark:hover:bg-[#223128]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {isDemo ? (
          <div className="mt-5 rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] p-4 text-sm text-[#1A261E] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]">
            Demo mode is read-only. Sign out of the demo and create a free account to generate real single-use Kindness Seeds.
          </div>
        ) : loading ? (
          <div className="py-12 text-center text-sm text-[#526358] dark:text-[#A2B3A7]">
            Creating your single-use Kindness Seed...
          </div>
        ) : error ? (
          <div className="mt-4 rounded-2xl border border-[#F04438]/40 bg-[#FEF3F2] p-4 text-sm text-[#B42318] dark:bg-[#2A1412] dark:text-[#F97066]">
            {error}
          </div>
        ) : seed ? (
          <div className="mt-5 space-y-5">
            {qrUrl && (
              <div className="flex flex-col items-center rounded-2xl border border-[#DDE3DC] bg-white p-4 dark:border-[#26362D]">
                <img
                  src={qrUrl}
                  alt={`QR code for kindness seed ${seed.seedCode}`}
                  className="h-44 w-44 rounded-lg"
                />
                <p className="mt-2 text-xs text-[#526358]">
                  Let them scan this QR code in KindLoop or any camera app
                </p>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] px-4 py-3 dark:border-[#26362D] dark:bg-[#0F1713]">
                <div>
                  <p className="text-xs text-[#526358] dark:text-[#A2B3A7]">Seed code (single-use · 90 days)</p>
                  <p className="font-mono-tabular text-lg font-semibold tracking-wider text-[#1A261E] dark:text-[#EFF3EE]">
                    {seed.seedCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(seed.seedCode, 'code')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] px-3 text-xs font-medium text-[#1A261E] hover:bg-[#E8ECE6] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE]"
                >
                  {copiedField === 'code' ? <Check className="h-3.5 w-3.5 text-[#1F6B4B]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedField === 'code' ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] px-4 py-3 dark:border-[#26362D] dark:bg-[#0F1713]">
                <div className="min-w-0">
                  <p className="text-xs text-[#526358] dark:text-[#A2B3A7]">Shareable link</p>
                  <p className="truncate text-xs font-medium text-[#1A261E] dark:text-[#EFF3EE]">
                    {shareLink}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(shareLink, 'link')}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1F6B4B] px-3 text-xs font-medium text-white hover:bg-[#18573C] dark:bg-[#34A877] dark:text-[#0F1713]"
                >
                  {copiedField === 'link' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedField === 'link' ? 'Copied' : 'Copy link'}
                </button>
              </div>

              <p className="text-xs text-[#526358] dark:text-[#A2B3A7]">
                Manual fallback: they can also enter your ID{' '}
                <strong className="font-mono-tabular text-[#1A261E] dark:text-[#EFF3EE]">
                  {seed.giverPublicCode}
                </strong>{' '}
                while this seed is open.
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

interface RedeemSeedModalProps {
  open: boolean;
  onClose: () => void;
  onRedeemed: (result: { fullCircle: boolean; message: string }) => void;
  isOnline: boolean;
  isDemo: boolean;
  initialCode?: string;
}

export const RedeemSeedModal: React.FC<RedeemSeedModalProps> = ({
  open,
  onClose,
  onRedeemed,
  isOnline,
  isDemo,
  initialCode = '',
}) => {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedMsg, setQueuedMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (open) {
      setCodeInput(initialCode);
      setError(null);
      setQueuedMsg(null);
      setCameraError(null);
    } else {
      setScannerOpen(false);
    }
  }, [open, initialCode]);

  // Camera QR scanning with BarcodeDetector + jsQR fallback
  useEffect(() => {
    if (!scannerOpen || !open) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera scanning is unavailable in this browser. Please enter the code below.');
          setScannerOpen(false);
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const BarcodeDet = (window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
          };
        }).BarcodeDetector;
        const detector = BarcodeDet ? new BarcodeDet({ formats: ['qr_code'] }) : null;

        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;
          const video = videoRef.current;
          if (video.readyState >= 2) {
            if (detector) {
              try {
                const results = await detector.detect(video);
                const val = results[0]?.rawValue;
                if (val) {
                  setCodeInput(val);
                  setScannerOpen(false);
                  return;
                }
              } catch {
                // fallback to jsQR below
              }
            }
            const canvas = canvasRef.current;
            if (canvas && video.videoWidth > 0) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const qr = jsQR(img.data, img.width, img.height);
                if (qr?.data) {
                  setCodeInput(qr.data);
                  setScannerOpen(false);
                  return;
                }
              }
            }
          }
          rafId = window.requestAnimationFrame(scanFrame);
        };

        rafId = window.requestAnimationFrame(scanFrame);
      } catch {
        setCameraError('Camera access was denied or unavailable. Enter the seed code manually below.');
        setScannerOpen(false);
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [scannerOpen, open]);

  if (!open) return null;

  const parsedPreview = parseCodeInput(codeInput);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setQueuedMsg(null);

    if (isDemo) {
      setError('Demo mode is read-only. Create a free account to redeem kindness seeds.');
      return;
    }

    if (parsedPreview.ambiguousChars.length > 0) {
      setError(
        `Codes never use ${parsedPreview.ambiguousChars.join(', ')} (to avoid confusion with 0/O or 1/I/L). Please double-check.`
      );
      return;
    }

    if (!codeInput.trim()) {
      setError('Please enter a seed code, paste a link, or enter the giver ID.');
      return;
    }

    if (!isOnline) {
      addToOfflineQueue(parsedPreview.formattedSeed ?? codeInput.trim());
      setQueuedMsg('Saved offline! We will automatically redeem this code when your connection returns.');
      setCodeInput('');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.redeemSeed(codeInput.trim());
      onRedeemed({ fullCircle: res.fullCircle, message: res.message });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to redeem seed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="redeem-seed-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#DDE3DC] bg-[#FBFBF8] p-6 shadow-xl dark:border-[#26362D] dark:bg-[#18231D]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="redeem-seed-title" className="font-display text-xl font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
              I Received a Kindness
            </h2>
            <p className="mt-1 text-sm text-[#526358] dark:text-[#A2B3A7]">
              Scan a QR code, paste a link, or type the seed code or giver ID.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close redeem dialog"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526358] hover:bg-[#F2F4EF] dark:text-[#A2B3A7] dark:hover:bg-[#223128]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4">
          <button
            type="button"
            onClick={() => setScannerOpen((s) => !s)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#DDE3DC] bg-[#F2F4EF] px-4 py-2 text-sm font-medium text-[#1A261E] hover:bg-[#E8ECE6] dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
          >
            {scannerOpen ? (
              <>
                <QrCode className="h-4 w-4" aria-hidden="true" />
                Stop camera scanner
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" aria-hidden="true" />
                Scan QR code with camera
              </>
            )}
          </button>
        </div>

        {scannerOpen && (
          <div className="mt-3 overflow-hidden rounded-2xl border border-[#DDE3DC] bg-black dark:border-[#26362D]">
            <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
            <canvas ref={canvasRef} className="hidden" />
          </div>
        )}

        {cameraError && (
          <p className="mt-3 rounded-xl bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318] dark:bg-[#2A1412] dark:text-[#F97066]">
            {cameraError}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="redeem-code-input"
              className="block text-sm font-medium text-[#1A261E] dark:text-[#EFF3EE]"
            >
              Seed code, link, or giver ID
            </label>
            <input
              id="redeem-code-input"
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="e.g. K7M2-9QXR or K7M2"
              className="mt-1.5 w-full rounded-xl border border-[#DDE3DC] bg-white px-3.5 py-2.5 font-mono-tabular text-sm text-[#1A261E] focus:border-[#1F6B4B] focus:outline-none focus:ring-2 focus:ring-[#1F6B4B]/20 dark:border-[#26362D] dark:bg-[#0F1713] dark:text-[#EFF3EE]"
            />
          </div>

          {!isOnline && (
            <div className="flex items-center gap-2 rounded-xl border border-[#C88A1E]/40 bg-[#FEF7E6] px-3 py-2 text-xs text-[#8C5E08] dark:bg-[#2B200B] dark:text-[#F6C86E]">
              <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Offline mode: your code will be queued and redeemed automatically once back online.</span>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318] dark:bg-[#2A1412] dark:text-[#F97066]">
              {error}
            </p>
          )}

          {queuedMsg && (
            <p role="status" className="rounded-xl bg-[#ECFDF3] px-3 py-2 text-xs text-[#1F6B4B] dark:bg-[#13291E] dark:text-[#4CC38A]">
              {queuedMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1F6B4B] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#18573C] disabled:opacity-50 dark:bg-[#34A877] dark:text-[#0F1713]"
          >
            {submitting ? 'Recording kindness...' : isOnline ? 'Record Kindness' : 'Save Offline to Redeem Later'}
          </button>
        </form>
      </div>
    </div>
  );
};

interface RecoveryAndInstallModalProps {
  open: boolean;
  publicCode: string;
  recoveryKey: string;
  pendingSeedCode: string | null;
  onClose: () => void;
}

export const RecoveryAndInstallModal: React.FC<RecoveryAndInstallModalProps> = ({
  open,
  publicCode,
  recoveryKey,
  pendingSeedCode,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (!open) return null;

  const copyRecovery = async () => {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-recovery-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-[#DDE3DC] bg-[#FBFBF8] p-6 shadow-xl dark:border-[#26362D] dark:bg-[#18231D]">
        <h2 id="welcome-recovery-title" className="font-display text-xl font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
          Welcome to KindLoop
        </h2>
        <p className="mt-1 text-sm text-[#526358] dark:text-[#A2B3A7]">
          Your random anonymous ID is{' '}
          <strong className="font-mono-tabular text-[#1A261E] dark:text-[#EFF3EE]">{publicCode}</strong>. Only you can see it.
        </p>

        <div className="mt-4 rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] p-4 dark:border-[#26362D] dark:bg-[#0F1713]">
          <p className="text-xs font-medium text-[#526358] dark:text-[#A2B3A7]">
            One-time Recovery Key (save this somewhere safe—we store only its hash)
          </p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <code className="font-mono-tabular text-sm font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
              {recoveryKey}
            </code>
            <button
              type="button"
              onClick={copyRecovery}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] px-3 text-xs font-medium text-[#1A261E] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#1F6B4B]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Saved' : 'Copy'}
            </button>
          </div>
        </div>

        {/* Add to Home Screen Prompt */}
        {!isInstalled && (
          <div className="mt-4 rounded-2xl border border-[#DDE3DC] bg-[#F2F4EF] p-4 dark:border-[#26362D] dark:bg-[#0F1713]">
            <h3 className="text-sm font-semibold text-[#1A261E] dark:text-[#EFF3EE]">
              Add KindLoop to your Home Screen
            </h3>
            {isInstallable ? (
              <div className="mt-2 space-y-2">
                <p className="text-xs text-[#526358] dark:text-[#A2B3A7]">
                  Install the app for offline manual seed entry and quick access.
                </p>
                <button
                  type="button"
                  onClick={() => void install()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1F6B4B] px-3.5 text-xs font-medium text-white dark:bg-[#34A877] dark:text-[#0F1713]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Install KindLoop App
                </button>
              </div>
            ) : isIOS ? (
              <div className="mt-2 space-y-2 text-xs text-[#526358] dark:text-[#A2B3A7]">
                <p>
                  In Safari, tap <strong>Share</strong> then <strong>Add to Home Screen</strong>.
                </p>
                {pendingSeedCode && (
                  <p className="rounded-xl border border-[#DDE3DC] bg-[#FBFBF8] p-2.5 text-[#1A261E] dark:border-[#26362D] dark:bg-[#18231D] dark:text-[#EFF3EE]">
                    iOS keeps Home Screen storage separate from Safari. Your seed code is{' '}
                    <strong className="font-mono-tabular">{pendingSeedCode}</strong>—you can re-enter it anytime under “I received a kindness”.
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-[#526358] dark:text-[#A2B3A7]">
                Use your browser’s “Install App” or “Add to Home Screen” menu for offline support.
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1F6B4B] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#18573C] dark:bg-[#34A877] dark:text-[#0F1713]"
        >
          I saved my key · Enter KindLoop
        </button>
      </div>
    </div>
  );
};
