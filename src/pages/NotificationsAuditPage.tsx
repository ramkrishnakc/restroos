import type { PaginationMeta } from '@restro/shared';
import { CheckCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { fetchUnreadNotificationsThunk } from '../store/actions';
import { selectActiveTenant } from '../store/selectors';

interface NotifRow { _id: string; title: string; message: string; severity: string; module: string; isRead: boolean; createdAt: string; }
interface AuditRow { _id: string; actorName: string; actorRole: string; action: string; resource: string; resourceId: string; summary: string; createdAt: string; }
interface LogRow { _id: string; level: string; module: string; message: string; latencyMs: number; route: string; createdAt: string; }

export function NotificationsAuditPage() {
  const dispatch = useAppDispatch();
  const tenant = useAppSelector(selectActiveTenant);
  const [tab, setTab] = useState<'notifications' | 'audit' | 'logs'>('notifications');
  const [notifs, setNotifs] = useState<NotifRow[]>([]);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const loadData = () => {
    setLoading(true);
    if (tab === 'notifications') {
      apiClient
        .get('/governance/notifications', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: filter !== 'All' ? filter : undefined,
            sortBy,
            sortOrder,
          },
        })
        .then((res) => {
          setNotifs(res.data.items ?? []);
          setMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    } else if (tab === 'audit') {
      apiClient
        .get('/governance/audit', {
          params: {
            page,
            limit: 12,
            search: search || undefined,
            status: filter !== 'All' ? filter : undefined,
            sortBy,
            sortOrder,
          },
        })
        .then((res) => {
          setAudits(res.data.items ?? []);
          setMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    } else {
      apiClient
        .get('/governance/logs', {
          params: {
            page,
            limit: 12,
            search: search || undefined,
            status: filter !== 'All' ? filter : undefined,
            sortBy,
            sortOrder,
          },
        })
        .then((res) => {
          setLogs(res.data.items ?? []);
          setMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadData();
  }, [tab, page, search, filter, sortBy, sortOrder, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const markRead = async (id: string) => {
    await apiClient.patch(`/governance/notifications/${id}/read`);
    dispatch(fetchUnreadNotificationsThunk() as never);
    loadData();
  };

  const markAllRead = async () => {
    await apiClient.post('/governance/notifications/read-all');
    dispatch(fetchUnreadNotificationsThunk() as never);
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications, Audit Trail & System Logs"
        subtitle="Operational alerts, immutable user accountability records, and API diagnostic event logs."
        actions={
          tab === 'notifications' ? (
            <button type="button" onClick={markAllRead} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
              <CheckCheck className="w-4 h-4" />
              <span>Mark All Read</span>
            </button>
          ) : undefined
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {[
          { id: 'notifications', label: 'Notifications' },
          { id: 'audit', label: 'Audit Trail' },
          { id: 'logs', label: 'Application Logs' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id as typeof tab);
              setFilter('All');
              setPage(1);
              setSearch('');
              setSortBy('createdAt');
              setSortOrder('desc');
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === t.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'notifications' && (
        <DataTable
          rows={notifs}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          filterOptions={['All', 'Unread', 'Read', 'Critical', 'Warning']}
          activeFilter={filter}
          onFilterChange={(v) => { setFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          columns={[
            { key: 'title', label: 'Alert', sortable: true, render: (r) => <div><div className={`font-medium ${r.isRead ? 'text-slate-500' : 'text-slate-900 dark:text-slate-100'}`}>{r.title}</div><div className="text-xs text-slate-500">{r.message}</div></div> },
            { key: 'module', label: 'Module', sortable: true, render: (r) => <span className="text-xs">{r.module}</span> },
            { key: 'severity', label: 'Severity', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.severity === 'critical' ? 'text-red-600' : r.severity === 'warning' ? 'text-amber-600' : 'text-slate-600'}`}>{r.severity}</span> },
            {
              key: 'isRead',
              label: 'State',
              align: 'right',
              sortable: true,
              render: (r) =>
                r.isRead ? (
                  <span className="text-xs text-slate-400">Read</span>
                ) : (
                  <button type="button" onClick={() => markRead(r._id)} className="text-xs font-medium text-accent hover:underline">
                    Mark Read
                  </button>
                ),
            },
          ]}
        />
      )}

      {tab === 'audit' && (
        <DataTable
          rows={audits}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          filterOptions={['All', 'CREATE', 'UPDATE', 'DELETE', 'RECONCILE', 'SYNC', 'REFUND']}
          activeFilter={filter}
          onFilterChange={(v) => { setFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          columns={[
            { key: 'createdAt', label: 'Timestamp', sortable: true, render: (r) => <span className="font-mono text-xs">{new Date(r.createdAt).toLocaleString()}</span> },
            { key: 'actorName', label: 'Actor', sortable: true, render: (r) => <div><div className="font-medium">{r.actorName}</div><div className="text-xs text-slate-500">{r.actorRole}</div></div> },
            { key: 'action', label: 'Action', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.action}</span> },
            { key: 'resource', label: 'Resource', sortable: true, render: (r) => <span className="text-xs">{r.resource} {r.resourceId ? `(${r.resourceId})` : ''}</span> },
            { key: 'summary', label: 'Detail', sortable: true, render: (r) => <span className="text-xs text-slate-600 dark:text-slate-400">{r.summary}</span> },
          ]}
        />
      )}

      {tab === 'logs' && (
        <DataTable
          rows={logs}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          filterOptions={['All', 'INFO', 'WARN', 'ERROR']}
          activeFilter={filter}
          onFilterChange={(v) => { setFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          columns={[
            { key: 'createdAt', label: 'Timestamp', sortable: true, render: (r) => <span className="font-mono text-xs">{new Date(r.createdAt).toLocaleString()}</span> },
            { key: 'level', label: 'Level', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.level}</span> },
            { key: 'module', label: 'Module', sortable: true, render: (r) => <span className="text-xs">{r.module}</span> },
            { key: 'message', label: 'Event', render: (r) => <span className="text-xs">{r.message}</span> },
            { key: 'latencyMs', label: 'Duration', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs">{r.latencyMs}ms</span> },
          ]}
        />
      )}
    </div>
  );
}
