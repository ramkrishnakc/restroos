import type { PaginationMeta } from '@restro/shared';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Edit2, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant, selectHasPermission, selectIsSuperAdmin } from '../store/selectors';

interface IntegrationRow {
  _id: string;
  scope?: 'platform' | 'tenant';
  providerKey: string;
  displayName: string;
  category: string;
  webhookUrl: string;
  accountIdentifier: string;
  isEnabled: boolean;
  syncStatus: string;
  lastSyncedAt?: string;
}

export function IntegrationsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const canManage = useAppSelector((s) => selectHasPermission(s, 'integrations:manage'));

  const [items, setItems] = useState<IntegrationRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'platform' | 'tenant'>(
    isSuperAdmin ? 'all' : 'tenant',
  );
  const [statusFilter, setStatusFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [scope, setScope] = useState<'platform' | 'tenant'>('tenant');
  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState('Online Delivery');
  const [webhookUrl, setWebhookUrl] = useState('https://api.example.com/webhooks/restro');
  const [accountIdentifier, setAccountIdentifier] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/platform/integrations', {
        params: {
          page,
          limit: 8,
          scope: isSuperAdmin ? scopeFilter : 'tenant',
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          category: categoryFilter !== 'All' ? categoryFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setItems(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [tenant?._id, page, scopeFilter, search, statusFilter, categoryFilter, sortBy, sortOrder, isSuperAdmin]);

  const toggle = async (row: IntegrationRow) => {
    await apiClient.patch(`/platform/integrations/${row._id}`, { isEnabled: !row.isEnabled });
    loadData();
  };

  const openCreate = () => {
    setEditingId(null);
    setScope(isSuperAdmin ? 'platform' : 'tenant');
    setDisplayName('');
    setCategory('Online Delivery');
    setWebhookUrl('https://api.example.com/webhooks/restro');
    setAccountIdentifier('');
    setErrorMsg('');
    setModalOpen(true);
  };

  const openEdit = (row: IntegrationRow) => {
    setEditingId(row._id);
    setScope(row.scope === 'platform' ? 'platform' : 'tenant');
    setDisplayName(row.displayName);
    setCategory(row.category);
    setWebhookUrl(row.webhookUrl || '');
    setAccountIdentifier(row.accountIdentifier || '');
    setErrorMsg('');
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const payload = {
        displayName,
        category,
        webhookUrl,
        accountIdentifier,
        ...(isSuperAdmin && !editingId ? { scope } : {}),
      };
      if (editingId) {
        await apiClient.patch(`/platform/integrations/${editingId}`, payload);
      } else {
        await apiClient.post('/platform/integrations', payload);
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      const maybe = err as { response?: { data?: { message?: string } } };
      setErrorMsg(maybe?.response?.data?.message || 'Failed to save connector.');
    }
  };

  const handleDelete = async (row: IntegrationRow) => {
    await apiClient.delete(`/platform/integrations/${row._id}`);
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Third-Party Integrations"
        subtitle={
          isSuperAdmin
            ? 'Configure global platform connectors and tenant-level payment, delivery, and accounting integrations.'
            : 'Connect payment gateways, delivery aggregators, accounting ledgers, and guest SMS services.'
        }
        actions={
          canManage ? (
            <button
              type="button"
              onClick={openCreate}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Add Integration</span>
            </button>
          ) : undefined
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search connectors, accounts..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          {isSuperAdmin && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['all', 'platform', 'tenant'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => {
                    setScopeFilter(sc);
                    setPage(1);
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                    scopeFilter === sc
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {sc === 'all' ? 'All Scopes' : sc}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {['All', 'Connected', 'Paused'].map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  setStatusFilter(opt);
                  setPage(1);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  statusFilter === opt
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <option value="All">All Categories</option>
            <option value="Online Delivery">Online Delivery</option>
            <option value="Payments">Payments</option>
            <option value="Accounting">Accounting</option>
            <option value="Messaging">Messaging</option>
            <option value="Operations">Operations</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <option value="createdAt">Sort: Created</option>
            <option value="displayName">Sort: Name</option>
            <option value="category">Sort: Category</option>
            <option value="syncStatus">Sort: Status</option>
            <option value="lastSyncedAt">Sort: Last Sync</option>
          </select>
          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            {sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
            <span>{sortOrder.toUpperCase()}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
          No integrations match the active filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const isPlatformScoped = item.scope === 'platform';
            const canEditRow = canManage && (!isPlatformScoped || isSuperAdmin);
            return (
              <div
                key={item._id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded uppercase ${
                          isPlatformScoped
                            ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {isPlatformScoped ? 'Platform' : 'Tenant'}
                      </span>
                      <span>
                        {item.category} · {item.accountIdentifier || item.providerKey}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1">
                      {item.displayName}
                    </h3>
                    <div className="text-xs font-mono text-slate-400 mt-1 break-all">{item.webhookUrl}</div>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      item.isEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {item.isEnabled ? 'Connected' : 'Paused'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs text-slate-500 font-mono">
                    {item.lastSyncedAt ? `Last sync ${new Date(item.lastSyncedAt).toLocaleTimeString()}` : 'Never synced'}
                  </span>
                  <div className="flex items-center gap-2">
                    {canEditRow && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg inline-flex items-center gap-1"
                        >
                          <Edit2 className="w-3 h-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="px-2.5 py-1.5 text-xs font-medium border border-rose-200 dark:border-rose-900 text-rose-600 rounded-lg inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => toggle(item)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            item.isEnabled
                              ? 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              : 'btn-accent border-transparent'
                          }`}
                        >
                          {item.isEnabled ? 'Pause' : 'Enable'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {meta && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-slate-500">
          <span className="tabular-nums">
            Showing page <strong className="text-slate-900 dark:text-slate-100">{meta.page}</strong> of{' '}
            <strong className="text-slate-900 dark:text-slate-100">{meta.totalPages}</strong> ·{' '}
            <strong className="text-slate-900 dark:text-slate-100">{meta.total}</strong> total connectors
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={meta.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Previous
            </button>
            <button
              type="button"
              disabled={meta.page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Third-Party Connector' : 'Add Third-Party Connector'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {errorMsg && <div className="text-xs text-rose-600">{errorMsg}</div>}
          {isSuperAdmin && !editingId && (
            <div>
              <label className="block text-xs font-medium mb-1">Connector Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as 'platform' | 'tenant')}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="platform">Global Platform (Shared across RestroOS)</option>
                <option value="tenant">Active Tenant ({tenant?.name ?? 'Current Workspace'})</option>
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium mb-1">Provider Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Toast Kitchen Printer Hub"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Account / Store ID</label>
              <input
                type="text"
                value={accountIdentifier}
                onChange={(e) => setAccountIdentifier(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Public Webhook URL</label>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingId ? 'Save Changes' : 'Connect'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

