import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generatePublicCode,
  generateSeedCode,
  generateRecoveryKey,
  parseCodeInput,
  normalizeRecoveryKey,
  editDistance,
  SAFE_ALPHABET,
} from './codes';

test('generated codes avoid ambiguous characters (0, O, 1, I, L)', () => {
  for (let i = 0; i < 40; i++) {
    const pub = generatePublicCode();
    assert.equal(pub.length, 4);
    for (const ch of pub) {
      assert.ok(SAFE_ALPHABET.includes(ch));
      assert.ok(!'01ILO'.includes(ch));
    }
    const seed = generateSeedCode(pub);
    assert.match(seed, /^[2-9A-HJ-KM-NP-Z]{4}-[2-9A-HJ-KM-NP-Z]{4}$/);
    const rec = generateRecoveryKey();
    assert.match(rec, /^GROVE-[2-9A-HJ-KM-NP-Z]{4}-[2-9A-HJ-KM-NP-Z]{4}-[2-9A-HJ-KM-NP-Z]{4}$/);
  }
});

test('parseCodeInput handles full URLs, lowercase, spaces, and ambiguous character detection', () => {
  const fromUrl = parseCodeInput('https://grove.netlify.app/s/k7m2-9qxr?ref=qr');
  assert.equal(fromUrl.kind, 'seed');
  assert.equal(fromUrl.formattedSeed, 'K7M2-9QXR');
  assert.equal(fromUrl.ambiguousChars.length, 0);

  const spaced = parseCodeInput('  k7m2  9qxr  ');
  assert.equal(spaced.kind, 'seed');
  assert.equal(spaced.formattedSeed, 'K7M2-9QXR');

  const giverOnly = parseCodeInput('k7m2');
  assert.equal(giverOnly.kind, 'giver');
  assert.equal(giverOnly.clean, 'K7M2');

  const ambiguous = parseCodeInput('K7M0-1QXR');
  assert.deepEqual(ambiguous.ambiguousChars.sort(), ['0', '1']);
});

test('normalizeRecoveryKey and editDistance work accurately', () => {
  assert.equal(normalizeRecoveryKey('grove abcd efgh jkm2'), 'GROVE-ABCD-EFGH-JKM2');
  assert.equal(editDistance('K7M29QXR', 'K7M29QXT'), 1);
  assert.equal(editDistance('K7M29QXR', 'K7M29QXR'), 0);
});
