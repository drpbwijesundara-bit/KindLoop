import test from 'node:test';
import assert from 'node:assert/strict';
import { enqueueOfflineRedemption, dequeueOfflineRedemption } from './offlineQueue';

test('offline queue normalizes, deduplicates, and dequeues codes', () => {
  let queue = enqueueOfflineRedemption([], ' k7m2-9qxr ', '2026-12-06T12:00:00Z');
  assert.equal(queue.length, 1);
  assert.equal(queue[0].code, 'K7M2-9QXR');

  // Deduplicates same code
  queue = enqueueOfflineRedemption(queue, 'K7M2-9QXR', '2026-12-06T12:01:00Z');
  assert.equal(queue.length, 1);

  queue = enqueueOfflineRedemption(queue, 'ABCD-2345', '2026-12-06T12:02:00Z');
  assert.equal(queue.length, 2);

  queue = dequeueOfflineRedemption(queue, queue[0].id);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].code, 'ABCD-2345');
});
