import type { PaginationMeta } from '@restro/shared';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  GitBranch,
  ListOrdered,
  Monitor,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ServiceFlowBar } from '../components/operations/ServiceFlowBar';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectHasPermission } from '../store/selectors';
import { printReactDocument } from '../utils/print';

interface TicketItem {
  name: string;
  qty: number;
  notes?: string;
  modifiers?: string[];
  completed?: boolean;
}

interface TicketRow {
  _id: string;
  orderNumber: string;
  station: string;
  serviceType: string;
  tableNumber: string;
  items: TicketItem[];
  priority: 'Normal' | 'Rush';
  status: 'Queued' | 'Preparing' | 'Ready' | 'Served';
  course?: string;
  targetPrepMinutes?: number;
  prepDurationSec?: number;
  assignedChef?: string;
  routingRuleName?: string;
  createdAt: string;
}

interface KitchenStationRow {
  _id: string;
  name: string;
  code: string;
  printerName: string;
  displayColor: string;
  slaMinutes: number;
  maxConcurrentTickets: number;
  assignedStaff: string[];
  autoPrintTicket: boolean;
  isActive: boolean;
}

interface RoutingRuleRow {
  _id: string;
  name: string;
  priority: number;
  matchType: 'category' | 'channel' | 'serviceType' | 'item_sku';
  matchValue: string;
  targetStation: string;
  course: 'Starter' | 'Main' | 'Dessert' | 'Beverage';
  autoRush: boolean;
  isActive: boolean;
}

interface PerformanceData {
  summary: {
    totalTickets: number;
    activeCount: number;
    completedCount: number;
    rushCount: number;
    avgPrepMinutes: number;
    slaCompliancePct: number;
  };
  stationMetrics: Array<{
    station: string;
    totalTickets: number;
    activeTickets: number;
    completedTickets: number;
    rushTickets: number;
    slaTargetMin: number;
    avgPrepMin: number;
    slaPct: number;
  }>;
  stationMeta?: PaginationMeta;
  courseBreakdown: Array<{ course: string; count: number }>;
  recentCompleted: TicketRow[];
}

type KitchenTab = 'display' | 'performance' | 'routing' | 'tickets' | 'stations';

const STATUSES = ['All', 'Queued', 'Preparing', 'Ready', 'Served'];

export function KitchenDisplayPage() {
  const [searchParams] = useSearchParams();
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const canPos = useAppSelector((s) => selectHasPermission(s, 'pos:read'));

  const [tab, setTab] = useState<KitchenTab>('display');
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [stations, setStations] = useState<KitchenStationRow[]>([]);
  const [routingRules, setRoutingRules] = useState<RoutingRuleRow[]>([]);
  const [performance, setPerformance] = useState<PerformanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [flowRefresh, setFlowRefresh] = useState(0);

  // Display filters + search / sort / pagination
  const [station, setStation] = useState('All');
  const [status, setStatus] = useState('All');
  const [displaySearch, setDisplaySearch] = useState(() => searchParams.get('search') || '');
  const [displaySortBy, setDisplaySortBy] = useState('createdAt');
  const [displaySortOrder, setDisplaySortOrder] = useState<'asc' | 'desc'>('desc');
  const [displayPage, setDisplayPage] = useState(1);
  const [displayMeta, setDisplayMeta] = useState<PaginationMeta>({ page: 1, limit: 12, total: 0, totalPages: 1 });

  useEffect(() => {
    const q = searchParams.get('search');
    if (q !== null) {
      setDisplaySearch(q);
      setDisplayPage(1);
      setTab('display');
    }
  }, [searchParams]);

  // Performance station table pagination / search / sort
  const [perfSearch, setPerfSearch] = useState('');
  const [perfSortBy, setPerfSortBy] = useState('totalTickets');
  const [perfSortOrder, setPerfSortOrder] = useState<'asc' | 'desc'>('desc');
  const [perfPage, setPerfPage] = useState(1);

  // Routing rules table pagination / search / sort
  const [routingMeta, setRoutingMeta] = useState<PaginationMeta>({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [routingSearch, setRoutingSearch] = useState('');
  const [routingStatusFilter, setRoutingStatusFilter] = useState('All');
  const [routingSortBy, setRoutingSortBy] = useState('priority');
  const [routingSortOrder, setRoutingSortOrder] = useState<'asc' | 'desc'>('asc');
  const [routingPage, setRoutingPage] = useState(1);

  // Stations grid pagination / search / sort
  const [pagedStations, setPagedStations] = useState<KitchenStationRow[]>([]);
  const [stationMeta, setStationMeta] = useState<PaginationMeta>({ page: 1, limit: 9, total: 0, totalPages: 1 });
  const [stationSearch, setStationSearch] = useState('');
  const [stationStatusFilter, setStationStatusFilter] = useState('All');
  const [stationSortBy, setStationSortBy] = useState('name');
  const [stationSortOrder, setStationSortOrder] = useState<'asc' | 'desc'>('asc');
  const [stationPage, setStationPage] = useState(1);

  // Tickets List DataTable state
  const [listRows, setListRows] = useState<TicketRow[]>([]);
  const [listMeta, setListMeta] = useState<PaginationMeta>();
  const [listPage, setListPage] = useState(1);
  const [listSearch, setListSearch] = useState('');
  const [listStatusFilter, setListStatusFilter] = useState('All');
  const [listSortBy, setListSortBy] = useState('createdAt');
  const [listSortOrder, setListSortOrder] = useState<'asc' | 'desc'>('desc');

  // Station modal
  const [stationModalOpen, setStationModalOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<KitchenStationRow | null>(null);
  const [stName, setStName] = useState('');
  const [stCode, setStCode] = useState('');
  const [stPrinter, setStPrinter] = useState('Thermal-KDS-01');
  const [stColor, setStColor] = useState('#059669');
  const [stSla, setStSla] = useState(12);
  const [stMax, setStMax] = useState(15);
  const [stStaff, setStStaff] = useState('');
  const [stAutoPrint, setStAutoPrint] = useState(true);

  // Routing rule modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [rName, setRName] = useState('');
  const [rPriority, setRPriority] = useState(10);
  const [rMatchType, setRMatchType] = useState<RoutingRuleRow['matchType']>('category');
  const [rMatchValue, setRMatchValue] = useState('');
  const [rTargetStation, setRTargetStation] = useState('Grill');
  const [rCourse, setRCourse] = useState<RoutingRuleRow['course']>('Main');
  const [rAutoRush, setRAutoRush] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const loadStationLookups = async () => {
    const stRes = await apiClient.get('/operations/kitchen-stations', { params: { limit: 100 } });
    setStations(stRes.data.items ?? []);
  };

  const fetchRoutingRules = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/operations/kitchen-routing', {
        params: {
          page: routingPage,
          limit: 10,
          search: routingSearch || undefined,
          status: routingStatusFilter === 'All' ? undefined : routingStatusFilter === 'Paused' ? 'Inactive' : 'Active',
          sortBy: routingSortBy,
          sortOrder: routingSortOrder,
        },
      });
      setRoutingRules(res.data.items ?? []);
      if (res.data.meta) setRoutingMeta(res.data.meta);
    } finally {
      setLoading(false);
    }
  };

  const fetchStationsGrid = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/operations/kitchen-stations', {
        params: {
          page: stationPage,
          limit: 9,
          search: stationSearch || undefined,
          status: stationStatusFilter !== 'All' ? stationStatusFilter : undefined,
          sortBy: stationSortBy,
          sortOrder: stationSortOrder,
        },
      });
      setPagedStations(res.data.items ?? []);
      if (res.data.meta) setStationMeta(res.data.meta);
    } finally {
      setLoading(false);
    }
  };

  const loadStationsAndRules = async () => {
    await Promise.all([loadStationLookups(), fetchRoutingRules(), fetchStationsGrid()]);
  };

  const fetchDisplayTickets = () => {
    setLoading(true);
    apiClient
      .get('/operations/kitchen-tickets', {
        params: {
          page: displayPage,
          limit: 12,
          branchId: branchId || undefined,
          category: station !== 'All' ? station : undefined,
          status: status !== 'All' ? status : undefined,
          search: displaySearch || undefined,
          sortBy: displaySortBy,
          sortOrder: displaySortOrder,
        },
      })
      .then((res) => {
        setTickets(res.data.items ?? []);
        if (res.data.meta) setDisplayMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  const fetchTicketsList = () => {
    setLoading(true);
    apiClient
      .get('/operations/kitchen-tickets', {
        params: {
          page: listPage,
          limit: 12,
          branchId: branchId || undefined,
          search: listSearch || undefined,
          status: listStatusFilter !== 'All' ? listStatusFilter : undefined,
          sortBy: listSortBy,
          sortOrder: listSortOrder,
        },
      })
      .then((res) => {
        setListRows(res.data.items ?? []);
        setListMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  const fetchPerformance = () => {
    setLoading(true);
    apiClient
      .get('/operations/kitchen-performance', {
        params: {
          branchId: branchId || undefined,
          search: perfSearch || undefined,
          sortBy: perfSortBy,
          sortOrder: perfSortOrder,
          page: perfPage,
          limit: 8,
        },
      })
      .then((res) => setPerformance(res.data))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadStationLookups();
  }, [tenant?._id]);

  useEffect(() => {
    if (tab === 'display') fetchDisplayTickets();
    else if (tab === 'tickets') fetchTicketsList();
    else if (tab === 'performance') fetchPerformance();
    else if (tab === 'routing') fetchRoutingRules();
    else if (tab === 'stations') fetchStationsGrid();
  }, [
    tab,
    branchId,
    station,
    status,
    displaySearch,
    displaySortBy,
    displaySortOrder,
    displayPage,
    perfSearch,
    perfSortBy,
    perfSortOrder,
    perfPage,
    routingPage,
    routingSearch,
    routingStatusFilter,
    routingSortBy,
    routingSortOrder,
    stationPage,
    stationSearch,
    stationStatusFilter,
    stationSortBy,
    stationSortOrder,
    listPage,
    listSearch,
    listStatusFilter,
    listSortBy,
    listSortOrder,
    tenant?._id,
  ]);

  const advanceTicket = async (ticket: TicketRow) => {
    const order: Array<TicketRow['status']> = ['Queued', 'Preparing', 'Ready', 'Served'];
    const idx = order.indexOf(ticket.status);
    const nextStatus = order[Math.min(order.length - 1, idx + 1)];
    await apiClient.patch(`/operations/kitchen-tickets/${ticket._id}`, { status: nextStatus });
    setFlowRefresh((n) => n + 1);
    if (tab === 'display') fetchDisplayTickets();
    if (tab === 'tickets') fetchTicketsList();
  };

  const toggleItemCompleted = async (ticket: TicketRow, itemIndex: number, currentVal?: boolean) => {
    await apiClient.patch(`/operations/kitchen-tickets/${ticket._id}`, {
      itemIndex,
      itemCompleted: !currentVal,
    });
    setFlowRefresh((n) => n + 1);
    fetchDisplayTickets();
  };

  const toggleRush = async (ticket: TicketRow) => {
    await apiClient.patch(`/operations/kitchen-tickets/${ticket._id}`, {
      priority: ticket.priority === 'Rush' ? 'Normal' : 'Rush',
    });
    fetchDisplayTickets();
  };

  const printKdsTicket = (ticket: TicketRow) => {
    printReactDocument({
      title: `KOT ${ticket.orderNumber} - ${ticket.station}`,
      format: 'kot-ticket',
      element: (
        <div className="doc">
          <div className="center">
            <div className="bold upper" style={{ fontSize: 14 }}>{ticket.station} STATION</div>
            <div className="bold" style={{ fontSize: 15, marginTop: 2 }}>{ticket.orderNumber}</div>
            <div>
              {ticket.serviceType}
              {ticket.tableNumber ? ` · TABLE ${ticket.tableNumber}` : ''}
              {ticket.course ? ` · ${ticket.course}` : ''}
            </div>
            {ticket.priority === 'Rush' && <div className="rush">RUSH PRIORITY</div>}
            <div style={{ fontSize: 10, marginTop: 3 }}>
              {new Date(ticket.createdAt).toLocaleTimeString()}
            </div>
          </div>
          <div className="divider" />
          {ticket.items.map((it, idx) => (
            <div key={idx} className="item">
              <div>
                <span className="qty">{it.qty}×</span>
                <span className="bold">{it.name}</span>
              </div>
              {it.modifiers && it.modifiers.length > 0 && (
                <div className="note">+ {it.modifiers.join(', ')}</div>
              )}
              {it.notes && <div className="note">NOTE: {it.notes}</div>}
            </div>
          ))}
          <div className="divider" />
          <div className="center" style={{ fontSize: 10 }}>
            SLA Target: {ticket.targetPrepMinutes ?? 12} min
          </div>
        </div>
      ),
    });
  };

  const openStationModal = (st?: KitchenStationRow) => {
    if (st) {
      setEditingStation(st);
      setStName(st.name);
      setStCode(st.code);
      setStPrinter(st.printerName);
      setStColor(st.displayColor || '#059669');
      setStSla(st.slaMinutes);
      setStMax(st.maxConcurrentTickets);
      setStStaff((st.assignedStaff ?? []).join(', '));
      setStAutoPrint(st.autoPrintTicket);
    } else {
      setEditingStation(null);
      setStName('');
      setStCode('');
      setStPrinter('Thermal-KDS-01');
      setStColor('#059669');
      setStSla(12);
      setStMax(15);
      setStStaff('');
      setStAutoPrint(true);
    }
    setStationModalOpen(true);
  };

  const saveStation = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      name: stName,
      code: stCode,
      printerName: stPrinter,
      displayColor: stColor,
      slaMinutes: stSla,
      maxConcurrentTickets: stMax,
      assignedStaff: stStaff.split(',').map((s) => s.trim()).filter(Boolean),
      autoPrintTicket: stAutoPrint,
    };
    if (editingStation) {
      await apiClient.patch(`/operations/kitchen-stations/${editingStation._id}`, payload);
    } else {
      await apiClient.post('/operations/kitchen-stations', payload);
    }
    setStationModalOpen(false);
    loadStationsAndRules();
  };

  const saveRoutingRule = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/kitchen-routing', {
      name: rName,
      priority: rPriority,
      matchType: rMatchType,
      matchValue: rMatchValue,
      targetStation: rTargetStation,
      course: rCourse,
      autoRush: rAutoRush,
    });
    setRuleModalOpen(false);
    setRName('');
    setRMatchValue('');
    loadStationsAndRules();
  };

  const stationFilterNames = ['All', ...(stations.length > 0 ? stations.map((s) => s.name) : ['Grill', 'Hot Line', 'Barista', 'Bakery', 'Bar'])];

  const TABS: Array<{ id: KitchenTab; label: string; icon: typeof Monitor }> = [
    { id: 'display', label: 'Kitchen Display', icon: Monitor },
    { id: 'performance', label: 'Kitchen Performance', icon: Activity },
    { id: 'routing', label: 'Kitchen Routing', icon: GitBranch },
    { id: 'tickets', label: 'Kitchen Tickets List', icon: ListOrdered },
    { id: 'stations', label: 'Kitchen Stations', icon: ChefHat },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kitchen Management & KDS"
        subtitle="Live bump-bar display, prep SLA performance analytics, automated routing rules, ticket logs, and station configuration."
        actions={
          <div className="flex items-center gap-2">
            {tab === 'stations' && (
              <button type="button" onClick={() => openStationModal()} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Plus className="w-4 h-4" />
                <span>Add Station</span>
              </button>
            )}
            {tab === 'routing' && (
              <button type="button" onClick={() => setRuleModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Plus className="w-4 h-4" />
                <span>Add Routing Rule</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (tab === 'display') fetchDisplayTickets();
                else if (tab === 'tickets') fetchTicketsList();
                else if (tab === 'performance') fetchPerformance();
                else loadStationsAndRules();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <ServiceFlowBar currentStage="kitchen" refreshTrigger={flowRefresh} />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: KITCHEN DISPLAY */}
      {tab === 'display' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {stationFilterNames.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => { setDisplayPage(1); setStation(st); }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    station === st
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={displaySearch}
                  onChange={(e) => { setDisplayPage(1); setDisplaySearch(e.target.value); }}
                  placeholder="Search order, table, chef..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <select
                value={displaySortBy}
                onChange={(e) => { setDisplayPage(1); setDisplaySortBy(e.target.value); }}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="createdAt">Sort: Ticket Time</option>
                <option value="priority">Sort: Priority</option>
                <option value="status">Sort: Status</option>
                <option value="station">Sort: Station</option>
                <option value="orderNumber">Sort: Order #</option>
              </select>
              <button
                type="button"
                onClick={() => { setDisplayPage(1); setDisplaySortOrder((o) => (o === 'asc' ? 'desc' : 'asc')); }}
                className="p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {displaySortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
              </button>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => { setDisplayPage(1); setStatus(s); }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      status === s
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : tickets.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
              <ChefHat className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No matching kitchen tickets</p>
              <p className="text-xs text-slate-500 mt-1">New POS or online orders will automatically route to their prep station here.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {tickets.map((ticket) => {
                const elapsedMin = Math.max(0, Math.round((nowMs - new Date(ticket.createdAt).getTime()) / 60000));
                const slaMin = ticket.targetPrepMinutes ?? 12;
                const overSla = ticket.status !== 'Served' && ticket.status !== 'Ready' && elapsedMin > slaMin;

                return (
                  <div
                    key={ticket._id}
                    className={`bg-white dark:bg-slate-900 border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                      ticket.priority === 'Rush'
                        ? 'border-red-300 dark:border-red-800'
                        : overSla
                          ? 'border-amber-300 dark:border-amber-700'
                          : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            {canPos ? (
                              <Link
                                to={`/orders?search=${encodeURIComponent(ticket.orderNumber)}`}
                                className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-accent hover:underline"
                              >
                                {ticket.orderNumber}
                              </Link>
                            ) : (
                              <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {ticket.orderNumber}
                              </span>
                            )}
                            {ticket.course && (
                              <span className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 dark:bg-slate-800 rounded">
                                {ticket.course}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {ticket.station} · {ticket.serviceType} {ticket.tableNumber ? `· Table ${ticket.tableNumber}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-xs font-medium">
                          <button
                            type="button"
                            onClick={() => toggleRush(ticket)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] ${
                              ticket.priority === 'Rush'
                                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500'
                            }`}
                          >
                            <Flame className="w-3 h-3" />
                            <span>{ticket.priority}</span>
                          </button>
                          <span className="text-slate-700 dark:text-slate-300">{ticket.status}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1 text-[10px]">
                        {(['Queued', 'Preparing', 'Ready', 'Served'] as Array<TicketRow['status']>).map((step, sIdx) => {
                          const currentIdx = ['Queued', 'Preparing', 'Ready', 'Served'].indexOf(ticket.status);
                          const reached = sIdx <= currentIdx;
                          return (
                            <div
                              key={step}
                              className={`text-center py-1 rounded font-medium ${
                                reached
                                  ? step === 'Served'
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-accent-soft text-slate-900 dark:text-slate-100'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                              }`}
                            >
                              {step}
                            </div>
                          );
                        })}
                      </div>

                      <div className="text-[11px] text-slate-400">
                        Tap a dish below to check it off as prepared:
                      </div>

                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                        {ticket.items.map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => toggleItemCompleted(ticket, idx, item.completed)}
                            className="w-full py-2 text-left text-sm flex items-start gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded px-1"
                          >
                            {item.completed ? (
                              <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                            )}
                            <div className={item.completed ? 'line-through text-slate-400' : ''}>
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                <span className="font-mono mr-1.5">{item.qty}×</span>
                                {item.name}
                              </div>
                              {item.modifiers && item.modifiers.length > 0 && (
                                <div className="text-[11px] text-slate-500">+ {item.modifiers.join(', ')}</div>
                              )}
                              {item.notes && (
                                <div className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">Note: {item.notes}</div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                        <Clock className={`w-3.5 h-3.5 ${overSla ? 'text-amber-600' : 'text-slate-400'}`} />
                        <span className={overSla ? 'text-amber-600 font-semibold' : 'text-slate-500'}>
                          {ticket.prepDurationSec
                            ? `${Math.round(ticket.prepDurationSec / 60)}m prep`
                            : `${elapsedMin}m / ${slaMin}m SLA`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {canPos && (
                          <Link
                            to={`/bills?search=${encodeURIComponent(ticket.orderNumber)}`}
                            title="Open Order & Bill"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>Bill</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => printKdsTicket(ticket)}
                          title="Print KOT"
                          className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {ticket.status !== 'Served' ? (
                          <button
                            type="button"
                            onClick={() => advanceTicket(ticket)}
                            className="btn-accent px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap"
                          >
                            {ticket.status === 'Queued'
                              ? 'Start Prep'
                              : ticket.status === 'Preparing'
                                ? 'Mark Ready'
                                : 'Mark Served'}
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Served</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tickets.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-slate-500">
              <span className="tabular-nums">Page {displayMeta.page} of {displayMeta.totalPages} · {displayMeta.total} tickets</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={displayMeta.page <= 1} onClick={() => setDisplayPage((p) => p - 1)} className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"><ChevronLeft className="w-3.5 h-3.5" />Prev</button>
                <button type="button" disabled={displayMeta.page >= displayMeta.totalPages} onClick={() => setDisplayPage((p) => p + 1)} className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40">Next<ChevronRight className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: KITCHEN PERFORMANCE */}
      {tab === 'performance' && performance && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Total Tickets</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">{performance.summary.totalTickets}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Active In Queue</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-600">{performance.summary.activeCount}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Avg Prep Time</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">{performance.summary.avgPrepMinutes} min</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">SLA Compliance</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-600">{performance.summary.slaCompliancePct}%</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Rush Tickets</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-red-600">{performance.summary.rushCount}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <DataTable
                rows={performance.stationMetrics}
                rowKey={(m) => m.station}
                loading={loading}
                search={perfSearch}
                onSearchChange={(v) => { setPerfPage(1); setPerfSearch(v); }}
                searchPlaceholder="Search station metrics..."
                sortBy={perfSortBy}
                sortOrder={perfSortOrder}
                onSortChange={(field) => {
                  setPerfPage(1);
                  if (perfSortBy === field) setPerfSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
                  else { setPerfSortBy(field); setPerfSortOrder('desc'); }
                }}
                meta={performance.stationMeta}
                onPageChange={setPerfPage}
                toolbarExtra={<span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Station Throughput &amp; SLA</span>}
                columns={[
                  { key: 'station', label: 'Station', sortable: true, render: (m) => <span className="font-medium text-xs">{m.station}</span> },
                  { key: 'activeTickets', label: 'Active', sortable: true, align: 'right', render: (m) => <span className="font-mono text-xs">{m.activeTickets}</span> },
                  { key: 'completedTickets', label: 'Done', sortable: true, align: 'right', render: (m) => <span className="font-mono text-xs">{m.completedTickets}</span> },
                  { key: 'slaTargetMin', label: 'Target SLA', sortable: true, align: 'right', render: (m) => <span className="font-mono text-xs">{m.slaTargetMin}m</span> },
                  { key: 'avgPrepMin', label: 'Avg Prep', sortable: true, align: 'right', render: (m) => <span className="font-mono text-xs">{m.avgPrepMin}m</span> },
                  { key: 'slaPct', label: 'SLA %', sortable: true, align: 'right', render: (m) => <span className="font-mono text-xs font-semibold text-emerald-600">{m.slaPct}%</span> },
                ]}
              />
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit">
              <h3 className="text-sm font-semibold">Course Mix</h3>
              <div className="space-y-3">
                {performance.courseBreakdown.map((c) => (
                  <div key={c.course} className="flex items-center justify-between text-xs">
                    <span className="font-medium">{c.course}</span>
                    <span className="font-mono font-semibold">{c.count} tickets</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: KITCHEN ROUTING */}
      {tab === 'routing' && (
        <DataTable
          rows={routingRules}
          rowKey={(r) => r._id}
          loading={loading}
          search={routingSearch}
          onSearchChange={(v) => { setRoutingPage(1); setRoutingSearch(v); }}
          searchPlaceholder="Search rule name, condition, or station..."
          filterOptions={['All', 'Active', 'Paused']}
          activeFilter={routingStatusFilter}
          onFilterChange={(v) => { setRoutingPage(1); setRoutingStatusFilter(v); }}
          sortBy={routingSortBy}
          sortOrder={routingSortOrder}
          onSortChange={(field) => {
            setRoutingPage(1);
            if (routingSortBy === field) setRoutingSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
            else { setRoutingSortBy(field); setRoutingSortOrder('asc'); }
          }}
          meta={routingMeta}
          onPageChange={setRoutingPage}
          columns={[
            { key: 'priority', label: 'Priority', sortable: true, render: (r) => <span className="font-mono font-semibold">#{r.priority}</span> },
            { key: 'name', label: 'Rule Name', sortable: true, render: (r) => <span className="font-medium">{r.name}</span> },
            {
              key: 'matchValue',
              label: 'Condition',
              sortable: true,
              render: (r) => (
                <span className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                  {r.matchType} = &quot;{r.matchValue}&quot;
                </span>
              ),
            },
            { key: 'targetStation', label: 'Target Station', sortable: true, render: (r) => <span className="font-semibold text-accent">{r.targetStation}</span> },
            { key: 'course', label: 'Course', sortable: true, render: (r) => <span className="text-xs">{r.course}</span> },
            {
              key: 'autoRush',
              label: 'Auto-Rush',
              sortable: true,
              render: (r) => (
                <button
                  type="button"
                  onClick={async () => {
                    await apiClient.patch(`/operations/kitchen-routing/${r._id}`, { autoRush: !r.autoRush });
                    loadStationsAndRules();
                  }}
                  className={`text-xs font-medium ${r.autoRush ? 'text-red-600' : 'text-slate-400'}`}
                >
                  {r.autoRush ? 'Rush On' : 'Standard'}
                </button>
              ),
            },
            {
              key: 'actions',
              label: 'Manage',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.patch(`/operations/kitchen-routing/${r._id}`, { isActive: !r.isActive });
                      loadStationsAndRules();
                    }}
                    className={`text-xs font-medium ${r.isActive ? 'text-emerald-600' : 'text-slate-400'}`}
                  >
                    {r.isActive ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/operations/kitchen-routing/${r._id}`);
                      loadStationsAndRules();
                    }}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 4: KITCHEN TICKETS LIST */}
      {tab === 'tickets' && (
        <DataTable
          rows={listRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={listSearch}
          onSearchChange={(v) => { setListSearch(v); setListPage(1); }}
          searchPlaceholder="Search order #, table, station, or chef..."
          filterOptions={STATUSES}
          activeFilter={listStatusFilter}
          onFilterChange={(v) => { setListStatusFilter(v); setListPage(1); }}
          sortBy={listSortBy}
          sortOrder={listSortOrder}
          onSortChange={(field) => {
            if (listSortBy === field) setListSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
            else { setListSortBy(field); setListSortOrder('desc'); }
          }}
          meta={listMeta}
          onPageChange={setListPage}
          columns={[
            { key: 'orderNumber', label: 'Order #', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.orderNumber}</span> },
            { key: 'station', label: 'Station / Course', sortable: true, render: (r) => <div><div className="font-medium">{r.station}</div><div className="text-[11px] text-slate-500">{r.course || 'Main'} · {r.serviceType} {r.tableNumber}</div></div> },
            { key: 'items', label: 'Items', render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</span> },
            { key: 'assignedChef', label: 'Chef', sortable: true, render: (r) => <span className="text-xs">{r.assignedChef || 'Station Queue'}</span> },
            { key: 'prepDurationSec', label: 'Prep Time', sortable: true, align: 'right', render: (r) => <span className="font-mono text-xs">{r.prepDurationSec ? `${Math.round(r.prepDurationSec / 60)}m ${r.prepDurationSec % 60}s` : 'In Queue'}</span> },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.status === 'Served' ? 'text-emerald-600' : r.status === 'Ready' ? 'text-sky-600' : 'text-amber-600'}`}>{r.status}</span> },
            {
              key: 'actions',
              label: 'Action',
              align: 'right',
              render: (r) =>
                r.status !== 'Served' ? (
                  <button type="button" onClick={() => advanceTicket(r)} className="text-xs font-medium text-accent hover:underline">
                    Advance
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">Done</span>
                ),
            },
          ]}
        />
      )}

      {/* TAB 5: KITCHEN STATIONS */}
      {tab === 'stations' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={stationSearch}
                  onChange={(e) => { setStationPage(1); setStationSearch(e.target.value); }}
                  placeholder="Search station, code, printer..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                {['All', 'Active', 'Inactive'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => { setStationPage(1); setStationStatusFilter(st); }}
                    className={`px-2.5 py-1 rounded-md font-medium ${stationStatusFilter === st ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'}`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={stationSortBy}
                onChange={(e) => { setStationPage(1); setStationSortBy(e.target.value); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name">Sort: Name</option>
                <option value="code">Sort: Code</option>
                <option value="slaMinutes">Sort: Prep SLA</option>
                <option value="maxConcurrentTickets">Sort: Queue Capacity</option>
              </select>
              <button
                type="button"
                onClick={() => { setStationPage(1); setStationSortOrder((o) => (o === 'asc' ? 'desc' : 'asc')); }}
                className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {stationSortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pagedStations.map((st) => (
              <div key={st._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: st.displayColor }} />
                    <div>
                      <h3 className="text-base font-semibold">{st.name}</h3>
                      <div className="font-mono text-[11px] text-slate-500">{st.code}</div>
                    </div>
                  </div>
                  <span className={`text-xs font-medium ${st.isActive ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {st.isActive ? 'Online' : 'Offline'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono">
                  <div>SLA Target: {st.slaMinutes} min</div>
                  <div>Capacity: {st.maxConcurrentTickets} tix</div>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Printer className="w-3.5 h-3.5" />
                  <span>{st.printerName} {st.autoPrintTicket ? '(Auto-print)' : ''}</span>
                </div>
                <div className="text-xs text-slate-500">
                  Staff: {(st.assignedStaff ?? []).length ? st.assignedStaff.join(', ') : 'Unassigned'}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button type="button" onClick={() => openStationModal(st)} className="text-xs font-medium text-accent hover:underline">
                    Edit Station
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/operations/kitchen-stations/${st._id}`);
                      loadStationsAndRules();
                    }}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">Page {stationMeta.page} of {stationMeta.totalPages} · {stationMeta.total} stations</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={stationMeta.page <= 1} onClick={() => setStationPage((p) => p - 1)} className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"><ChevronLeft className="w-3.5 h-3.5" />Prev</button>
              <button type="button" disabled={stationMeta.page >= stationMeta.totalPages} onClick={() => setStationPage((p) => p + 1)} className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40">Next<ChevronRight className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        </div>
      )}

      {/* STATION MODAL */}
      <Modal isOpen={stationModalOpen} onClose={() => setStationModalOpen(false)} title={editingStation ? `Edit ${editingStation.name}` : 'Add Kitchen Station'}>
        <form onSubmit={saveStation} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Station Name</label><input type="text" required value={stName} onChange={(e) => setStName(e.target.value)} placeholder="Woodfire Grill" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Code</label><input type="text" value={stCode} onChange={(e) => setStCode(e.target.value)} placeholder="KDS-GRL" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="block text-xs font-medium mb-1">Prep SLA (min)</label><input type="number" min={1} value={stSla} onChange={(e) => setStSla(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Max Queue</label><input type="number" min={1} value={stMax} onChange={(e) => setStMax(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Accent Color</label><input type="color" value={stColor} onChange={(e) => setStColor(e.target.value)} className="w-full h-8 px-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">KDS Printer Name</label><input type="text" value={stPrinter} onChange={(e) => setStPrinter(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Assigned Chefs (comma-sep)</label><input type="text" value={stStaff} onChange={(e) => setStStaff(e.target.value)} placeholder="Chef Matteo, Sous Hana" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={stAutoPrint} onChange={(e) => setStAutoPrint(e.target.checked)} className="rounded" />
            <span>Auto-print prep chit when ticket is fired</span>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStationModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Station</button>
          </div>
        </form>
      </Modal>

      {/* ROUTING RULE MODAL */}
      <Modal isOpen={ruleModalOpen} onClose={() => setRuleModalOpen(false)} title="Create Kitchen Routing Rule">
        <form onSubmit={saveRoutingRule} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2"><label className="block text-xs font-medium mb-1">Rule Name</label><input type="text" required value={rName} onChange={(e) => setRName(e.target.value)} placeholder="Priority Delivery Rush" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Priority</label><input type="number" min={1} value={rPriority} onChange={(e) => setRPriority(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Match Criteria</label>
              <select value={rMatchType} onChange={(e) => setRMatchType(e.target.value as RoutingRuleRow['matchType'])} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="category">Menu Category</option>
                <option value="channel">Order Channel</option>
                <option value="serviceType">Service Type</option>
                <option value="item_sku">Item SKU</option>
              </select>
            </div>
            <div><label className="block text-xs font-medium mb-1">Match Value</label><input type="text" required value={rMatchValue} onChange={(e) => setRMatchValue(e.target.value)} placeholder="Bistro Grill or Delivery" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Target Station</label>
              <select value={rTargetStation} onChange={(e) => setRTargetStation(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {stations.map((s) => <option key={s._id} value={s.name}>{s.name}</option>)}
                <option value="Grill">Grill</option>
                <option value="Hot Line">Hot Line</option>
                <option value="Barista">Barista</option>
                <option value="Bakery">Bakery</option>
                <option value="Bar">Bar</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Course</label>
              <select value={rCourse} onChange={(e) => setRCourse(e.target.value as RoutingRuleRow['course'])} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Starter">Starter</option>
                <option value="Main">Main</option>
                <option value="Dessert">Dessert</option>
                <option value="Beverage">Beverage</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={rAutoRush} onChange={(e) => setRAutoRush(e.target.checked)} className="rounded" />
            <span>Automatically escalate matching tickets to Rush priority</span>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRuleModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Rule</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
