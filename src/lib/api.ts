import { AnonTreeNode, TreeStatsSnapshot } from '../shared/treeEngine';

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  headers.set('X-Requested-With', 'KindLoopApp');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = data?.error ?? {};
    throw new ApiError(
      res.status,
      errObj.code || 'REQUEST_FAILED',
      errObj.message || 'Request failed. Please try again.'
    );
  }
  return data as T;
}

export interface AccountDetails {
  publicCode: string;
  generation: number;
  hasProfile: boolean;
  firstName: string | null;
  email: string | null;
  profileCreatedAt: string | null;
}

export interface MyTreeResponse {
  nodes: AnonTreeNode[];
  stats: TreeStatsSnapshot;
  isCapped: boolean;
  totalUncappedCount: number;
}

export interface MyStatsResponse {
  publicCode: string;
  isActivated: boolean;
  stats: TreeStatsSnapshot;
  openSeeds: Array<{ seedCode: string; expiresAt: string }>;
}

export interface YearInReviewResponse {
  stats: TreeStatsSnapshot;
  monthlyTimeline: Array<{ period: string; newNodes: number; cumulativeReach: number }>;
  fullCircleEvents: Array<{ hops: number; createdAt: string }>;
}

export interface GlobalReviewResponse {
  totalChains: number;
  totalActivePeople: number;
  deepestChain: number;
  totalFullCircles: number;
  weeklyActivity: Array<{ week: string; acts: number }>;
}

export interface NotificationItem {
  id: string;
  type: 'full_circle' | 'seed_redeemed' | 'branch_activated';
  hops: number | null;
  createdAt: string;
  readAt: string | null;
}

export interface DemoResponse {
  isDemo: true;
  label: string;
  publicCode: string;
  tree: MyTreeResponse;
  yearInReview: YearInReviewResponse;
  notifications: NotificationItem[];
}

export const api = {
  getSession: () =>
    apiRequest<{ authenticated: boolean; publicCode?: string }>('/api/session'),

  register: (payload: {
    firstName: string;
    email: string;
    password: string;
    isOver13: boolean;
    acceptedPrivacy: boolean;
    pendingSeedCode?: string;
  }) =>
    apiRequest<{
      publicCode: string;
      recoveryKey: string;
      generation: number;
      linkedToSeed: boolean;
      hasProfile: boolean;
    }>('/api/register', { method: 'POST', body: JSON.stringify(payload) }),

  login: (payload: { email: string; password: string; pendingSeedCode?: string }) =>
    apiRequest<{
      publicCode: string;
      hasProfile: boolean;
      seedRedemptionResult: unknown;
    }>('/api/login', { method: 'POST', body: JSON.stringify(payload) }),

  loginWithRecoveryKey: (recoveryKey: string) =>
    apiRequest<{ publicCode: string; hasProfile: boolean }>('/api/login-with-recovery-key', {
      method: 'POST',
      body: JSON.stringify({ recoveryKey }),
    }),

  logout: () => apiRequest<{ ok: boolean }>('/api/logout', { method: 'POST', body: '{}' }),

  createSeed: () =>
    apiRequest<{ seedCode: string; giverPublicCode: string; expiresAt: string; createdAt: string }>(
      '/api/create-seed',
      { method: 'POST', body: '{}' }
    ),

  redeemSeed: (code: string) =>
    apiRequest<{
      redeemed: boolean;
      alreadyRedeemed: boolean;
      fullCircle: boolean;
      hops: number | null;
      message: string;
    }>('/api/redeem-seed', { method: 'POST', body: JSON.stringify({ code }) }),

  getAccount: () => apiRequest<AccountDetails>('/api/account'),

  updateName: (firstName: string) =>
    apiRequest<{ ok: boolean; firstName: string }>('/api/account', {
      method: 'PATCH',
      body: JSON.stringify({ firstName }),
    }),

  attachProfile: (payload: {
    firstName: string;
    email: string;
    password: string;
    isOver13: boolean;
    acceptedPrivacy: boolean;
  }) =>
    apiRequest<{ ok: boolean; hasProfile: boolean; firstName: string; email: string }>('/api/account', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAccount: () =>
    apiRequest<{ ok: boolean; status: string }>('/api/delete-account', { method: 'POST', body: '{}' }),

  getMyStats: () => apiRequest<MyStatsResponse>('/api/my-stats'),
  getMyTree: () => apiRequest<MyTreeResponse>('/api/my-tree'),
  getYearInReview: () => apiRequest<YearInReviewResponse>('/api/year-in-review'),
  getGlobalReview: () => apiRequest<GlobalReviewResponse>('/api/global-review'),

  getNotifications: () => apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
  markNotificationsRead: (id?: string) =>
    apiRequest<{ ok: boolean }>('/api/notifications', {
      method: 'POST',
      body: JSON.stringify(id ? { id } : {}),
    }),

  getDemo: () => apiRequest<DemoResponse>('/api/demo'),
};
