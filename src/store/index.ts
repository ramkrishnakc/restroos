import { ALL_BRANCH_ROLES, RoleKey } from '@restro/shared';
import { configureStore } from '@reduxjs/toolkit';
import { type TypedUseSelectorHook, useDispatch, useSelector } from 'react-redux';
import { bindStoreGetters, bindUnauthorizedHandler } from '../services/api';
import { logoutAction } from './actions';
import { rootReducer, type RootState } from './reducers';

export const store = configureStore({
  reducer: rootReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }),
});

bindStoreGetters(
  () => store.getState().auth.token,
  () => {
    const state = store.getState();
    const user = state.auth.user;
    if (user?.roleKey === RoleKey.SUPER_ADMIN) {
      if (state.workspace.platformMode || !state.workspace.tenant?._id) {
        return '__PLATFORM__';
      }
      return state.workspace.tenant._id;
    }
    return state.workspace.tenant?._id ?? user?.tenantId ?? null;
  },
  () => {
    const state = store.getState();
    const user = state.auth.user;
    if (!user) return null;
    if (user.roleKey === RoleKey.SUPER_ADMIN && (state.workspace.platformMode || !state.workspace.tenant?._id)) {
      return null;
    }
    const hasAll =
      typeof user.hasAllBranchAccess === 'boolean'
        ? user.hasAllBranchAccess
        : ALL_BRANCH_ROLES.includes(user.roleKey);
    if (hasAll) {
      return state.workspace.activeBranchId || 'ALL';
    }
    return user.branchId || state.workspace.activeBranchId || null;
  },
);

bindUnauthorizedHandler(() => {
  if (store.getState().auth.token) {
    store.dispatch(logoutAction());
  }
});

export type AppDispatch = typeof store.dispatch;
export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
