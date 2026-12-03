import type { PaginationMeta } from '@restro/shared';
import {
  Banknote,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Eye,
  FileSpreadsheet,
  History,
  Layers,
  Play,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant, selectHasPermission } from '../store/selectors';
import { useCurrency } from '../utils/currency';

type PayrollTab = 'dashboard' | 'runs' | 'payments' | 'periods' | 'structures' | 'history';

interface PayrollDashboardData {
  summary: {
    totalDisbursedNet: number;
    pendingDisbursementNet: number;
    pendingSlipsCount: number;
    totalGrossYtd: number;
    totalDeductionsYtd: number;
    monthlyBaseLiability: number;
    totalRuns: number;
    openPeriods: number;
    activeStructures: number;
    coveredEmployees: number;
    paymentsCount: number;
  };
  departmentBreakdown: Array<{ department: string; headcount: number; slipsCount: number; netTotal: number }>;
  recentRuns: PayrollBatchRunRow[];
  recentPayments: PayrollPaymentRow[];
  upcomingPeriods: PayrollPeriodRow[];
}

interface PayrollBatchRunRow {
  _id: string;
  runNumber: string;
  periodId?: string;
  periodLabel: string;
  payDate: string;
  departmentFilter: string;
  employeeCount: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  paidCount: number;
  status: string;
  executedBy: string;
  notes?: string;
}

interface PayrollSlipRow {
  _id: string;
  batchRunId?: string;
  runNumber?: string;
  periodLabel: string;
  employeeId?: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  salaryStructureName?: string;
  basePay: number;
  basicPay?: number;
  allowances?: number;
  overtimeAndTips: number;
  grossPay?: number;
  taxDeduction?: number;
  pfDeduction?: number;
  otherDeductions?: number;
  deductions: number;
  netPay: number;
  workingDays?: number;
  unpaidLeaveDays?: number;
  paymentMethod?: string;
  paymentReference?: string;
  paidBy?: string;
  paidAt?: string;
  status: string;
}

interface PayrollPaymentRow {
  _id: string;
  paymentNumber: string;
  payrollSlipId?: string;
  batchRunId?: string;
  runNumber?: string;
  periodLabel: string;
  employeeName: string;
  employeeCode: string;
  amount: number;
  paymentMethod: string;
  paymentReference: string;
  bankAccountHint?: string;
  paidBy: string;
  paidAt: string;
  status: string;
}

interface PayrollPeriodRow {
  _id: string;
  periodCode: string;
  name: string;
  frequency: 'Monthly' | 'Bi-Weekly' | 'Weekly';
  startDate: string;
  endDate: string;
  payDate: string;
  workingDays: number;
  status: 'Open' | 'Processing' | 'Closed';
}

interface SalaryStructureRow {
  _id: string;
  name: string;
  code: string;
  employmentType: string;
  payFrequency: 'Monthly' | 'Bi-Weekly' | 'Weekly';
  basicPercent: number;
  hraPercent: number;
  allowanceFixed: number;
  overtimeHourlyRate: number;
  providentFundPercent: number;
  socialSecurityPercent: number;
  taxRatePercent: number;
  latePenaltyPerDay: number;
  description?: string;
  isDefault: boolean;
  isActive: boolean;
}

interface SimpleEmployee {
  _id: string;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  designationTitle: string;
  salaryStructureId?: string;
  salaryStructureName?: string;
  status: string;
}

const TABS: Array<{ id: PayrollTab; label: string; icon: ReactNode }> = [
  { id: 'dashboard', label: 'Payroll Dashboard', icon: <Wallet className="w-4 h-4" /> },
  { id: 'runs', label: 'Payroll Runs', icon: <Play className="w-4 h-4" /> },
  { id: 'payments', label: 'Payroll Payments', icon: <CreditCard className="w-4 h-4" /> },
  { id: 'periods', label: 'Payroll Periods', icon: <CalendarRange className="w-4 h-4" /> },
  { id: 'structures', label: 'Salary Structures', icon: <Layers className="w-4 h-4" /> },
  { id: 'history', label: 'Payroll History', icon: <History className="w-4 h-4" /> },
];

export function PayrollManagementPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const canWrite = useAppSelector((s) => selectHasPermission(s, 'payroll:write'));
  const { format: formatMoney, symbol: currencySymbol } = useCurrency();

  const [activeTab, setActiveTab] = useState<PayrollTab>('dashboard');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Shared lookup lists
  const [periods, setPeriods] = useState<PayrollPeriodRow[]>([]);
  const [structures, setStructures] = useState<SalaryStructureRow[]>([]);
  const [employees, setEmployees] = useState<SimpleEmployee[]>([]);

  // Dashboard
  const [dashboard, setDashboard] = useState<PayrollDashboardData | null>(null);

  // Runs tab
  const [runs, setRuns] = useState<PayrollBatchRunRow[]>([]);
  const [runsMeta, setRunsMeta] = useState<PaginationMeta>();
  const [runsLoading, setRunsLoading] = useState(false);
  const [runsPage, setRunsPage] = useState(1);
  const [runsSearch, setRunsSearch] = useState('');
  const [runsStatus, setRunsStatus] = useState('All');
  const [runsSortBy, setRunsSortBy] = useState('createdAt');
  const [runsSortOrder, setRunsSortOrder] = useState<'asc' | 'desc'>('desc');

  // Run Detail modal
  const [runDetailModal, setRunDetailModal] = useState<{ run: PayrollBatchRunRow; slips: PayrollSlipRow[] } | null>(null);
  const [runSlipSearch, setRunSlipSearch] = useState('');
  const [runSlipStatus, setRunSlipStatus] = useState('All');
  const [runSlipSortBy, setRunSlipSortBy] = useState('employeeName');
  const [runSlipSortOrder, setRunSlipSortOrder] = useState<'asc' | 'desc'>('asc');
  const [runSlipPage, setRunSlipPage] = useState(1);

  // Payments tab
  const [payments, setPayments] = useState<PayrollPaymentRow[]>([]);
  const [paymentsMeta, setPaymentsMeta] = useState<PaginationMeta>();
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [paymentsSearch, setPaymentsSearch] = useState('');
  const [paymentsSortBy, setPaymentsSortBy] = useState('paidAt');
  const [paymentsSortOrder, setPaymentsSortOrder] = useState<'asc' | 'desc'>('desc');
  const [pendingSlips, setPendingSlips] = useState<PayrollSlipRow[]>([]);
  const [pendingSearch, setPendingSearch] = useState('');
  const [pendingSort, setPendingSort] = useState('employeeName:asc');
  const [pendingPage, setPendingPage] = useState(1);

  // Periods tab
  const [pagedPeriods, setPagedPeriods] = useState<PayrollPeriodRow[]>([]);
  const [periodsMeta, setPeriodsMeta] = useState<PaginationMeta>();
  const [periodsLoading, setPeriodsLoading] = useState(false);
  const [periodsPage, setPeriodsPage] = useState(1);
  const [periodsSearch, setPeriodsSearch] = useState('');
  const [periodsStatus, setPeriodsStatus] = useState('All');
  const [periodsSort, setPeriodsSort] = useState('startDate:desc');

  // Salary Structures tab
  const [pagedStructures, setPagedStructures] = useState<SalaryStructureRow[]>([]);
  const [structuresMeta, setStructuresMeta] = useState<PaginationMeta>();
  const [structuresLoading, setStructuresLoading] = useState(false);
  const [structuresPage, setStructuresPage] = useState(1);
  const [structuresSearch, setStructuresSearch] = useState('');
  const [structuresStatus, setStructuresStatus] = useState('All');
  const [structuresSort, setStructuresSort] = useState('name:asc');

  // History tab
  const [historySlips, setHistorySlips] = useState<PayrollSlipRow[]>([]);
  const [historyMeta, setHistoryMeta] = useState<PaginationMeta>();
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState('All');
  const [historyPeriodFilter, setHistoryPeriodFilter] = useState('All');
  const [historySortBy, setHistorySortBy] = useState('createdAt');
  const [historySortOrder, setHistorySortOrder] = useState<'asc' | 'desc'>('desc');

  // Modals
  const [executeModalOpen, setExecuteModalOpen] = useState(false);
  const [execPeriodId, setExecPeriodId] = useState('');
  const [execDept, setExecDept] = useState('All Departments');
  const [execOvertime, setExecOvertime] = useState(2);
  const [execAutoApprove, setExecAutoApprove] = useState(true);
  const [execNotes, setExecNotes] = useState('');

  const [disburseTarget, setDisburseTarget] = useState<{ slipId?: string; batchRunId?: string; label: string; amount?: number } | null>(null);
  const [disburseMethod, setDisburseMethod] = useState('Bank Transfer');
  const [disburseRef, setDisburseRef] = useState('');

  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [periodName, setPeriodName] = useState('');
  const [periodCode, setPeriodCode] = useState('');
  const [periodFreq, setPeriodFreq] = useState<'Monthly' | 'Bi-Weekly' | 'Weekly'>('Monthly');
  const [periodStart, setPeriodStart] = useState('2027-01-01');
  const [periodEnd, setPeriodEnd] = useState('2027-01-31');
  const [periodPayDate, setPeriodPayDate] = useState('2027-02-02');
  const [periodWorkingDays, setPeriodWorkingDays] = useState(26);

  const [structModalOpen, setStructModalOpen] = useState(false);
  const [editingStruct, setEditingStruct] = useState<SalaryStructureRow | null>(null);
  const [stName, setStName] = useState('');
  const [stCode, setStCode] = useState('');
  const [stEmpType, setStEmpType] = useState('Full-Time');
  const [stFreq, setStFreq] = useState<'Monthly' | 'Bi-Weekly' | 'Weekly'>('Monthly');
  const [stBasicPct, setStBasicPct] = useState(60);
  const [stHraPct, setStHraPct] = useState(20);
  const [stAllowFixed, setStAllowFixed] = useState(2500);
  const [stOtRate, setStOtRate] = useState(350);
  const [stPfPct, setStPfPct] = useState(10);
  const [stSsfPct, setStSsfPct] = useState(1);
  const [stTaxPct, setStTaxPct] = useState(5);
  const [stLatePenalty, setStLatePenalty] = useState(0);
  const [stDefault, setStDefault] = useState(false);
  const [stDesc, setStDesc] = useState('');

  const [assignModalStruct, setAssignModalStruct] = useState<SalaryStructureRow | null>(null);
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);

  const [payslipView, setPayslipView] = useState<PayrollSlipRow | null>(null);

  const clearAlerts = () => {
    setFeedback('');
    setErrorMsg('');
  };

  const loadLookups = async () => {
    const [pRes, sRes, eRes] = await Promise.all([
      apiClient.get('/organization/payroll/periods', { params: { limit: 100 } }),
      apiClient.get('/organization/payroll/salary-structures', { params: { limit: 100 } }),
      apiClient.get('/organization/employees', { params: { limit: 100 } }),
    ]);
    const pItems: PayrollPeriodRow[] = pRes.data?.items ?? [];
    setPeriods(pItems);
    setStructures(sRes.data?.items ?? []);
    setEmployees(eRes.data?.items ?? []);
    if (!execPeriodId && pItems.length > 0) {
      const openP = pItems.find((p) => p.status !== 'Closed') ?? pItems[0];
      if (openP) setExecPeriodId(openP._id);
    }
  };

  const loadDashboard = async () => {
    const res = await apiClient.get('/organization/payroll/dashboard');
    setDashboard(res.data);
  };

  const loadRuns = async () => {
    setRunsLoading(true);
    try {
      const res = await apiClient.get('/organization/payroll/runs', {
        params: {
          page: runsPage,
          limit: 10,
          status: runsStatus !== 'All' ? runsStatus : undefined,
          search: runsSearch || undefined,
          sortBy: runsSortBy,
          sortOrder: runsSortOrder,
        },
      });
      setRuns(res.data?.items ?? []);
      setRunsMeta(res.data?.meta);
    } finally {
      setRunsLoading(false);
    }
  };

  const loadPayments = async () => {
    setPaymentsLoading(true);
    try {
      const [payRes, pendRes] = await Promise.all([
        apiClient.get('/organization/payroll/payments', {
          params: {
            page: paymentsPage,
            limit: 10,
            search: paymentsSearch || undefined,
            sortBy: paymentsSortBy,
            sortOrder: paymentsSortOrder,
          },
        }),
        apiClient.get('/organization/payroll/history', { params: { status: 'Pending', limit: 100 } }),
      ]);
      setPayments(payRes.data?.items ?? []);
      setPaymentsMeta(payRes.data?.meta);
      setPendingSlips(pendRes.data?.items ?? []);
    } finally {
      setPaymentsLoading(false);
    }
  };

  const loadPeriodsTab = async () => {
    const [sortBy, sortOrder] = periodsSort.split(':');
    setPeriodsLoading(true);
    try {
      const res = await apiClient.get('/organization/payroll/periods', {
        params: {
          page: periodsPage,
          limit: 9,
          search: periodsSearch || undefined,
          status: periodsStatus !== 'All' ? periodsStatus : undefined,
          sortBy,
          sortOrder,
        },
      });
      setPagedPeriods(res.data?.items ?? []);
      setPeriodsMeta(res.data?.meta);
    } finally {
      setPeriodsLoading(false);
    }
  };

  const loadStructuresTab = async () => {
    const [sortBy, sortOrder] = structuresSort.split(':');
    setStructuresLoading(true);
    try {
      const res = await apiClient.get('/organization/payroll/salary-structures', {
        params: {
          page: structuresPage,
          limit: 6,
          search: structuresSearch || undefined,
          status: structuresStatus !== 'All' ? structuresStatus : undefined,
          sortBy,
          sortOrder,
        },
      });
      setPagedStructures(res.data?.items ?? []);
      setStructuresMeta(res.data?.meta);
    } finally {
      setStructuresLoading(false);
    }
  };

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const res = await apiClient.get('/organization/payroll/history', {
        params: {
          page: historyPage,
          limit: 12,
          status: historyStatus !== 'All' ? historyStatus : undefined,
          periodLabel: historyPeriodFilter !== 'All' ? historyPeriodFilter : undefined,
          search: historySearch || undefined,
          sortBy: historySortBy,
          sortOrder: historySortOrder,
        },
      });
      setHistorySlips(res.data?.items ?? []);
      setHistoryMeta(res.data?.meta);
    } finally {
      setHistoryLoading(false);
    }
  };

  const refreshActive = async () => {
    await Promise.all([loadDashboard(), loadLookups()]);
    if (activeTab === 'runs') await loadRuns();
    if (activeTab === 'payments') await loadPayments();
    if (activeTab === 'periods') await loadPeriodsTab();
    if (activeTab === 'structures') await loadStructuresTab();
    if (activeTab === 'history') await loadHistory();
  };

  useEffect(() => {
    void loadDashboard();
    void loadLookups();
  }, [tenant?._id]);

  useEffect(() => {
    if (activeTab === 'runs') void loadRuns();
  }, [activeTab, runsPage, runsStatus, runsSearch, runsSortBy, runsSortOrder, tenant?._id]);

  useEffect(() => {
    if (activeTab === 'payments') void loadPayments();
  }, [activeTab, paymentsPage, paymentsSearch, paymentsSortBy, paymentsSortOrder, tenant?._id]);

  useEffect(() => {
    if (activeTab === 'periods') void loadPeriodsTab();
  }, [activeTab, periodsPage, periodsSearch, periodsStatus, periodsSort, tenant?._id]);

  useEffect(() => {
    if (activeTab === 'structures') void loadStructuresTab();
  }, [activeTab, structuresPage, structuresSearch, structuresStatus, structuresSort, tenant?._id]);

  useEffect(() => {
    if (activeTab === 'history') void loadHistory();
  }, [activeTab, historyPage, historyStatus, historyPeriodFilter, historySearch, historySortBy, historySortOrder, tenant?._id]);

  const handleExecuteRun = async (e: FormEvent) => {
    e.preventDefault();
    clearAlerts();
    try {
      const res = await apiClient.post('/organization/payroll/runs/execute', {
        periodId: execPeriodId || undefined,
        departmentFilter: execDept,
        defaultOvertimeHours: execOvertime,
        autoApprove: execAutoApprove,
        notes: execNotes,
      });
      setExecuteModalOpen(false);
      setExecNotes('');
      setFeedback(`Executed run ${res.data?.run?.runNumber ?? ''} with ${res.data?.slipsCount ?? 0} payslips.`);
      await refreshActive();
      setActiveTab('runs');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to execute payroll run.');
    }
  };

  const handleOpenRunDetail = async (runId: string) => {
    const res = await apiClient.get(`/organization/payroll/runs/${runId}`);
    setRunSlipSearch('');
    setRunSlipStatus('All');
    setRunSlipPage(1);
    setRunDetailModal(res.data);
  };

  const handleUpdateRunStatus = async (runId: string, status: 'Approved' | 'Voided') => {
    clearAlerts();
    await apiClient.patch(`/organization/payroll/runs/${runId}`, { status });
    setFeedback(`Payroll run updated to ${status}.`);
    await refreshActive();
  };

  const handleDisburse = async (e: FormEvent) => {
    e.preventDefault();
    if (!disburseTarget) return;
    clearAlerts();
    try {
      const res = await apiClient.post('/organization/payroll/payments/disburse', {
        slipId: disburseTarget.slipId,
        batchRunId: disburseTarget.batchRunId,
        paymentMethod: disburseMethod,
        paymentReference: disburseRef || undefined,
      });
      setDisburseTarget(null);
      setDisburseRef('');
      setFeedback(
        `Disbursed ${res.data?.disbursedCount ?? 1} payslip(s) totaling ${formatMoney(res.data?.totalDisbursed ?? 0)}. Ledger accounts updated.`,
      );
      if (runDetailModal && disburseTarget.batchRunId === runDetailModal.run._id) {
        const refreshed = await apiClient.get(`/organization/payroll/runs/${runDetailModal.run._id}`);
        setRunDetailModal(refreshed.data);
      }
      await refreshActive();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to disburse payroll.');
    }
  };

  const handleCreatePeriod = async (e: FormEvent) => {
    e.preventDefault();
    clearAlerts();
    try {
      await apiClient.post('/organization/payroll/periods', {
        name: periodName,
        periodCode,
        frequency: periodFreq,
        startDate: periodStart,
        endDate: periodEnd,
        payDate: periodPayDate,
        workingDays: periodWorkingDays,
      });
      setPeriodModalOpen(false);
      setPeriodName('');
      setPeriodCode('');
      setFeedback('Payroll period added.');
      await refreshActive();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to create payroll period.');
    }
  };

  const handleCyclePeriodStatus = async (p: PayrollPeriodRow, status: 'Open' | 'Processing' | 'Closed') => {
    clearAlerts();
    await apiClient.patch(`/organization/payroll/periods/${p._id}`, { status });
    setFeedback(`Period ${p.name} marked ${status}.`);
    await refreshActive();
  };

  const handleDeletePeriod = async (id: string) => {
    await apiClient.delete(`/organization/payroll/periods/${id}`);
    await refreshActive();
  };

  const openStructModal = (st?: SalaryStructureRow) => {
    if (st) {
      setEditingStruct(st);
      setStName(st.name);
      setStCode(st.code);
      setStEmpType(st.employmentType);
      setStFreq(st.payFrequency);
      setStBasicPct(st.basicPercent);
      setStHraPct(st.hraPercent);
      setStAllowFixed(st.allowanceFixed);
      setStOtRate(st.overtimeHourlyRate);
      setStPfPct(st.providentFundPercent);
      setStSsfPct(st.socialSecurityPercent);
      setStTaxPct(st.taxRatePercent);
      setStLatePenalty(st.latePenaltyPerDay);
      setStDefault(st.isDefault);
      setStDesc(st.description || '');
    } else {
      setEditingStruct(null);
      setStName('');
      setStCode('');
      setStEmpType('Full-Time');
      setStFreq('Monthly');
      setStBasicPct(60);
      setStHraPct(20);
      setStAllowFixed(2500);
      setStOtRate(350);
      setStPfPct(10);
      setStSsfPct(1);
      setStTaxPct(5);
      setStLatePenalty(0);
      setStDefault(false);
      setStDesc('');
    }
    setStructModalOpen(true);
  };

  const handleSaveStructure = async (e: FormEvent) => {
    e.preventDefault();
    clearAlerts();
    const payload = {
      name: stName,
      code: stCode,
      employmentType: stEmpType,
      payFrequency: stFreq,
      basicPercent: stBasicPct,
      hraPercent: stHraPct,
      allowanceFixed: stAllowFixed,
      overtimeHourlyRate: stOtRate,
      providentFundPercent: stPfPct,
      socialSecurityPercent: stSsfPct,
      taxRatePercent: stTaxPct,
      latePenaltyPerDay: stLatePenalty,
      isDefault: stDefault,
      description: stDesc,
    };
    if (editingStruct) {
      await apiClient.patch(`/organization/payroll/salary-structures/${editingStruct._id}`, payload);
      setFeedback(`Updated salary structure ${stName}.`);
    } else {
      await apiClient.post('/organization/payroll/salary-structures', payload);
      setFeedback(`Created salary structure ${stName}.`);
    }
    setStructModalOpen(false);
    await refreshActive();
  };

  const openAssignModal = (st: SalaryStructureRow) => {
    setAssignModalStruct(st);
    setSelectedEmpIds(employees.filter((e) => e.salaryStructureId === st._id).map((e) => e._id));
  };

  const handleAssignStructure = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignModalStruct) return;
    clearAlerts();
    try {
      const res = await apiClient.post(`/organization/payroll/salary-structures/${assignModalStruct._id}/assign`, {
        employeeIds: selectedEmpIds,
      });
      setAssignModalStruct(null);
      setFeedback(`Assigned ${res.data?.structureName} to ${res.data?.updatedCount ?? 0} employee(s).`);
      await refreshActive();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Select at least one employee.');
    }
  };

  const departments = Array.from(new Set(employees.map((e) => e.departmentName).filter(Boolean)));
  const periodLabels = Array.from(new Set(periods.map((p) => p.name)));

  const handleRunsSort = (field: string) => {
    if (runsSortBy === field) {
      setRunsSortOrder((p) => (p === 'asc' ? 'desc' : 'asc'));
    } else {
      setRunsSortBy(field);
      setRunsSortOrder(field === 'runNumber' || field === 'periodLabel' ? 'asc' : 'desc');
    }
    setRunsPage(1);
  };

  const handlePaymentsSort = (field: string) => {
    if (paymentsSortBy === field) {
      setPaymentsSortOrder((p) => (p === 'asc' ? 'desc' : 'asc'));
    } else {
      setPaymentsSortBy(field);
      setPaymentsSortOrder(field === 'employeeName' || field === 'paymentNumber' ? 'asc' : 'desc');
    }
    setPaymentsPage(1);
  };

  const handleHistorySort = (field: string) => {
    if (historySortBy === field) {
      setHistorySortOrder((p) => (p === 'asc' ? 'desc' : 'asc'));
    } else {
      setHistorySortBy(field);
      setHistorySortOrder(field === 'employeeName' || field === 'periodLabel' ? 'asc' : 'desc');
    }
    setHistoryPage(1);
  };

  const filteredPendingSlips = useMemo(() => {
    const q = pendingSearch.trim().toLowerCase();
    const list = pendingSlips.filter((s) => {
      if (!q) return true;
      return (
        s.employeeName.toLowerCase().includes(q) ||
        s.periodLabel.toLowerCase().includes(q) ||
        s.departmentName.toLowerCase().includes(q) ||
        (s.employeeCode || '').toLowerCase().includes(q)
      );
    });
    const [field, dir] = pendingSort.split(':');
    const mul = dir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (field === 'netPay') return (a.netPay - b.netPay) * mul;
      return String((a as unknown as Record<string, unknown>)[field] ?? '').localeCompare(
        String((b as unknown as Record<string, unknown>)[field] ?? ''),
      ) * mul;
    });
  }, [pendingSlips, pendingSearch, pendingSort]);

  const PENDING_PAGE_SIZE = 6;
  const pendingTotalPages = Math.max(1, Math.ceil(filteredPendingSlips.length / PENDING_PAGE_SIZE));
  const safePendingPage = Math.min(pendingPage, pendingTotalPages);
  const pagedPendingSlips = filteredPendingSlips.slice(
    (safePendingPage - 1) * PENDING_PAGE_SIZE,
    safePendingPage * PENDING_PAGE_SIZE,
  );

  const filteredRunSlips = useMemo(() => {
    if (!runDetailModal) return [];
    const q = runSlipSearch.trim().toLowerCase();
    const list = runDetailModal.slips.filter((s) => {
      if (runSlipStatus !== 'All' && s.status !== runSlipStatus) return false;
      if (!q) return true;
      return (
        s.employeeName.toLowerCase().includes(q) ||
        s.employeeCode.toLowerCase().includes(q) ||
        (s.salaryStructureName || '').toLowerCase().includes(q)
      );
    });
    const mul = runSlipSortOrder === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (runSlipSortBy === 'grossPay') {
        return ((a.grossPay ?? a.basePay + a.overtimeAndTips) - (b.grossPay ?? b.basePay + b.overtimeAndTips)) * mul;
      }
      if (runSlipSortBy === 'deductions' || runSlipSortBy === 'netPay') {
        return (a[runSlipSortBy] - b[runSlipSortBy]) * mul;
      }
      return String((a as unknown as Record<string, unknown>)[runSlipSortBy] ?? '').localeCompare(
        String((b as unknown as Record<string, unknown>)[runSlipSortBy] ?? ''),
      ) * mul;
    });
  }, [runDetailModal, runSlipSearch, runSlipStatus, runSlipSortBy, runSlipSortOrder]);

  const RUN_SLIP_PAGE_SIZE = 8;
  const runSlipTotalPages = Math.max(1, Math.ceil(filteredRunSlips.length / RUN_SLIP_PAGE_SIZE));
  const safeRunSlipPage = Math.min(runSlipPage, runSlipTotalPages);
  const pagedRunSlips = filteredRunSlips.slice((safeRunSlipPage - 1) * RUN_SLIP_PAGE_SIZE, safeRunSlipPage * RUN_SLIP_PAGE_SIZE);

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      Paid: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      Settled: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      Completed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      Closed: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      Approved: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border-sky-200 dark:border-sky-800',
      Open: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border-sky-200 dark:border-sky-800',
      Processing: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      'Partially Paid': 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      Pending: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      Draft: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      Voided: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border-red-200 dark:border-red-800',
    };
    return (
      <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border ${map[status] || map.Draft}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll Management"
        subtitle="Manage salary structures, payroll periods, multi-employee batch runs, payouts, and printable payslip history."
        actions={
          canWrite ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPeriodModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="w-4 h-4" />
                <span>New Period</span>
              </button>
              <button
                type="button"
                onClick={() => setExecuteModalOpen(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Play className="w-4 h-4" />
                <span>Execute Payroll Run</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {feedback && (
        <div className="px-4 py-2.5 text-xs font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline ml-4">Dismiss</button>
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 text-xs font-medium bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 rounded-lg flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="underline ml-4">Dismiss</button>
        </div>
      )}

      {/* Sub-module Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
              activeTab === t.id
                ? 'bg-accent-soft text-accent'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.id === 'payments' && (dashboard?.summary.pendingSlipsCount ?? 0) > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded bg-amber-500 text-white tabular-nums">
                {dashboard?.summary.pendingSlipsCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: DASHBOARD */}
      {activeTab === 'dashboard' && dashboard && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Total Disbursed (Net)</span>
                <Banknote className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-bold font-mono">{formatMoney(dashboard.summary.totalDisbursedNet)}</div>
              <div className="text-[11px] text-slate-500 mt-1">{dashboard.summary.paymentsCount} settled payouts</div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Pending Disbursement</span>
                <CreditCard className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                {formatMoney(dashboard.summary.pendingDisbursementNet)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">{dashboard.summary.pendingSlipsCount} payslips awaiting payout</div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Monthly Base Liability</span>
                <Users className="w-4 h-4 text-sky-500" />
              </div>
              <div className="text-2xl font-bold font-mono">{formatMoney(dashboard.summary.monthlyBaseLiability)}</div>
              <div className="text-[11px] text-slate-500 mt-1">{dashboard.summary.coveredEmployees} covered staff · {dashboard.summary.activeStructures} structures</div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                <span>Gross vs Deductions YTD</span>
                <FileSpreadsheet className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-2xl font-bold font-mono">{formatMoney(dashboard.summary.totalGrossYtd)}</div>
              <div className="text-[11px] text-slate-500 mt-1">Deductions: {formatMoney(dashboard.summary.totalDeductionsYtd)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Department Payroll Breakdown</h3>
                <span className="text-xs text-slate-500">{dashboard.departmentBreakdown.length} departments</span>
              </div>
              <div className="space-y-2.5">
                {dashboard.departmentBreakdown.map((d) => (
                  <div key={d.department} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200/70 dark:border-slate-800">
                    <div>
                      <div className="text-xs font-medium">{d.department}</div>
                      <div className="text-[11px] text-slate-500">{d.headcount} staff · {d.slipsCount} slips generated</div>
                    </div>
                    <div className="text-sm font-mono font-semibold">{formatMoney(d.netTotal)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Recent Batch Runs</h3>
                <button type="button" onClick={() => setActiveTab('runs')} className="text-xs text-accent hover:underline">
                  View all runs
                </button>
              </div>
              <div className="space-y-2.5">
                {dashboard.recentRuns.map((run) => (
                  <div key={run._id} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200/70 dark:border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">{run.runNumber}</span>
                        {statusBadge(run.status)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {run.periodLabel} · {run.employeeCount} staff ({run.paidCount} paid)
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-mono font-semibold">{formatMoney(run.totalNet)}</div>
                      <button type="button" onClick={() => handleOpenRunDetail(run._id)} className="text-[11px] text-accent hover:underline">
                        Inspect slips
                      </button>
                    </div>
                  </div>
                ))}
                {dashboard.recentRuns.length === 0 && (
                  <div className="text-xs text-slate-500 py-6 text-center">No payroll runs recorded yet.</div>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Recent Payouts</h3>
                <button type="button" onClick={() => setActiveTab('payments')} className="text-xs text-accent hover:underline">
                  Open payment queue
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dashboard.recentPayments.map((p) => (
                  <div key={p._id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium">{p.employeeName} <span className="font-mono text-slate-400">({p.employeeCode})</span></div>
                      <div className="text-[11px] text-slate-500">{p.paymentNumber} · {p.paymentMethod} · {p.paymentReference}</div>
                    </div>
                    <div className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">{formatMoney(p.amount)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Payroll Periods</h3>
                <button type="button" onClick={() => setActiveTab('periods')} className="text-xs text-accent hover:underline">
                  Manage periods
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dashboard.upcomingPeriods.map((p) => (
                  <div key={p._id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium">{p.name}</div>
                      <div className="text-[11px] text-slate-500">{p.startDate} to {p.endDate} · Pay {p.payDate} ({p.workingDays}d)</div>
                    </div>
                    {statusBadge(p.status)}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PAYROLL RUNS */}
      {activeTab === 'runs' && (
        <div className="space-y-4">
          <DataTable
            rows={runs}
            rowKey={(r) => r._id}
            loading={runsLoading}
            search={runsSearch}
            onSearchChange={(v) => { setRunsSearch(v); setRunsPage(1); }}
            searchPlaceholder="Search run number, period, or department..."
            filterOptions={['All', 'Draft', 'Approved', 'Partially Paid', 'Completed', 'Voided']}
            activeFilter={runsStatus}
            onFilterChange={(v) => { setRunsStatus(v); setRunsPage(1); }}
            sortBy={runsSortBy}
            sortOrder={runsSortOrder}
            onSortChange={handleRunsSort}
            meta={runsMeta}
            onPageChange={setRunsPage}
            columns={[
              {
                key: 'runNumber',
                label: 'Run #',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="font-mono text-xs font-semibold">{r.runNumber}</div>
                    <div className="text-[11px] text-slate-500">By {r.executedBy}</div>
                  </div>
                ),
              },
              {
                key: 'periodLabel',
                label: 'Period & Scope',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="text-xs font-medium">{r.periodLabel}</div>
                    <div className="text-[11px] text-slate-500">{r.departmentFilter} · Pay {r.payDate}</div>
                  </div>
                ),
              },
              {
                key: 'employeeCount',
                label: 'Coverage',
                sortable: true,
                align: 'right',
                render: (r) => <span className="font-mono text-xs">{r.paidCount}/{r.employeeCount} paid</span>,
              },
              {
                key: 'totalGross',
                label: 'Gross',
                sortable: true,
                align: 'right',
                render: (r) => <span className="font-mono text-xs">{formatMoney(r.totalGross)}</span>,
              },
              {
                key: 'totalDeductions',
                label: 'Deductions',
                sortable: true,
                align: 'right',
                render: (r) => <span className="font-mono text-xs text-red-600">-{formatMoney(r.totalDeductions)}</span>,
              },
              {
                key: 'totalNet',
                label: 'Net Total',
                sortable: true,
                align: 'right',
                render: (r) => <span className="font-mono text-xs font-semibold">{formatMoney(r.totalNet)}</span>,
              },
              {
                key: 'status',
                label: 'Status',
                sortable: true,
                render: (r) => statusBadge(r.status),
              },
              {
                key: 'actions',
                label: 'Actions',
                align: 'right',
                render: (r) => (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenRunDetail(r._id)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Slips</span>
                    </button>
                    {canWrite && r.status === 'Draft' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateRunStatus(r._id, 'Approved')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-sky-50 text-sky-700 border border-sky-200 rounded hover:bg-sky-100"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Approve</span>
                      </button>
                    )}
                    {canWrite && (r.status === 'Approved' || r.status === 'Partially Paid' || r.status === 'Draft') && r.paidCount < r.employeeCount && (
                      <button
                        type="button"
                        onClick={() => setDisburseTarget({ batchRunId: r._id, label: `Batch Run ${r.runNumber} (${r.employeeCount - r.paidCount} pending slips)` })}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                      >
                        <Banknote className="w-3 h-3" />
                        <span>Pay All</span>
                      </button>
                    )}
                    {canWrite && (r.status === 'Draft' || r.status === 'Approved') && r.paidCount === 0 && (
                      <button
                        type="button"
                        onClick={() => handleUpdateRunStatus(r._id, 'Voided')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 rounded"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Void</span>
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* TAB 3: PAYROLL PAYMENTS */}
      {activeTab === 'payments' && (
        <div className="space-y-6">
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Pending Disbursement Queue</h3>
                <p className="text-xs text-slate-500">Approve and settle pending employee payslips; automatically updates Operating & Payroll Expense ledgers.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pendingSlips.length > 0 && (
                  <>
                    <div className="relative w-52">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={pendingSearch}
                        onChange={(e) => { setPendingSearch(e.target.value); setPendingPage(1); }}
                        placeholder="Search pending employee..."
                        className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <select
                      value={pendingSort}
                      onChange={(e) => { setPendingSort(e.target.value); setPendingPage(1); }}
                      className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    >
                      <option value="employeeName:asc">Sort: Employee (A–Z)</option>
                      <option value="netPay:desc">Sort: Net Pay (High)</option>
                      <option value="netPay:asc">Sort: Net Pay (Low)</option>
                      <option value="periodLabel:asc">Sort: Period</option>
                    </select>
                  </>
                )}
                <span className="text-xs font-mono font-semibold text-amber-600 dark:text-amber-400">
                  {filteredPendingSlips.length} pending
                </span>
              </div>
            </div>
            {pendingSlips.length === 0 ? (
              <div className="text-xs text-slate-500 py-4">All generated payslips have been disbursed.</div>
            ) : filteredPendingSlips.length === 0 ? (
              <div className="text-xs text-slate-500 py-4">No pending payslips match "{pendingSearch}".</div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {pagedPendingSlips.map((s) => (
                    <div key={s._id} className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{s.employeeName}</div>
                        <div className="text-[11px] text-slate-500 truncate">{s.periodLabel} · {s.departmentName}</div>
                        <div className="text-xs font-mono font-bold mt-1">{formatMoney(s.netPay)}</div>
                      </div>
                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPayslipView(s)}
                          className="px-2.5 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded hover:bg-white dark:hover:bg-slate-900"
                        >
                          Slip
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => setDisburseTarget({ slipId: s._id, label: `${s.employeeName} — ${s.periodLabel}`, amount: s.netPay })}
                            className="px-2.5 py-1 text-[11px] font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                          >
                            Pay Now
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {pendingTotalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                    <span className="tabular-nums">Page {safePendingPage} of {pendingTotalPages} · {filteredPendingSlips.length} slips</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safePendingPage <= 1}
                        onClick={() => setPendingPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" /><span>Previous</span>
                      </button>
                      <button
                        type="button"
                        disabled={safePendingPage >= pendingTotalPages}
                        onClick={() => setPendingPage((p) => Math.min(pendingTotalPages, p + 1))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
                      >
                        <span>Next</span><ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <DataTable
            rows={payments}
            rowKey={(p) => p._id}
            loading={paymentsLoading}
            search={paymentsSearch}
            onSearchChange={(v) => { setPaymentsSearch(v); setPaymentsPage(1); }}
            searchPlaceholder="Search payment #, employee, run #, or reference..."
            sortBy={paymentsSortBy}
            sortOrder={paymentsSortOrder}
            onSortChange={handlePaymentsSort}
            meta={paymentsMeta}
            onPageChange={setPaymentsPage}
            columns={[
              { key: 'paymentNumber', label: 'Payout #', sortable: true, render: (p) => <span className="font-mono text-xs font-semibold">{p.paymentNumber}</span> },
              {
                key: 'employeeName',
                label: 'Employee',
                sortable: true,
                render: (p) => (
                  <div>
                    <div className="text-xs font-medium">{p.employeeName}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{p.employeeCode}</div>
                  </div>
                ),
              },
              {
                key: 'periodLabel',
                label: 'Cycle & Run',
                sortable: true,
                render: (p) => (
                  <div>
                    <div className="text-xs">{p.periodLabel}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{p.runNumber || 'Manual'}</div>
                  </div>
                ),
              },
              {
                key: 'paymentMethod',
                label: 'Method & Reference',
                sortable: true,
                render: (p) => (
                  <div>
                    <div className="text-xs font-medium">{p.paymentMethod}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{p.paymentReference} · {p.bankAccountHint}</div>
                  </div>
                ),
              },
              {
                key: 'amount',
                label: 'Amount',
                sortable: true,
                align: 'right',
                render: (p) => <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">{formatMoney(p.amount)}</span>,
              },
              {
                key: 'paidAt',
                label: 'Settled At',
                sortable: true,
                render: (p) => <span className="text-xs text-slate-500">{p.paidAt ? new Date(p.paidAt).toLocaleDateString() : '—'}</span>,
              },
              { key: 'status', label: 'Status', sortable: true, render: (p) => statusBadge(p.status) },
            ]}
          />
        </div>
      )}

      {/* TAB 4: PAYROLL PERIODS */}
      {activeTab === 'periods' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={periodsSearch}
                  onChange={(e) => { setPeriodsSearch(e.target.value); setPeriodsPage(1); }}
                  placeholder="Search period name or code..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Open', 'Processing', 'Closed'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => { setPeriodsStatus(st); setPeriodsPage(1); }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      periodsStatus === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={periodsSort}
                onChange={(e) => { setPeriodsSort(e.target.value); setPeriodsPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="startDate:desc">Sort: Newest Window</option>
                <option value="startDate:asc">Sort: Oldest Window</option>
                <option value="payDate:desc">Sort: Pay Date</option>
                <option value="name:asc">Sort: Name (A–Z)</option>
              </select>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() => setPeriodModalOpen(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Period</span>
              </button>
            )}
          </div>
          {periodsLoading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              Loading payroll periods...
            </div>
          ) : pagedPeriods.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No payroll periods match your filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pagedPeriods.map((p) => (
                <div key={p._id} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[11px] text-slate-400">{p.periodCode} · {p.frequency}</div>
                      <div className="text-sm font-semibold">{p.name}</div>
                    </div>
                    {statusBadge(p.status)}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg">
                    <div><span className="text-slate-400 block text-[10px]">Window</span>{p.startDate} → {p.endDate}</div>
                    <div><span className="text-slate-400 block text-[10px]">Pay Date & Days</span>{p.payDate} ({p.workingDays}d)</div>
                  </div>
                  {canWrite && (
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex gap-1.5">
                        {p.status !== 'Open' && (
                          <button type="button" onClick={() => handleCyclePeriodStatus(p, 'Open')} className="px-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50">
                            Reopen
                          </button>
                        )}
                        {p.status !== 'Closed' && (
                          <button type="button" onClick={() => handleCyclePeriodStatus(p, 'Closed')} className="px-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50">
                            Close Period
                          </button>
                        )}
                      </div>
                      <button type="button" onClick={() => handleDeletePeriod(p._id)} className="p-1 text-slate-400 hover:text-red-600" aria-label="Delete period">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {periodsMeta && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page <strong className="text-slate-900 dark:text-slate-100">{periodsMeta.page}</strong> of{' '}
                <strong className="text-slate-900 dark:text-slate-100">{periodsMeta.totalPages}</strong> ·{' '}
                <strong className="text-slate-900 dark:text-slate-100">{periodsMeta.total}</strong> total periods
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={periodsMeta.page <= 1}
                  onClick={() => setPeriodsPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /><span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={periodsMeta.page >= periodsMeta.totalPages}
                  onClick={() => setPeriodsPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span><ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: SALARY STRUCTURES */}
      {activeTab === 'structures' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={structuresSearch}
                  onChange={(e) => { setStructuresSearch(e.target.value); setStructuresPage(1); }}
                  placeholder="Search template name, code, or type..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Active', 'Inactive'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => { setStructuresStatus(st); setStructuresPage(1); }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      structuresStatus === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={structuresSort}
                onChange={(e) => { setStructuresSort(e.target.value); setStructuresPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Sort: Name (A–Z)</option>
                <option value="name:desc">Sort: Name (Z–A)</option>
                <option value="basicPercent:desc">Sort: Basic % (High)</option>
                <option value="taxRatePercent:asc">Sort: Tax Rate (Low)</option>
                <option value="createdAt:desc">Sort: Newest</option>
              </select>
            </div>
            {canWrite && (
              <button
                type="button"
                onClick={() => openStructModal()}
                className="btn-accent inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Salary Structure</span>
              </button>
            )}
          </div>
          {structuresLoading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              Loading salary structures...
            </div>
          ) : pagedStructures.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No salary structures match your filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pagedStructures.map((st) => {
                const assignedCount = employees.filter((e) => e.salaryStructureId === st._id).length;
                return (
                  <div key={st._id} className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-400">{st.code}</span>
                          {st.isDefault && (
                            <span className="px-2 py-0.5 text-[10px] font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded">
                              Default
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-semibold mt-0.5">{st.name}</h3>
                        <div className="text-xs text-slate-500">{st.employmentType} · {st.payFrequency} · {assignedCount} employee(s) assigned</div>
                      </div>
                      {canWrite && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openAssignModal(st)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Assign</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openStructModal(st)}
                            className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            Edit
                          </button>
                        </div>
                      )}
                    </div>
                    {st.description && <p className="text-xs text-slate-500">{st.description}</p>}
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900 rounded-lg space-y-1">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300">Earnings Rules</div>
                        <div className="flex justify-between"><span>Basic Pay</span><span className="font-mono">{st.basicPercent}%</span></div>
                        <div className="flex justify-between"><span>HRA / Housing</span><span className="font-mono">{st.hraPercent}%</span></div>
                        <div className="flex justify-between"><span>Fixed Allowance</span><span className="font-mono">{formatMoney(st.allowanceFixed)}</span></div>
                        <div className="flex justify-between"><span>Overtime / Hr</span><span className="font-mono">{formatMoney(st.overtimeHourlyRate)}</span></div>
                      </div>
                      <div className="p-3 bg-red-50/50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900 rounded-lg space-y-1">
                        <div className="font-semibold text-red-700 dark:text-red-300">Statutory Deductions</div>
                        <div className="flex justify-between"><span>Provident Fund</span><span className="font-mono">{st.providentFundPercent}%</span></div>
                        <div className="flex justify-between"><span>Social Security</span><span className="font-mono">{st.socialSecurityPercent}%</span></div>
                        <div className="flex justify-between"><span>TDS / Income Tax</span><span className="font-mono">{st.taxRatePercent}%</span></div>
                        <div className="flex justify-between"><span>Late Penalty / Day</span><span className="font-mono">{formatMoney(st.latePenaltyPerDay)}</span></div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {structuresMeta && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page <strong className="text-slate-900 dark:text-slate-100">{structuresMeta.page}</strong> of{' '}
                <strong className="text-slate-900 dark:text-slate-100">{structuresMeta.totalPages}</strong> ·{' '}
                <strong className="text-slate-900 dark:text-slate-100">{structuresMeta.total}</strong> total templates
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={structuresMeta.page <= 1}
                  onClick={() => setStructuresPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /><span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={structuresMeta.page >= structuresMeta.totalPages}
                  onClick={() => setStructuresPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span><ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: PAYROLL HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <DataTable
            rows={historySlips}
            rowKey={(r) => r._id}
            loading={historyLoading}
            search={historySearch}
            onSearchChange={(v) => { setHistorySearch(v); setHistoryPage(1); }}
            searchPlaceholder="Search employee, code, run #, or period..."
            filterOptions={['All', 'Pending', 'Paid', 'Voided']}
            activeFilter={historyStatus}
            onFilterChange={(v) => { setHistoryStatus(v); setHistoryPage(1); }}
            sortBy={historySortBy}
            sortOrder={historySortOrder}
            onSortChange={handleHistorySort}
            meta={historyMeta}
            onPageChange={setHistoryPage}
            toolbarExtra={
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-500">Period:</label>
                <select
                  value={historyPeriodFilter}
                  onChange={(e) => { setHistoryPeriodFilter(e.target.value); setHistoryPage(1); }}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="All">All Periods</option>
                  {periodLabels.map((lbl) => (
                    <option key={lbl} value={lbl}>{lbl}</option>
                  ))}
                </select>
              </div>
            }
            columns={[
              {
                key: 'employeeName',
                label: 'Employee',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="text-xs font-medium">{r.employeeName}</div>
                    <div className="text-[11px] text-slate-500">{r.employeeCode} · {r.departmentName}</div>
                  </div>
                ),
              },
              {
                key: 'periodLabel',
                label: 'Cycle & Template',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="text-xs">{r.periodLabel}</div>
                    <div className="text-[11px] text-slate-500">{r.runNumber || 'Manual'} · {r.salaryStructureName || 'Standard'}</div>
                  </div>
                ),
              },
              {
                key: 'grossPay',
                label: 'Gross',
                sortable: true,
                align: 'right',
                render: (r) => <span className="font-mono text-xs">{formatMoney(r.grossPay ?? r.basePay + r.overtimeAndTips)}</span>,
              },
              {
                key: 'deductions',
                label: 'Deductions',
                sortable: true,
                align: 'right',
                render: (r) => <span className="font-mono text-xs text-red-600">-{formatMoney(r.deductions)}</span>,
              },
              {
                key: 'netPay',
                label: 'Net Pay',
                sortable: true,
                align: 'right',
                render: (r) => <span className="font-mono text-xs font-semibold">{formatMoney(r.netPay)}</span>,
              },
              { key: 'status', label: 'Status', sortable: true, render: (r) => statusBadge(r.status) },
              {
                key: 'actions',
                label: 'Payslip',
                align: 'right',
                render: (r) => (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPayslipView(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <ClipboardList className="w-3 h-3" />
                      <span>View Payslip</span>
                    </button>
                    {canWrite && r.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => setDisburseTarget({ slipId: r._id, label: `${r.employeeName} — ${r.periodLabel}`, amount: r.netPay })}
                        className="px-2.5 py-1 text-[11px] font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                      >
                        Pay
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* MODAL: EXECUTE PAYROLL RUN */}
      <Modal isOpen={executeModalOpen} onClose={() => setExecuteModalOpen(false)} title="Execute Payroll Run">
        <form onSubmit={handleExecuteRun} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Payroll Period</label>
            <select
              value={execPeriodId}
              onChange={(e) => setExecPeriodId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {periods.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} ({p.frequency} · {p.workingDays}d · {p.status})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Department Scope</label>
              <select
                value={execDept}
                onChange={(e) => setExecDept(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All Departments">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Default Overtime Hours</label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={execOvertime}
                onChange={(e) => setExecOvertime(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Run Notes</label>
            <input
              type="text"
              placeholder="e.g., Includes festival service bonus & approved LWP deductions"
              value={execNotes}
              onChange={(e) => setExecNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={execAutoApprove} onChange={(e) => setExecAutoApprove(e.target.checked)} />
            <span>Auto-approve batch run immediately for disbursement</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExecuteModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Generate Payslips
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: RUN DETAIL SLIPS */}
      <Modal
        isOpen={Boolean(runDetailModal)}
        onClose={() => setRunDetailModal(null)}
        title={runDetailModal ? `Payroll Run ${runDetailModal.run.runNumber} — ${runDetailModal.run.periodLabel}` : 'Run Details'}
        maxWidthClass="max-w-4xl"
      >
        {runDetailModal && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-lg">
                <div className="text-slate-400">Employees</div>
                <div className="font-mono font-semibold text-sm">{runDetailModal.run.paidCount}/{runDetailModal.run.employeeCount} paid</div>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-lg">
                <div className="text-slate-400">Total Gross</div>
                <div className="font-mono font-semibold text-sm">{formatMoney(runDetailModal.run.totalGross)}</div>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-lg">
                <div className="text-slate-400">Deductions</div>
                <div className="font-mono font-semibold text-sm text-red-600">-{formatMoney(runDetailModal.run.totalDeductions)}</div>
              </div>
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-lg">
                <div className="text-slate-400">Net Payable</div>
                <div className="font-mono font-semibold text-sm text-emerald-600">{formatMoney(runDetailModal.run.totalNet)}</div>
              </div>
            </div>

            <DataTable
              rows={pagedRunSlips}
              rowKey={(s) => s._id}
              search={runSlipSearch}
              onSearchChange={(v) => { setRunSlipSearch(v); setRunSlipPage(1); }}
              searchPlaceholder="Search employee or code..."
              filterOptions={['All', 'Pending', 'Paid', 'Voided']}
              activeFilter={runSlipStatus}
              onFilterChange={(v) => { setRunSlipStatus(v); setRunSlipPage(1); }}
              sortBy={runSlipSortBy}
              sortOrder={runSlipSortOrder}
              onSortChange={(field) => {
                if (runSlipSortBy === field) setRunSlipSortOrder((p) => (p === 'asc' ? 'desc' : 'asc'));
                else {
                  setRunSlipSortBy(field);
                  setRunSlipSortOrder(field === 'employeeName' ? 'asc' : 'desc');
                }
                setRunSlipPage(1);
              }}
              meta={{
                page: safeRunSlipPage,
                limit: RUN_SLIP_PAGE_SIZE,
                total: filteredRunSlips.length,
                totalPages: runSlipTotalPages,
              }}
              onPageChange={setRunSlipPage}
              columns={[
                {
                  key: 'employeeName',
                  label: 'Employee',
                  sortable: true,
                  render: (s) => (
                    <div>
                      <div className="font-medium text-xs">{s.employeeName}</div>
                      <div className="text-[11px] text-slate-500">{s.employeeCode} · {s.salaryStructureName}</div>
                    </div>
                  ),
                },
                {
                  key: 'grossPay',
                  label: 'Gross',
                  sortable: true,
                  align: 'right',
                  render: (s) => <span className="font-mono text-xs">{formatMoney(s.grossPay ?? s.basePay + s.overtimeAndTips)}</span>,
                },
                {
                  key: 'deductions',
                  label: 'PF/Tax/Other',
                  sortable: true,
                  align: 'right',
                  render: (s) => <span className="font-mono text-xs text-red-600">-{formatMoney(s.deductions)}</span>,
                },
                {
                  key: 'netPay',
                  label: 'Net Pay',
                  sortable: true,
                  align: 'right',
                  render: (s) => <span className="font-mono text-xs font-semibold">{formatMoney(s.netPay)}</span>,
                },
                { key: 'status', label: 'Status', sortable: true, render: (s) => statusBadge(s.status) },
                {
                  key: 'actions',
                  label: 'Actions',
                  align: 'right',
                  render: (s) => (
                    <div className="inline-flex items-center gap-2">
                      <button type="button" onClick={() => setPayslipView(s)} className="text-accent hover:underline text-xs">
                        Payslip
                      </button>
                      {canWrite && s.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => setDisburseTarget({ slipId: s._id, batchRunId: runDetailModal.run._id, label: `${s.employeeName}`, amount: s.netPay })}
                          className="text-emerald-600 font-medium hover:underline text-xs"
                        >
                          Pay
                        </button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}
      </Modal>

      {/* MODAL: DISBURSE PAYMENT */}
      <Modal isOpen={Boolean(disburseTarget)} onClose={() => setDisburseTarget(null)} title="Disburse Payroll Payment">
        {disburseTarget && (
          <form onSubmit={handleDisburse} className="space-y-4">
            <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
              <div className="font-medium">{disburseTarget.label}</div>
              {disburseTarget.amount !== undefined && (
                <div className="font-mono font-bold text-base mt-1 text-emerald-600">{formatMoney(disburseTarget.amount)}</div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Disbursement Channel</label>
              <select
                value={disburseMethod}
                onChange={(e) => setDisburseMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Bank Transfer">Bank Transfer (IPS / NEFT)</option>
                <option value="ConnectIPS">ConnectIPS / Digital Wallet</option>
                <option value="Cheque">Corporate Cheque</option>
                <option value="Cash">Cash Payout</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Payment Reference (Optional)</label>
              <input
                type="text"
                placeholder="Auto-generated if left blank"
                value={disburseRef}
                onChange={(e) => setDisburseRef(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDisburseTarget(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700">
                Confirm Disbursement
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL: NEW PAYROLL PERIOD */}
      <Modal isOpen={periodModalOpen} onClose={() => setPeriodModalOpen(false)} title="Create Payroll Period">
        <form onSubmit={handleCreatePeriod} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Period Name</label>
              <input type="text" required placeholder="Jan 2027 — Monthly" value={periodName} onChange={(e) => setPeriodName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Code</label>
              <input type="text" placeholder="PP-2027-01" value={periodCode} onChange={(e) => setPeriodCode(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Frequency</label>
              <select value={periodFreq} onChange={(e) => setPeriodFreq(e.target.value as 'Monthly' | 'Bi-Weekly' | 'Weekly')} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Monthly">Monthly</option>
                <option value="Bi-Weekly">Bi-Weekly</option>
                <option value="Weekly">Weekly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Working Days</label>
              <input type="number" min={1} max={31} value={periodWorkingDays} onChange={(e) => setPeriodWorkingDays(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input type="date" required value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">End Date</label>
              <input type="date" required value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pay Date</label>
              <input type="date" required value={periodPayDate} onChange={(e) => setPeriodPayDate(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPeriodModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Period</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: SALARY STRUCTURE */}
      <Modal isOpen={structModalOpen} onClose={() => setStructModalOpen(false)} title={editingStruct ? 'Edit Salary Structure' : 'New Salary Structure'} maxWidthClass="max-w-2xl">
        <form onSubmit={handleSaveStructure} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Structure Name</label>
              <input type="text" required value={stName} onChange={(e) => setStName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Code</label>
              <input type="text" value={stCode} onChange={(e) => setStCode(e.target.value)} placeholder="SS-OPS" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Employment Type</label>
              <select value={stEmpType} onChange={(e) => setStEmpType(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Full-Time">Full-Time</option>
                <option value="Part-Time">Part-Time</option>
                <option value="Contract">Contract</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pay Frequency</label>
              <select value={stFreq} onChange={(e) => setStFreq(e.target.value as 'Monthly' | 'Bi-Weekly' | 'Weekly')} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Monthly">Monthly</option>
                <option value="Bi-Weekly">Bi-Weekly</option>
                <option value="Weekly">Weekly</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Basic (%)</label>
              <input type="number" min={0} max={100} value={stBasicPct} onChange={(e) => setStBasicPct(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">HRA (%)</label>
              <input type="number" min={0} max={100} value={stHraPct} onChange={(e) => setStHraPct(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fixed Allowance ({currencySymbol})</label>
              <input type="number" min={0} value={stAllowFixed} onChange={(e) => setStAllowFixed(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">OT Hourly ({currencySymbol})</label>
              <input type="number" min={0} value={stOtRate} onChange={(e) => setStOtRate(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">PF (%)</label>
              <input type="number" min={0} max={50} step={0.5} value={stPfPct} onChange={(e) => setStPfPct(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">SSF (%)</label>
              <input type="number" min={0} max={50} step={0.5} value={stSsfPct} onChange={(e) => setStSsfPct(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tax / TDS (%)</label>
              <input type="number" min={0} max={50} step={0.5} value={stTaxPct} onChange={(e) => setStTaxPct(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Late Penalty ({currencySymbol})</label>
              <input type="number" min={0} value={stLatePenalty} onChange={(e) => setStLatePenalty(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input type="text" value={stDesc} onChange={(e) => setStDesc(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={stDefault} onChange={(e) => setStDefault(e.target.checked)} />
            <span>Set as default tenant salary structure</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStructModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Structure</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ASSIGN STRUCTURE TO EMPLOYEES */}
      <Modal
        isOpen={Boolean(assignModalStruct)}
        onClose={() => setAssignModalStruct(null)}
        title={assignModalStruct ? `Assign "${assignModalStruct.name}" to Employees` : 'Assign Structure'}
      >
        {assignModalStruct && (
          <form onSubmit={handleAssignStructure} className="space-y-4">
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {employees.map((emp) => {
                const checked = selectedEmpIds.includes(emp._id);
                return (
                  <label key={emp._id} className="flex items-center justify-between p-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-950 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedEmpIds((prev) => (e.target.checked ? [...prev, emp._id] : prev.filter((id) => id !== emp._id)));
                        }}
                      />
                      <div>
                        <div className="font-medium">{emp.fullName}</div>
                        <div className="text-[11px] text-slate-500">{emp.employeeCode} · {emp.departmentName}</div>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400">{emp.salaryStructureName || 'Unassigned'}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAssignModalStruct(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Assign ({selectedEmpIds.length})</button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL: PRINTABLE PAYSLIP VIEW */}
      <Modal isOpen={Boolean(payslipView)} onClose={() => setPayslipView(null)} title="Employee Payslip Breakdown" maxWidthClass="max-w-2xl">
        {payslipView && (
          <div className="space-y-4">
            <div className="p-5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
              <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <div className="text-base font-bold">{tenant?.name || 'RestroOS Hospitality'}</div>
                  <div className="text-xs text-slate-500">Official Salary Statement · {payslipView.periodLabel}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-xs">{payslipView.runNumber || 'DIRECT-SLIP'}</div>
                  <div className="mt-1">{statusBadge(payslipView.status)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div><span className="text-slate-400 block">Employee</span><span className="font-medium">{payslipView.employeeName}</span></div>
                <div><span className="text-slate-400 block">Employee Code</span><span className="font-mono">{payslipView.employeeCode}</span></div>
                <div><span className="text-slate-400 block">Department</span><span>{payslipView.departmentName}</span></div>
                <div><span className="text-slate-400 block">Structure</span><span>{payslipView.salaryStructureName || 'Standard'}</span></div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg space-y-1.5">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-300 border-b border-slate-200 dark:border-slate-800 pb-1">Earnings</div>
                  <div className="flex justify-between"><span>Basic Pay</span><span className="font-mono">{formatMoney(payslipView.basicPay ?? payslipView.basePay)}</span></div>
                  <div className="flex justify-between"><span>HRA & Allowances</span><span className="font-mono">{formatMoney(payslipView.allowances ?? 0)}</span></div>
                  <div className="flex justify-between"><span>Overtime & Tips</span><span className="font-mono">{formatMoney(payslipView.overtimeAndTips)}</span></div>
                  <div className="flex justify-between font-semibold pt-1 border-t border-slate-200 dark:border-slate-800">
                    <span>Gross Earnings</span>
                    <span className="font-mono">{formatMoney(payslipView.grossPay ?? payslipView.basePay + payslipView.overtimeAndTips)}</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg space-y-1.5">
                  <div className="font-semibold text-red-700 dark:text-red-300 border-b border-slate-200 dark:border-slate-800 pb-1">Deductions</div>
                  <div className="flex justify-between"><span>Provident Fund (PF)</span><span className="font-mono">{formatMoney(payslipView.pfDeduction ?? 0)}</span></div>
                  <div className="flex justify-between"><span>Income Tax / TDS</span><span className="font-mono">{formatMoney(payslipView.taxDeduction ?? 0)}</span></div>
                  <div className="flex justify-between">
                    <span>SSF / Unpaid Leave ({payslipView.unpaidLeaveDays ?? 0}d)</span>
                    <span className="font-mono">{formatMoney(payslipView.otherDeductions ?? 0)}</span>
                  </div>
                  <div className="flex justify-between font-semibold pt-1 border-t border-slate-200 dark:border-slate-800">
                    <span>Total Deductions</span>
                    <span className="font-mono text-red-600">-{formatMoney(payslipView.deductions)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg">
                <div>
                  <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">Net Take-Home Pay</div>
                  <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                    {payslipView.paymentMethod || 'Bank Transfer'} {payslipView.paymentReference ? `· Ref ${payslipView.paymentReference}` : ''}
                  </div>
                </div>
                <div className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-300">
                  {formatMoney(payslipView.netPay)}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Payslip</span>
              </button>
              <button type="button" onClick={() => setPayslipView(null)} className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
