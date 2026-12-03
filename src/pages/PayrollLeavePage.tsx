import type { PaginationMeta } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface PayrollRow {
  _id: string;
  periodLabel: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  basePay: number;
  overtimeAndTips: number;
  deductions: number;
  netPay: number;
  status: string;
}

interface LeaveRow {
  _id: string;
  employeeName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: string;
  reviewedBy: string;
}

export function PayrollLeavePage() {
  const tenant = useAppSelector(selectActiveTenant);
  const { format: formatMoney } = useCurrency();
  const [tab, setTab] = useState<'payroll' | 'leave'>('payroll');
  const [payrollRows, setPayrollRows] = useState<PayrollRow[]>([]);
  const [payrollMeta, setPayrollMeta] = useState<PaginationMeta>();
  const [leaveRows, setLeaveRows] = useState<LeaveRow[]>([]);
  const [leaveMeta, setLeaveMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [empName, setEmpName] = useState('');
  const [leaveType, setLeaveType] = useState('Annual Leave');
  const [startDate, setStartDate] = useState('2026-12-18');
  const [endDate, setEndDate] = useState('2026-12-19');
  const [daysCount, setDaysCount] = useState(2);
  const [reason, setReason] = useState('');

  const loadData = () => {
    setLoading(true);
    if (tab === 'payroll') {
      apiClient
        .get('/organization/payroll', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        })
        .then((res) => {
          setPayrollRows(res.data.items ?? []);
          setPayrollMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    } else {
      apiClient
        .get('/organization/leaves', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        })
        .then((res) => {
          setLeaveRows(res.data.items ?? []);
          setLeaveMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadData();
  }, [tab, page, search, statusFilter, sortBy, sortOrder, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const generatePayroll = async () => {
    await apiClient.post('/organization/payroll/generate', { periodLabel: 'Dec 2026 — Cycle 1' });
    loadData();
  };

  const markPaid = async (id: string) => {
    await apiClient.patch(`/organization/payroll/${id}/pay`);
    loadData();
  };

  const reviewLeave = async (id: string, status: 'Approved' | 'Rejected') => {
    await apiClient.patch(`/organization/leaves/${id}`, { status });
    loadData();
  };

  const submitLeave = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/organization/leaves', {
      employeeName: empName,
      leaveType,
      startDate,
      endDate,
      daysCount,
      reason,
    });
    setLeaveModalOpen(false);
    setEmpName('');
    setReason('');
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll & Leave Management"
        subtitle="Generate bi-weekly hospitality payroll runs, disburse net pay to ledgers, and review staff leave requests."
        actions={
          tab === 'payroll' ? (
            <button type="button" onClick={generatePayroll} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" />
              <span>Generate Dec Cycle 1</span>
            </button>
          ) : (
            <button type="button" onClick={() => setLeaveModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" />
              <span>Submit Leave Request</span>
            </button>
          )
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        <button type="button" onClick={() => { setTab('payroll'); setStatusFilter('All'); setPage(1); setSortBy('createdAt'); setSortOrder('desc'); }} className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === 'payroll' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Payroll Runs
        </button>
        <button type="button" onClick={() => { setTab('leave'); setStatusFilter('All'); setPage(1); setSortBy('createdAt'); setSortOrder('desc'); }} className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === 'leave' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Leave Requests
        </button>
      </div>

      {tab === 'payroll' ? (
        <DataTable
          rows={payrollRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search employee or payroll period..."
          filterOptions={['All', 'Pending', 'Paid']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={payrollMeta}
          onPageChange={setPage}
          columns={[
            { key: 'periodLabel', label: 'Cycle', sortable: true, render: (r) => <span className="text-xs font-medium">{r.periodLabel}</span> },
            { key: 'employeeName', label: 'Employee', sortable: true, render: (r) => <div><div className="font-medium">{r.employeeName}</div><div className="text-xs text-slate-500">{r.employeeCode} · {r.departmentName}</div></div> },
            { key: 'basePay', label: 'Base Pay', align: 'right', sortable: true, render: (r) => <span className="font-mono">{formatMoney(r.basePay)}</span> },
            { key: 'overtimeAndTips', label: 'Tips/OT', align: 'right', sortable: true, render: (r) => <span className="font-mono">+{formatMoney(r.overtimeAndTips)}</span> },
            { key: 'netPay', label: 'Net Pay', align: 'right', sortable: true, render: (r) => <span className="font-mono font-semibold">{formatMoney(r.netPay)}</span> },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.status === 'Paid' ? 'text-emerald-600' : 'text-amber-600'}`}>{r.status}</span> },
            {
              key: 'actions',
              label: 'Disbursement',
              align: 'right',
              render: (r) =>
                r.status === 'Pending' ? (
                  <button type="button" onClick={() => markPaid(r._id)} className="text-xs font-medium text-accent hover:underline">
                    Mark Paid
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Settled</span>
                ),
            },
          ]}
        />
      ) : (
        <DataTable
          rows={leaveRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search employee or leave type..."
          filterOptions={['All', 'Pending', 'Approved', 'Rejected']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={leaveMeta}
          onPageChange={setPage}
          columns={[
            { key: 'employeeName', label: 'Employee', sortable: true, render: (r) => <span className="font-medium">{r.employeeName}</span> },
            { key: 'leaveType', label: 'Type', sortable: true, render: (r) => <span className="text-xs">{r.leaveType}</span> },
            { key: 'startDate', label: 'Window', sortable: true, render: (r) => <span className="font-mono text-xs">{r.startDate} → {r.endDate} ({r.daysCount}d)</span> },
            { key: 'reason', label: 'Reason', render: (r) => <span className="text-xs text-slate-500">{r.reason || '—'}</span> },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
            {
              key: 'actions',
              label: 'Review',
              align: 'right',
              render: (r) =>
                r.status === 'Pending' ? (
                  <div className="inline-flex items-center gap-2">
                    <button type="button" onClick={() => reviewLeave(r._id, 'Approved')} className="text-xs font-medium text-emerald-600 hover:underline">Approve</button>
                    <button type="button" onClick={() => reviewLeave(r._id, 'Rejected')} className="text-xs text-red-600 hover:underline">Reject</button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">By {r.reviewedBy || 'Manager'}</span>
                ),
            },
          ]}
        />
      )}

      <Modal isOpen={leaveModalOpen} onClose={() => setLeaveModalOpen(false)} title="Submit Leave Request">
        <form onSubmit={submitLeave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Employee Name</label>
              <input type="text" required value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Hannah Kim" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Leave Type</label>
              <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Annual Leave">Annual Leave</option>
                <option value="Sick Leave">Sick Leave</option>
                <option value="Parental Leave">Parental Leave</option>
                <option value="Unpaid Leave">Unpaid Leave</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">End Date</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Days</label>
              <input type="number" min={1} value={daysCount} onChange={(e) => setDaysCount(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLeaveModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Submit Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
