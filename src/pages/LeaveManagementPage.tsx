import type { PaginationMeta } from '@restro/shared';
import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Tags,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant } from '../store/selectors';

type LeaveTab = 'dashboard' | 'approvals' | 'requests' | 'balances' | 'types' | 'policies' | 'holidays';

interface LeaveTypeRow {
  _id: string;
  name: string;
  code: string;
  annualAllowanceDays: number;
  paidLeave: boolean;
  accrualRatePerMonth: number;
  carryForwardMaxDays: number;
  requiresDocument: boolean;
  minNoticeDays: number;
  colorHex: string;
  description?: string;
  isActive: boolean;
}

interface LeavePolicyRow {
  _id: string;
  name: string;
  policyCode: string;
  appliesToEmploymentTypes: string;
  carryForwardEnabled: boolean;
  maxCarryForwardDays: number;
  encashmentAllowed: boolean;
  probationEligibleDays: number;
  approvalLevels: number;
  sandwichRuleEnabled: boolean;
  notes?: string;
  isDefault: boolean;
  isActive: boolean;
}

interface LeaveBalanceRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  leaveTypeId: string;
  leaveTypeName: string;
  leaveTypeCode: string;
  year: number;
  allocatedDays: number;
  carriedForwardDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
}

interface LeaveHolidayRow {
  _id: string;
  name: string;
  date: string;
  endDate?: string;
  holidayType: 'Public Holiday' | 'Festival' | 'Company Off' | 'Optional';
  isPaid: boolean;
  recurringAnnual: boolean;
  description?: string;
}

interface LeaveRequestRow {
  _id: string;
  employeeId?: string;
  employeeCode?: string;
  departmentName?: string;
  employeeName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  isHalfDay?: boolean;
  halfDaySession?: string;
  reason: string;
  status: string;
  reviewedBy?: string;
  reviewNotes?: string;
  remainingBalance?: number | null;
}

interface EmployeeRef {
  _id: string;
  employeeCode: string;
  fullName: string;
  departmentName: string;
}

interface LeaveDashboard {
  summary: {
    totalRequests: number;
    pendingApprovals: number;
    approvedCount: number;
    rejectedCount: number;
    approvedDaysTotal: number;
    onLeaveTodayCount: number;
    activeLeaveTypes: number;
    activePolicies: number;
    upcomingHolidaysCount: number;
    totalRemainingDays: number;
    totalUsedDays: number;
  };
  pendingQueue: LeaveRequestRow[];
  onLeaveToday: LeaveRequestRow[];
  upcomingHolidays: LeaveHolidayRow[];
  utilizationByType: Array<{
    _id: string;
    name: string;
    code: string;
    colorHex: string;
    paidLeave: boolean;
    annualAllowanceDays: number;
    requestsCount: number;
    approvedDays: number;
    pendingDays: number;
  }>;
}

const TABS: Array<{ id: LeaveTab; label: string; icon: ReactNode }> = [
  { id: 'dashboard', label: 'Leave Dashboard', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
  { id: 'approvals', label: 'Leave Approvals', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
  { id: 'requests', label: 'Leave Requests', icon: <CalendarCheck className="w-3.5 h-3.5" /> },
  { id: 'balances', label: 'Leave Balances', icon: <Scale className="w-3.5 h-3.5" /> },
  { id: 'types', label: 'Leave Types', icon: <Tags className="w-3.5 h-3.5" /> },
  { id: 'policies', label: 'Leave Policies', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'holidays', label: 'Leave Holidays', icon: <CalendarDays className="w-3.5 h-3.5" /> },
];

export function LeaveManagementPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const [tab, setTab] = useState<LeaveTab>('dashboard');
  const [dashboard, setDashboard] = useState<LeaveDashboard | null>(null);
  const [employees, setEmployees] = useState<EmployeeRef[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeRow[]>([]);
  const [pagedTypes, setPagedTypes] = useState<LeaveTypeRow[]>([]);
  const [typesMeta, setTypesMeta] = useState<PaginationMeta>({ page: 1, limit: 9, total: 0, totalPages: 1 });
  const [policies, setPolicies] = useState<LeavePolicyRow[]>([]);
  const [policiesMeta, setPoliciesMeta] = useState<PaginationMeta>({ page: 1, limit: 8, total: 0, totalPages: 1 });
  const [holidays, setHolidays] = useState<LeaveHolidayRow[]>([]);
  const [holMeta, setHolMeta] = useState<PaginationMeta>({ page: 1, limit: 12, total: 0, totalPages: 1 });

  const [requests, setRequests] = useState<LeaveRequestRow[]>([]);
  const [reqMeta, setReqMeta] = useState<PaginationMeta>();
  const [balances, setBalances] = useState<LeaveBalanceRow[]>([]);
  const [balMeta, setBalMeta] = useState<PaginationMeta>();

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [holTypeFilter, setHolTypeFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  // Request Modal
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqEmpId, setReqEmpId] = useState('');
  const [reqTypeId, setReqTypeId] = useState('');
  const [reqStart, setReqStart] = useState('2026-12-15');
  const [reqEnd, setReqEnd] = useState('2026-12-16');
  const [reqHalfDay, setReqHalfDay] = useState(false);
  const [reqSession, setReqSession] = useState<'First Half' | 'Second Half'>('First Half');
  const [reqReason, setReqReason] = useState('');

  // Approval Review Modal
  const [reviewTarget, setReviewTarget] = useState<LeaveRequestRow | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');

  // Balance Adjust Modal
  const [balTarget, setBalTarget] = useState<LeaveBalanceRow | null>(null);
  const [balAlloc, setBalAlloc] = useState(12);
  const [balCarried, setBalCarried] = useState(0);
  const [balUsed, setBalUsed] = useState(0);

  // Leave Type Modal
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [ltName, setLtName] = useState('');
  const [ltCode, setLtCode] = useState('');
  const [ltDays, setLtDays] = useState(12);
  const [ltPaid, setLtPaid] = useState(true);
  const [ltAccrual, setLtAccrual] = useState(1);
  const [ltCarry, setLtCarry] = useState(5);
  const [ltDoc, setLtDoc] = useState(false);
  const [ltNotice, setLtNotice] = useState(1);
  const [ltColor, setLtColor] = useState('#059669');
  const [ltDesc, setLtDesc] = useState('');

  // Leave Policy Modal
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [polName, setPolName] = useState('');
  const [polCode, setPolCode] = useState('');
  const [polEmpTypes, setPolEmpTypes] = useState('Full-Time');
  const [polCarry, setPolCarry] = useState(true);
  const [polMaxCarry, setPolMaxCarry] = useState(10);
  const [polEncash, setPolEncash] = useState(true);
  const [polProbation, setPolProbation] = useState(90);
  const [polLevels, setPolLevels] = useState(1);
  const [polNotes, setPolNotes] = useState('');
  const [polDefault, setPolDefault] = useState(false);

  // Holiday Modal
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [holName, setHolName] = useState('');
  const [holDate, setHolDate] = useState('2026-12-25');
  const [holEndDate, setHolEndDate] = useState('2026-12-25');
  const [holType, setHolType] = useState<'Public Holiday' | 'Festival' | 'Company Off' | 'Optional'>('Public Holiday');
  const [holPaid, setHolPaid] = useState(true);
  const [holRecurring, setHolRecurring] = useState(true);
  const [holDesc, setHolDesc] = useState('');

  const loadRefs = async () => {
    const [empRes, ltRes] = await Promise.all([
      apiClient.get('/organization/employees', { params: { limit: 100 } }),
      apiClient.get('/organization/leave/types', { params: { limit: 100 } }),
    ]);
    const empItems: EmployeeRef[] = empRes.data.items ?? [];
    const typeItems: LeaveTypeRow[] = ltRes.data.items ?? [];
    setEmployees(empItems);
    setLeaveTypes(typeItems);
    if (!reqEmpId && empItems[0]?._id) setReqEmpId(empItems[0]._id);
    if (!reqTypeId && typeItems[0]?._id) setReqTypeId(typeItems[0]._id);
  };

  const loadTabData = async () => {
    setLoading(true);
    try {
      if (tab === 'dashboard') {
        const res = await apiClient.get('/organization/leave/dashboard');
        setDashboard(res.data);
      } else if (tab === 'approvals') {
        const res = await apiClient.get('/organization/leave/requests', {
          params: { page, limit: 12, status: 'Pending', search: search || undefined, sortBy, sortOrder },
        });
        setRequests(res.data.items ?? []);
        setReqMeta(res.data.meta);
      } else if (tab === 'requests') {
        const res = await apiClient.get('/organization/leave/requests', {
          params: {
            page,
            limit: 12,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            search: search || undefined,
            sortBy,
            sortOrder,
          },
        });
        setRequests(res.data.items ?? []);
        setReqMeta(res.data.meta);
      } else if (tab === 'balances') {
        const res = await apiClient.get('/organization/leave/balances', {
          params: { page, limit: 15, search: search || undefined, sortBy, sortOrder },
        });
        setBalances(res.data.items ?? []);
        setBalMeta(res.data.meta);
      } else if (tab === 'types') {
        const res = await apiClient.get('/organization/leave/types', {
          params: {
            page,
            limit: 9,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            search: search || undefined,
            sortBy,
            sortOrder,
          },
        });
        setPagedTypes(res.data.items ?? []);
        setTypesMeta(res.data.meta ?? { page: 1, limit: 9, total: 0, totalPages: 1 });
      } else if (tab === 'policies') {
        const res = await apiClient.get('/organization/leave/policies', {
          params: {
            page,
            limit: 8,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            search: search || undefined,
            sortBy,
            sortOrder,
          },
        });
        setPolicies(res.data.items ?? []);
        setPoliciesMeta(res.data.meta ?? { page: 1, limit: 8, total: 0, totalPages: 1 });
      } else if (tab === 'holidays') {
        const res = await apiClient.get('/organization/leave/holidays', {
          params: {
            page,
            limit: 12,
            holidayType: holTypeFilter !== 'All' ? holTypeFilter : undefined,
            search: search || undefined,
            sortBy,
            sortOrder,
          },
        });
        setHolidays(res.data.items ?? []);
        setHolMeta(res.data.meta ?? { page: 1, limit: 12, total: 0, totalPages: 1 });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRefs();
  }, [tenant?._id]);

  useEffect(() => {
    loadTabData();
  }, [tab, page, search, statusFilter, holTypeFilter, sortBy, sortOrder, tenant?._id]);

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    const lt = leaveTypes.find((t) => t._id === reqTypeId);
    await apiClient.post('/organization/leave/requests', {
      employeeId: reqEmpId,
      leaveTypeId: reqTypeId,
      leaveType: lt?.name,
      startDate: reqStart,
      endDate: reqHalfDay ? reqStart : reqEnd,
      isHalfDay: reqHalfDay,
      halfDaySession: reqHalfDay ? reqSession : '',
      reason: reqReason,
    });
    setReqModalOpen(false);
    setReqReason('');
    loadTabData();
  };

  const handleReview = async (id: string, status: 'Approved' | 'Rejected', notes = '') => {
    await apiClient.patch(`/organization/leave/requests/${id}/review`, { status, reviewNotes: notes });
    setReviewTarget(null);
    setReviewNotes('');
    loadTabData();
  };

  const handleCancelRequest = async (id: string) => {
    await apiClient.patch(`/organization/leave/requests/${id}/cancel`);
    loadTabData();
  };

  const handleSyncBalances = async () => {
    await apiClient.post('/organization/leave/balances/sync', { year: 2026 });
    loadTabData();
  };

  const handleSaveBalance = async (e: FormEvent) => {
    e.preventDefault();
    if (!balTarget) return;
    await apiClient.patch(`/organization/leave/balances/${balTarget._id}`, {
      allocatedDays: balAlloc,
      carriedForwardDays: balCarried,
      usedDays: balUsed,
    });
    setBalTarget(null);
    loadTabData();
  };

  const handleCreateType = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/organization/leave/types', {
      name: ltName,
      code: ltCode,
      annualAllowanceDays: ltDays,
      paidLeave: ltPaid,
      accrualRatePerMonth: ltAccrual,
      carryForwardMaxDays: ltCarry,
      requiresDocument: ltDoc,
      minNoticeDays: ltNotice,
      colorHex: ltColor,
      description: ltDesc,
    });
    setTypeModalOpen(false);
    setLtName('');
    setLtCode('');
    setLtDesc('');
    await loadRefs();
    loadTabData();
  };

  const handleCreatePolicy = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/organization/leave/policies', {
      name: polName,
      policyCode: polCode,
      appliesToEmploymentTypes: polEmpTypes,
      carryForwardEnabled: polCarry,
      maxCarryForwardDays: polMaxCarry,
      encashmentAllowed: polEncash,
      probationEligibleDays: polProbation,
      approvalLevels: polLevels,
      notes: polNotes,
      isDefault: polDefault,
    });
    setPolicyModalOpen(false);
    setPolName('');
    setPolCode('');
    setPolNotes('');
    loadTabData();
  };

  const handleCreateHoliday = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/organization/leave/holidays', {
      name: holName,
      date: holDate,
      endDate: holEndDate || holDate,
      holidayType: holType,
      isPaid: holPaid,
      recurringAnnual: holRecurring,
      description: holDesc,
    });
    setHolidayModalOpen(false);
    setHolName('');
    setHolDesc('');
    loadTabData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave Management System"
        subtitle="Manage leave dashboards, multi-stage approvals, real-time employee leave balances, policies, leave types, and company holidays."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'balances' && (
              <button
                type="button"
                onClick={handleSyncBalances}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync Balances</span>
              </button>
            )}
            {tab === 'types' && (
              <button type="button" onClick={() => setTypeModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Plus className="w-4 h-4" />
                <span>Add Leave Type</span>
              </button>
            )}
            {tab === 'policies' && (
              <button type="button" onClick={() => setPolicyModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Plus className="w-4 h-4" />
                <span>Add Leave Policy</span>
              </button>
            )}
            {tab === 'holidays' && (
              <button type="button" onClick={() => setHolidayModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Plus className="w-4 h-4" />
                <span>Add Holiday</span>
              </button>
            )}
            <button type="button" onClick={() => setReqModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" />
              <span>Request Leave</span>
            </button>
          </div>
        }
      />

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit max-w-full overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setPage(1);
              setSearch('');
              setStatusFilter('All');
              setHolTypeFilter('All');
              if (t.id === 'balances' || t.id === 'types' || t.id === 'policies') {
                setSortBy(t.id === 'balances' ? 'employeeName' : 'name');
                setSortOrder('asc');
              } else if (t.id === 'holidays') {
                setSortBy('date');
                setSortOrder('asc');
              } else {
                setSortBy('createdAt');
                setSortOrder('desc');
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: LEAVE DASHBOARD */}
      {tab === 'dashboard' && dashboard && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Pending Approvals</div>
              <div className="mt-1 text-2xl font-semibold font-mono text-amber-600">{dashboard.summary.pendingApprovals}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Needs manager action</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">On Leave Today</div>
              <div className="mt-1 text-2xl font-semibold font-mono">{dashboard.summary.onLeaveTodayCount}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Scheduled absences</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Approved Days</div>
              <div className="mt-1 text-2xl font-semibold font-mono text-emerald-600">{dashboard.summary.approvedDaysTotal}d</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{dashboard.summary.approvedCount} requests</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Team Leave Pool</div>
              <div className="mt-1 text-2xl font-semibold font-mono">{dashboard.summary.totalRemainingDays}d</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{dashboard.summary.totalUsedDays}d utilized</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Leave Types / Policies</div>
              <div className="mt-1 text-2xl font-semibold font-mono">{dashboard.summary.activeLeaveTypes} / {dashboard.summary.activePolicies}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Configured rules</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Upcoming Holidays</div>
              <div className="mt-1 text-2xl font-semibold font-mono">{dashboard.summary.upcomingHolidaysCount}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Calendar events</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Pending Approval Queue</h3>
                <button type="button" onClick={() => setTab('approvals')} className="text-xs text-accent hover:underline">Open Approvals</button>
              </div>
              {dashboard.pendingQueue.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">All leave requests have been reviewed.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dashboard.pendingQueue.map((req) => (
                    <div key={req._id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{req.employeeName} · <span className="text-accent">{req.leaveType}</span></div>
                        <div className="text-[11px] text-slate-500">{req.startDate} → {req.endDate} ({req.daysCount}d) · {req.reason || 'No reason provided'}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button type="button" onClick={() => handleReview(req._id, 'Approved')} className="px-2.5 py-1 text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-md hover:bg-emerald-100">Approve</button>
                        <button type="button" onClick={() => { setReviewTarget(req); setReviewNotes(''); }} className="px-2.5 py-1 text-[11px] font-medium bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 rounded-md hover:bg-red-100">Reject</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Utilization by Leave Type</h3>
                  <button type="button" onClick={() => setTab('types')} className="text-xs text-accent hover:underline">Manage Types</button>
                </div>
                <div className="space-y-2.5">
                  {dashboard.utilizationByType.map((u) => (
                    <div key={u._id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: u.colorHex || '#059669' }} />
                        <span className="font-medium">{u.name}</span>
                        <span className="text-[11px] text-slate-400">({u.code} · {u.paidLeave ? 'Paid' : 'Unpaid'})</span>
                      </div>
                      <div className="font-mono text-xs">
                        <span className="font-semibold">{u.approvedDays}d</span> approved · <span className="text-amber-600">{u.pendingDays}d</span> pending
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Upcoming Company Holidays</h3>
                  <button type="button" onClick={() => setTab('holidays')} className="text-xs text-accent hover:underline">Full Calendar</button>
                </div>
                {dashboard.upcomingHolidays.length === 0 ? (
                  <p className="text-xs text-slate-500">No upcoming holidays logged.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {dashboard.upcomingHolidays.map((h) => (
                      <div key={h._id} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium">{h.name}</div>
                          <div className="text-[11px] text-slate-500">{h.holidayType} · {h.isPaid ? 'Paid Off' : 'Unpaid'}</div>
                        </div>
                        <span className="font-mono text-xs font-medium text-accent">{h.date}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LEAVE APPROVALS */}
      {tab === 'approvals' && (
        <DataTable
          rows={requests}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search pending approval by employee or type..."
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(f) => {
            setSortOrder((prev) => (sortBy === f && prev === 'asc' ? 'desc' : 'asc'));
            setSortBy(f);
            setPage(1);
          }}
          meta={reqMeta}
          onPageChange={setPage}
          columns={[
            {
              key: 'employeeName',
              label: 'Employee & Dept',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.employeeName}</div>
                  <div className="text-xs text-slate-500">{r.employeeCode || 'Staff'} · {r.departmentName || 'Operations'}</div>
                </div>
              ),
            },
            {
              key: 'leaveType',
              label: 'Leave Type',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.leaveType}</div>
                  {r.remainingBalance !== null && r.remainingBalance !== undefined && (
                    <div className="text-[11px] text-slate-500 font-mono">Remaining Balance: {r.remainingBalance}d</div>
                  )}
                </div>
              ),
            },
            {
              key: 'startDate',
              label: 'Dates & Duration',
              sortable: true,
              render: (r) => (
                <div className="font-mono text-xs">
                  <div>{r.startDate} → {r.endDate}</div>
                  <div className="text-[11px] text-slate-500">{r.daysCount} day(s) {r.isHalfDay ? `(${r.halfDaySession})` : ''}</div>
                </div>
              ),
            },
            { key: 'reason', label: 'Reason', render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.reason || '—'}</span> },
            {
              key: 'actions',
              label: 'Decision',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleReview(r._id, 'Approved', 'Approved via Leave Approvals')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-md hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setReviewTarget(r); setReviewNotes(''); }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 rounded-md hover:bg-red-100"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 3: LEAVE REQUESTS */}
      {tab === 'requests' && (
        <DataTable
          rows={requests}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search employee, leave type, or reason..."
          filterOptions={['All', 'Pending', 'Approved', 'Rejected', 'Cancelled']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(f) => {
            setSortOrder((prev) => (sortBy === f && prev === 'asc' ? 'desc' : 'asc'));
            setSortBy(f);
            setPage(1);
          }}
          meta={reqMeta}
          onPageChange={setPage}
          columns={[
            {
              key: 'employeeName',
              label: 'Employee',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.employeeName}</div>
                  <div className="text-[11px] text-slate-500">{r.departmentName || 'General'}</div>
                </div>
              ),
            },
            { key: 'leaveType', label: 'Type', sortable: true, render: (r) => <span className="text-xs font-medium">{r.leaveType}</span> },
            {
              key: 'startDate',
              label: 'Window',
              sortable: true,
              render: (r) => (
                <span className="font-mono text-xs">
                  {r.startDate} → {r.endDate} ({r.daysCount}d)
                </span>
              ),
            },
            { key: 'reason', label: 'Notes / Reason', render: (r) => <div className="text-xs text-slate-500 max-w-xs truncate">{r.reason || '—'}</div> },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div>
                  <span className={`text-xs font-semibold ${
                    r.status === 'Approved' ? 'text-emerald-600' : r.status === 'Rejected' || r.status === 'Cancelled' ? 'text-red-600' : 'text-amber-600'
                  }`}>
                    {r.status}
                  </span>
                  {r.reviewedBy && <div className="text-[11px] text-slate-400">By {r.reviewedBy}</div>}
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2">
                  {r.status === 'Pending' && (
                    <>
                      <button type="button" onClick={() => handleReview(r._id, 'Approved')} className="text-xs font-medium text-emerald-600 hover:underline">Approve</button>
                      <button type="button" onClick={() => { setReviewTarget(r); setReviewNotes(''); }} className="text-xs text-red-600 hover:underline">Reject</button>
                    </>
                  )}
                  {(r.status === 'Pending' || r.status === 'Approved') && (
                    <button type="button" onClick={() => handleCancelRequest(r._id)} className="text-xs text-slate-500 hover:underline">Cancel</button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 4: LEAVE BALANCES */}
      {tab === 'balances' && (
        <DataTable
          rows={balances}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search employee name, code, or leave type..."
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(f) => {
            setSortOrder((prev) => (sortBy === f && prev === 'asc' ? 'desc' : 'asc'));
            setSortBy(f);
            setPage(1);
          }}
          meta={balMeta}
          onPageChange={setPage}
          columns={[
            {
              key: 'employeeName',
              label: 'Employee',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.employeeName}</div>
                  <div className="text-[11px] text-slate-500">{r.employeeCode} · {r.departmentName}</div>
                </div>
              ),
            },
            {
              key: 'leaveTypeName',
              label: 'Leave Type',
              sortable: true,
              render: (r) => (
                <span className="text-xs font-medium">{r.leaveTypeName} <span className="font-mono text-slate-400">({r.leaveTypeCode})</span></span>
              ),
            },
            { key: 'allocatedDays', label: 'Annual Alloc', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs">{r.allocatedDays}d</span> },
            { key: 'carriedForwardDays', label: 'Carried Fwd', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs">{r.carriedForwardDays}d</span> },
            { key: 'usedDays', label: 'Used', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{r.usedDays}d</span> },
            { key: 'pendingDays', label: 'Pending', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs text-amber-600">{r.pendingDays}d</span> },
            { key: 'remainingDays', label: 'Remaining', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold text-emerald-600">{r.remainingDays}d</span> },
            {
              key: 'actions',
              label: 'Adjust',
              align: 'right',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => { setBalTarget(r); setBalAlloc(r.allocatedDays); setBalCarried(r.carriedForwardDays); setBalUsed(r.usedDays); }}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Edit Balance
                </button>
              ),
            },
          ]}
        />
      )}

      {/* TAB 5: LEAVE TYPES */}
      {tab === 'types' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search leave type name, code..."
                className="w-64 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {['All', 'Active', 'Inactive'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(e) => {
                  const [f, o] = e.target.value.split(':');
                  setSortBy(f);
                  setSortOrder(o as 'asc' | 'desc');
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Name A–Z</option>
                <option value="name:desc">Name Z–A</option>
                <option value="annualAllowanceDays:desc">Allowance High–Low</option>
                <option value="carryForwardMaxDays:desc">Max Carry High–Low</option>
              </select>
            </div>
            <span className="text-xs text-slate-500">{typesMeta.total} leave type(s)</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pagedTypes.map((lt) => (
              <div key={lt._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: lt.colorHex }} />
                    <span className="font-mono text-xs font-semibold text-accent">{lt.code}</span>
                  </div>
                  <span className={`text-[11px] font-medium ${lt.paidLeave ? 'text-emerald-600' : 'text-slate-500'}`}>
                    {lt.paidLeave ? 'Paid Leave' : 'Unpaid (LWP)'}
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-semibold">{lt.name}</h3>
                  <p className="text-xs text-slate-500 mt-1">{lt.description || 'Configured leave entitlement.'}</p>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div><div className="text-[11px] text-slate-400">Annual</div><div className="font-mono font-semibold">{lt.annualAllowanceDays}d</div></div>
                  <div><div className="text-[11px] text-slate-400">Accrual/Mo</div><div className="font-mono font-semibold">{lt.accrualRatePerMonth}d</div></div>
                  <div><div className="text-[11px] text-slate-400">Max Carry</div><div className="font-mono font-semibold">{lt.carryForwardMaxDays}d</div></div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                  <span>Min Notice: {lt.minNoticeDays}d · {lt.requiresDocument ? 'Doc Required' : 'No Doc Needed'}</span>
                  <button
                    type="button"
                    onClick={async () => { await apiClient.delete(`/organization/leave/types/${lt._id}`); await loadRefs(); loadTabData(); }}
                    className="text-red-600 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /><span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
            {pagedTypes.length === 0 && (
              <div className="md:col-span-2 xl:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
                No leave types match your filter.
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span>Page {typesMeta.page} of {typesMeta.totalPages} ({typesMeta.total} types)</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={typesMeta.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={typesMeta.page >= typesMeta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: LEAVE POLICIES */}
      {tab === 'policies' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search policy name, code, employment type..."
                className="w-64 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {['All', 'Active', 'Inactive'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(e) => {
                  const [f, o] = e.target.value.split(':');
                  setSortBy(f);
                  setSortOrder(o as 'asc' | 'desc');
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Name A–Z</option>
                <option value="name:desc">Name Z–A</option>
                <option value="maxCarryForwardDays:desc">Max Carry High–Low</option>
                <option value="approvalLevels:desc">Approval Levels</option>
              </select>
            </div>
            <span className="text-xs text-slate-500">{policiesMeta.total} policy(ies)</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {policies.map((pol) => (
              <div key={pol._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-accent">{pol.policyCode}</span>
                  <span className="text-xs font-medium text-emerald-600">{pol.isDefault ? 'Default Policy' : pol.appliesToEmploymentTypes}</span>
                </div>
                <div>
                  <h3 className="text-base font-semibold">{pol.name}</h3>
                  <p className="text-xs text-slate-500 mt-1">{pol.notes || 'Standard leave governance rules.'}</p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div><div className="text-[11px] text-slate-400">Applies To</div><div className="font-medium">{pol.appliesToEmploymentTypes}</div></div>
                  <div><div className="text-[11px] text-slate-400">Carry Forward</div><div className="font-mono">{pol.carryForwardEnabled ? `Up to ${pol.maxCarryForwardDays}d` : 'Disabled'}</div></div>
                  <div><div className="text-[11px] text-slate-400">Encashment</div><div>{pol.encashmentAllowed ? 'Allowed' : 'No'}</div></div>
                  <div><div className="text-[11px] text-slate-400">Probation Wait</div><div className="font-mono">{pol.probationEligibleDays} days</div></div>
                </div>
                <div className="flex justify-end gap-3 pt-1 text-xs">
                  {!pol.isDefault && (
                    <button
                      type="button"
                      onClick={async () => { await apiClient.patch(`/organization/leave/policies/${pol._id}`, { isDefault: true }); loadTabData(); }}
                      className="text-accent hover:underline"
                    >
                      Set Default
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => { await apiClient.delete(`/organization/leave/policies/${pol._id}`); loadTabData(); }}
                    className="text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
            {policies.length === 0 && (
              <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
                No leave policies match your filter.
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span>Page {policiesMeta.page} of {policiesMeta.totalPages} ({policiesMeta.total} policies)</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={policiesMeta.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={policiesMeta.page >= policiesMeta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: LEAVE HOLIDAYS */}
      {tab === 'holidays' && (
        <DataTable
          rows={holidays}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search holiday name or festival..."
          filterOptions={['All', 'Public Holiday', 'Festival', 'Company Off', 'Optional']}
          activeFilter={holTypeFilter}
          onFilterChange={(v) => { setHolTypeFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(f) => {
            setSortOrder((prev) => (sortBy === f && prev === 'asc' ? 'desc' : 'asc'));
            setSortBy(f);
            setPage(1);
          }}
          meta={holMeta}
          onPageChange={setPage}
          columns={[
            { key: 'name', label: 'Holiday Name', sortable: true, render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.description || 'Company holiday'}</div></div> },
            { key: 'date', label: 'Date Window', sortable: true, render: (r) => <span className="font-mono text-xs">{r.date}{r.endDate && r.endDate !== r.date ? ` → ${r.endDate}` : ''}</span> },
            { key: 'holidayType', label: 'Category', sortable: true, render: (r) => <span className="text-xs font-medium">{r.holidayType}</span> },
            { key: 'isPaid', label: 'Paid / Recurring', sortable: true, render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.isPaid ? 'Paid' : 'Unpaid'} · {r.recurringAnnual ? 'Annual' : 'One-Time'}</span> },
            {
              key: 'actions',
              label: 'Action',
              align: 'right',
              render: (r) => (
                <button
                  type="button"
                  onClick={async () => { await apiClient.delete(`/organization/leave/holidays/${r._id}`); loadTabData(); }}
                  className="text-xs text-red-600 hover:underline"
                >
                  Remove
                </button>
              ),
            },
          ]}
        />
      )}

      {/* REQUEST LEAVE MODAL */}
      <Modal isOpen={reqModalOpen} onClose={() => setReqModalOpen(false)} title="Submit Leave Request">
        <form onSubmit={handleSubmitRequest} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Employee</label>
              <select value={reqEmpId} onChange={(e) => setReqEmpId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {employees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Leave Type</label>
              <select value={reqTypeId} onChange={(e) => setReqTypeId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {leaveTypes.map((lt) => <option key={lt._id} value={lt._id}>{lt.name} ({lt.annualAllowanceDays}d/yr)</option>)}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={reqHalfDay} onChange={(e) => setReqHalfDay(e.target.checked)} className="rounded" />
            <span>Half-day leave request (0.5 days)</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Start Date</label><input type="date" required value={reqStart} onChange={(e) => setReqStart(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            {reqHalfDay ? (
              <div>
                <label className="block text-xs font-medium mb-1">Session</label>
                <select value={reqSession} onChange={(e) => setReqSession(e.target.value as 'First Half' | 'Second Half')} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <option value="First Half">First Half</option>
                  <option value="Second Half">Second Half</option>
                </select>
              </div>
            ) : (
              <div><label className="block text-xs font-medium mb-1">End Date</label><input type="date" required value={reqEnd} onChange={(e) => setReqEnd(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            )}
          </div>
          <div><label className="block text-xs font-medium mb-1">Reason / Coverage Plan</label><input type="text" required value={reqReason} onChange={(e) => setReqReason(e.target.value)} placeholder="Personal travel, medical checkup, shift swapped..." className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReqModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Submit Request</button>
          </div>
        </form>
      </Modal>

      {/* REJECT WITH REASON MODAL */}
      <Modal isOpen={Boolean(reviewTarget)} onClose={() => setReviewTarget(null)} title={`Reject Leave · ${reviewTarget?.employeeName ?? ''}`}>
        <div className="space-y-4">
          <div className="text-xs text-slate-500">
            {reviewTarget?.leaveType} · {reviewTarget?.startDate} → {reviewTarget?.endDate} ({reviewTarget?.daysCount}d)
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Manager Review Notes</label>
            <input type="text" value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="Peak dining weekend coverage needed..." className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewTarget(null)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="button" onClick={() => reviewTarget && handleReview(reviewTarget._id, 'Rejected', reviewNotes)} className="px-4 py-2 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700">Confirm Rejection</button>
          </div>
        </div>
      </Modal>

      {/* EDIT BALANCE MODAL */}
      <Modal isOpen={Boolean(balTarget)} onClose={() => setBalTarget(null)} title={`Adjust Balance · ${balTarget?.employeeName ?? ''}`}>
        <form onSubmit={handleSaveBalance} className="space-y-4">
          <div className="text-xs text-slate-500">{balTarget?.leaveTypeName} ({balTarget?.leaveTypeCode}) · Year {balTarget?.year}</div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="block text-xs font-medium mb-1">Annual Alloc</label><input type="number" step="0.5" min={0} value={balAlloc} onChange={(e) => setBalAlloc(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Carried Forward</label><input type="number" step="0.5" min={0} value={balCarried} onChange={(e) => setBalCarried(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Used Days</label><input type="number" step="0.5" min={0} value={balUsed} onChange={(e) => setBalUsed(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setBalTarget(null)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Update Balance</button></div>
        </form>
      </Modal>

      {/* ADD LEAVE TYPE MODAL */}
      <Modal isOpen={typeModalOpen} onClose={() => setTypeModalOpen(false)} title="Create Leave Type">
        <form onSubmit={handleCreateType} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2"><label className="block text-xs font-medium mb-1">Leave Type Name</label><input type="text" required value={ltName} onChange={(e) => setLtName(e.target.value)} placeholder="Paternity Leave" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Code</label><input type="text" required value={ltCode} onChange={(e) => setLtCode(e.target.value)} placeholder="PL" className="w-full px-3 py-2 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div><label className="block text-xs font-medium mb-1">Days / Year</label><input type="number" min={0} value={ltDays} onChange={(e) => setLtDays(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Accrual / Mo</label><input type="number" step="0.25" min={0} value={ltAccrual} onChange={(e) => setLtAccrual(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Max Carry</label><input type="number" min={0} value={ltCarry} onChange={(e) => setLtCarry(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Min Notice</label><input type="number" min={0} value={ltNotice} onChange={(e) => setLtNotice(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2"><input type="checkbox" checked={ltPaid} onChange={(e) => setLtPaid(e.target.checked)} /><span>Paid Leave</span></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={ltDoc} onChange={(e) => setLtDoc(e.target.checked)} /><span>Requires Supporting Document</span></label>
            <label className="flex items-center gap-2"><span>Badge Color</span><input type="color" value={ltColor} onChange={(e) => setLtColor(e.target.value)} className="w-6 h-6 rounded border-0" /></label>
          </div>
          <div><label className="block text-xs font-medium mb-1">Description</label><input type="text" value={ltDesc} onChange={(e) => setLtDesc(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setTypeModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Leave Type</button></div>
        </form>
      </Modal>

      {/* ADD LEAVE POLICY MODAL */}
      <Modal isOpen={policyModalOpen} onClose={() => setPolicyModalOpen(false)} title="Create Leave Policy">
        <form onSubmit={handleCreatePolicy} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2"><label className="block text-xs font-medium mb-1">Policy Name</label><input type="text" required value={polName} onChange={(e) => setPolName(e.target.value)} placeholder="Executive & Kitchen Lead Policy" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Code</label><input type="text" value={polCode} onChange={(e) => setPolCode(e.target.value)} placeholder="LP-EXEC" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="block text-xs font-medium mb-1">Employment Types</label><input type="text" value={polEmpTypes} onChange={(e) => setPolEmpTypes(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Max Carry Forward (d)</label><input type="number" min={0} value={polMaxCarry} onChange={(e) => setPolMaxCarry(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Probation Days</label><input type="number" min={0} value={polProbation} onChange={(e) => setPolProbation(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2"><input type="checkbox" checked={polCarry} onChange={(e) => setPolCarry(e.target.checked)} /><span>Allow Carry Forward</span></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={polEncash} onChange={(e) => setPolEncash(e.target.checked)} /><span>Allow Encashment</span></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={polDefault} onChange={(e) => setPolDefault(e.target.checked)} /><span>Set Default Policy</span></label>
            <div className="flex items-center gap-1.5"><span>Approval Levels</span><input type="number" min={1} max={3} value={polLevels} onChange={(e) => setPolLevels(Number(e.target.value))} className="w-12 px-2 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded" /></div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Policy Rules & Notes</label><input type="text" value={polNotes} onChange={(e) => setPolNotes(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setPolicyModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Policy</button></div>
        </form>
      </Modal>

      {/* ADD HOLIDAY MODAL */}
      <Modal isOpen={holidayModalOpen} onClose={() => setHolidayModalOpen(false)} title="Add Public / Company Holiday">
        <form onSubmit={handleCreateHoliday} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Holiday Name</label><input type="text" required value={holName} onChange={(e) => setHolName(e.target.value)} placeholder="Nepali New Year (Baisakh 1)" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select value={holType} onChange={(e) => setHolType(e.target.value as 'Public Holiday' | 'Festival' | 'Company Off' | 'Optional')} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Public Holiday">Public Holiday</option>
                <option value="Festival">Festival</option>
                <option value="Company Off">Company Off</option>
                <option value="Optional">Optional</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Start Date</label><input type="date" required value={holDate} onChange={(e) => setHolDate(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">End Date</label><input type="date" value={holEndDate} onChange={(e) => setHolEndDate(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-2"><input type="checkbox" checked={holPaid} onChange={(e) => setHolPaid(e.target.checked)} /><span>Paid Holiday</span></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={holRecurring} onChange={(e) => setHolRecurring(e.target.checked)} /><span>Recurring Annually</span></label>
          </div>
          <div><label className="block text-xs font-medium mb-1">Notes</label><input type="text" value={holDesc} onChange={(e) => setHolDesc(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setHolidayModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Holiday</button></div>
        </form>
      </Modal>
    </div>
  );
}
