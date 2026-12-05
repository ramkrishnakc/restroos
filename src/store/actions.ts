import {
  RESERVED_ROLE_KEYS,
  RoleKey,
  type AuthUserDTO,
  type OfflineSyncMutation,
  type SelectedModifierDTO,
  type TenantThemeConfig,
} from '@restro/shared';
import type { Dispatch } from 'redux';
import { apiClient } from '../services/api';

export interface TenantRecord {
  _id: string;
  name: string;
  slug: string;
  venueType: string;
  currency: string;
  currencySymbol?: string;
  timezone: string;
  taxRate: number;
  status: string;
  subscriptionPlan: string;
  themeConfig: TenantThemeConfig;
  featureMatrix?: Record<string, boolean>;
  legalName?: string;
  panNumber?: string;
  vatNumber?: string;
  fiscalYear?: string;
  vatRate?: number;
  serviceChargeRate?: number;
  irdInvoicePrefix?: string;
  irdCbmsEnabled?: boolean;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountTitle?: string;
  qrMerchantCode?: string;
  mobileBankingProvider?: string;
  mobileBankingNumber?: string;
}

export interface PlatformBroadcastItem {
  _id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  targetScope: 'ALL_TENANTS' | 'SPECIFIC_TENANTS';
  createdByName?: string;
  createdAt?: string;
  expiresAt?: string;
}

export interface BranchRecord {
  _id: string;
  tenantId: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  managerName: string;
  seatingCapacity: number;
  isFlagship: boolean;
  status: string;
}

export interface CartItem {
  cartLineKey?: string;
  menuItemId: string;
  name: string;
  sku: string;
  qty: number;
  unitPrice: number;
  kitchenStation: string;
  notes?: string;
  modifiers?: SelectedModifierDTO[];
  isTaxExempt?: boolean;
  taxRate?: number;
}

export const AUTH_LOGIN_SUCCESS = 'auth/LOGIN_SUCCESS' as const;
export const AUTH_LOGOUT = 'auth/LOGOUT' as const;
export const AUTH_UPDATE_USER = 'auth/UPDATE_USER' as const;

export const WORKSPACE_SET_CONTEXT = 'workspace/SET_CONTEXT' as const;
export const WORKSPACE_SET_ACTIVE_BRANCH = 'workspace/SET_ACTIVE_BRANCH' as const;
export const WORKSPACE_SET_THEME = 'workspace/SET_THEME' as const;
export const WORKSPACE_SET_PERSPECTIVE = 'workspace/SET_PERSPECTIVE' as const;
export const WORKSPACE_SET_BROADCASTS = 'workspace/SET_BROADCASTS' as const;

export const POS_ADD_ITEM = 'pos/ADD_ITEM' as const;
export const POS_UPDATE_QTY = 'pos/UPDATE_QTY' as const;
export const POS_REMOVE_ITEM = 'pos/REMOVE_ITEM' as const;
export const POS_CLEAR_CART = 'pos/CLEAR_CART' as const;
export const POS_SET_META = 'pos/SET_META' as const;

export const SYNC_SET_ONLINE = 'sync/SET_ONLINE' as const;
export const SYNC_SET_SIMULATED_OFFLINE = 'sync/SET_SIMULATED_OFFLINE' as const;
export const SYNC_ENQUEUE = 'sync/ENQUEUE' as const;
export const SYNC_REMOVE_IDS = 'sync/REMOVE_IDS' as const;
export const SYNC_SET_SYNCING = 'sync/SET_SYNCING' as const;
export const SYNC_SET_LAST_RESULT = 'sync/SET_LAST_RESULT' as const;

export const NOTIF_SET_UNREAD = 'notifications/SET_UNREAD' as const;

export function loginSuccessAction(token: string, user: AuthUserDTO) {
  return { type: AUTH_LOGIN_SUCCESS, payload: { token, user } };
}

export function logoutAction() {
  return { type: AUTH_LOGOUT };
}

export function logoutThunk() {
  return async (dispatch: Dispatch) => {
    try {
      await apiClient.post('/auth/logout').catch(() => {});
    } finally {
      dispatch(logoutAction());
    }
  };
}

export function updateUserAction(user: Partial<AuthUserDTO>) {
  return { type: AUTH_UPDATE_USER, payload: user };
}

export function setWorkspaceContextAction(payload: {
  platformMode?: boolean;
  tenant: TenantRecord | null;
  tenants?: TenantRecord[];
  branches: BranchRecord[];
  activeBranchId: string;
}) {
  return { type: WORKSPACE_SET_CONTEXT, payload };
}

export function setActiveBranchAction(branchId: string) {
  return { type: WORKSPACE_SET_ACTIVE_BRANCH, payload: branchId };
}

export function setThemeAction(theme: TenantThemeConfig) {
  return { type: WORKSPACE_SET_THEME, payload: theme };
}

export function setRolePerspectiveAction(roleKey: string) {
  return { type: WORKSPACE_SET_PERSPECTIVE, payload: roleKey };
}

export function setActiveBroadcastsAction(broadcasts: PlatformBroadcastItem[]) {
  return { type: WORKSPACE_SET_BROADCASTS, payload: broadcasts };
}

export function posAddCartItemAction(item: CartItem) {
  return { type: POS_ADD_ITEM, payload: item };
}

export function posUpdateCartQtyAction(menuItemId: string, qty: number) {
  return { type: POS_UPDATE_QTY, payload: { menuItemId, qty } };
}

export function posRemoveCartItemAction(menuItemId: string) {
  return { type: POS_REMOVE_ITEM, payload: menuItemId };
}

export function posClearCartAction() {
  return { type: POS_CLEAR_CART };
}

export function posSetMetaAction(meta: { serviceType?: string; tableNumber?: string; customerName?: string }) {
  return { type: POS_SET_META, payload: meta };
}

export function setOnlineStatusAction(isOnline: boolean) {
  return { type: SYNC_SET_ONLINE, payload: isOnline };
}

export function setSimulatedOfflineAction(simulated: boolean) {
  return { type: SYNC_SET_SIMULATED_OFFLINE, payload: simulated };
}

export function enqueueOfflineMutationAction(mutation: OfflineSyncMutation) {
  return { type: SYNC_ENQUEUE, payload: mutation };
}

export function removeSyncedMutationsAction(ids: string[]) {
  return { type: SYNC_REMOVE_IDS, payload: ids };
}

export const DEFAULT_PLATFORM_THEME: TenantThemeConfig = {
  presetName: 'atelier-emerald',
  accentPrimary: '#059669',
  accentHover: '#047857',
  mode: 'light',
  density: 'comfortable',
  brandTagline: 'Global Hospitality Platform Governance',
};

export function fetchWorkspaceContext() {
  return async (dispatch: Dispatch) => {
    const [meRes, tenantsRes, broadcastsRes] = await Promise.all([
      apiClient.get('/auth/me'),
      apiClient.get('/platform/tenants?limit=50'),
      apiClient.get('/platform/broadcasts?scope=active').catch(() => ({ data: { items: [] } })),
    ]);
    const { user, tenant, branches, platformMode } = meRes.data;
    const isPlatformMode = Boolean(platformMode || (user?.roleKey === RoleKey.SUPER_ADMIN && !tenant));
    const tenants = tenantsRes.data.items ?? (tenant ? [tenant] : []);
    const hasAllBranches = Boolean(user.hasAllBranchAccess);
    const defaultBranchId = isPlatformMode
      ? ''
      : !hasAllBranches
        ? user.branchId || branches[0]?._id || ''
        : '';

    dispatch(updateUserAction(user));
    dispatch(
      setWorkspaceContextAction({
        platformMode: isPlatformMode,
        tenant: isPlatformMode ? null : tenant,
        tenants,
        branches: isPlatformMode ? [] : branches,
        activeBranchId: defaultBranchId,
      }),
    );
    dispatch(setActiveBroadcastsAction(broadcastsRes.data?.items ?? []));
    if (isPlatformMode) {
      dispatch(setThemeAction(DEFAULT_PLATFORM_THEME));
      dispatch(setRolePerspectiveAction(RoleKey.SUPER_ADMIN));
    } else {
      if (tenant?.themeConfig) {
        dispatch(setThemeAction(tenant.themeConfig));
      }
      const perspective =
        user.roleKey === RoleKey.SUPER_ADMIN
          ? RoleKey.TENANT_ADMIN
          : RESERVED_ROLE_KEYS.includes(user.roleKey)
            ? user.roleKey
            : 'CUSTOM';
      dispatch(setRolePerspectiveAction(perspective));
    }
  };
}

export function switchToPlatformModeThunk() {
  return async (dispatch: Dispatch) => {
    const [meRes, tenantsRes, broadcastsRes] = await Promise.all([
      apiClient.get('/auth/me', { headers: { 'x-tenant-id': '__PLATFORM__' } }),
      apiClient.get('/platform/tenants?limit=50', { headers: { 'x-tenant-id': '__PLATFORM__' } }),
      apiClient
        .get('/platform/broadcasts?scope=active', { headers: { 'x-tenant-id': '__PLATFORM__' } })
        .catch(() => ({ data: { items: [] } })),
    ]);
    const { user } = meRes.data;
    const tenants = tenantsRes.data.items ?? [];
    dispatch(updateUserAction({ ...user, activeTenantId: '' }));
    dispatch(
      setWorkspaceContextAction({
        platformMode: true,
        tenant: null,
        tenants,
        branches: [],
        activeBranchId: '',
      }),
    );
    dispatch(setActiveBroadcastsAction(broadcastsRes.data?.items ?? []));
    dispatch(setThemeAction(DEFAULT_PLATFORM_THEME));
    dispatch(setRolePerspectiveAction(RoleKey.SUPER_ADMIN));
  };
}

export function switchTenantThunk(tenantId: string) {
  return async (dispatch: Dispatch) => {
    const [meRes, tenantsRes, broadcastsRes] = await Promise.all([
      apiClient.get('/auth/me', { headers: { 'x-tenant-id': tenantId } }),
      apiClient.get('/platform/tenants?limit=50', { headers: { 'x-tenant-id': tenantId } }),
      apiClient
        .get('/platform/broadcasts?scope=active', { headers: { 'x-tenant-id': tenantId } })
        .catch(() => ({ data: { items: [] } })),
    ]);
    const { user, tenant, branches } = meRes.data;
    const tenants = tenantsRes.data.items ?? [];
    dispatch(updateUserAction({ ...user, activeTenantId: tenantId }));
    dispatch(
      setWorkspaceContextAction({
        platformMode: false,
        tenant,
        tenants,
        branches,
        activeBranchId: '',
      }),
    );
    dispatch(setActiveBroadcastsAction(broadcastsRes.data?.items ?? []));
    if (tenant?.themeConfig) {
      dispatch(setThemeAction(tenant.themeConfig));
    }
    if (user?.roleKey === RoleKey.SUPER_ADMIN) {
      dispatch(setRolePerspectiveAction(RoleKey.TENANT_ADMIN));
    }
  };
}

export function fetchUnreadNotificationsThunk() {
  return async (dispatch: Dispatch) => {
    try {
      const res = await apiClient.get('/governance/notifications?limit=1&unreadOnly=true');
      dispatch({ type: NOTIF_SET_UNREAD, payload: res.data.unreadCount ?? 0 });
    } catch {
      // ignore transient network errors when offline
    }
  };
}

export function syncOfflineQueueThunk(queue: OfflineSyncMutation[]) {
  return async (dispatch: Dispatch) => {
    if (queue.length === 0) return { synced: 0, results: [] };
    dispatch({ type: SYNC_SET_SYNCING, payload: true });
    try {
      const res = await apiClient.post('/governance/sync', { mutations: queue });
      const results = (res.data.results ?? []) as Array<{ id: string; status: string; detail: string }>;
      const doneIds = results.filter((r) => r.status === 'synced' || r.status === 'skipped').map((r) => r.id);
      if (doneIds.length > 0) {
        dispatch(removeSyncedMutationsAction(doneIds));
      }
      dispatch({ type: SYNC_SET_LAST_RESULT, payload: { syncedAt: res.data.syncedAt, results } });
      return res.data;
    } finally {
      dispatch({ type: SYNC_SET_SYNCING, payload: false });
    }
  };
}
