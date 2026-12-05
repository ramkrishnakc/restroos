import type { AuthUserDTO, OfflineSyncMutation, TenantThemeConfig } from '@restro/shared';
import { combineReducers } from 'redux';
import {
  AUTH_LOGIN_SUCCESS,
  AUTH_LOGOUT,
  AUTH_UPDATE_USER,
  NOTIF_SET_UNREAD,
  POS_ADD_ITEM,
  POS_CLEAR_CART,
  POS_REMOVE_ITEM,
  POS_SET_META,
  POS_UPDATE_QTY,
  SYNC_ENQUEUE,
  SYNC_REMOVE_IDS,
  SYNC_SET_LAST_RESULT,
  SYNC_SET_ONLINE,
  SYNC_SET_SIMULATED_OFFLINE,
  SYNC_SET_SYNCING,
  WORKSPACE_SET_ACTIVE_BRANCH,
  WORKSPACE_SET_BROADCASTS,
  WORKSPACE_SET_CONTEXT,
  WORKSPACE_SET_PERSPECTIVE,
  WORKSPACE_SET_THEME,
  type BranchRecord,
  type CartItem,
  type PlatformBroadcastItem,
  type TenantRecord,
} from './actions';

export interface AuthState {
  token: string | null;
  user: AuthUserDTO | null;
}

const initialAuthState: AuthState = {
  token: null,
  user: null,
};

export function authReducer(state: AuthState = initialAuthState, action: { type: string; payload?: unknown }): AuthState {
  switch (action.type) {
    case AUTH_LOGIN_SUCCESS: {
      const payload = action.payload as { token: string; user: AuthUserDTO };
      return { token: payload.token, user: payload.user };
    }
    case AUTH_UPDATE_USER: {
      if (!state.user) return state;
      return { ...state, user: { ...state.user, ...(action.payload as Partial<AuthUserDTO>) } };
    }
    case AUTH_LOGOUT:
      return initialAuthState;
    default:
      return state;
  }
}

export interface WorkspaceState {
  platformMode: boolean;
  tenant: TenantRecord | null;
  tenants: TenantRecord[];
  branches: BranchRecord[];
  activeBranchId: string;
  rolePerspective: string;
  activeBroadcasts: PlatformBroadcastItem[];
  theme: TenantThemeConfig;
}

const initialWorkspaceState: WorkspaceState = {
  platformMode: false,
  tenant: null,
  tenants: [],
  branches: [],
  activeBranchId: '',
  rolePerspective: 'SUPER_ADMIN',
  activeBroadcasts: [],
  theme: {
    presetName: 'atelier-emerald',
    accentPrimary: '#059669',
    accentHover: '#047857',
    mode: 'light',
    density: 'comfortable',
    brandTagline: 'Hospitality Operations Suite',
  },
};

export function workspaceReducer(
  state: WorkspaceState = initialWorkspaceState,
  action: { type: string; payload?: unknown },
): WorkspaceState {
  switch (action.type) {
    case WORKSPACE_SET_CONTEXT: {
      const p = action.payload as {
        platformMode?: boolean;
        tenant: TenantRecord | null;
        tenants?: TenantRecord[];
        branches: BranchRecord[];
        activeBranchId: string;
      };
      return {
        ...state,
        platformMode: typeof p.platformMode === 'boolean' ? p.platformMode : state.platformMode,
        tenant: p.tenant,
        tenants: p.tenants ?? state.tenants,
        branches: p.branches,
        activeBranchId: p.activeBranchId,
      };
    }
    case WORKSPACE_SET_ACTIVE_BRANCH:
      return { ...state, activeBranchId: action.payload as string };
    case WORKSPACE_SET_THEME:
      return { ...state, theme: action.payload as TenantThemeConfig };
    case WORKSPACE_SET_PERSPECTIVE:
      return { ...state, rolePerspective: action.payload as string };
    case WORKSPACE_SET_BROADCASTS:
      return { ...state, activeBroadcasts: (action.payload as PlatformBroadcastItem[]) ?? [] };
    case AUTH_LOGOUT:
      return initialWorkspaceState;
    default:
      return state;
  }
}

export interface PosState {
  items: CartItem[];
  serviceType: string;
  tableNumber: string;
  customerName: string;
}

const initialPosState: PosState = {
  items: [],
  serviceType: 'Dine-In',
  tableNumber: 'T-02',
  customerName: 'Walk-In Guest',
};

function buildCartLineKey(item: CartItem): string {
  if (item.cartLineKey) return item.cartLineKey;
  const modKey = (item.modifiers ?? [])
    .map((m) => `${m.groupName}:${m.optionName}`)
    .sort()
    .join('|');
  const noteKey = (item.notes ?? '').trim();
  return `${item.menuItemId}::${modKey}::${noteKey}`;
}

export function posReducer(state: PosState = initialPosState, action: { type: string; payload?: unknown }): PosState {
  switch (action.type) {
    case POS_ADD_ITEM: {
      const item = action.payload as CartItem;
      const lineKey = buildCartLineKey(item);
      const normalizedItem: CartItem = { ...item, cartLineKey: lineKey };
      const existing = state.items.find((i) => (i.cartLineKey || i.menuItemId) === lineKey);
      if (existing) {
        return {
          ...state,
          items: state.items.map((i) =>
            (i.cartLineKey || i.menuItemId) === lineKey ? { ...i, qty: i.qty + item.qty } : i,
          ),
        };
      }
      return { ...state, items: [...state.items, normalizedItem] };
    }
    case POS_UPDATE_QTY: {
      const { menuItemId, qty } = action.payload as { menuItemId: string; qty: number };
      if (qty <= 0) {
        return { ...state, items: state.items.filter((i) => (i.cartLineKey || i.menuItemId) !== menuItemId) };
      }
      return {
        ...state,
        items: state.items.map((i) => ((i.cartLineKey || i.menuItemId) === menuItemId ? { ...i, qty } : i)),
      };
    }
    case POS_REMOVE_ITEM:
      return { ...state, items: state.items.filter((i) => (i.cartLineKey || i.menuItemId) !== action.payload) };
    case POS_CLEAR_CART:
      return { ...state, items: [] };
    case POS_SET_META:
      return { ...state, ...(action.payload as Partial<PosState>) };
    case AUTH_LOGOUT:
      return initialPosState;
    default:
      return state;
  }
}

export interface SyncState {
  browserOnline: boolean;
  simulatedOffline: boolean;
  queue: OfflineSyncMutation[];
  isSyncing: boolean;
  lastSyncedAt: string | null;
  lastResults: Array<{ id: string; status: string; detail: string }>;
}

const OFFLINE_STORAGE_KEY = 'restroos_offline_queue_v1';

function loadSavedQueue(): OfflineSyncMutation[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveQueue(queue: OfflineSyncMutation[]) {
  try {
    window.localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage quota errors
  }
}

const initialSyncState: SyncState = {
  browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  simulatedOffline: false,
  queue: typeof window !== 'undefined' ? loadSavedQueue() : [],
  isSyncing: false,
  lastSyncedAt: null,
  lastResults: [],
};

export function syncReducer(state: SyncState = initialSyncState, action: { type: string; payload?: unknown }): SyncState {
  switch (action.type) {
    case SYNC_SET_ONLINE:
      return { ...state, browserOnline: Boolean(action.payload) };
    case SYNC_SET_SIMULATED_OFFLINE:
      return { ...state, simulatedOffline: Boolean(action.payload) };
    case SYNC_ENQUEUE: {
      const next = [...state.queue, action.payload as OfflineSyncMutation];
      saveQueue(next);
      return { ...state, queue: next };
    }
    case SYNC_REMOVE_IDS: {
      const idSet = new Set(action.payload as string[]);
      const next = state.queue.filter((m) => !idSet.has(m.id));
      saveQueue(next);
      return { ...state, queue: next };
    }
    case SYNC_SET_SYNCING:
      return { ...state, isSyncing: Boolean(action.payload) };
    case SYNC_SET_LAST_RESULT: {
      const p = action.payload as { syncedAt: string; results: Array<{ id: string; status: string; detail: string }> };
      return { ...state, lastSyncedAt: p.syncedAt, lastResults: p.results };
    }
    default:
      return state;
  }
}

export interface NotificationsState {
  unreadCount: number;
}

export function notificationsReducer(
  state: NotificationsState = { unreadCount: 0 },
  action: { type: string; payload?: unknown },
): NotificationsState {
  switch (action.type) {
    case NOTIF_SET_UNREAD:
      return { unreadCount: Number(action.payload) || 0 };
    case AUTH_LOGOUT:
      return { unreadCount: 0 };
    default:
      return state;
  }
}

export const rootReducer = combineReducers({
  auth: authReducer,
  workspace: workspaceReducer,
  pos: posReducer,
  sync: syncReducer,
  notifications: notificationsReducer,
});

export type RootState = ReturnType<typeof rootReducer>;
