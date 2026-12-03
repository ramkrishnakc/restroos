import type { PaginationMeta } from '@restro/shared';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  List,
  Plus,
  Sparkles,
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

type ResTab = 'Calendar' | 'Reservations List' | 'Overview';

interface ReservationRow {
  _id: string;
  branchId?: string;
  reservationCode?: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  partySize: number;
  reservationDate?: string;
  reservationTime: string;
  durationMinutes?: number;
  channel?: string;
  occasion?: string;
  dietaryNotes?: string;
  depositAmount?: number;
  depositStatus?: 'None' | 'Pending' | 'Paid' | 'Refunded';
  tableId?: string;
  tableNumber: string;
  zone?: string;
  assignedServer?: string;
  checkedInAt?: string;
  completedAt?: string;
  cancelledReason?: string;
  notes: string;
  status: string;
}

interface FloorTableOption {
  _id: string;
  tableNumber: string;
  zone: string;
  seats: number;
  status: string;
}

interface CalendarDayStat {
  date: string;
  total: number;
  covers: number;
  confirmed: number;
  seated: number;
  completed: number;
}

interface ReservationsOverviewData {
  todayDate: string;
  summary: {
    totalBookings: number;
    todayCount: number;
    todayCovers: number;
    upcomingCount: number;
    confirmedCount: number;
    seatedCount: number;
    completedCount: number;
    cancelledCount: number;
    noShowCount: number;
    totalCovers: number;
    depositCollected: number;
  };
  channelBreakdown: Array<{ channel: string; bookings: number; covers: number }>;
  upcomingArrivals: ReservationRow[];
}

interface ReservationDetailData {
  reservation: ReservationRow;
  branch?: { _id: string; name: string } | null;
  table?: FloorTableOption | null;
  availableTables: FloorTableOption[];
}

const CHANNELS = ['Walk-in', 'Phone', 'Website', 'Google Reserve', 'VIP Concierge'];
const STATUS_DOT: Record<string, string> = {
  Pending: 'bg-slate-400',
  Confirmed: 'bg-sky-500',
  Seated: 'bg-amber-500',
  Completed: 'bg-emerald-500',
  Cancelled: 'bg-red-500',
  'No-Show': 'bg-rose-600',
};

function shiftMonth(yyyyMm: string, delta: number): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(yyyyMm: string): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function buildCalendarCells(yyyyMm: string): Array<{ date: string; dayNum: number; inMonth: boolean }> {
  const [yStr, mStr] = yyyyMm.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const firstDay = new Date(Date.UTC(y, m, 1));
  const startDow = (firstDay.getUTCDay() + 6) % 7; // Mon = 0 .. Sun = 6
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells: Array<{ date: string; dayNum: number; inMonth: boolean }> = [];

  for (let i = startDow - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m, -i));
    cells.push({ date: d.toISOString().slice(0, 10), dayNum: d.getUTCDate(), inMonth: false });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const d = new Date(Date.UTC(y, m, day));
    cells.push({ date: d.toISOString().slice(0, 10), dayNum: day, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const nextIdx = cells.length - startDow - daysInMonth + 1;
    const d = new Date(Date.UTC(y, m + 1, nextIdx));
    cells.push({ date: d.toISOString().slice(0, 10), dayNum: d.getUTCDate(), inMonth: false });
  }
  return cells;
}

export function ReservationsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const canWrite = useAppSelector((s) => selectHasPermission(s, 'reservations:write'));
  const { format } = useCurrency();

  const todayStr = new Date().toISOString().slice(0, 10);
  const [activeTab, setActiveTab] = useState<ResTab>('Calendar');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Overview state
  const [overview, setOverview] = useState<ReservationsOverviewData | null>(null);

  // Calendar state
  const [calMonth, setCalMonth] = useState(todayStr.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [calStatus, setCalStatus] = useState('All');
  const [calSearch, setCalSearch] = useState('');
  const [calDays, setCalDays] = useState<CalendarDayStat[]>([]);
  const [calItems, setCalItems] = useState<ReservationRow[]>([]);
  const [calLoading, setCalLoading] = useState(false);

  // List state
  const [rows, setRows] = useState<ReservationRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [channelFilter, setChannelFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState('reservationTime');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Available tables for dropdowns
  const [tableOptions, setTableOptions] = useState<FloorTableOption[]>([]);

  // Detail modal state
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<ReservationDetailData | null>(null);
  const [detailForm, setDetailForm] = useState<Partial<ReservationRow>>({});
  const [savingDetail, setSavingDetail] = useState(false);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [partySize, setPartySize] = useState(4);
  const [resDate, setResDate] = useState(todayStr);
  const [resTime, setResTime] = useState('19:30');
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [channel, setChannel] = useState('Phone');
  const [occasion, setOccasion] = useState('');
  const [dietaryNotes, setDietaryNotes] = useState('');
  const [depositAmount, setDepositAmount] = useState(0);
  const [tableNumber, setTableNumber] = useState('');
  const [notes, setNotes] = useState('');

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiClient.get('/operations/reservations/overview', {
        params: { branchId: activeBranchId || undefined },
      });
      setOverview(res.data);
    } catch {
      // ignore
    }
  }, [activeBranchId]);

  const loadTables = useCallback(async () => {
    try {
      const res = await apiClient.get('/operations/tables', {
        params: { page: 1, limit: 100, branchId: activeBranchId || undefined, sortBy: 'tableNumber', sortOrder: 'asc' },
      });
      setTableOptions(res.data.items ?? []);
    } catch {
      // ignore
    }
  }, [activeBranchId]);

  const loadCalendar = useCallback(async () => {
    setCalLoading(true);
    try {
      const res = await apiClient.get('/operations/reservations/calendar', {
        params: {
          month: calMonth,
          branchId: activeBranchId || undefined,
          status: calStatus !== 'All' ? calStatus : undefined,
          search: calSearch || undefined,
        },
      });
      setCalDays(res.data.days ?? []);
      setCalItems(res.data.items ?? []);
    } finally {
      setCalLoading(false);
    }
  }, [calMonth, activeBranchId, calStatus, calSearch]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/operations/reservations', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          channel: channelFilter !== 'All' ? channelFilter : undefined,
          date: dateFilter || undefined,
          sortBy,
          sortOrder,
          branchId: activeBranchId || undefined,
        },
      });
      setRows(res.data.items ?? []);
      setMeta(res.data.meta);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, channelFilter, dateFilter, sortBy, sortOrder, activeBranchId]);

  useEffect(() => {
    loadOverview();
    loadTables();
  }, [loadOverview, loadTables, tenant?._id]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar, tenant?._id]);

  useEffect(() => {
    loadList();
  }, [loadList, tenant?._id]);

  const refreshAll = () => {
    loadOverview();
    loadCalendar();
    loadList();
    loadTables();
  };

  const openDetailModal = async (id: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await apiClient.get(`/operations/reservations/${id}`);
      const d = res.data as ReservationDetailData;
      setDetailData(d);
      const r = d.reservation;
      setDetailForm({
        guestName: r.guestName,
        guestPhone: r.guestPhone,
        guestEmail: r.guestEmail,
        partySize: r.partySize,
        reservationDate: r.reservationDate || r.reservationTime.slice(0, 10),
        reservationTime: r.reservationTime,
        durationMinutes: r.durationMinutes ?? 90,
        channel: r.channel || 'Phone',
        occasion: r.occasion || '',
        dietaryNotes: r.dietaryNotes || '',
        depositAmount: r.depositAmount ?? 0,
        depositStatus: r.depositStatus || 'None',
        tableNumber: r.tableNumber || '',
        assignedServer: r.assignedServer || '',
        notes: r.notes || '',
        status: r.status,
      });
    } catch {
      setDetailOpen(false);
      showNotice('err', 'Failed to load reservation details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const openCreateOnDate = (dateStr: string) => {
    setResDate(dateStr);
    setCreateOpen(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/operations/reservations', {
        branchId: effectiveBranchId,
        guestName,
        guestPhone,
        guestEmail,
        partySize,
        reservationDate: resDate,
        reservationTime: `${resDate} ${resTime}`,
        durationMinutes,
        channel,
        occasion,
        dietaryNotes,
        depositAmount,
        depositStatus: depositAmount > 0 ? 'Paid' : 'None',
        tableNumber,
        notes,
      });
      setCreateOpen(false);
      setGuestName('');
      setGuestPhone('');
      setGuestEmail('');
      setOccasion('');
      setDietaryNotes('');
      setDepositAmount(0);
      setNotes('');
      showNotice('ok', `Booked reservation for ${guestName} on ${resDate}.`);
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to create reservation.';
      showNotice('err', msg);
    }
  };

  const handleSaveDetail = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailData) return;
    setSavingDetail(true);
    try {
      await apiClient.patch(`/operations/reservations/${detailData.reservation._id}`, detailForm);
      showNotice('ok', `Saved reservation ${detailData.reservation.reservationCode || ''}.`);
      setDetailOpen(false);
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not update reservation.';
      showNotice('err', msg);
    } finally {
      setSavingDetail(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      await apiClient.patch(`/operations/reservations/${id}`, { status });
      showNotice('ok', `Reservation marked as ${status}.`);
      if (detailData?.reservation._id === id) {
        setDetailOpen(false);
      }
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to update status.';
      showNotice('err', msg);
    }
  };

  const deleteReservation = async (id: string) => {
    try {
      await apiClient.delete(`/operations/reservations/${id}`);
      if (detailData?.reservation._id === id) setDetailOpen(false);
      showNotice('ok', 'Reservation deleted and table hold released.');
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to delete reservation.';
      showNotice('err', msg);
    }
  };

  const calendarCells = useMemo(() => buildCalendarCells(calMonth), [calMonth]);
  const dayStatsMap = useMemo(() => new Map(calDays.map((d) => [d.date, d])), [calDays]);
  const selectedDayBookings = useMemo(
    () =>
      calItems
        .filter((r) => (r.reservationDate || r.reservationTime.slice(0, 10)) === selectedDate)
        .sort((a, b) => a.reservationTime.localeCompare(b.reservationTime)),
    [calItems, selectedDate],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reservations & Booking Calendar"
        subtitle="Calendar timeline, detailed guest bookings, deposit tracking, and automated table holds."
        actions={
          canWrite && (
            <button
              type="button"
              onClick={() => openCreateOnDate(selectedDate || todayStr)}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Reservation</span>
            </button>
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

      {/* Workspace Tabs & Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
          {(['Calendar', 'Reservations List', 'Overview'] as ResTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab === 'Calendar' && <CalendarIcon className="w-3.5 h-3.5" />}
              {tab === 'Reservations List' && <List className="w-3.5 h-3.5" />}
              {tab === 'Overview' && <Sparkles className="w-3.5 h-3.5" />}
              <span>{tab}</span>
            </button>
          ))}
        </div>

        {overview && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>
              Today <strong className="font-mono text-slate-900 dark:text-slate-100">{overview.summary.todayCount} bookings ({overview.summary.todayCovers} covers)</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Confirmed <strong className="font-mono text-sky-600 dark:text-sky-400">{overview.summary.confirmedCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Seated <strong className="font-mono text-amber-600 dark:text-amber-400">{overview.summary.seatedCount}</strong>
            </span>
          </div>
        )}
      </div>

      {/* TAB 1: CALENDAR + SELECTED DAY TIMELINE */}
      {activeTab === 'Calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCalMonth((m) => shiftMonth(m, -1))}
                  className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-semibold min-w-[140px] text-center">{formatMonthLabel(calMonth)}</span>
                <button
                  type="button"
                  onClick={() => setCalMonth((m) => shiftMonth(m, 1))}
                  className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalMonth(todayStr.slice(0, 7));
                    setSelectedDate(todayStr);
                  }}
                  className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Today
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={calSearch}
                  onChange={(e) => setCalSearch(e.target.value)}
                  placeholder="Filter guest or code..."
                  className="w-40 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <select
                  value={calStatus}
                  onChange={(e) => setCalStatus(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {['All', 'Confirmed', 'Seated', 'Completed', 'Pending', 'Cancelled'].map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-medium text-slate-500">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d} className="py-2 px-2 text-center">{d}</div>
              ))}
            </div>

            {calLoading ? (
              <div className="h-80 flex items-center justify-center text-xs text-slate-500">Loading calendar...</div>
            ) : (
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800/80">
                {calendarCells.map((cell) => {
                  const stat = dayStatsMap.get(cell.date);
                  const dayBookings = calItems.filter(
                    (r) => (r.reservationDate || r.reservationTime.slice(0, 10)) === cell.date,
                  );
                  const isSelected = cell.date === selectedDate;
                  const isToday = cell.date === todayStr;

                  return (
                    <div
                      key={cell.date}
                      onClick={() => setSelectedDate(cell.date)}
                      className={`min-h-[104px] p-1.5 cursor-pointer transition-colors ${
                        !cell.inMonth
                          ? 'bg-slate-50/60 dark:bg-slate-950/40 text-slate-400'
                          : isSelected
                            ? 'bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-inset ring-sky-400 dark:ring-sky-600'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <div className="flex items-center justify-between px-1 mb-1">
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            isToday
                              ? 'px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold'
                              : 'font-medium'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {stat && (
                          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                            {stat.total} · {stat.covers}p
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        {dayBookings.slice(0, 3).map((b) => (
                          <button
                            key={b._id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDate(cell.date);
                              openDetailModal(b._id);
                            }}
                            className="w-full text-left px-1.5 py-0.5 text-[10px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400 truncate flex items-center gap-1"
                          >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT[b.status] || 'bg-slate-400'}`} />
                            <span className="font-mono shrink-0">{b.reservationTime.slice(11, 16) || '19:00'}</span>
                            <span className="truncate">{b.guestName}</span>
                          </button>
                        ))}
                        {dayBookings.length > 3 && (
                          <div className="px-1 text-[10px] text-slate-500 font-mono">
                            +{dayBookings.length - 3} more
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Date Timeline Drawer Panel */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500">Day Schedule</div>
                <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">{selectedDate}</div>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => openCreateOnDate(selectedDate)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Book Date</span>
                </button>
              )}
            </div>

            <div className="flex-1 p-4 space-y-3 max-h-[560px] overflow-y-auto">
              {selectedDayBookings.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-500">
                  No bookings scheduled on {selectedDate}.
                </div>
              ) : (
                selectedDayBookings.map((b) => (
                  <div
                    key={b._id}
                    onClick={() => openDetailModal(b._id)}
                    className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-slate-400 dark:hover:border-slate-600 cursor-pointer transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>{b.reservationTime.slice(11, 16) || b.reservationTime}</span>
                        <span className="text-slate-400">·</span>
                        <span>{b.tableNumber || 'Unassigned'}</span>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                        <span className={`w-2 h-2 rounded-full ${STATUS_DOT[b.status] || 'bg-slate-400'}`} />
                        <span>{b.status}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{b.guestName}</div>
                        <div className="text-xs text-slate-500">
                          {b.occasion || b.channel || 'Dining'} {b.dietaryNotes ? `· ${b.dietaryNotes}` : ''}
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        <Users className="w-3.5 h-3.5" />
                        <span>{b.partySize}</span>
                      </div>
                    </div>

                    {canWrite && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[11px] text-slate-400">{b.reservationCode || 'RES'}</span>
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          {b.status === 'Confirmed' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(b._id, 'Seated')}
                              className="font-medium text-accent hover:underline"
                            >
                              Seat
                            </button>
                          )}
                          {b.status === 'Seated' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(b._id, 'Completed')}
                              className="font-medium text-emerald-600 hover:underline"
                            >
                              Complete
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDetailModal(b._id)}
                            className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: RESERVATIONS LIST (SERVER PAGINATION, SEARCH, FILTER, SORT) */}
      {activeTab === 'Reservations List' && (
        <DataTable
          rows={rows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search code, guest, phone, table, or occasion..."
          filterOptions={['All', 'Pending', 'Confirmed', 'Seated', 'Completed', 'Cancelled', 'No-Show']}
          activeFilter={statusFilter}
          onFilterChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          toolbarExtra={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={channelFilter}
                onChange={(e) => {
                  setChannelFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by channel"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Channels</option>
                {CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>{ch}</option>
                ))}
              </select>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by date"
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter('');
                    setPage(1);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  Clear Date
                </button>
              )}
            </div>
          }
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          columns={[
            {
              key: 'reservationCode',
              label: 'Code',
              sortable: true,
              render: (r) => <span className="font-mono text-xs font-semibold">{r.reservationCode || '—'}</span>,
            },
            {
              key: 'guestName',
              label: 'Guest',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.guestName}</div>
                  <div className="text-xs text-slate-500">{r.guestPhone || r.guestEmail || 'No contact'}</div>
                </div>
              ),
            },
            {
              key: 'reservationTime',
              label: 'Slot & Duration',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-mono text-xs tabular-nums">{r.reservationTime}</div>
                  <div className="text-[11px] text-slate-500">{r.durationMinutes ?? 90}m · {r.channel || 'Phone'}</div>
                </div>
              ),
            },
            {
              key: 'partySize',
              label: 'Party',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono tabular-nums">{r.partySize}</span>,
            },
            {
              key: 'tableNumber',
              label: 'Table',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-mono text-xs font-medium">{r.tableNumber || 'Unassigned'}</div>
                  {r.zone && <div className="text-[11px] text-slate-500">{r.zone}</div>}
                </div>
              ),
            },
            {
              key: 'depositAmount',
              label: 'Deposit',
              sortable: true,
              align: 'right',
              render: (r) => (
                <div className="font-mono text-xs tabular-nums">
                  {r.depositAmount ? `${format(r.depositAmount)} · ${r.depositStatus || 'Pending'}` : '—'}
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${STATUS_DOT[r.status] || 'bg-slate-400'}`} />
                  <span>{r.status}</span>
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => openDetailModal(r._id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Detail</span>
                  </button>
                  {canWrite && (r.status === 'Confirmed' || r.status === 'Pending') && (
                    <button
                      type="button"
                      onClick={() => updateStatus(r._id, 'Seated')}
                      className="text-xs font-medium text-amber-600 hover:underline"
                    >
                      Seat
                    </button>
                  )}
                  {canWrite && r.status === 'Seated' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(r._id, 'Completed')}
                      className="text-xs font-medium text-emerald-600 hover:underline"
                    >
                      Complete
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 3: OVERVIEW */}
      {activeTab === 'Overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Today Bookings</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums">{overview.summary.todayCount}</div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">{overview.summary.todayCovers} covers today</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Covers</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums">{overview.summary.totalCovers}</div>
              <div className="mt-1 text-xs text-slate-500">{overview.summary.totalBookings} total bookings</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Confirmed Queue</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
                {overview.summary.confirmedCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">{overview.summary.upcomingCount} upcoming</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Currently Seated</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {overview.summary.seatedCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">{overview.summary.completedCount} completed</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Deposits Collected</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {format(overview.summary.depositCollected)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Paid booking holds</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">No-Show / Cancelled</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {overview.summary.noShowCount} / {overview.summary.cancelledCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">Attrition count</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold">Booking Channels</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {overview.channelBreakdown.map((ch) => (
                  <div key={ch.channel} className="py-2.5 flex items-center justify-between">
                    <span className="font-medium">{ch.channel}</span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {ch.bookings} bookings · {ch.covers} covers
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Upcoming Arrivals Queue</h2>
                <span className="text-xs text-slate-500">Click any guest to inspect</span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {overview.upcomingArrivals.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">No upcoming arrivals queued.</div>
                ) : (
                  overview.upcomingArrivals.map((u) => (
                    <div
                      key={u._id}
                      onClick={() => openDetailModal(u._id)}
                      className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-medium">{u.guestName}</div>
                        <div className="text-xs text-slate-500">
                          {u.reservationCode || 'RES'} · {u.occasion || u.channel || 'Dinner'} {u.dietaryNotes ? `· ${u.dietaryNotes}` : ''}
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs tabular-nums">
                        <div>{u.reservationTime}</div>
                        <div className="text-slate-500">
                          {u.partySize} guests · {u.tableNumber || 'Unassigned'}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RESERVATION DETAIL MODAL */}
      <Modal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailData ? `${detailData.reservation.reservationCode || 'Reservation'} · ${detailData.reservation.guestName}` : 'Reservation Detail'}
        subtitle={detailData ? `${detailData.branch?.name || 'Branch'} · ${detailData.reservation.status}` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {detailLoading || !detailData ? (
          <div className="py-12 text-center text-xs text-slate-500">Loading booking details...</div>
        ) : (
          <div className="space-y-5">
            {/* Lifecycle Bar */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs space-y-0.5">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  Current Status: <span className="font-mono">{detailData.reservation.status}</span>
                </div>
                <div className="text-slate-500 font-mono text-[11px]">
                  {detailData.reservation.checkedInAt ? `Checked in ${new Date(detailData.reservation.checkedInAt).toLocaleString()}` : 'Not checked in yet'}
                  {detailData.reservation.completedAt ? ` · Completed ${new Date(detailData.reservation.completedAt).toLocaleString()}` : ''}
                </div>
              </div>
              {canWrite && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {detailData.reservation.status !== 'Confirmed' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(detailData.reservation._id, 'Confirmed')}
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-white dark:hover:bg-slate-900"
                    >
                      Confirm
                    </button>
                  )}
                  {detailData.reservation.status !== 'Seated' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(detailData.reservation._id, 'Seated')}
                      className="btn-accent px-2.5 py-1.5 text-xs font-medium rounded-lg"
                    >
                      Seat Guest
                    </button>
                  )}
                  {detailData.reservation.status === 'Seated' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(detailData.reservation._id, 'Completed')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded-lg"
                    >
                      Complete
                    </button>
                  )}
                  {detailData.reservation.status !== 'No-Show' && detailData.reservation.status !== 'Completed' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(detailData.reservation._id, 'No-Show')}
                      className="px-2.5 py-1.5 text-xs font-medium border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 rounded-lg"
                    >
                      No-Show
                    </button>
                  )}
                  {detailData.reservation.status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(detailData.reservation._id, 'Cancelled')}
                      className="px-2.5 py-1.5 text-xs font-medium border border-red-300 dark:border-red-800 text-red-600 rounded-lg"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleSaveDetail} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Guest Name</label>
                  <input
                    type="text"
                    required
                    disabled={!canWrite}
                    value={detailForm.guestName ?? ''}
                    onChange={(e) => setDetailForm((f) => ({ ...f, guestName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={detailForm.guestPhone ?? ''}
                    onChange={(e) => setDetailForm((f) => ({ ...f, guestPhone: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Email</label>
                  <input
                    type="email"
                    disabled={!canWrite}
                    value={detailForm.guestEmail ?? ''}
                    onChange={(e) => setDetailForm((f) => ({ ...f, guestEmail: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Date & Time</label>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={detailForm.reservationTime ?? ''}
                    onChange={(e) => setDetailForm((f) => ({ ...f, reservationTime: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Party Size</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    disabled={!canWrite}
                    value={detailForm.partySize ?? 2}
                    onChange={(e) => setDetailForm((f) => ({ ...f, partySize: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Duration (min)</label>
                  <input
                    type="number"
                    min={30}
                    max={300}
                    disabled={!canWrite}
                    value={detailForm.durationMinutes ?? 90}
                    onChange={(e) => setDetailForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Assigned Table</label>
                  <select
                    disabled={!canWrite}
                    value={detailForm.tableNumber ?? ''}
                    onChange={(e) => setDetailForm((f) => ({ ...f, tableNumber: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="">Unassigned</option>
                    {detailData.availableTables.map((t) => (
                      <option key={t._id} value={t.tableNumber}>
                        {t.tableNumber} ({t.seats}p · {t.zone} · {t.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Channel</label>
                  <select
                    disabled={!canWrite}
                    value={detailForm.channel ?? 'Phone'}
                    onChange={(e) => setDetailForm((f) => ({ ...f, channel: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>{ch}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Occasion</label>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={detailForm.occasion ?? ''}
                    onChange={(e) => setDetailForm((f) => ({ ...f, occasion: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Deposit Amount</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canWrite}
                    value={detailForm.depositAmount ?? 0}
                    onChange={(e) => setDetailForm((f) => ({ ...f, depositAmount: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Deposit Status</label>
                  <select
                    disabled={!canWrite}
                    value={detailForm.depositStatus ?? 'None'}
                    onChange={(e) => setDetailForm((f) => ({ ...f, depositStatus: e.target.value as ReservationRow['depositStatus'] }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {['None', 'Pending', 'Paid', 'Refunded'].map((ds) => (
                      <option key={ds} value={ds}>{ds}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Dietary Preferences / Allergies</label>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={detailForm.dietaryNotes ?? ''}
                    onChange={(e) => setDetailForm((f) => ({ ...f, dietaryNotes: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Assigned Server</label>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={detailForm.assignedServer ?? ''}
                    onChange={(e) => setDetailForm((f) => ({ ...f, assignedServer: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Host Notes</label>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={detailForm.notes ?? ''}
                  onChange={(e) => setDetailForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
                <div>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => deleteReservation(detailData.reservation._id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Booking</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setDetailOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
                    Close
                  </button>
                  {canWrite && (
                    <button type="submit" disabled={savingDetail} className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-60">
                      {savingDetail ? 'Saving...' : 'Save Changes'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* CREATE RESERVATION MODAL */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Reservation" maxWidthClass="max-w-xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Guest Name</label>
              <input
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input
                type="text"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input
                type="email"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input
                type="date"
                required
                value={resDate}
                onChange={(e) => setResDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Time</label>
              <input
                type="time"
                required
                value={resTime}
                onChange={(e) => setResTime(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Party Size</label>
              <input
                type="number"
                min={1}
                max={30}
                value={partySize}
                onChange={(e) => setPartySize(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Duration (min)</label>
              <input
                type="number"
                min={30}
                max={300}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Floor Table</label>
              <select
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Auto / Unassigned</option>
                {tableOptions.map((t) => (
                  <option key={t._id} value={t.tableNumber}>
                    {t.tableNumber} ({t.seats}p · {t.zone} · {t.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Channel</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>{ch}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Deposit Paid</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={depositAmount}
                onChange={(e) => setDepositAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Occasion</label>
              <input
                type="text"
                value={occasion}
                onChange={(e) => setOccasion(e.target.value)}
                placeholder="Birthday, Anniversary, Corporate..."
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Dietary Notes</label>
              <input
                type="text"
                value={dietaryNotes}
                onChange={(e) => setDietaryNotes(e.target.value)}
                placeholder="Nut allergy, vegan guest..."
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Host Stand Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Book Table
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
