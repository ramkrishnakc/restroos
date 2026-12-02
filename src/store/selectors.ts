import type { RootState } from './reducers';

export const selectAuthToken = (state: RootState) => state.auth.token;
export const selectAuthUser = (state: RootState) => state.auth.user;
export const selectIsAuthenticated = (state: RootState) => Boolean(state.auth.token && state.auth.user);

export const selectActiveTenant = (state: RootState) => state.workspace.tenant;
export const selectTenants = (state: RootState) => state.workspace.tenants;
export const selectBranches = (state: RootState) => state.workspace.branches;
export const selectActiveBranchId = (state: RootState) => state.workspace.activeBranchId;
export const selectActiveBranch = (state: RootState) =>
  state.workspace.branches.find((b) => b._id === state.workspace.activeBranchId) ?? null;

export const selectThemeConfig = (state: RootState) => state.workspace.theme;
export const selectRolePerspective = (state: RootState) => state.workspace.rolePerspective;

export const selectPosState = (state: RootState) => state.pos;
export const selectCartItems = (state: RootState) => state.pos.items;
export const selectCartSubtotal = (state: RootState) =>
  Number(state.pos.items.reduce((acc, item) => acc + item.qty * item.unitPrice, 0).toFixed(2));
export const selectCartItemCount = (state: RootState) =>
  state.pos.items.reduce((acc, item) => acc + item.qty, 0);

export const selectIsOnline = (state: RootState) => state.sync.browserOnline && !state.sync.simulatedOffline;
export const selectSyncState = (state: RootState) => state.sync;
export const selectOfflineQueue = (state: RootState) => state.sync.queue;

export const selectUnreadNotificationsCount = (state: RootState) => state.notifications.unreadCount;

export function selectHasPermission(state: RootState, permission: string): boolean {
  const perms = state.auth.user?.permissions ?? [];
  return perms.includes('platform:manage') || perms.includes(permission);
}
