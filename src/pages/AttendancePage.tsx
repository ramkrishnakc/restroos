import type { PaginationMeta } from '@restro/shared';
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  Clock,
  Cpu,
  Edit3,
  FileCheck2,
  Fingerprint,
  LayoutDashboard,
  Play,
  Plus,
  RefreshCw,
  Timer,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectBranches,
  selectHasPermission,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';

type AttendanceTab =
  | 'Dashboard'
  | 'Live'
  | 'Events'
  | 'Records'
  | 'Corrections'
  | 'Shifts'
  | 'Schedules'
  | 'Overtime'
  | 'Devices';

interface EmployeeOption {
  _id: string;
  fullName: string;
  employeeCode: string;
  departmentName: string;
  branchId?: string;
}

interface ShiftItem {
  _id: string;
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  overtimeAfterMinutes: number;
  isNightShift: boolean;
  description?: string;
  isActive: boolean;
}

interface DeviceItem {
  _id: string;
  branchId?: string;
  branchName?: string;
  deviceCode: string;
  name: string;
  location: string;
  deviceType: string;
  ipAddress: string;
  firmwareVersion: string;
  enrolledUsersCount: number;
  status: 'Online' | 'Offline' | 'Maintenance';
  lastSyncAt?: string;
}

interface LiveRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  designationTitle?: string;
  branchName?: string;
  shiftName: string;
  scheduledStart: string;
  scheduledEnd: string;
  clockInTime: string;
  clockOutTime: string;
  breakMinutes: number;
  workedMinutes: number;
  lateMinutes: number;
  currentState: 'Clocked In' | 'On Break' | 'Clocked Out';
  status: string;
  source: string;
}

interface EventRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  deviceName: string;
  eventType: 'Check-In' | 'Break-Start' | 'Break-End' | 'Check-Out';
  verificationMethod: string;
  eventDate: string;
  eventTimestamp: string;
  locationNote: string;
  status: string;
}

interface RecordRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  date: string;
  shiftName: string;
  scheduledStart: string;
  scheduledEnd: string;
  clockInTime: string;
  clockOutTime: string;
  breakMinutes: number;
  workedMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  source: string;
  status: 'Present' | 'Late' | 'Half-Day' | 'Absent' | 'On Leave';
  notes?: string;
}

interface CorrectionRow {
  _id: string;
  requestNumber: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  date: string;
  correctionType: string;
  originalClockIn?: string;
  originalClockOut?: string;
  requestedClockIn: string;
  requestedClockOut: string;
  requestedBreakMinutes: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  reviewedBy?: string;
  reviewNote?: string;
}

interface ScheduleRow {
  _id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  date: string;
  shiftId: string;
  shiftName: string;
  shiftCode: string;
  startTime: string;
  endTime: string;
  status: 'Draft' | 'Published' | 'Day Off' | 'Swapped';
  notes?: string;
}

interface OvertimeRow {
  _id: string;
  overtimeNumber: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  date: string;
  hours: number;
  rateMultiplier: number;
  estimatedPay: number;
  source: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Paid';
  approvedBy?: string;
  reviewNote?: string;
}

interface DashboardData {
  effectiveDate: string;
  summary: {
    totalStaff: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    onLeaveCount: number;
    clockedInLive: number;
    onBreakLive: number;
    punctualityRate: number;
    totalWorkedHours: number;
    pendingCorrectionsCount: number;
    pendingOvertimeHours: number;
    approvedOvertimeHours: number;
    devicesTotal: number;
    devicesOnline: number;
    activeShiftsCount: number;
  };
  departmentBreakdown: Array<{
    department: string;
    staffCount: number;
    present: number;
    late: number;
    absent: number;
    workedHours: number;
  }>;
  recentEvents: EventRow[];
}

function fmtMins(mins?: number): string {
  const m = Math.max(0, Number(mins) || 0);
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h ${String(rem).padStart(2, '0')}m`;
}

const DOT_COLOR: Record<string, string> = {
  Present: 'bg-emerald-500',
  'Clocked In': 'bg-emerald-500',
  Online: 'bg-emerald-500',
  Approved: 'bg-emerald-500',
  Published: 'bg-emerald-500',
  Accepted: 'bg-emerald-500',
  Late: 'bg-amber-500',
  'On Break': 'bg-amber-500',
  Pending: 'bg-amber-500',
  Maintenance: 'bg-amber-500',
  'Half-Day': 'bg-sky-500',
  Paid: 'bg-sky-500',
  Swapped: 'bg-sky-500',
  Absent: 'bg-rose-500',
  Rejected: 'bg-rose-500',
  Offline: 'bg-rose-500',
  'Clocked Out': 'bg-slate-400',
  'Day Off': 'bg-slate-400',
  Draft: 'bg-slate-400',
  'On Leave': 'bg-indigo-500',
};

const TABS: Array<{ id: AttendanceTab; label: string }> = [
  { id: 'Dashboard', label: 'Dashboard' },
  { id: 'Live', label: 'Live Board' },
  { id: 'Events', label: 'Events' },
  { id: 'Records', label: 'Records' },
  { id: 'Corrections', label: 'Corrections' },
  { id: 'Shifts', label: 'Shifts' },
  { id: 'Schedules', label: 'Schedules' },
  { id: 'Overtime', label: 'Overtime' },
  { id: 'Devices', label: 'Devices' },
];

export function AttendancePage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const canWrite = useAppSelector((s) => selectHasPermission(s, 'attendance:write'));
  const { format } = useCurrency();

  const todayStr = new Date().toISOString().slice(0, 10);
  const [activeTab, setActiveTab] = useState<AttendanceTab>('Dashboard');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Reference options
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [shiftOptions, setShiftOptions] = useState<ShiftItem[]>([]);
  const [deviceOptions, setDeviceOptions] = useState<DeviceItem[]>([]);

  // 1. Dashboard
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);

  // 2. Live
  const [liveRows, setLiveRows] = useState<LiveRow[]>([]);
  const [liveMeta, setLiveMeta] = useState<PaginationMeta>();
  const [liveSummary, setLiveSummary] = useState({ totalStaff: 0, clockedIn: 0, onBreak: 0, clockedOut: 0 });
  const [liveLoading, setLiveLoading] = useState(false);
  const [livePage, setLivePage] = useState(1);
  const [liveSearch, setLiveSearch] = useState('');
  const [liveStateFilter, setLiveStateFilter] = useState('All');
  const [liveDeptFilter, setLiveDeptFilter] = useState('All');
  const [liveSortBy, setLiveSortBy] = useState('employeeName');
  const [liveSortOrder, setLiveSortOrder] = useState<'asc' | 'desc'>('asc');

  // 3. Events
  const [eventRows, setEventRows] = useState<EventRow[]>([]);
  const [eventMeta, setEventMeta] = useState<PaginationMeta>();
  const [eventLoading, setEventLoading] = useState(false);
  const [eventPage, setEventPage] = useState(1);
  const [eventSearch, setEventSearch] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('All');
  const [eventDateFilter, setEventDateFilter] = useState('');
  const [eventSortBy, setEventSortBy] = useState('eventTimestamp');
  const [eventSortOrder, setEventSortOrder] = useState<'asc' | 'desc'>('desc');

  // 4. Records
  const [recRows, setRecRows] = useState<RecordRow[]>([]);
  const [recMeta, setRecMeta] = useState<PaginationMeta>();
  const [recLoading, setRecLoading] = useState(false);
  const [recPage, setRecPage] = useState(1);
  const [recSearch, setRecSearch] = useState('');
  const [recStatusFilter, setRecStatusFilter] = useState('All');
  const [recDeptFilter, setRecDeptFilter] = useState('All');
  const [recDateFilter, setRecDateFilter] = useState('');
  const [recSortBy, setRecSortBy] = useState('date');
  const [recSortOrder, setRecSortOrder] = useState<'asc' | 'desc'>('desc');

  // 5. Corrections
  const [corrRows, setCorrRows] = useState<CorrectionRow[]>([]);
  const [corrMeta, setCorrMeta] = useState<PaginationMeta>();
  const [corrLoading, setCorrLoading] = useState(false);
  const [corrPage, setCorrPage] = useState(1);
  const [corrSearch, setCorrSearch] = useState('');
  const [corrStatusFilter, setCorrStatusFilter] = useState('All');
  const [corrTypeFilter, setCorrTypeFilter] = useState('All');
  const [corrSortBy, setCorrSortBy] = useState('createdAt');
  const [corrSortOrder, setCorrSortOrder] = useState<'asc' | 'desc'>('desc');

  // 6. Shifts
  const [shiftRows, setShiftRows] = useState<ShiftItem[]>([]);
  const [shiftMeta, setShiftMeta] = useState<PaginationMeta>();
  const [shiftLoading, setShiftLoading] = useState(false);
  const [shiftPage, setShiftPage] = useState(1);
  const [shiftSearch, setShiftSearch] = useState('');
  const [shiftStatusFilter, setShiftStatusFilter] = useState('All');
  const [shiftSortBy, setShiftSortBy] = useState('startTime');
  const [shiftSortOrder, setShiftSortOrder] = useState<'asc' | 'desc'>('asc');

  // 7. Schedules
  const [schedRows, setSchedRows] = useState<ScheduleRow[]>([]);
  const [schedMeta, setSchedMeta] = useState<PaginationMeta>();
  const [schedLoading, setSchedLoading] = useState(false);
  const [schedPage, setSchedPage] = useState(1);
  const [schedSearch, setSchedSearch] = useState('');
  const [schedStatusFilter, setSchedStatusFilter] = useState('All');
  const [schedDeptFilter, setSchedDeptFilter] = useState('All');
  const [schedFromDate, setSchedFromDate] = useState('');
  const [schedToDate, setSchedToDate] = useState('');
  const [schedSortBy, setSchedSortBy] = useState('date');
  const [schedSortOrder, setSchedSortOrder] = useState<'asc' | 'desc'>('asc');

  // 8. Overtime
  const [otRows, setOtRows] = useState<OvertimeRow[]>([]);
  const [otMeta, setOtMeta] = useState<PaginationMeta>();
  const [otLoading, setOtLoading] = useState(false);
  const [otPage, setOtPage] = useState(1);
  const [otSearch, setOtSearch] = useState('');
  const [otStatusFilter, setOtStatusFilter] = useState('All');
  const [otSourceFilter, setOtSourceFilter] = useState('All');
  const [otSortBy, setOtSortBy] = useState('date');
  const [otSortOrder, setOtSortOrder] = useState<'asc' | 'desc'>('desc');

  // 9. Devices
  const [devRows, setDevRows] = useState<DeviceItem[]>([]);
  const [devMeta, setDevMeta] = useState<PaginationMeta>();
  const [devLoading, setDevLoading] = useState(false);
  const [devPage, setDevPage] = useState(1);
  const [devSearch, setDevSearch] = useState('');
  const [devStatusFilter, setDevStatusFilter] = useState('All');
  const [devTypeFilter, setDevTypeFilter] = useState('All');
  const [devSortBy, setDevSortBy] = useState('name');
  const [devSortOrder, setDevSortOrder] = useState<'asc' | 'desc'>('asc');

  // Modals
  const [punchModalOpen, setPunchModalOpen] = useState(false);
  const [punchEmpId, setPunchEmpId] = useState('');
  const [punchType, setPunchType] = useState<'Check-In' | 'Break-Start' | 'Break-End' | 'Check-Out'>('Check-In');
  const [punchMethod, setPunchMethod] = useState<'Face ID' | 'Fingerprint' | 'RFID Badge' | 'PIN' | 'Web / GPS'>('Face ID');
  const [punchDeviceId, setPunchDeviceId] = useState('');
  const [punchTime, setPunchTime] = useState('');
  const [punchNotes, setPunchNotes] = useState('');

  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<RecordRow | null>(null);
  const [recFormEmpId, setRecFormEmpId] = useState('');
  const [recFormDate, setRecFormDate] = useState(todayStr);
  const [recFormShiftName, setRecFormShiftName] = useState('Morning Service');
  const [recFormIn, setRecFormIn] = useState('09:00');
  const [recFormOut, setRecFormOut] = useState('17:30');
  const [recFormBreak, setRecFormBreak] = useState(30);
  const [recFormStatus, setRecFormStatus] = useState<RecordRow['status']>('Present');
  const [recFormNotes, setRecFormNotes] = useState('');

  const [corrModalOpen, setCorrModalOpen] = useState(false);
  const [corrEmpId, setCorrEmpId] = useState('');
  const [corrDate, setCorrDate] = useState(todayStr);
  const [corrType, setCorrType] = useState('Time Adjustment');
  const [corrReqIn, setCorrReqIn] = useState('09:00');
  const [corrReqOut, setCorrReqOut] = useState('17:30');
  const [corrReqBreak, setCorrReqBreak] = useState(30);
  const [corrReason, setCorrReason] = useState('');

  const [reviewCorrItem, setReviewCorrItem] = useState<CorrectionRow | null>(null);
  const [reviewCorrNote, setReviewCorrNote] = useState('');

  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<ShiftItem | null>(null);
  const [shiftCode, setShiftCode] = useState('');
  const [shiftName, setShiftName] = useState('');
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('17:00');
  const [shiftBreak, setShiftBreak] = useState(30);
  const [shiftGrace, setShiftGrace] = useState(15);
  const [shiftOtAfter, setShiftOtAfter] = useState(480);
  const [shiftNight, setShiftNight] = useState(false);
  const [shiftDesc, setShiftDesc] = useState('');

  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [schedEmpId, setSchedEmpId] = useState('');
  const [schedShiftId, setSchedShiftId] = useState('');
  const [schedStartDate, setSchedStartDate] = useState(todayStr);
  const [schedEndDate, setSchedEndDate] = useState(todayStr);
  const [schedStatus, setSchedStatus] = useState<'Published' | 'Draft' | 'Day Off'>('Published');
  const [schedNotes, setSchedNotes] = useState('');

  const [otModalOpen, setOtModalOpen] = useState(false);
  const [otEmpId, setOtEmpId] = useState('');
  const [otDate, setOtDate] = useState(todayStr);
  const [otHours, setOtHours] = useState(2);
  const [otMultiplier, setOtMultiplier] = useState(1.5);
  const [otReason, setOtReason] = useState('');

  const [devModalOpen, setDevModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<DeviceItem | null>(null);
  const [devCode, setDevCode] = useState('');
  const [devName, setDevName] = useState('');
  const [devLocation, setDevLocation] = useState('Main Staff Entrance');
  const [devType, setDevType] = useState('Face ID Terminal');
  const [devIp, setDevIp] = useState('192.168.10.40');
  const [devFirmware, setDevFirmware] = useState('v4.3.0');
  const [devEnrolled, setDevEnrolled] = useState(12);
  const [devStatus, setDevStatus] = useState<'Online' | 'Offline' | 'Maintenance'>('Online');

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const loadRefs = useCallback(async () => {
    try {
      const [empRes, shiftRes, devRes] = await Promise.all([
        apiClient.get('/organization/employees', { params: { page: 1, limit: 100, branchId: activeBranchId || undefined } }),
        apiClient.get('/organization/attendance/shifts', { params: { page: 1, limit: 100 } }),
        apiClient.get('/organization/attendance/devices', { params: { page: 1, limit: 100, branchId: activeBranchId || undefined } }),
      ]);
      const emps = empRes.data.items ?? [];
      const shifts = shiftRes.data.items ?? [];
      const devs = devRes.data.items ?? [];
      setEmployees(emps);
      setShiftOptions(shifts);
      setDeviceOptions(devs);
      if (emps[0]?._id) {
        setPunchEmpId((p) => p || emps[0]._id);
        setRecFormEmpId((p) => p || emps[0]._id);
        setCorrEmpId((p) => p || emps[0]._id);
        setSchedEmpId((p) => p || emps[0]._id);
        setOtEmpId((p) => p || emps[0]._id);
      }
      if (shifts[0]?._id) setSchedShiftId((p) => p || shifts[0]._id);
      if (devs[0]?._id) setPunchDeviceId((p) => p || devs[0]._id);
    } catch {
      // keep defaults
    }
  }, [activeBranchId]);

  const loadDashboard = useCallback(async () => {
    setDashLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/dashboard', {
        params: { branchId: activeBranchId || undefined },
      });
      setDashboard(res.data);
    } finally {
      setDashLoading(false);
    }
  }, [activeBranchId]);

  const loadLive = useCallback(async () => {
    setLiveLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/live', {
        params: {
          page: livePage,
          limit: 12,
          branchId: activeBranchId || undefined,
          status: liveStateFilter !== 'All' ? liveStateFilter : undefined,
          category: liveDeptFilter !== 'All' ? liveDeptFilter : undefined,
          search: liveSearch || undefined,
          sortBy: liveSortBy,
          sortOrder: liveSortOrder,
        },
      });
      setLiveRows(res.data.items ?? []);
      setLiveMeta(res.data.meta);
      if (res.data.summary) setLiveSummary(res.data.summary);
    } finally {
      setLiveLoading(false);
    }
  }, [livePage, activeBranchId, liveStateFilter, liveDeptFilter, liveSearch, liveSortBy, liveSortOrder]);

  const loadEvents = useCallback(async () => {
    setEventLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/events', {
        params: {
          page: eventPage,
          limit: 12,
          branchId: activeBranchId || undefined,
          eventType: eventTypeFilter !== 'All' ? eventTypeFilter : undefined,
          date: eventDateFilter || undefined,
          search: eventSearch || undefined,
          sortBy: eventSortBy,
          sortOrder: eventSortOrder,
        },
      });
      setEventRows(res.data.items ?? []);
      setEventMeta(res.data.meta);
    } finally {
      setEventLoading(false);
    }
  }, [eventPage, activeBranchId, eventTypeFilter, eventDateFilter, eventSearch, eventSortBy, eventSortOrder]);

  const loadRecords = useCallback(async () => {
    setRecLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/records', {
        params: {
          page: recPage,
          limit: 12,
          branchId: activeBranchId || undefined,
          status: recStatusFilter !== 'All' ? recStatusFilter : undefined,
          category: recDeptFilter !== 'All' ? recDeptFilter : undefined,
          date: recDateFilter || undefined,
          search: recSearch || undefined,
          sortBy: recSortBy,
          sortOrder: recSortOrder,
        },
      });
      setRecRows(res.data.items ?? []);
      setRecMeta(res.data.meta);
    } finally {
      setRecLoading(false);
    }
  }, [recPage, activeBranchId, recStatusFilter, recDeptFilter, recDateFilter, recSearch, recSortBy, recSortOrder]);

  const loadCorrections = useCallback(async () => {
    setCorrLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/corrections', {
        params: {
          page: corrPage,
          limit: 12,
          status: corrStatusFilter !== 'All' ? corrStatusFilter : undefined,
          category: corrTypeFilter !== 'All' ? corrTypeFilter : undefined,
          search: corrSearch || undefined,
          sortBy: corrSortBy,
          sortOrder: corrSortOrder,
        },
      });
      setCorrRows(res.data.items ?? []);
      setCorrMeta(res.data.meta);
    } finally {
      setCorrLoading(false);
    }
  }, [corrPage, corrStatusFilter, corrTypeFilter, corrSearch, corrSortBy, corrSortOrder]);

  const loadShifts = useCallback(async () => {
    setShiftLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/shifts', {
        params: {
          page: shiftPage,
          limit: 12,
          status: shiftStatusFilter !== 'All' ? shiftStatusFilter : undefined,
          search: shiftSearch || undefined,
          sortBy: shiftSortBy,
          sortOrder: shiftSortOrder,
        },
      });
      setShiftRows(res.data.items ?? []);
      setShiftMeta(res.data.meta);
    } finally {
      setShiftLoading(false);
    }
  }, [shiftPage, shiftStatusFilter, shiftSearch, shiftSortBy, shiftSortOrder]);

  const loadSchedules = useCallback(async () => {
    setSchedLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/schedules', {
        params: {
          page: schedPage,
          limit: 14,
          branchId: activeBranchId || undefined,
          status: schedStatusFilter !== 'All' ? schedStatusFilter : undefined,
          category: schedDeptFilter !== 'All' ? schedDeptFilter : undefined,
          fromDate: schedFromDate || undefined,
          toDate: schedToDate || undefined,
          search: schedSearch || undefined,
          sortBy: schedSortBy,
          sortOrder: schedSortOrder,
        },
      });
      setSchedRows(res.data.items ?? []);
      setSchedMeta(res.data.meta);
    } finally {
      setSchedLoading(false);
    }
  }, [schedPage, activeBranchId, schedStatusFilter, schedDeptFilter, schedFromDate, schedToDate, schedSearch, schedSortBy, schedSortOrder]);

  const loadOvertime = useCallback(async () => {
    setOtLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/overtime', {
        params: {
          page: otPage,
          limit: 12,
          status: otStatusFilter !== 'All' ? otStatusFilter : undefined,
          category: otSourceFilter !== 'All' ? otSourceFilter : undefined,
          search: otSearch || undefined,
          sortBy: otSortBy,
          sortOrder: otSortOrder,
        },
      });
      setOtRows(res.data.items ?? []);
      setOtMeta(res.data.meta);
    } finally {
      setOtLoading(false);
    }
  }, [otPage, otStatusFilter, otSourceFilter, otSearch, otSortBy, otSortOrder]);

  const loadDevices = useCallback(async () => {
    setDevLoading(true);
    try {
      const res = await apiClient.get('/organization/attendance/devices', {
        params: {
          page: devPage,
          limit: 12,
          branchId: activeBranchId || undefined,
          status: devStatusFilter !== 'All' ? devStatusFilter : undefined,
          category: devTypeFilter !== 'All' ? devTypeFilter : undefined,
          search: devSearch || undefined,
          sortBy: devSortBy,
          sortOrder: devSortOrder,
        },
      });
      setDevRows(res.data.items ?? []);
      setDevMeta(res.data.meta);
    } finally {
      setDevLoading(false);
    }
  }, [devPage, activeBranchId, devStatusFilter, devTypeFilter, devSearch, devSortBy, devSortOrder]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs, tenant?._id]);

  useEffect(() => {
    if (activeTab === 'Dashboard') loadDashboard();
    if (activeTab === 'Live') loadLive();
    if (activeTab === 'Events') loadEvents();
    if (activeTab === 'Records') loadRecords();
    if (activeTab === 'Corrections') loadCorrections();
    if (activeTab === 'Shifts') loadShifts();
    if (activeTab === 'Schedules') loadSchedules();
    if (activeTab === 'Overtime') loadOvertime();
    if (activeTab === 'Devices') loadDevices();
  }, [
    activeTab,
    tenant?._id,
    loadDashboard,
    loadLive,
    loadEvents,
    loadRecords,
    loadCorrections,
    loadShifts,
    loadSchedules,
    loadOvertime,
    loadDevices,
  ]);

  const departments = useMemo(() => {
    const set = new Set(employees.map((e) => e.departmentName).filter(Boolean));
    return ['All', ...Array.from(set)];
  }, [employees]);

  const toggleSort = (
    currentField: string,
    nextField: string,
    setField: (f: string) => void,
    setOrder: (fn: (prev: 'asc' | 'desc') => 'asc' | 'desc') => void,
  ) => {
    if (currentField === nextField) setOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setField(nextField);
      setOrder(() => 'asc');
    }
  };

  // --- MUTATION HANDLERS ---
  const quickPunch = async (employeeId: string, eventType: 'Check-In' | 'Break-Start' | 'Break-End' | 'Check-Out') => {
    try {
      await apiClient.post('/organization/attendance/live/punch', {
        employeeId,
        eventType,
        verificationMethod: 'Web / GPS',
      });
      showNotice('ok', `Recorded ${eventType} punch.`);
      loadLive();
      loadDashboard();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Punch failed.';
      showNotice('err', msg);
    }
  };

  const handleSubmitPunch = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/organization/attendance/live/punch', {
        employeeId: punchEmpId,
        eventType: punchType,
        verificationMethod: punchMethod,
        deviceId: punchDeviceId || undefined,
        time: punchTime || undefined,
        notes: punchNotes,
      });
      setPunchModalOpen(false);
      setPunchNotes('');
      showNotice('ok', `${punchType} event logged.`);
      if (activeTab === 'Live') loadLive();
      if (activeTab === 'Events') loadEvents();
      loadDashboard();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to record punch.';
      showNotice('err', msg);
    }
  };

  const openRecordModal = (rec?: RecordRow) => {
    if (rec) {
      setEditingRecord(rec);
      setRecFormEmpId(rec.employeeId);
      setRecFormDate(rec.date);
      setRecFormShiftName(rec.shiftName);
      setRecFormIn(rec.clockInTime || '09:00');
      setRecFormOut(rec.clockOutTime || '17:30');
      setRecFormBreak(rec.breakMinutes ?? 30);
      setRecFormStatus(rec.status);
      setRecFormNotes(rec.notes ?? '');
    } else {
      setEditingRecord(null);
      setRecFormDate(todayStr);
      setRecFormShiftName(shiftOptions[0]?.name || 'Morning Service');
      setRecFormIn('09:00');
      setRecFormOut('17:30');
      setRecFormBreak(30);
      setRecFormStatus('Present');
      setRecFormNotes('');
    }
    setRecordModalOpen(true);
  };

  const handleSaveRecord = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editingRecord) {
        await apiClient.patch(`/organization/attendance/records/${editingRecord._id}`, {
          clockInTime: recFormIn,
          clockOutTime: recFormOut,
          breakMinutes: recFormBreak,
          shiftName: recFormShiftName,
          status: recFormStatus,
          notes: recFormNotes,
        });
        showNotice('ok', `Updated timesheet for ${editingRecord.employeeName}.`);
      } else {
        await apiClient.post('/organization/attendance/records', {
          employeeId: recFormEmpId,
          date: recFormDate,
          shiftName: recFormShiftName,
          clockInTime: recFormIn,
          clockOutTime: recFormOut,
          breakMinutes: recFormBreak,
          status: recFormStatus,
          notes: recFormNotes,
        });
        showNotice('ok', 'Timesheet record created.');
      }
      setRecordModalOpen(false);
      loadRecords();
      loadDashboard();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not save attendance record.';
      showNotice('err', msg);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    await apiClient.delete(`/organization/attendance/records/${id}`);
    showNotice('ok', 'Attendance record deleted.');
    loadRecords();
  };

  const handleCreateCorrection = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/organization/attendance/corrections', {
        employeeId: corrEmpId,
        date: corrDate,
        correctionType: corrType,
        requestedClockIn: corrReqIn,
        requestedClockOut: corrReqOut,
        requestedBreakMinutes: corrReqBreak,
        reason: corrReason,
      });
      setCorrModalOpen(false);
      setCorrReason('');
      showNotice('ok', 'Attendance correction request submitted.');
      loadCorrections();
      loadDashboard();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not submit correction.';
      showNotice('err', msg);
    }
  };

  const handleReviewCorrection = async (status: 'Approved' | 'Rejected') => {
    if (!reviewCorrItem) return;
    try {
      await apiClient.patch(`/organization/attendance/corrections/${reviewCorrItem._id}`, {
        status,
        reviewNote: reviewCorrNote,
      });
      setReviewCorrItem(null);
      setReviewCorrNote('');
      showNotice('ok', `${status} correction ${reviewCorrItem.requestNumber}${status === 'Approved' ? ' and recalculated record.' : '.'}`);
      loadCorrections();
      loadRecords();
      loadDashboard();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Review action failed.';
      showNotice('err', msg);
    }
  };

  const openShiftModal = (s?: ShiftItem) => {
    if (s) {
      setEditingShift(s);
      setShiftCode(s.code);
      setShiftName(s.name);
      setShiftStart(s.startTime);
      setShiftEnd(s.endTime);
      setShiftBreak(s.breakMinutes);
      setShiftGrace(s.graceMinutes);
      setShiftOtAfter(s.overtimeAfterMinutes);
      setShiftNight(s.isNightShift);
      setShiftDesc(s.description || '');
    } else {
      setEditingShift(null);
      setShiftCode('');
      setShiftName('');
      setShiftStart('09:00');
      setShiftEnd('17:00');
      setShiftBreak(30);
      setShiftGrace(15);
      setShiftOtAfter(480);
      setShiftNight(false);
      setShiftDesc('');
    }
    setShiftModalOpen(true);
  };

  const handleSaveShift = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editingShift) {
        await apiClient.patch(`/organization/attendance/shifts/${editingShift._id}`, {
          code: shiftCode,
          name: shiftName,
          startTime: shiftStart,
          endTime: shiftEnd,
          breakMinutes: shiftBreak,
          graceMinutes: shiftGrace,
          overtimeAfterMinutes: shiftOtAfter,
          isNightShift: shiftNight,
          description: shiftDesc,
        });
        showNotice('ok', `Updated shift ${shiftName}.`);
      } else {
        await apiClient.post('/organization/attendance/shifts', {
          code: shiftCode,
          name: shiftName,
          startTime: shiftStart,
          endTime: shiftEnd,
          breakMinutes: shiftBreak,
          graceMinutes: shiftGrace,
          overtimeAfterMinutes: shiftOtAfter,
          isNightShift: shiftNight,
          description: shiftDesc,
        });
        showNotice('ok', `Created shift ${shiftName}.`);
      }
      setShiftModalOpen(false);
      loadShifts();
      loadRefs();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to save shift.';
      showNotice('err', msg);
    }
  };

  const toggleShiftActive = async (s: ShiftItem) => {
    await apiClient.patch(`/organization/attendance/shifts/${s._id}`, { isActive: !s.isActive });
    loadShifts();
    loadRefs();
  };

  const deleteShift = async (id: string) => {
    await apiClient.delete(`/organization/attendance/shifts/${id}`);
    showNotice('ok', 'Shift template deleted.');
    loadShifts();
    loadRefs();
  };

  const handleCreateSchedule = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/organization/attendance/schedules', {
        employeeId: schedEmpId,
        shiftId: schedShiftId,
        startDate: schedStartDate,
        endDate: schedEndDate,
        status: schedStatus,
        notes: schedNotes,
      });
      setSchedModalOpen(false);
      setSchedNotes('');
      showNotice('ok', `Scheduled ${res.data.count ?? 1} roster day(s).`);
      loadSchedules();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not assign schedule.';
      showNotice('err', msg);
    }
  };

  const updateScheduleStatus = async (id: string, status: ScheduleRow['status']) => {
    await apiClient.patch(`/organization/attendance/schedules/${id}`, { status });
    loadSchedules();
  };

  const deleteSchedule = async (id: string) => {
    await apiClient.delete(`/organization/attendance/schedules/${id}`);
    loadSchedules();
  };

  const handleCreateOvertime = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/organization/attendance/overtime', {
        employeeId: otEmpId,
        date: otDate,
        hours: otHours,
        rateMultiplier: otMultiplier,
        reason: otReason,
      });
      setOtModalOpen(false);
      setOtReason('');
      showNotice('ok', 'Overtime claim submitted.');
      loadOvertime();
      loadDashboard();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to submit overtime.';
      showNotice('err', msg);
    }
  };

  const reviewOvertime = async (id: string, status: 'Approved' | 'Rejected' | 'Paid') => {
    await apiClient.patch(`/organization/attendance/overtime/${id}`, { status });
    showNotice('ok', `Overtime entry marked ${status}.`);
    loadOvertime();
    loadDashboard();
  };

  const openDeviceModal = (d?: DeviceItem) => {
    if (d) {
      setEditingDevice(d);
      setDevCode(d.deviceCode);
      setDevName(d.name);
      setDevLocation(d.location);
      setDevType(d.deviceType);
      setDevIp(d.ipAddress);
      setDevFirmware(d.firmwareVersion);
      setDevEnrolled(d.enrolledUsersCount);
      setDevStatus(d.status);
    } else {
      setEditingDevice(null);
      setDevCode('');
      setDevName('');
      setDevLocation('Main Staff Entrance');
      setDevType('Face ID Terminal');
      setDevIp('192.168.10.45');
      setDevFirmware('v4.3.0');
      setDevEnrolled(12);
      setDevStatus('Online');
    }
    setDevModalOpen(true);
  };

  const handleSaveDevice = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editingDevice) {
        await apiClient.patch(`/organization/attendance/devices/${editingDevice._id}`, {
          name: devName,
          location: devLocation,
          ipAddress: devIp,
          firmwareVersion: devFirmware,
          enrolledUsersCount: devEnrolled,
          status: devStatus,
        });
        showNotice('ok', `Updated terminal ${devName}.`);
      } else {
        await apiClient.post('/organization/attendance/devices', {
          branchId: effectiveBranchId,
          deviceCode: devCode,
          name: devName,
          location: devLocation,
          deviceType: devType,
          ipAddress: devIp,
          firmwareVersion: devFirmware,
          enrolledUsersCount: devEnrolled,
          status: devStatus,
        });
        showNotice('ok', `Registered attendance terminal ${devName}.`);
      }
      setDevModalOpen(false);
      loadDevices();
      loadRefs();
      loadDashboard();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to save device.';
      showNotice('err', msg);
    }
  };

  const syncDevice = async (d: DeviceItem) => {
    await apiClient.post(`/organization/attendance/devices/${d._id}/sync`);
    showNotice('ok', `Synced ${d.name} (${d.deviceCode}).`);
    loadDevices();
  };

  const deleteDevice = async (id: string) => {
    await apiClient.delete(`/organization/attendance/devices/${id}`);
    showNotice('ok', 'Attendance terminal removed.');
    loadDevices();
    loadRefs();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance Management System"
        subtitle="Live clock-ins, punch stream, daily timesheets, corrections, shifts, rosters, overtime, and biometric devices."
        actions={
          canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPunchModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Fingerprint className="w-4 h-4" />
                <span>Record Punch</span>
              </button>
              {activeTab === 'Corrections' && (
                <button type="button" onClick={() => setCorrModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                  <Plus className="w-4 h-4" /><span>New Correction</span>
                </button>
              )}
              {activeTab === 'Shifts' && (
                <button type="button" onClick={() => openShiftModal()} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                  <Plus className="w-4 h-4" /><span>Add Shift</span>
                </button>
              )}
              {activeTab === 'Schedules' && (
                <button type="button" onClick={() => setSchedModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                  <Plus className="w-4 h-4" /><span>Assign Roster</span>
                </button>
              )}
              {activeTab === 'Overtime' && (
                <button type="button" onClick={() => setOtModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                  <Plus className="w-4 h-4" /><span>Claim Overtime</span>
                </button>
              )}
              {activeTab === 'Devices' && (
                <button type="button" onClick={() => openDeviceModal()} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                  <Plus className="w-4 h-4" /><span>Register Device</span>
                </button>
              )}
              {(activeTab === 'Dashboard' || activeTab === 'Records') && (
                <button type="button" onClick={() => openRecordModal()} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                  <Plus className="w-4 h-4" /><span>Log Timesheet</span>
                </button>
              )}
            </div>
          )
        }
      />

      {notice && (
        <div
          className={`px-4 py-2.5 text-xs font-medium rounded-lg border ${
            notice.type === 'ok'
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
              : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 9-Tab Navigation Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-full overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === t.id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {t.id === 'Dashboard' && <LayoutDashboard className="w-3.5 h-3.5" />}
            {t.id === 'Live' && <Activity className="w-3.5 h-3.5" />}
            {t.id === 'Events' && <Fingerprint className="w-3.5 h-3.5" />}
            {t.id === 'Records' && <Clock className="w-3.5 h-3.5" />}
            {t.id === 'Corrections' && <FileCheck2 className="w-3.5 h-3.5" />}
            {t.id === 'Shifts' && <Timer className="w-3.5 h-3.5" />}
            {t.id === 'Schedules' && <CalendarDays className="w-3.5 h-3.5" />}
            {t.id === 'Overtime' && <Users className="w-3.5 h-3.5" />}
            {t.id === 'Devices' && <Cpu className="w-3.5 h-3.5" />}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* 1. ATTENDANCE DASHBOARD */}
      {activeTab === 'Dashboard' && (
        <div className="space-y-6">
          {dashLoading || !dashboard ? (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Present / Punctuality</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {dashboard.summary.presentCount} · {dashboard.summary.punctualityRate}%
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    {dashboard.summary.lateCount} late · {dashboard.summary.absentCount} absent
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Live On Floor</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {dashboard.summary.clockedInLive} in · {dashboard.summary.onBreakLive} break
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">Of {dashboard.summary.totalStaff} active staff</div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Worked Hours ({dashboard.effectiveDate})</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums">{dashboard.summary.totalWorkedHours}h</div>
                  <div className="mt-1 text-xs text-slate-500">{dashboard.summary.activeShiftsCount} active shift templates</div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Pending Approvals</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                    {dashboard.summary.pendingCorrectionsCount} req · {dashboard.summary.pendingOvertimeHours}h OT
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{dashboard.summary.approvedOvertimeHours}h OT approved</div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Biometric Terminals</div>
                  <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
                    {dashboard.summary.devicesOnline} / {dashboard.summary.devicesTotal} Online
                  </div>
                  <div className="mt-1 text-xs text-slate-500">Real-time sync active</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Department Attendance Breakdown</h2>
                    <span className="font-mono text-xs text-slate-500">{dashboard.effectiveDate}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs text-slate-500">
                          <th className="py-2.5 px-4 font-medium">Department</th>
                          <th className="py-2.5 px-4 font-medium text-right">Headcount</th>
                          <th className="py-2.5 px-4 font-medium text-right">Present</th>
                          <th className="py-2.5 px-4 font-medium text-right">Late</th>
                          <th className="py-2.5 px-4 font-medium text-right">Absent</th>
                          <th className="py-2.5 px-4 font-medium text-right">Worked Hrs</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {dashboard.departmentBreakdown.map((d) => (
                          <tr key={d.department} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-3 px-4 font-medium">{d.department}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums">{d.staffCount}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{d.present}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">{d.late}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">{d.absent}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">{d.workedHours}h</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Latest Punch Events</h2>
                    <button type="button" onClick={() => setActiveTab('Events')} className="text-xs font-medium text-accent hover:underline">
                      View All
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {dashboard.recentEvents.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">No recent punch events.</div>
                    ) : (
                      dashboard.recentEvents.map((ev) => (
                        <div key={ev._id} className="px-5 py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{ev.employeeName}</div>
                            <div className="text-xs text-slate-500 truncate">
                              {ev.eventType} · {ev.verificationMethod} · {ev.deviceName}
                            </div>
                          </div>
                          <div className="text-right font-mono text-xs text-slate-500 shrink-0 tabular-nums">
                            {new Date(ev.eventTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 2. ATTENDANCE LIVE */}
      {activeTab === 'Live' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Active Workforce</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums">{liveSummary.totalStaff}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Clocked In Now</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{liveSummary.clockedIn}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">On Break</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">{liveSummary.onBreak}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Clocked Out / Off</div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-500">{liveSummary.clockedOut}</div>
            </div>
          </div>

          <DataTable
            rows={liveRows}
            rowKey={(r) => r.employeeId}
            loading={liveLoading}
            search={liveSearch}
            onSearchChange={(v) => {
              setLiveSearch(v);
              setLivePage(1);
            }}
            searchPlaceholder="Search staff name, code, department, or shift..."
            filterOptions={['All', 'Clocked In', 'On Break', 'Clocked Out']}
            activeFilter={liveStateFilter}
            onFilterChange={(v) => {
              setLiveStateFilter(v);
              setLivePage(1);
            }}
            toolbarExtra={
              <select
                value={liveDeptFilter}
                onChange={(e) => {
                  setLiveDeptFilter(e.target.value);
                  setLivePage(1);
                }}
                aria-label="Filter live by department"
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {departments.map((d) => (
                  <option key={d} value={d}>{d === 'All' ? 'All Departments' : d}</option>
                ))}
              </select>
            }
            sortBy={liveSortBy}
            sortOrder={liveSortOrder}
            onSortChange={(f) => toggleSort(liveSortBy, f, setLiveSortBy, setLiveSortOrder)}
            meta={liveMeta}
            onPageChange={setLivePage}
            columns={[
              {
                key: 'employeeName',
                label: 'Employee',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{r.employeeName}</div>
                    <div className="text-xs text-slate-500 font-mono">{r.employeeCode} · {r.departmentName}</div>
                  </div>
                ),
              },
              {
                key: 'shiftName',
                label: 'Shift Window',
                render: (r) => (
                  <div>
                    <div className="text-xs font-medium">{r.shiftName}</div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">{r.scheduledStart} – {r.scheduledEnd}</div>
                  </div>
                ),
              },
              {
                key: 'clockInTime',
                label: 'Clock In / Out',
                sortable: true,
                render: (r) => (
                  <div className="font-mono text-xs tabular-nums">
                    <span>{r.clockInTime || '—'}</span>
                    <span className="text-slate-400"> → </span>
                    <span>{r.clockOutTime || 'Active'}</span>
                  </div>
                ),
              },
              {
                key: 'workedMinutes',
                label: 'Worked',
                sortable: true,
                align: 'right',
                render: (r) => <span className="font-mono text-xs tabular-nums">{fmtMins(r.workedMinutes)}</span>,
              },
              {
                key: 'currentState',
                label: 'Live State',
                sortable: true,
                render: (r) => (
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                    <span className={`w-2 h-2 rounded-full ${DOT_COLOR[r.currentState] || 'bg-slate-400'}`} />
                    <span>{r.currentState}</span>
                  </div>
                ),
              },
              {
                key: 'actions',
                label: 'Quick Punch',
                align: 'right',
                render: (r) =>
                  canWrite ? (
                    <div className="inline-flex items-center gap-2 whitespace-nowrap">
                      {r.currentState === 'Clocked Out' && (
                        <button type="button" onClick={() => quickPunch(r.employeeId, 'Check-In')} className="text-xs font-medium text-emerald-600 hover:underline">
                          Check In
                        </button>
                      )}
                      {r.currentState === 'Clocked In' && (
                        <>
                          <button type="button" onClick={() => quickPunch(r.employeeId, 'Break-Start')} className="text-xs font-medium text-amber-600 hover:underline">
                            Break
                          </button>
                          <button type="button" onClick={() => quickPunch(r.employeeId, 'Check-Out')} className="text-xs font-medium text-rose-600 hover:underline">
                            Check Out
                          </button>
                        </>
                      )}
                      {r.currentState === 'On Break' && (
                        <>
                          <button type="button" onClick={() => quickPunch(r.employeeId, 'Break-End')} className="text-xs font-medium text-sky-600 hover:underline">
                            Resume
                          </button>
                          <button type="button" onClick={() => quickPunch(r.employeeId, 'Check-Out')} className="text-xs font-medium text-rose-600 hover:underline">
                            Check Out
                          </button>
                        </>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  ),
              },
            ]}
          />
        </div>
      )}

      {/* 3. ATTENDANCE EVENTS */}
      {activeTab === 'Events' && (
        <DataTable
          rows={eventRows}
          rowKey={(r) => r._id}
          loading={eventLoading}
          search={eventSearch}
          onSearchChange={(v) => {
            setEventSearch(v);
            setEventPage(1);
          }}
          searchPlaceholder="Search employee, device, method, or note..."
          filterOptions={['All', 'Check-In', 'Break-Start', 'Break-End', 'Check-Out']}
          activeFilter={eventTypeFilter}
          onFilterChange={(v) => {
            setEventTypeFilter(v);
            setEventPage(1);
          }}
          toolbarExtra={
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={eventDateFilter}
                onChange={(e) => {
                  setEventDateFilter(e.target.value);
                  setEventPage(1);
                }}
                aria-label="Filter events by date"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              {eventDateFilter && (
                <button type="button" onClick={() => { setEventDateFilter(''); setEventPage(1); }} className="text-xs text-slate-500 hover:underline">
                  Clear
                </button>
              )}
            </div>
          }
          sortBy={eventSortBy}
          sortOrder={eventSortOrder}
          onSortChange={(f) => toggleSort(eventSortBy, f, setEventSortBy, setEventSortOrder)}
          meta={eventMeta}
          onPageChange={setEventPage}
          columns={[
            {
              key: 'eventTimestamp',
              label: 'Timestamp',
              sortable: true,
              render: (r) => (
                <div className="font-mono text-xs tabular-nums">
                  <div>{r.eventDate}</div>
                  <div className="text-slate-500">{new Date(r.eventTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
                </div>
              ),
            },
            {
              key: 'employeeName',
              label: 'Employee',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.employeeName}</div>
                  <div className="text-xs text-slate-500 font-mono">{r.employeeCode} · {r.departmentName}</div>
                </div>
              ),
            },
            {
              key: 'eventType',
              label: 'Event Type',
              sortable: true,
              render: (r) => <span className="font-mono text-xs font-semibold">{r.eventType}</span>,
            },
            {
              key: 'verificationMethod',
              label: 'Verification',
              sortable: true,
              render: (r) => <span className="text-xs">{r.verificationMethod}</span>,
            },
            {
              key: 'deviceName',
              label: 'Device / Location',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.deviceName}</div>
                  <div className="text-[11px] text-slate-500">{r.locationNote}</div>
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${DOT_COLOR[r.status] || 'bg-slate-400'}`} />
                  <span>{r.status}</span>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* 4. ATTENDANCE RECORDS */}
      {activeTab === 'Records' && (
        <DataTable
          rows={recRows}
          rowKey={(r) => r._id}
          loading={recLoading}
          search={recSearch}
          onSearchChange={(v) => {
            setRecSearch(v);
            setRecPage(1);
          }}
          searchPlaceholder="Search employee, code, shift, or notes..."
          filterOptions={['All', 'Present', 'Late', 'Half-Day', 'Absent', 'On Leave']}
          activeFilter={recStatusFilter}
          onFilterChange={(v) => {
            setRecStatusFilter(v);
            setRecPage(1);
          }}
          toolbarExtra={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={recDeptFilter}
                onChange={(e) => {
                  setRecDeptFilter(e.target.value);
                  setRecPage(1);
                }}
                aria-label="Filter records by department"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {departments.map((d) => (
                  <option key={d} value={d}>{d === 'All' ? 'All Departments' : d}</option>
                ))}
              </select>
              <input
                type="date"
                value={recDateFilter}
                onChange={(e) => {
                  setRecDateFilter(e.target.value);
                  setRecPage(1);
                }}
                aria-label="Filter records by date"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              {recDateFilter && (
                <button type="button" onClick={() => { setRecDateFilter(''); setRecPage(1); }} className="text-xs text-slate-500 hover:underline">
                  Clear
                </button>
              )}
            </div>
          }
          sortBy={recSortBy}
          sortOrder={recSortOrder}
          onSortChange={(f) => toggleSort(recSortBy, f, setRecSortBy, setRecSortOrder)}
          meta={recMeta}
          onPageChange={setRecPage}
          columns={[
            {
              key: 'date',
              label: 'Date',
              sortable: true,
              render: (r) => <span className="font-mono text-xs tabular-nums">{r.date}</span>,
            },
            {
              key: 'employeeName',
              label: 'Employee',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.employeeName}</div>
                  <div className="text-xs text-slate-500 font-mono">{r.employeeCode} · {r.departmentName}</div>
                </div>
              ),
            },
            {
              key: 'shiftName',
              label: 'Shift',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.shiftName}</div>
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">{r.scheduledStart} – {r.scheduledEnd}</div>
                </div>
              ),
            },
            {
              key: 'clockInTime',
              label: 'Clock In / Out',
              sortable: true,
              render: (r) => (
                <span className="font-mono text-xs tabular-nums">
                  {r.clockInTime || '—'} → {r.clockOutTime || '—'}
                </span>
              ),
            },
            {
              key: 'workedMinutes',
              label: 'Worked',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono text-xs tabular-nums">{fmtMins(r.workedMinutes)}</span>,
            },
            {
              key: 'lateMinutes',
              label: 'Late / OT',
              sortable: true,
              align: 'right',
              render: (r) => (
                <span className="font-mono text-xs tabular-nums">
                  {r.lateMinutes ? `${r.lateMinutes}m late` : 'On time'}
                  {r.overtimeMinutes ? ` · +${r.overtimeMinutes}m OT` : ''}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${DOT_COLOR[r.status] || 'bg-slate-400'}`} />
                  <span>{r.status}</span>
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 whitespace-nowrap">
                    <button type="button" onClick={() => openRecordModal(r)} className="text-xs font-medium text-accent hover:underline">
                      Edit
                    </button>
                    <button type="button" onClick={() => handleDeleteRecord(r._id)} className="text-xs text-slate-500 hover:text-red-600">
                      Delete
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
          ]}
        />
      )}

      {/* 5. ATTENDANCE CORRECTIONS */}
      {activeTab === 'Corrections' && (
        <DataTable
          rows={corrRows}
          rowKey={(r) => r._id}
          loading={corrLoading}
          search={corrSearch}
          onSearchChange={(v) => {
            setCorrSearch(v);
            setCorrPage(1);
          }}
          searchPlaceholder="Search request #, employee, date, or reason..."
          filterOptions={['All', 'Pending', 'Approved', 'Rejected']}
          activeFilter={corrStatusFilter}
          onFilterChange={(v) => {
            setCorrStatusFilter(v);
            setCorrPage(1);
          }}
          toolbarExtra={
            <select
              value={corrTypeFilter}
              onChange={(e) => {
                setCorrTypeFilter(e.target.value);
                setCorrPage(1);
              }}
              aria-label="Filter corrections by type"
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {['All', 'Missed Clock-In', 'Missed Clock-Out', 'Time Adjustment', 'Break Correction', 'Shift Override'].map((t) => (
                <option key={t} value={t}>{t === 'All' ? 'All Types' : t}</option>
              ))}
            </select>
          }
          sortBy={corrSortBy}
          sortOrder={corrSortOrder}
          onSortChange={(f) => toggleSort(corrSortBy, f, setCorrSortBy, setCorrSortOrder)}
          meta={corrMeta}
          onPageChange={setCorrPage}
          columns={[
            {
              key: 'requestNumber',
              label: 'Request #',
              sortable: true,
              render: (r) => <span className="font-mono text-xs font-semibold">{r.requestNumber}</span>,
            },
            {
              key: 'date',
              label: 'Date',
              sortable: true,
              render: (r) => <span className="font-mono text-xs tabular-nums">{r.date}</span>,
            },
            {
              key: 'employeeName',
              label: 'Employee',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.employeeName}</div>
                  <div className="text-xs text-slate-500 font-mono">{r.employeeCode} · {r.departmentName}</div>
                </div>
              ),
            },
            {
              key: 'correctionType',
              label: 'Type & Reason',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.correctionType}</div>
                  <div className="text-xs text-slate-500 max-w-xs truncate">{r.reason}</div>
                </div>
              ),
            },
            {
              key: 'requestedClockIn',
              label: 'Original → Requested',
              render: (r) => (
                <div className="font-mono text-xs tabular-nums">
                  <div className="text-slate-400">Was: {r.originalClockIn || '—'} – {r.originalClockOut || '—'}</div>
                  <div className="font-medium">Req: {r.requestedClockIn} – {r.requestedClockOut}</div>
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${DOT_COLOR[r.status] || 'bg-slate-400'}`} />
                  <span>{r.status}</span>
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) =>
                canWrite && r.status === 'Pending' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewCorrItem(r);
                      setReviewCorrNote('');
                    }}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Review
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">{r.reviewedBy || '—'}</span>
                ),
            },
          ]}
        />
      )}

      {/* 6. ATTENDANCE SHIFTS */}
      {activeTab === 'Shifts' && (
        <DataTable
          rows={shiftRows}
          rowKey={(r) => r._id}
          loading={shiftLoading}
          search={shiftSearch}
          onSearchChange={(v) => {
            setShiftSearch(v);
            setShiftPage(1);
          }}
          searchPlaceholder="Search shift code, name, or description..."
          filterOptions={['All', 'Active', 'Inactive']}
          activeFilter={shiftStatusFilter}
          onFilterChange={(v) => {
            setShiftStatusFilter(v);
            setShiftPage(1);
          }}
          sortBy={shiftSortBy}
          sortOrder={shiftSortOrder}
          onSortChange={(f) => toggleSort(shiftSortBy, f, setShiftSortBy, setShiftSortOrder)}
          meta={shiftMeta}
          onPageChange={setShiftPage}
          columns={[
            {
              key: 'code',
              label: 'Code',
              sortable: true,
              render: (r) => <span className="font-mono text-xs font-bold">{r.code}</span>,
            },
            {
              key: 'name',
              label: 'Shift Name',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.name}{r.isNightShift ? ' · Overnight' : ''}</div>
                  {r.description && <div className="text-xs text-slate-500">{r.description}</div>}
                </div>
              ),
            },
            {
              key: 'startTime',
              label: 'Hours',
              sortable: true,
              render: (r) => <span className="font-mono text-xs tabular-nums">{r.startTime} – {r.endTime}</span>,
            },
            {
              key: 'breakMinutes',
              label: 'Break / Grace',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono text-xs tabular-nums">{r.breakMinutes}m break · {r.graceMinutes}m grace</span>,
            },
            {
              key: 'isActive',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${r.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  <span>{r.isActive ? 'Active' : 'Inactive'}</span>
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 whitespace-nowrap">
                    <button type="button" onClick={() => openShiftModal(r)} className="text-xs font-medium text-accent hover:underline">
                      Edit
                    </button>
                    <button type="button" onClick={() => toggleShiftActive(r)} className="text-xs text-slate-600 dark:text-slate-400 hover:underline">
                      {r.isActive ? 'Disable' : 'Enable'}
                    </button>
                    <button type="button" onClick={() => deleteShift(r._id)} className="text-xs text-slate-500 hover:text-red-600">
                      Delete
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
          ]}
        />
      )}

      {/* 7. ATTENDANCE SCHEDULES */}
      {activeTab === 'Schedules' && (
        <DataTable
          rows={schedRows}
          rowKey={(r) => r._id}
          loading={schedLoading}
          search={schedSearch}
          onSearchChange={(v) => {
            setSchedSearch(v);
            setSchedPage(1);
          }}
          searchPlaceholder="Search employee, shift, or department..."
          filterOptions={['All', 'Published', 'Draft', 'Day Off', 'Swapped']}
          activeFilter={schedStatusFilter}
          onFilterChange={(v) => {
            setSchedStatusFilter(v);
            setSchedPage(1);
          }}
          toolbarExtra={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={schedDeptFilter}
                onChange={(e) => {
                  setSchedDeptFilter(e.target.value);
                  setSchedPage(1);
                }}
                aria-label="Filter schedule by department"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {departments.map((d) => (
                  <option key={d} value={d}>{d === 'All' ? 'All Departments' : d}</option>
                ))}
              </select>
              <input
                type="date"
                value={schedFromDate}
                onChange={(e) => {
                  setSchedFromDate(e.target.value);
                  setSchedPage(1);
                }}
                aria-label="Schedule from date"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <input
                type="date"
                value={schedToDate}
                onChange={(e) => {
                  setSchedToDate(e.target.value);
                  setSchedPage(1);
                }}
                aria-label="Schedule to date"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          }
          sortBy={schedSortBy}
          sortOrder={schedSortOrder}
          onSortChange={(f) => toggleSort(schedSortBy, f, setSchedSortBy, setSchedSortOrder)}
          meta={schedMeta}
          onPageChange={setSchedPage}
          columns={[
            {
              key: 'date',
              label: 'Date',
              sortable: true,
              render: (r) => <span className="font-mono text-xs tabular-nums">{r.date}</span>,
            },
            {
              key: 'employeeName',
              label: 'Employee',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.employeeName}</div>
                  <div className="text-xs text-slate-500 font-mono">{r.employeeCode} · {r.departmentName}</div>
                </div>
              ),
            },
            {
              key: 'shiftName',
              label: 'Assigned Shift',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.shiftName} ({r.shiftCode})</div>
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">{r.startTime} – {r.endTime}</div>
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${DOT_COLOR[r.status] || 'bg-slate-400'}`} />
                  <span>{r.status}</span>
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 whitespace-nowrap">
                    {r.status !== 'Published' && (
                      <button type="button" onClick={() => updateScheduleStatus(r._id, 'Published')} className="text-xs font-medium text-emerald-600 hover:underline">
                        Publish
                      </button>
                    )}
                    {r.status !== 'Day Off' && (
                      <button type="button" onClick={() => updateScheduleStatus(r._id, 'Day Off')} className="text-xs text-slate-600 dark:text-slate-400 hover:underline">
                        Day Off
                      </button>
                    )}
                    <button type="button" onClick={() => deleteSchedule(r._id)} className="text-xs text-slate-500 hover:text-red-600">
                      Remove
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
          ]}
        />
      )}

      {/* 8. ATTENDANCE OVERTIME */}
      {activeTab === 'Overtime' && (
        <DataTable
          rows={otRows}
          rowKey={(r) => r._id}
          loading={otLoading}
          search={otSearch}
          onSearchChange={(v) => {
            setOtSearch(v);
            setOtPage(1);
          }}
          searchPlaceholder="Search OT #, employee, department, or reason..."
          filterOptions={['All', 'Pending', 'Approved', 'Paid', 'Rejected']}
          activeFilter={otStatusFilter}
          onFilterChange={(v) => {
            setOtStatusFilter(v);
            setOtPage(1);
          }}
          toolbarExtra={
            <select
              value={otSourceFilter}
              onChange={(e) => {
                setOtSourceFilter(e.target.value);
                setOtPage(1);
              }}
              aria-label="Filter overtime source"
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="All">All Sources</option>
              <option value="Auto-Detected">Auto-Detected</option>
              <option value="Manual Claim">Manual Claim</option>
            </select>
          }
          sortBy={otSortBy}
          sortOrder={otSortOrder}
          onSortChange={(f) => toggleSort(otSortBy, f, setOtSortBy, setOtSortOrder)}
          meta={otMeta}
          onPageChange={setOtPage}
          columns={[
            {
              key: 'overtimeNumber',
              label: 'OT #',
              sortable: true,
              render: (r) => <span className="font-mono text-xs font-semibold">{r.overtimeNumber}</span>,
            },
            {
              key: 'date',
              label: 'Date',
              sortable: true,
              render: (r) => <span className="font-mono text-xs tabular-nums">{r.date}</span>,
            },
            {
              key: 'employeeName',
              label: 'Employee',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.employeeName}</div>
                  <div className="text-xs text-slate-500 font-mono">{r.employeeCode} · {r.departmentName}</div>
                </div>
              ),
            },
            {
              key: 'hours',
              label: 'Hours & Rate',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono text-xs tabular-nums">{r.hours}h · {r.rateMultiplier}x</span>,
            },
            {
              key: 'estimatedPay',
              label: 'Est. Pay',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono text-xs font-medium tabular-nums">{format(r.estimatedPay)}</span>,
            },
            {
              key: 'source',
              label: 'Source & Reason',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.source}</div>
                  <div className="text-xs text-slate-500 max-w-xs truncate">{r.reason}</div>
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${DOT_COLOR[r.status] || 'bg-slate-400'}`} />
                  <span>{r.status}</span>
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 whitespace-nowrap">
                    {r.status === 'Pending' && (
                      <>
                        <button type="button" onClick={() => reviewOvertime(r._id, 'Approved')} className="text-xs font-medium text-emerald-600 hover:underline">
                          Approve
                        </button>
                        <button type="button" onClick={() => reviewOvertime(r._id, 'Rejected')} className="text-xs text-rose-600 hover:underline">
                          Reject
                        </button>
                      </>
                    )}
                    {r.status === 'Approved' && (
                      <button type="button" onClick={() => reviewOvertime(r._id, 'Paid')} className="text-xs font-medium text-sky-600 hover:underline">
                        Mark Paid
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
          ]}
        />
      )}

      {/* 9. ATTENDANCE DEVICES */}
      {activeTab === 'Devices' && (
        <DataTable
          rows={devRows}
          rowKey={(r) => r._id}
          loading={devLoading}
          search={devSearch}
          onSearchChange={(v) => {
            setDevSearch(v);
            setDevPage(1);
          }}
          searchPlaceholder="Search device code, name, location, or IP..."
          filterOptions={['All', 'Online', 'Offline', 'Maintenance']}
          activeFilter={devStatusFilter}
          onFilterChange={(v) => {
            setDevStatusFilter(v);
            setDevPage(1);
          }}
          toolbarExtra={
            <select
              value={devTypeFilter}
              onChange={(e) => {
                setDevTypeFilter(e.target.value);
                setDevPage(1);
              }}
              aria-label="Filter devices by type"
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {['All', 'Face ID Terminal', 'Fingerprint Scanner', 'RFID Badge Reader', 'POS Kiosk', 'Mobile Geofence'].map((t) => (
                <option key={t} value={t}>{t === 'All' ? 'All Device Types' : t}</option>
              ))}
            </select>
          }
          sortBy={devSortBy}
          sortOrder={devSortOrder}
          onSortChange={(f) => toggleSort(devSortBy, f, setDevSortBy, setDevSortOrder)}
          meta={devMeta}
          onPageChange={setDevPage}
          columns={[
            {
              key: 'deviceCode',
              label: 'Code',
              sortable: true,
              render: (r) => <span className="font-mono text-xs font-bold">{r.deviceCode}</span>,
            },
            {
              key: 'name',
              label: 'Terminal & Location',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-slate-500">{r.branchName || 'Flagship'} · {r.location}</div>
                </div>
              ),
            },
            {
              key: 'deviceType',
              label: 'Hardware & IP',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.deviceType}</div>
                  <div className="font-mono text-[11px] text-slate-500">{r.ipAddress} · {r.firmwareVersion}</div>
                </div>
              ),
            },
            {
              key: 'enrolledUsersCount',
              label: 'Enrolled',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono text-xs tabular-nums">{r.enrolledUsersCount} staff</span>,
            },
            {
              key: 'lastSyncAt',
              label: 'Last Sync',
              sortable: true,
              render: (r) => (
                <span className="font-mono text-xs text-slate-500">
                  {r.lastSyncAt ? new Date(r.lastSyncAt).toLocaleString() : 'Never'}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${DOT_COLOR[r.status] || 'bg-slate-400'}`} />
                  <span>{r.status}</span>
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 whitespace-nowrap">
                    <button type="button" onClick={() => syncDevice(r)} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 hover:underline">
                      <RefreshCw className="w-3 h-3" /><span>Sync</span>
                    </button>
                    <button type="button" onClick={() => openDeviceModal(r)} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                      <Edit3 className="w-3 h-3" /><span>Edit</span>
                    </button>
                    <button type="button" onClick={() => deleteDevice(r._id)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
          ]}
        />
      )}

      {/* MODAL: RECORD LIVE PUNCH */}
      <Modal isOpen={punchModalOpen} onClose={() => setPunchModalOpen(false)} title="Record Biometric / Live Punch">
        <form onSubmit={handleSubmitPunch} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Employee</label>
            <select required value={punchEmpId} onChange={(e) => setPunchEmpId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {employees.map((emp) => (
                <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Type</label>
              <select value={punchType} onChange={(e) => setPunchType(e.target.value as typeof punchType)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {['Check-In', 'Break-Start', 'Break-End', 'Check-Out'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Verification Method</label>
              <select value={punchMethod} onChange={(e) => setPunchMethod(e.target.value as typeof punchMethod)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {['Face ID', 'Fingerprint', 'RFID Badge', 'PIN', 'Web / GPS'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Attendance Device</label>
              <select value={punchDeviceId} onChange={(e) => setPunchDeviceId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="">Web Supervisor Desk</option>
                {deviceOptions.map((d) => (
                  <option key={d._id} value={d._id}>{d.name} ({d.deviceCode})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Time (HH:MM, optional)</label>
              <input type="time" value={punchTime} onChange={(e) => setPunchTime(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input type="text" value={punchNotes} onChange={(e) => setPunchNotes(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPunchModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Play className="w-3.5 h-3.5" /><span>Submit Punch</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: CREATE / EDIT RECORD */}
      <Modal isOpen={recordModalOpen} onClose={() => setRecordModalOpen(false)} title={editingRecord ? `Edit Record · ${editingRecord.employeeName}` : 'Log Attendance Record'}>
        <form onSubmit={handleSaveRecord} className="space-y-4">
          {!editingRecord && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Employee</label>
                <select required value={recFormEmpId} onChange={(e) => setRecFormEmpId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {employees.map((emp) => (
                    <option key={emp._id} value={emp._id}>{emp.fullName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Date</label>
                <input type="date" required value={recFormDate} onChange={(e) => setRecFormDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Clock In</label>
              <input type="time" value={recFormIn} onChange={(e) => setRecFormIn(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Clock Out</label>
              <input type="time" value={recFormOut} onChange={(e) => setRecFormOut(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Break (min)</label>
              <input type="number" min={0} max={240} value={recFormBreak} onChange={(e) => setRecFormBreak(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Shift</label>
              <input type="text" value={recFormShiftName} onChange={(e) => setRecFormShiftName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select value={recFormStatus} onChange={(e) => setRecFormStatus(e.target.value as RecordRow['status'])} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {['Present', 'Late', 'Half-Day', 'Absent', 'On Leave'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input type="text" value={recFormNotes} onChange={(e) => setRecFormNotes(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRecordModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Record</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: NEW CORRECTION */}
      <Modal isOpen={corrModalOpen} onClose={() => setCorrModalOpen(false)} title="Submit Attendance Correction">
        <form onSubmit={handleCreateCorrection} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Employee</label>
              <select required value={corrEmpId} onChange={(e) => setCorrEmpId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {employees.map((emp) => (
                  <option key={emp._id} value={emp._id}>{emp.fullName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input type="date" required value={corrDate} onChange={(e) => setCorrDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Correction Type</label>
            <select value={corrType} onChange={(e) => setCorrType(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {['Missed Clock-In', 'Missed Clock-Out', 'Time Adjustment', 'Break Correction', 'Shift Override'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Requested In</label>
              <input type="time" value={corrReqIn} onChange={(e) => setCorrReqIn(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Requested Out</label>
              <input type="time" value={corrReqOut} onChange={(e) => setCorrReqOut(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Break (min)</label>
              <input type="number" min={0} value={corrReqBreak} onChange={(e) => setCorrReqBreak(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Justification / Reason</label>
            <input type="text" required value={corrReason} onChange={(e) => setCorrReason(e.target.value)} placeholder="Biometric reader missed exit punch..." className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCorrModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Submit Request</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: REVIEW CORRECTION */}
      <Modal
        isOpen={Boolean(reviewCorrItem)}
        onClose={() => setReviewCorrItem(null)}
        title={reviewCorrItem ? `Review ${reviewCorrItem.requestNumber} · ${reviewCorrItem.employeeName}` : 'Review Correction'}
      >
        {reviewCorrItem && (
          <div className="space-y-4">
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs space-y-1">
              <div><strong>Date:</strong> <span className="font-mono">{reviewCorrItem.date}</span> · <strong>Type:</strong> {reviewCorrItem.correctionType}</div>
              <div><strong>Original:</strong> <span className="font-mono">{reviewCorrItem.originalClockIn || '—'} – {reviewCorrItem.originalClockOut || '—'}</span></div>
              <div><strong>Requested:</strong> <span className="font-mono">{reviewCorrItem.requestedClockIn} – {reviewCorrItem.requestedClockOut}</span> ({reviewCorrItem.requestedBreakMinutes}m break)</div>
              <div className="pt-1 text-slate-600 dark:text-slate-400">{reviewCorrItem.reason}</div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Supervisor Review Note</label>
              <input type="text" value={reviewCorrNote} onChange={(e) => setReviewCorrNote(e.target.value)} placeholder="Verified with floor manager..." className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => handleReviewCorrection('Rejected')} className="px-4 py-2 text-xs font-medium border border-red-300 dark:border-red-800 text-red-600 rounded-lg">
                Reject
              </button>
              <button type="button" onClick={() => handleReviewCorrection('Approved')} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <CheckCircle2 className="w-3.5 h-3.5" /><span>Approve & Recalculate Record</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: CREATE / EDIT SHIFT */}
      <Modal isOpen={shiftModalOpen} onClose={() => setShiftModalOpen(false)} title={editingShift ? `Edit Shift · ${editingShift.code}` : 'Create Shift Template'}>
        <form onSubmit={handleSaveShift} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Shift Code</label>
              <input type="text" required value={shiftCode} onChange={(e) => setShiftCode(e.target.value.toUpperCase())} placeholder="SHF-AM" className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium mb-1">Shift Name</label>
              <input type="text" required value={shiftName} onChange={(e) => setShiftName(e.target.value)} placeholder="Morning Prep & Lunch" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Time</label>
              <input type="time" required value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">End Time</label>
              <input type="time" required value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Break (min)</label>
              <input type="number" min={0} value={shiftBreak} onChange={(e) => setShiftBreak(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Grace (min)</label>
              <input type="number" min={0} value={shiftGrace} onChange={(e) => setShiftGrace(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-xs font-medium mb-1">OT Threshold (min)</label>
              <input type="number" min={240} value={shiftOtAfter} onChange={(e) => setShiftOtAfter(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer pt-5">
              <input type="checkbox" checked={shiftNight} onChange={(e) => setShiftNight(e.target.checked)} />
              <span>Overnight / Night Shift</span>
            </label>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input type="text" value={shiftDesc} onChange={(e) => setShiftDesc(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShiftModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Shift</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ASSIGN SCHEDULE / ROSTER */}
      <Modal isOpen={schedModalOpen} onClose={() => setSchedModalOpen(false)} title="Assign Shift Schedule / Roster">
        <form onSubmit={handleCreateSchedule} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Employee</label>
              <select required value={schedEmpId} onChange={(e) => setSchedEmpId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {employees.map((emp) => (
                  <option key={emp._id} value={emp._id}>{emp.fullName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Shift Template</label>
              <select required value={schedShiftId} onChange={(e) => setSchedShiftId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {shiftOptions.map((sh) => (
                  <option key={sh._id} value={sh._id}>{sh.name} ({sh.startTime}–{sh.endTime})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input type="date" required value={schedStartDate} onChange={(e) => setSchedStartDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">End Date (max 14d)</label>
              <input type="date" required value={schedEndDate} onChange={(e) => setSchedEndDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select value={schedStatus} onChange={(e) => setSchedStatus(e.target.value as typeof schedStatus)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Published">Published</option>
                <option value="Draft">Draft</option>
                <option value="Day Off">Day Off</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Roster Notes</label>
            <input type="text" value={schedNotes} onChange={(e) => setSchedNotes(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSchedModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Publish Schedule</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: OVERTIME CLAIM */}
      <Modal isOpen={otModalOpen} onClose={() => setOtModalOpen(false)} title="Claim / Log Overtime">
        <form onSubmit={handleCreateOvertime} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Employee</label>
              <select required value={otEmpId} onChange={(e) => setOtEmpId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {employees.map((emp) => (
                  <option key={emp._id} value={emp._id}>{emp.fullName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input type="date" required value={otDate} onChange={(e) => setOtDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Overtime Hours</label>
              <input type="number" step="0.25" min={0.25} max={24} value={otHours} onChange={(e) => setOtHours(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Rate Multiplier</label>
              <input type="number" step="0.25" min={1} max={3} value={otMultiplier} onChange={(e) => setOtMultiplier(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reason</label>
            <input type="text" required value={otReason} onChange={(e) => setOtReason(e.target.value)} placeholder="Private banquet teardown & deep clean..." className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOtModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Submit Overtime</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: REGISTER / EDIT DEVICE */}
      <Modal isOpen={devModalOpen} onClose={() => setDevModalOpen(false)} title={editingDevice ? `Edit Terminal · ${editingDevice.deviceCode}` : 'Register Attendance Device'}>
        <form onSubmit={handleSaveDevice} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Device Code</label>
              <input type="text" required disabled={Boolean(editingDevice)} value={devCode} onChange={(e) => setDevCode(e.target.value.toUpperCase())} placeholder="BIO-05" className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium mb-1">Terminal Name</label>
              <input type="text" required value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="Main Entrance Face Gate" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Device Type</label>
              <select disabled={Boolean(editingDevice)} value={devType} onChange={(e) => setDevType(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {['Face ID Terminal', 'Fingerprint Scanner', 'RFID Badge Reader', 'POS Kiosk', 'Mobile Geofence'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Location</label>
              <input type="text" value={devLocation} onChange={(e) => setDevLocation(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">IP Address</label>
              <input type="text" value={devIp} onChange={(e) => setDevIp(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Enrolled Staff</label>
              <input type="number" min={0} value={devEnrolled} onChange={(e) => setDevEnrolled(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select value={devStatus} onChange={(e) => setDevStatus(e.target.value as typeof devStatus)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {['Online', 'Offline', 'Maintenance'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDevModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Device</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
