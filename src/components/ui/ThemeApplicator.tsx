import { useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '../../store';
import { setOnlineStatusAction, syncOfflineQueueThunk } from '../../store/actions';
import { selectIsAuthenticated, selectSyncState, selectThemeConfig } from '../../store/selectors';

export function ThemeApplicator() {
  const theme = useAppSelector(selectThemeConfig);
  const syncState = useAppSelector(selectSyncState);
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const dispatch = useAppDispatch();

  useEffect(() => {
    const root = document.documentElement;
    if (theme.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.setProperty('--accent-primary', theme.accentPrimary);
    root.style.setProperty('--accent-hover', theme.accentHover);
    root.style.setProperty(
      '--accent-soft',
      theme.mode === 'dark' ? `${theme.accentPrimary}29` : `${theme.accentPrimary}18`,
    );
  }, [theme]);

  useEffect(() => {
    const handleOnline = () => {
      dispatch(setOnlineStatusAction(true));
      if (isAuthenticated && !syncState.simulatedOffline && syncState.queue.length > 0) {
        dispatch(syncOfflineQueueThunk(syncState.queue) as never);
      }
    };
    const handleOffline = () => {
      dispatch(setOnlineStatusAction(false));
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [dispatch, isAuthenticated, syncState.queue, syncState.simulatedOffline]);

  return null;
}
