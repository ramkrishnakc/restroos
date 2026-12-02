import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAppDispatch, useAppSelector } from '../store';
import { setSimulatedOfflineAction, syncOfflineQueueThunk } from '../store/actions';
import { selectIsOnline, selectSyncState } from '../store/selectors';

export function OfflineSyncPage() {
  const dispatch = useAppDispatch();
  const isOnline = useAppSelector(selectIsOnline);
  const syncState = useAppSelector(selectSyncState);

  const handleSyncNow = async () => {
    if (!isOnline || syncState.queue.length === 0) return;
    await dispatch(syncOfflineQueueThunk(syncState.queue) as never);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Offline Resilience & Sync Queue"
        subtitle="Continue ringing POS orders, updating table status, and adjusting inventory counts without internet; replay idempotently on reconnect."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => dispatch(setSimulatedOfflineAction(!syncState.simulatedOffline))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {syncState.simulatedOffline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              <span>{syncState.simulatedOffline ? 'Restore Online Mode' : 'Simulate Offline Mode'}</span>
            </button>
            <button
              type="button"
              disabled={!isOnline || syncState.queue.length === 0 || syncState.isSyncing}
              onClick={handleSyncNow}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncState.isSyncing ? 'animate-spin' : ''}`} />
              <span>{syncState.isSyncing ? 'Syncing...' : `Sync Queue (${syncState.queue.length})`}</span>
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Connectivity State</div>
          <div className={`mt-1 text-xl font-semibold ${isOnline ? 'text-emerald-600' : 'text-amber-600'}`}>
            {isOnline ? 'Online & Connected' : 'Offline Mode Active'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Browser: {syncState.browserOnline ? 'Reachable' : 'Disconnected'} · Simulation: {syncState.simulatedOffline ? 'On' : 'Off'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Pending Local Mutations</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{syncState.queue.length} queued</div>
          <div className="mt-1 text-xs text-slate-500">Stored safely in browser persistence</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Last Successful Sync</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums">
            {syncState.lastSyncedAt ? new Date(syncState.lastSyncedAt).toLocaleTimeString() : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Idempotent conflict-safe replay</div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Pending Outbox Operations</h2>
        </div>
        {syncState.queue.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Queue is empty. Toggle "Simulate Offline Mode" above, then place a POS order or cycle a table status to test local queueing and sync replay.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {syncState.queue.map((mut) => (
              <div key={mut.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {mut.entity} · {mut.action}
                  </div>
                  <div className="text-slate-500 font-mono mt-0.5">{mut.id} · {new Date(mut.createdAt).toLocaleTimeString()}</div>
                </div>
                <span className="text-amber-600 font-medium">Awaiting Sync</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {syncState.lastResults.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
          <h3 className="text-sm font-semibold">Last Sync Batch Results</h3>
          {syncState.lastResults.map((res) => (
            <div key={res.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
              <span className="font-mono">{res.id}</span>
              <span className="text-slate-600 dark:text-slate-400">{res.detail}</span>
              <span className="font-medium text-emerald-600 capitalize">{res.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
