// Non-ambiguous alphabet (omits 0, O, 1, I, L)
export const SAFE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const AMBIGUOUS_SET = new Set(['0', 'O', '1', 'I', 'L']);

function randomIndex(max: number): number {
  const arr = new Uint32Array(1);
  globalThis.crypto.getRandomValues(arr);
  return arr[0] % max;
}

export function generateRandomCode(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SAFE_ALPHABET[randomIndex(SAFE_ALPHABET.length)];
  }
  return out;
}

export function generatePublicCode(): string {
  return generateRandomCode(4);
}

export function generateSeedCode(giverPublicCode: string): string {
  const cleanGiver = giverPublicCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  return `${cleanGiver}-${generateRandomCode(4)}`;
}

export function generateRecoveryKey(): string {
  return `GROVE-${generateRandomCode(4)}-${generateRandomCode(4)}-${generateRandomCode(4)}`;
}

export interface ParsedCodeInput {
  raw: string;
  clean: string;
  formattedSeed: string | null;
  kind: 'seed' | 'giver' | 'recovery' | 'invalid';
  ambiguousChars: string[];
}

export function detectAmbiguousChars(input: string): string[] {
  const upper = input.toUpperCase();
  const found = new Set<string>();
  for (const ch of upper) {
    if (AMBIGUOUS_SET.has(ch)) {
      found.add(ch);
    }
  }
  return Array.from(found);
}

/**
 * Normalizes seed links (https://.../s/K7M2-9QXR), spaced/lowercase codes,
 * or 4-character giver IDs.
 */
export function parseCodeInput(rawInput: string): ParsedCodeInput {
  const raw = rawInput.trim();
  if (!raw) {
    return { raw, clean: '', formattedSeed: null, kind: 'invalid', ambiguousChars: [] };
  }

  let extracted = raw;
  // Extract code if user pasted a full URL or /s/ path
  const pathMatch = raw.match(/(?:\/s\/|^s\/)([A-Za-z0-9\-_\s]+)/i);
  if (pathMatch && pathMatch[1]) {
    extracted = pathMatch[1];
  } else if (/^https?:\/\//i.test(raw)) {
    const parts = raw.split('/').filter(Boolean);
    extracted = parts[parts.length - 1] ?? raw;
  }

  // Strip query strings / fragments if pasted
  extracted = extracted.split(/[?#]/)[0] ?? extracted;

  const upper = extracted.toUpperCase();
  const clean = upper.replace(/[^A-Z0-9]/g, '');

  // Check recovery key format (starts with GROVE and >= 17 chars or 17 clean chars)
  if (clean.startsWith('GROVE') && clean.length === 17) {
    const body = clean.slice(5);
    const ambiguousChars = detectAmbiguousChars(body);
    return {
      raw,
      clean,
      formattedSeed: `GROVE-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`,
      kind: 'recovery',
      ambiguousChars,
    };
  }

  const ambiguousChars = detectAmbiguousChars(clean);

  if (clean.length === 8) {
    return {
      raw,
      clean,
      formattedSeed: `${clean.slice(0, 4)}-${clean.slice(4, 8)}`,
      kind: 'seed',
      ambiguousChars,
    };
  }

  if (clean.length === 4) {
    return {
      raw,
      clean,
      formattedSeed: null,
      kind: 'giver',
      ambiguousChars,
    };
  }

  return {
    raw,
    clean,
    formattedSeed: null,
    kind: 'invalid',
    ambiguousChars,
  };
}

export function normalizeRecoveryKey(rawInput: string): string {
  const clean = rawInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.startsWith('GROVE') && clean.length === 17) {
    const b = clean.slice(5);
    return `GROVE-${b.slice(0, 4)}-${b.slice(4, 8)}-${b.slice(8, 12)}`;
  }
  if (clean.length === 12) {
    return `GROVE-${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
  }
  return rawInput.trim().toUpperCase();
}

export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}
