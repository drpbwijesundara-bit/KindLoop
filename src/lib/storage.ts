import { QueuedRedemption, enqueueOfflineRedemption, dequeueOfflineRedemption } from '../shared/offlineQueue';
import { LocaleCode } from '../shared/i18n';

const PENDING_SEED_KEY = 'grove_pending_seed_code';
const OFFLINE_QUEUE_KEY = 'grove_offline_redemption_queue';
const PREFS_KEY = 'grove_user_prefs';
const IDB_NAME = 'grove_pwa_store';
const IDB_STORE = 'kv';

export interface UserPrefs {
  theme: 'light' | 'dark';
  locale: LocaleCode;
  highContrast: boolean;
  largeText: boolean;
  reducedMotion: boolean;
  legacyPromptDismissed: boolean;
}

export const DEFAULT_PREFS: UserPrefs = {
  theme: 'light',
  locale: 'en',
  highContrast: false,
  largeText: false,
  reducedMotion: false,
  legacyPromptDismissed: false,
};

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key: string, value: string | null): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    if (value === null) store.delete(key);
    else store.put(value, key);
  } catch {
    // Ignore IDB errors on restricted environments
  }
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePendingSeedCode(code: string | null): Promise<void> {
  try {
    if (code) localStorage.setItem(PENDING_SEED_KEY, code);
    else localStorage.removeItem(PENDING_SEED_KEY);
  } catch {
    // Ignore storage quota issues
  }
  await idbSet(PENDING_SEED_KEY, code);
}

export async function loadPendingSeedCode(): Promise<string | null> {
  try {
    const fromLs = localStorage.getItem(PENDING_SEED_KEY);
    if (fromLs) return fromLs;
  } catch {
    // fallback to IDB
  }
  return idbGet(PENDING_SEED_KEY);
}

export function loadOfflineQueue(): QueuedRedemption[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addToOfflineQueue(rawCode: string): QueuedRedemption[] {
  const next = enqueueOfflineRedemption(loadOfflineQueue(), rawCode);
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  void idbSet(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  return next;
}

export function removeFromOfflineQueue(id: string): QueuedRedemption[] {
  const next = dequeueOfflineRedemption(loadOfflineQueue(), id);
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  void idbSet(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  return next;
}

export function loadPrefs(): UserPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: UserPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}
