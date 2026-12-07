export interface QueuedRedemption {
  id: string;
  code: string;
  queuedAt: string;
}

export function enqueueOfflineRedemption(
  existing: QueuedRedemption[],
  rawCode: string,
  nowIso = new Date().toISOString()
): QueuedRedemption[] {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return existing;
  if (existing.some((item) => item.code === normalized)) {
    return existing;
  }
  return [
    ...existing,
    {
      id: `q-${existing.length + 1}-${normalized}`,
      code: normalized,
      queuedAt: nowIso,
    },
  ];
}

export function dequeueOfflineRedemption(
  existing: QueuedRedemption[],
  id: string
): QueuedRedemption[] {
  return existing.filter((item) => item.id !== id);
}
