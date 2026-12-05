import { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, MessageSquare, Plus, Send, ShieldAlert } from 'lucide-react';
import { DataTable, type DataColumn } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectBranches,
  selectHasAllBranchAccess,
  selectHasPermission,
  selectIsSuperAdmin,
  selectTenants,
} from '../store/selectors';

interface TicketComment {
  authorName: string;
  authorRole: string;
  isPlatformStaff: boolean;
  message: string;
  createdAt: string;
}

interface BranchOption {
  _id: string;
  name: string;
  code: string;
}

interface SupportTicketRow {
  _id: string;
  tenantId: string;
  tenantName: string;
  branchId?: string;
  branchName?: string;
  branchCode?: string;
  ticketNumber: string;
  subject: string;
  description: string;
  category: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Open' | 'In Progress' | 'Waiting on Tenant' | 'Resolved' | 'Closed';
  createdByName: string;
  createdByEmail: string;
  assignedToName: string;
  resolutionSummary?: string;
  comments: TicketComment[];
  createdAt: string;
  updatedAt: string;
}

interface TicketSummary {
  open: number;
  inProgress: number;
  resolved: number;
  urgent: number;
}

const CATEGORIES = [
  'Technical',
  'Billing',
  'Access & Roles',
  'Integrations',
  'Security',
  'Account',
  'Operations',
  'Feature Request',
  'Other',
] as const;
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
const STATUSES = ['Open', 'In Progress', 'Waiting on Tenant', 'Resolved', 'Closed'] as const;

export function SupportHelpDeskPage() {
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const canWrite = useAppSelector((s) => selectHasPermission(s, 'support:write'));
  const authUser = useAppSelector(selectAuthUser);
  const activeTenant = useAppSelector(selectActiveTenant);
  const tenants = useAppSelector(selectTenants);
  const workspaceBranches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const hasAllBranchAccess = useAppSelector(selectHasAllBranchAccess);

  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [summary, setSummary] = useState<TicketSummary>({ open: 0, inProgress: 0, resolved: 0, urgent: 0 });
  const [meta, setMeta] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [tenantFilter, setTenantFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState(
    !hasAllBranchAccess && !isSuperAdmin && authUser?.branchId ? authUser.branchId : 'ALL',
  );
  const [filterBranches, setFilterBranches] = useState<BranchOption[]>([]);
  const [formBranches, setFormBranches] = useState<BranchOption[]>([]);
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    tenantId: activeTenant?._id ?? tenants[0]?._id ?? '',
    branchId: !hasAllBranchAccess && authUser?.branchId ? authUser.branchId : activeBranchId || '',
    subject: '',
    category: 'Technical',
    priority: 'Medium',
    description: '',
  });

  const [selectedTicket, setSelectedTicket] = useState<SupportTicketRow | null>(null);
  const [replyText, setReplyText] = useState('');
  const [triageForm, setTriageForm] = useState({
    status: 'Open',
    priority: 'Medium',
    assignedToName: '',
    resolutionSummary: '',
  });
  const [updating, setUpdating] = useState(false);

  // Load branch choices for filter bar
  useEffect(() => {
    if (isSuperAdmin) {
      const targetTenant = tenantFilter !== 'ALL' ? tenantFilter : activeTenant?._id;
      if (!targetTenant) {
        setFilterBranches([]);
        return;
      }
      apiClient
        .get('/platform/branches', { params: { tenantId: targetTenant, limit: 50 } })
        .then((res) => setFilterBranches(res.data?.items ?? []))
        .catch(() => setFilterBranches([]));
    } else {
      setFilterBranches(workspaceBranches.map((b) => ({ _id: b._id, name: b.name, code: b.code })));
    }
  }, [isSuperAdmin, tenantFilter, activeTenant?._id, workspaceBranches]);

  // Load branch choices for Create Modal
  useEffect(() => {
    if (isSuperAdmin) {
      const tid = form.tenantId || activeTenant?._id || tenants[0]?._id;
      if (!tid) {
        setFormBranches([]);
        return;
      }
      apiClient
        .get('/platform/branches', { params: { tenantId: tid, limit: 50 } })
        .then((res) => {
          const list = (res.data?.items ?? []) as BranchOption[];
          setFormBranches(list);
          setForm((prev) => ({
            ...prev,
            branchId: list.some((b) => b._id === prev.branchId) ? prev.branchId : list[0]?._id ?? '',
          }));
        })
        .catch(() => setFormBranches([]));
    } else {
      const list = workspaceBranches.map((b) => ({ _id: b._id, name: b.name, code: b.code }));
      setFormBranches(list);
      if (!hasAllBranchAccess && authUser?.branchId) {
        setForm((prev) => ({ ...prev, branchId: authUser.branchId ?? '' }));
      } else if (!form.branchId && (activeBranchId || list[0]?._id)) {
        setForm((prev) => ({ ...prev, branchId: activeBranchId || list[0]?._id || '' }));
      }
    }
  }, [isSuperAdmin, form.tenantId, activeTenant?._id, tenants, workspaceBranches, hasAllBranchAccess, authUser?.branchId, activeBranchId]);

  const effectiveBranchFilter =
    !hasAllBranchAccess && !isSuperAdmin && authUser?.branchId ? authUser.branchId : branchFilter;

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '15',
      });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (isSuperAdmin && tenantFilter !== 'ALL') params.set('tenantId', tenantFilter);
      if (effectiveBranchFilter && effectiveBranchFilter !== 'ALL') params.set('branchId', effectiveBranchFilter);

      const res = await apiClient.get(`/platform/support-tickets?${params.toString()}`);
      setTickets(res.data.items ?? []);
      setMeta(res.data.meta ?? { page: 1, limit: 15, total: 0, totalPages: 1 });
      setSummary(res.data.summary ?? { open: 0, inProgress: 0, resolved: 0, urgent: 0 });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to load support tickets.');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, isSuperAdmin, tenantFilter, effectiveBranchFilter]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    const nextTid = activeTenant?._id ?? tenants[0]?._id ?? '';
    if (nextTid && !form.tenantId) {
      setForm((prev) => ({ ...prev, tenantId: nextTid }));
    }
  }, [activeTenant?._id, tenants, form.tenantId]);

  const openDetailModal = (ticket: SupportTicketRow) => {
    setSelectedTicket(ticket);
    setReplyText('');
    setTriageForm({
      status: ticket.status,
      priority: ticket.priority,
      assignedToName: ticket.assignedToName || 'Platform Support',
      resolutionSummary: ticket.resolutionSummary || '',
    });
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subject.trim() || !form.description.trim()) {
      setError('Subject and detailed description are required.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await apiClient.post('/platform/support-tickets', {
        tenantId: isSuperAdmin && form.tenantId ? form.tenantId : undefined,
        branchId: form.branchId || undefined,
        subject: form.subject.trim(),
        category: form.category,
        priority: form.priority,
        description: form.description.trim(),
      });
      setCreateOpen(false);
      setForm({
        tenantId: activeTenant?._id ?? tenants[0]?._id ?? '',
        branchId: !hasAllBranchAccess && authUser?.branchId ? authUser.branchId : activeBranchId || formBranches[0]?._id || '',
        subject: '',
        category: 'Technical',
        priority: 'Medium',
        description: '',
      });
      await loadTickets();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Unable to submit support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateTicket = async (overrideStatus?: string) => {
    if (!selectedTicket) return;
    setUpdating(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {};
      if (replyText.trim()) payload.comment = replyText.trim();
      if (isSuperAdmin) {
        payload.status = overrideStatus ?? triageForm.status;
        payload.priority = triageForm.priority;
        payload.assignedToName = triageForm.assignedToName;
        payload.resolutionSummary = triageForm.resolutionSummary;
      } else if (overrideStatus) {
        payload.status = overrideStatus;
      }

      const res = await apiClient.patch(`/platform/support-tickets/${selectedTicket._id}`, payload);
      setSelectedTicket(res.data);
      setReplyText('');
      await loadTickets();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Unable to update support ticket.');
    } finally {
      setUpdating(false);
    }
  };

  const priorityBadge = (priority: SupportTicketRow['priority']) => {
    const map: Record<string, string> = {
      Urgent: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300',
      High: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      Medium: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
      Low: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    };
    return (
      <span className={`px-2 py-0.5 text-xs font-medium rounded-md ${map[priority] ?? map.Low}`}>
        {priority}
      </span>
    );
  };

  const statusBadge = (status: SupportTicketRow['status']) => {
    const map: Record<string, string> = {
      Open: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
      'In Progress': 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
      'Waiting on Tenant': 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
      Resolved: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
      Closed: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    };
    return (
      <span className={`px-2 py-0.5 text-xs font-medium rounded-md whitespace-nowrap ${map[status] ?? map.Open}`}>
        {status}
      </span>
    );
  };

  const columns: DataColumn<SupportTicketRow>[] = [
    {
      key: 'ticketNumber',
      label: 'Ticket',
      render: (row) => (
        <div>
          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
            {row.ticketNumber}
          </div>
          <div className="text-[11px] text-slate-500">{row.category}</div>
        </div>
      ),
    },
    ...(isSuperAdmin
      ? [
          {
            key: 'tenantName',
            label: 'Tenant / Branch',
            render: (row: SupportTicketRow) => (
              <div>
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{row.tenantName}</div>
                <div className="text-[11px] text-slate-500">
                  {row.branchName ? `${row.branchName}${row.branchCode ? ` (${row.branchCode})` : ''}` : 'Workspace-wide'}
                </div>
              </div>
            ),
          },
        ]
      : [
          {
            key: 'branchName',
            label: 'Branch',
            render: (row: SupportTicketRow) => (
              <span className="text-xs text-slate-700 dark:text-slate-300">
                {row.branchName ? `${row.branchName}${row.branchCode ? ` (${row.branchCode})` : ''}` : 'All Branches'}
              </span>
            ),
          },
        ]),
    {
      key: 'subject',
      label: 'Subject',
      render: (row) => (
        <div className="max-w-xs">
          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{row.subject}</div>
          <div className="text-xs text-slate-500 truncate">
            Opened by {row.createdByName} · {row.comments?.length ?? 0} replies
          </div>
        </div>
      ),
    },
    {
      key: 'priority',
      label: 'Priority',
      render: (row) => priorityBadge(row.priority),
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => statusBadge(row.status),
    },
    {
      key: 'updatedAt',
      label: 'Updated',
      render: (row) => (
        <span className="text-xs text-slate-500 whitespace-nowrap">
          {new Date(row.updatedAt || row.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Thread',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          onClick={() => openDetailModal(row)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>View / Reply</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tenant & Branch Support Help Desk"
        subtitle={
          isSuperAdmin
            ? 'Review, triage, and resolve help desk issues filtered by tenant and branch location.'
            : 'Report branch-level or workspace issues directly to the Platform Super Admin help desk.'
        }
        actions={
          canWrite ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="btn-accent inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Submit Ticket</span>
            </button>
          ) : undefined
        }
      />

      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Open Tickets', value: summary.open, tone: 'text-amber-600 dark:text-amber-400' },
          { label: 'In Progress', value: summary.inProgress, tone: 'text-sky-600 dark:text-sky-400' },
          { label: 'Resolved', value: summary.resolved, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Urgent Queue', value: summary.urgent, tone: 'text-red-600 dark:text-red-400' },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{card.label}</div>
            <div className={`mt-1 text-2xl font-semibold tabular-nums ${card.tone}`}>{card.value}</div>
          </div>
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={tickets}
        rowKey={(row) => row._id}
        loading={loading}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search ticket #, branch, subject, or description..."
        filterOptions={['All', ...STATUSES]}
        activeFilter={statusFilter}
        onFilterChange={(val) => {
          setStatusFilter(val);
          setPage(1);
        }}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && tenants.length > 0 && (
              <select
                value={tenantFilter}
                onChange={(e) => {
                  setTenantFilter(e.target.value);
                  setBranchFilter('ALL');
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="ALL">All Tenants</option>
                {tenants.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            {(hasAllBranchAccess || isSuperAdmin) && filterBranches.length > 0 && (
              <select
                value={branchFilter}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="ALL">All Branches</option>
                {filterBranches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            )}
          </div>
        }
        meta={meta}
        onPageChange={setPage}
        emptyTitle="No support tickets found"
        emptySubtitle="Submit a new help desk ticket if your branch or workspace needs platform assistance."
        emptyAction={
          canWrite ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="btn-accent inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <LifeBuoy className="w-4 h-4" />
              <span>Open Support Ticket</span>
            </button>
          ) : undefined
        }
      />

      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Submit Support Ticket"
        subtitle="Specify the affected tenant & branch so the Platform Super Admin team can diagnose and act promptly."
      >
        <form onSubmit={handleCreateTicket} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {isSuperAdmin && tenants.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tenant Workspace
                </label>
                <select
                  value={form.tenantId}
                  onChange={(e) => setForm((prev) => ({ ...prev, tenantId: e.target.value, branchId: '' }))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {tenants.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={isSuperAdmin && tenants.length > 0 ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Affected Branch
              </label>
              <select
                value={form.branchId}
                disabled={!hasAllBranchAccess && !isSuperAdmin}
                onChange={(e) => setForm((prev) => ({ ...prev, branchId: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-60"
              >
                {(hasAllBranchAccess || isSuperAdmin) && <option value="">Workspace-wide / Flagship</option>}
                {formBranches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Subject
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={form.subject}
              onChange={(e) => setForm((prev) => ({ ...prev, subject: e.target.value }))}
              placeholder="e.g., Printer bridge offline at flagship counter"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Priority
              </label>
              <select
                value={form.priority}
                onChange={(e) => setForm((prev) => ({ ...prev, priority: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <textarea
              required
              rows={4}
              maxLength={2000}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Describe the issue, affected branch/module, and steps to reproduce..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(selectedTicket)}
        onClose={() => setSelectedTicket(null)}
        title={selectedTicket ? `${selectedTicket.ticketNumber} · ${selectedTicket.subject}` : ''}
        subtitle={
          selectedTicket
            ? `${selectedTicket.tenantName}${selectedTicket.branchName ? ` · ${selectedTicket.branchName}${selectedTicket.branchCode ? ` (${selectedTicket.branchCode})` : ''}` : ''} · ${selectedTicket.category} · Opened by ${selectedTicket.createdByName}`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedTicket && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                {statusBadge(selectedTicket.status)}
                {priorityBadge(selectedTicket.priority)}
                <span className="text-xs text-slate-500">Assigned: {selectedTicket.assignedToName}</span>
              </div>
              {!isSuperAdmin && canWrite && (
                <div className="flex items-center gap-2">
                  {selectedTicket.status !== 'Closed' ? (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void handleUpdateTicket('Closed')}
                      className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Mark Closed
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void handleUpdateTicket('Open')}
                      className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Reopen Ticket
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
              {selectedTicket.description}
            </div>

            {selectedTicket.resolutionSummary && (
              <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
                <span className="font-semibold">Resolution Summary:</span> {selectedTicket.resolutionSummary}
              </div>
            )}

            {isSuperAdmin && (
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Platform Super Admin Triage
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Status</label>
                    <select
                      value={triageForm.status}
                      onChange={(e) => setTriageForm((p) => ({ ...p, status: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Priority</label>
                    <select
                      value={triageForm.priority}
                      onChange={(e) => setTriageForm((p) => ({ ...p, priority: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Assigned Handler</label>
                    <input
                      type="text"
                      value={triageForm.assignedToName}
                      onChange={(e) => setTriageForm((p) => ({ ...p, assignedToName: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Resolution Note</label>
                  <input
                    type="text"
                    value={triageForm.resolutionSummary}
                    onChange={(e) => setTriageForm((p) => ({ ...p, resolutionSummary: e.target.value }))}
                    placeholder="Optional final resolution summary visible to the tenant..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              <div className="text-xs font-medium text-slate-500">Conversation Thread</div>
              {(selectedTicket.comments ?? []).length === 0 ? (
                <div className="text-xs text-slate-400 italic">No replies yet.</div>
              ) : (
                selectedTicket.comments.map((c, idx) => (
                  <div
                    key={`${c.createdAt}-${idx}`}
                    className={`p-3 rounded-lg border text-xs ${
                      c.isPlatformStaff
                        ? 'border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {c.authorName}{' '}
                        <span className="font-normal text-slate-500">
                          ({c.isPlatformStaff ? 'Platform Support' : c.authorRole})
                        </span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(c.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{c.message}</p>
                  </div>
                ))
              )}
            </div>

            {(canWrite || isSuperAdmin) && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a reply or update..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={updating || (!replyText.trim() && !isSuperAdmin)}
                    onClick={() => void handleUpdateTicket()}
                    className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{updating ? 'Saving...' : isSuperAdmin ? 'Save Triage & Reply' : 'Send Reply'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
