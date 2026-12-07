import type { PaginationMeta } from '@restro/shared';
import {
  Check,
  ChefHat,
  ClipboardList,
  Edit3,
  Grid,
  LayoutGrid,
  Link2,
  Move,
  Plus,
  Receipt,
  RotateCw,
  Save,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlink,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { ServiceFlowBar } from '../components/operations/ServiceFlowBar';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { isFeatureHidden } from '../config/hiddenFeatures';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { enqueueOfflineMutationAction } from '../store/actions';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectBranches,
  selectHasPermission,
  selectIsOnline,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';

type TableTab = 'Overview' | 'Floor Plan' | 'Tables List' | 'Table Settings';
type TableStatus = 'Available' | 'Occupied' | 'Reserved' | 'Cleaning';
type TableShape = 'round' | 'square' | 'rect';

interface TableRow {
  _id: string;
  branchId?: string;
  tableNumber: string;
  floorName?: string;
  zone: string;
  seats: number;
  minCapacity?: number;
  maxCapacity?: number;
  shape: TableShape;
  posX?: number;
  posY?: number;
  width?: number;
  height?: number;
  rotation?: number;
  isVip?: boolean;
  isAccessible?: boolean;
  isCombinable?: boolean;
  combinedWith?: string;
  minSpend?: number;
  serverName?: string;
  notes?: string;
  occupiedSince?: string;
  status: TableStatus;
  currentOrderNumber?: string;
  currentBillTotal?: number;
}

interface TablesOverviewData {
  summary: {
    totalTables: number;
    totalSeats: number;
    availableCount: number;
    occupiedCount: number;
    reservedCount: number;
    cleaningCount: number;
    occupiedSeats: number;
    occupancyPct: number;
    activeBillTotal: number;
  };
  zoneStats: Array<{
    zone: string;
    floorName: string;
    total: number;
    seats: number;
    available: number;
    occupied: number;
    reserved: number;
    cleaning: number;
    revenue: number;
  }>;
  floorStats: Array<{
    floorName: string;
    total: number;
    seats: number;
    occupied: number;
    available: number;
  }>;
}

interface TableSettingsData {
  defaultTurnMinutes: number;
  reservationGraceMinutes: number;
  autoCleaningMinutes: number;
  gridSnapPx: number;
  enableOnlineFloorBooking: boolean;
  allowTableMerge: boolean;
  autoReserveFromBooking: boolean;
  defaultMaxPartySize: number;
  floors: string[];
  zones: string[];
}

const STATUS_SURFACE: Record<TableStatus, string> = {
  Available: 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/35 text-slate-900 dark:text-slate-100',
  Occupied: 'border-amber-300 dark:border-amber-700 bg-amber-50/80 dark:bg-amber-950/35 text-slate-900 dark:text-slate-100',
  Reserved: 'border-sky-300 dark:border-sky-700 bg-sky-50/75 dark:bg-sky-950/35 text-slate-900 dark:text-slate-100',
  Cleaning: 'border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200',
};

const STATUS_DOT: Record<TableStatus, string> = {
  Available: 'bg-emerald-500',
  Occupied: 'bg-amber-500',
  Reserved: 'bg-sky-500',
  Cleaning: 'bg-slate-400',
};

export function FloorTablesPage() {
  const dispatch = useAppDispatch();
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const isOnline = useAppSelector(selectIsOnline);
  const canWrite = useAppSelector((s) => selectHasPermission(s, 'tables:write'));
  const canPos = useAppSelector((s) => selectHasPermission(s, 'pos:read'));
  const canKitchen = useAppSelector((s) => selectHasPermission(s, 'kitchen:read'));
  const { format } = useCurrency();

  const [activeTab, setActiveTab] = useState<TableTab>('Floor Plan');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flowRefresh, setFlowRefresh] = useState(0);

  // Overview state
  const [overview, setOverview] = useState<TablesOverviewData | null>(null);

  // Floor Plan state
  const [floorTables, setFloorTables] = useState<TableRow[]>([]);
  const [floorLoading, setFloorLoading] = useState(true);
  const [floorFilter, setFloorFilter] = useState('All');
  const [zoneFilter, setZoneFilter] = useState('All');
  const [floorStatusFilter, setFloorStatusFilter] = useState('All');
  const [floorSearch, setFloorSearch] = useState('');
  const [editLayout, setEditLayout] = useState(false);
  const [layoutDirty, setLayoutDirty] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const [selectedLayoutId, setSelectedLayoutId] = useState<string | null>(null);

  // Drag state
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    id: string;
    startPointerX: number;
    startPointerY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  // Tables List state (server-paginated DataTable)
  const [listRows, setListRows] = useState<TableRow[]>([]);
  const [listMeta, setListMeta] = useState<PaginationMeta>();
  const [listLoading, setListLoading] = useState(false);
  const [listPage, setListPage] = useState(1);
  const [listSearch, setListSearch] = useState('');
  const [listStatus, setListStatus] = useState('All');
  const [listZone, setListZone] = useState('All');
  const [listSortBy, setListSortBy] = useState('tableNumber');
  const [listSortOrder, setListSortOrder] = useState<'asc' | 'desc'>('asc');

  // Settings state
  const [settings, setSettings] = useState<TableSettingsData>({
    defaultTurnMinutes: 90,
    reservationGraceMinutes: 15,
    autoCleaningMinutes: 10,
    gridSnapPx: 16,
    enableOnlineFloorBooking: true,
    allowTableMerge: true,
    autoReserveFromBooking: true,
    defaultMaxPartySize: 20,
    floors: ['Ground Floor', 'Garden & Terrace', 'Rooftop & Lounge'],
    zones: ['Main Dining', 'Bar Counter', 'Garden Patio', 'Private Lounge'],
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [newFloorInput, setNewFloorInput] = useState('');
  const [newZoneInput, setNewZoneInput] = useState('');

  // Create Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [cTableNumber, setCTableNumber] = useState('');
  const [cFloorName, setCFloorName] = useState('Ground Floor');
  const [cZone, setCZone] = useState('Main Dining');
  const [cSeats, setCSeats] = useState(4);
  const [cMinCap, setCMinCap] = useState(1);
  const [cMaxCap, setCMaxCap] = useState(6);
  const [cShape, setCShape] = useState<TableShape>('square');
  const [cMinSpend, setCMinSpend] = useState(0);
  const [cIsVip, setCIsVip] = useState(false);
  const [cIsAccessible, setCIsAccessible] = useState(true);
  const [cIsCombinable, setCIsCombinable] = useState(true);
  const [cServerName, setCServerName] = useState('');
  const [cNotes, setCNotes] = useState('');

  // Inspector / Detail Modal state
  const [inspectTable, setInspectTable] = useState<TableRow | null>(null);
  const [editForm, setEditForm] = useState<Partial<TableRow>>({});
  const [savingEdit, setSavingEdit] = useState(false);

  // Join Tables mode
  const [joinMode, setJoinMode] = useState(false);
  const [joinSelection, setJoinSelection] = useState<string[]>([]);
  const [joiningTables, setJoiningTables] = useState(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiClient.get('/operations/tables/overview', {
        params: { branchId: activeBranchId || undefined },
      });
      setOverview(res.data);
    } catch {
      // handled gracefully
    }
  }, [activeBranchId]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await apiClient.get('/operations/tables/settings');
      if (res.data) setSettings(res.data);
    } catch {
      // keep defaults
    }
  }, []);

  const loadFloorPlan = useCallback(async () => {
    setFloorLoading(true);
    try {
      const res = await apiClient.get('/operations/tables', {
        params: {
          page: 1,
          limit: 100,
          branchId: activeBranchId || undefined,
          floorName: floorFilter !== 'All' ? floorFilter : undefined,
          zone: zoneFilter !== 'All' ? zoneFilter : undefined,
          status: floorStatusFilter !== 'All' ? floorStatusFilter : undefined,
          search: floorSearch || undefined,
          sortBy: 'tableNumber',
          sortOrder: 'asc',
        },
      });
      setFloorTables(res.data.items ?? []);
      setLayoutDirty(false);
    } finally {
      setFloorLoading(false);
    }
  }, [activeBranchId, floorFilter, zoneFilter, floorStatusFilter, floorSearch]);

  const loadTablesList = useCallback(async () => {
    setListLoading(true);
    try {
      const res = await apiClient.get('/operations/tables', {
        params: {
          page: listPage,
          limit: 12,
          branchId: activeBranchId || undefined,
          status: listStatus !== 'All' ? listStatus : undefined,
          zone: listZone !== 'All' ? listZone : undefined,
          search: listSearch || undefined,
          sortBy: listSortBy,
          sortOrder: listSortOrder,
        },
      });
      setListRows(res.data.items ?? []);
      setListMeta(res.data.meta);
    } finally {
      setListLoading(false);
    }
  }, [activeBranchId, listPage, listStatus, listZone, listSearch, listSortBy, listSortOrder]);

  useEffect(() => {
    loadOverview();
    loadSettings();
  }, [loadOverview, loadSettings, tenant?._id]);

  useEffect(() => {
    loadFloorPlan();
  }, [loadFloorPlan, tenant?._id]);

  useEffect(() => {
    if (activeTab === 'Tables List') {
      loadTablesList();
    }
  }, [activeTab, loadTablesList, tenant?._id]);

  const refreshAll = () => {
    setFlowRefresh((n) => n + 1);
    loadOverview();
    loadFloorPlan();
    if (activeTab === 'Tables List') loadTablesList();
  };

  const handleSortList = (field: string) => {
    if (listSortBy === field) setListSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setListSortBy(field);
      setListSortOrder('asc');
    }
  };

  const openInspector = (t: TableRow) => {
    setInspectTable(t);
    setEditForm({
      tableNumber: t.tableNumber,
      floorName: t.floorName || 'Ground Floor',
      zone: t.zone,
      seats: t.seats,
      minCapacity: t.minCapacity ?? 1,
      maxCapacity: t.maxCapacity ?? t.seats + 2,
      shape: t.shape,
      width: t.width ?? (t.shape === 'rect' ? 156 : 108),
      height: t.height ?? (t.shape === 'rect' ? 96 : 108),
      rotation: t.rotation ?? 0,
      isVip: Boolean(t.isVip),
      isAccessible: t.isAccessible !== false,
      isCombinable: t.isCombinable !== false,
      combinedWith: t.combinedWith ?? '',
      minSpend: t.minSpend ?? 0,
      serverName: t.serverName ?? '',
      notes: t.notes ?? '',
      status: t.status,
    });
  };

  const changeTableStatus = async (table: TableRow, nextStatus: TableStatus) => {
    setFloorTables((prev) => prev.map((t) => (t._id === table._id ? { ...t, status: nextStatus } : t)));
    if (inspectTable?._id === table._id) {
      setInspectTable((prev) => (prev ? { ...prev, status: nextStatus } : null));
      setEditForm((prev) => ({ ...prev, status: nextStatus }));
    }
    if (!isOnline) {
      dispatch(
        enqueueOfflineMutationAction({
          id: `tbl-${Date.now()}`,
          entity: 'table_status',
          action: 'UPDATE',
          payload: { tableId: table._id, status: nextStatus },
          createdAt: new Date().toISOString(),
        }),
      );
      showNotice('ok', `Queued status change for ${table.tableNumber} while offline.`);
      return;
    }
    try {
      await apiClient.patch(`/operations/tables/${table._id}`, { status: nextStatus });
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to update table status.';
      showNotice('err', msg);
    }
  };

  const handleSaveInspector = async (e: FormEvent) => {
    e.preventDefault();
    if (!inspectTable) return;
    setSavingEdit(true);
    try {
      await apiClient.patch(`/operations/tables/${inspectTable._id}`, editForm);
      setInspectTable(null);
      showNotice('ok', `Updated table ${editForm.tableNumber || inspectTable.tableNumber}.`);
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Could not save table details.';
      showNotice('err', msg);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteTable = async (table: TableRow) => {
    try {
      await apiClient.delete(`/operations/tables/${table._id}`);
      if (inspectTable?._id === table._id) setInspectTable(null);
      showNotice('ok', `Removed table ${table.tableNumber}.`);
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Cannot delete this table.';
      showNotice('err', msg);
    }
  };

  const toggleJoinPick = (table: TableRow) => {
    if (table.isCombinable === false) {
      showNotice('err', `Table ${table.tableNumber} is marked non-combinable.`);
      return;
    }
    setJoinSelection((prev) =>
      prev.includes(table._id) ? prev.filter((id) => id !== table._id) : [...prev, table._id],
    );
  };

  const handleJoinSelected = async () => {
    if (joinSelection.length < 2) {
      showNotice('err', 'Select at least 2 tables to join.');
      return;
    }
    setJoiningTables(true);
    try {
      const res = await apiClient.post('/operations/tables/join', {
        tableIds: joinSelection,
        branchId: effectiveBranchId,
      });
      setJoinSelection([]);
      setJoinMode(false);
      showNotice('ok', `Joined tables: ${(res.data?.joinedTableNumbers ?? []).join(' + ')}.`);
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to join tables.';
      showNotice('err', msg);
    } finally {
      setJoiningTables(false);
    }
  };

  const handleUnjoinGroup = async (table: TableRow) => {
    setJoiningTables(true);
    try {
      await apiClient.post('/operations/tables/unjoin', {
        tableId: table._id,
        branchId: effectiveBranchId,
      });
      if (inspectTable?._id === table._id) {
        setInspectTable((prev) => (prev ? { ...prev, combinedWith: '' } : null));
        setEditForm((prev) => ({ ...prev, combinedWith: '' }));
      }
      showNotice('ok', `Separated joined table group for ${table.tableNumber}.`);
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to separate tables.';
      showNotice('err', msg);
    } finally {
      setJoiningTables(false);
    }
  };

  const handleCreateTable = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveBranchId) return;
    try {
      await apiClient.post('/operations/tables', {
        branchId: effectiveBranchId,
        tableNumber: cTableNumber,
        floorName: cFloorName,
        zone: cZone,
        seats: cSeats,
        minCapacity: cMinCap,
        maxCapacity: cMaxCap,
        shape: cShape,
        minSpend: cMinSpend,
        isVip: cIsVip,
        isAccessible: cIsAccessible,
        isCombinable: cIsCombinable,
        serverName: cServerName,
        notes: cNotes,
      });
      setCreateOpen(false);
      setCTableNumber('');
      setCNotes('');
      setCServerName('');
      showNotice('ok', `Added table ${cTableNumber} to ${cFloorName}.`);
      refreshAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to create table.';
      showNotice('err', msg);
    }
  };

  // Interactive Canvas Drag Handlers
  const snapValue = (v: number) => {
    const snap = Math.max(4, settings.gridSnapPx || 16);
    return Math.max(16, Math.round(v / snap) * snap);
  };

  const handlePointerDownTable = (e: ReactPointerEvent<HTMLDivElement>, table: TableRow) => {
    if (!editLayout || !canWrite) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedLayoutId(table._id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      id: table._id,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      origX: table.posX ?? 40,
      origY: table.posY ?? 40,
      moved: false,
    };
  };

  const handlePointerMoveTable = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !editLayout) return;
    const dx = e.clientX - drag.startPointerX;
    const dy = e.clientY - drag.startPointerY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;

    const canvasW = canvasRef.current?.clientWidth ?? 960;
    const nextX = Math.min(Math.max(12, snapValue(drag.origX + dx)), Math.max(600, canvasW - 140));
    const nextY = Math.min(Math.max(12, snapValue(drag.origY + dy)), 860);

    setFloorTables((prev) =>
      prev.map((t) => (t._id === drag.id ? { ...t, posX: nextX, posY: nextY } : t)),
    );
    setLayoutDirty(true);
  };

  const handlePointerUpTable = (table: TableRow) => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    if (joinMode) {
      toggleJoinPick(table);
      return;
    }
    if (!editLayout && !drag?.moved) {
      openInspector(table);
    }
  };

  const autoArrangeFloor = () => {
    const arranged = floorTables.map((t, idx) => ({
      ...t,
      posX: 32 + (idx % 5) * 168,
      posY: 32 + Math.floor(idx / 5) * 144,
    }));
    setFloorTables(arranged);
    setLayoutDirty(true);
  };

  const rotateSelectedTable = (delta: number) => {
    if (!selectedLayoutId) return;
    setFloorTables((prev) =>
      prev.map((t) =>
        t._id === selectedLayoutId
          ? { ...t, rotation: (((t.rotation ?? 0) + delta) % 360 + 360) % 360 }
          : t,
      ),
    );
    setLayoutDirty(true);
  };

  const handleSaveLayout = async () => {
    if (floorTables.length === 0) return;
    setSavingLayout(true);
    try {
      await apiClient.patch('/operations/tables/layout/bulk', {
        positions: floorTables.map((t) => ({
          id: t._id,
          posX: t.posX ?? 40,
          posY: t.posY ?? 40,
          width: t.width ?? (t.shape === 'rect' ? 156 : 108),
          height: t.height ?? (t.shape === 'rect' ? 96 : 108),
          rotation: t.rotation ?? 0,
        })),
      });
      setLayoutDirty(false);
      setEditLayout(false);
      showNotice('ok', 'Floor plan layout positions saved.');
      loadFloorPlan();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to save layout.';
      showNotice('err', msg);
    } finally {
      setSavingLayout(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiClient.patch('/operations/tables/settings', settings);
      setSettings(res.data);
      showNotice('ok', 'Table & floor settings saved.');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to update settings.';
      showNotice('err', msg);
    } finally {
      setSavingSettings(false);
    }
  };

  const addFloorChip = () => {
    const val = newFloorInput.trim();
    if (!val || settings.floors.includes(val)) return;
    setSettings((s) => ({ ...s, floors: [...s.floors, val] }));
    setNewFloorInput('');
  };

  const addZoneChip = () => {
    const val = newZoneInput.trim();
    if (!val || settings.zones.includes(val)) return;
    setSettings((s) => ({ ...s, zones: [...s.zones, val] }));
    setNewZoneInput('');
  };

  const availableFloors = useMemo(() => {
    const set = new Set<string>(settings.floors);
    floorTables.forEach((t) => {
      if (t.floorName) set.add(t.floorName);
    });
    return ['All', ...Array.from(set)];
  }, [settings.floors, floorTables]);

  const availableZones = useMemo(() => {
    const set = new Set<string>(settings.zones);
    floorTables.forEach((t) => {
      if (t.zone) set.add(t.zone);
    });
    return ['All', ...Array.from(set)];
  }, [settings.zones, floorTables]);

  const canvasHeight = useMemo(() => {
    const maxY = floorTables.reduce((m, t) => Math.max(m, (t.posY ?? 40) + (t.height ?? 112)), 480);
    return Math.max(540, maxY + 60);
  }, [floorTables]);

  const selectedLayoutTable = floorTables.find((t) => t._id === selectedLayoutId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tables & Floor Plan Management"
        subtitle="Visual 2D dining layout, live table occupancy, seat capacity overview, and floor rules."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(activeTab === 'Floor Plan' || activeTab === 'Tables List') && canWrite && settings.allowTableMerge && (
              <button
                type="button"
                onClick={() => {
                  setJoinMode((v) => !v);
                  setJoinSelection([]);
                  setEditLayout(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  joinMode
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{joinMode ? 'Cancel Join Mode' : 'Join Tables'}</span>
              </button>
            )}
            {activeTab === 'Floor Plan' && canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditLayout((v) => !v);
                    setJoinMode(false);
                    setSelectedLayoutId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    editLayout
                      ? 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>{editLayout ? 'Exit Layout Editor' : 'Edit Floor Layout'}</span>
                </button>
                {editLayout && layoutDirty && (
                  <button
                    type="button"
                    disabled={savingLayout}
                    onClick={handleSaveLayout}
                    className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingLayout ? 'Saving...' : 'Save Layout'}</span>
                  </button>
                )}
              </>
            )}
            {canWrite && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Table</span>
              </button>
            )}
          </div>
        }
      />

      <ServiceFlowBar currentStage="tables" refreshTrigger={flowRefresh} />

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

      {joinMode && (
        <div className="px-4 py-2.5 text-xs bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-800 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Select 2 or more combinable tables to merge seating and bills (
              <strong>{joinSelection.length}</strong> selected).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={joiningTables || joinSelection.length < 2}
              onClick={handleJoinSelected}
              className="btn-accent px-3.5 py-1.5 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {joiningTables ? 'Joining...' : `Join Selected (${joinSelection.length})`}
            </button>
          </div>
        </div>
      )}

      {/* Segmented Workspace Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
          {(['Floor Plan', 'Overview', 'Tables List', 'Table Settings'] as TableTab[]).map((tab) => (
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
              {tab === 'Floor Plan' && <LayoutGrid className="w-3.5 h-3.5" />}
              {tab === 'Overview' && <Sparkles className="w-3.5 h-3.5" />}
              {tab === 'Tables List' && <Grid className="w-3.5 h-3.5" />}
              {tab === 'Table Settings' && <Settings className="w-3.5 h-3.5" />}
              <span>{tab}</span>
            </button>
          ))}
        </div>

        {overview && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>
              Available <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{overview.summary.availableCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Occupied <strong className="text-amber-600 dark:text-amber-400 font-mono">{overview.summary.occupiedCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Reserved <strong className="text-sky-600 dark:text-sky-400 font-mono">{overview.summary.reservedCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Cleaning <strong className="text-slate-700 dark:text-slate-300 font-mono">{overview.summary.cleaningCount}</strong>
            </span>
          </div>
        )}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'Overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Tables</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {overview.summary.totalTables}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">{overview.summary.totalSeats} total seats</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Occupancy Rate</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {overview.summary.occupancyPct}%
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {overview.summary.occupiedSeats} / {overview.summary.totalSeats} seats seated
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Available Now</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {overview.summary.availableCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">Ready for walk-ins</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Reserved / Cleaning</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
                {overview.summary.reservedCount} / {overview.summary.cleaningCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">Grace hold {settings.reservationGraceMinutes}m</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Active Table Bills</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {format(overview.summary.activeBillTotal)}
              </div>
              <div className="mt-1 text-xs text-slate-500">Open dining checks</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Zone Capacity & Live Revenue</h2>
                <span className="text-xs text-slate-500">{overview.zoneStats.length} active zones</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Zone</th>
                      <th className="py-2.5 px-4 font-medium">Floor</th>
                      <th className="py-2.5 px-4 font-medium text-right">Tables</th>
                      <th className="py-2.5 px-4 font-medium text-right">Seats</th>
                      <th className="py-2.5 px-4 font-medium text-right">Occupied</th>
                      <th className="py-2.5 px-4 font-medium text-right">Active Bills</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {overview.zoneStats.map((z) => (
                      <tr key={z.zone} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{z.zone}</td>
                        <td className="py-3 px-4 text-xs text-slate-500">{z.floorName}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{z.total}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{z.seats}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                          {z.occupied} · {z.available} free
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">{format(z.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Floor Utilization</h2>
                <span className="text-xs text-slate-500">Turn target {settings.defaultTurnMinutes}m</span>
              </div>
              <div className="space-y-4">
                {overview.floorStats.map((fl) => {
                  const pct = fl.total > 0 ? Math.round((fl.occupied / fl.total) * 100) : 0;
                  return (
                    <div key={fl.floorName} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{fl.floorName}</span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {fl.occupied}/{fl.total} tables · {fl.seats} seats
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-amber-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INTERACTIVE FLOOR PLAN */}
      {activeTab === 'Floor Plan' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={floorFilter}
                onChange={(e) => setFloorFilter(e.target.value)}
                aria-label="Filter by floor"
                className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {availableFloors.map((f) => (
                  <option key={f} value={f}>{f === 'All' ? 'All Floors' : f}</option>
                ))}
              </select>

              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                aria-label="Filter by zone"
                className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {availableZones.map((z) => (
                  <option key={z} value={z}>{z === 'All' ? 'All Zones' : z}</option>
                ))}
              </select>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Available', 'Occupied', 'Reserved', 'Cleaning'].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFloorStatusFilter(s)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      floorStatusFilter === s
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={floorSearch}
                onChange={(e) => setFloorSearch(e.target.value)}
                placeholder="Find table # or server..."
                className="w-48 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>

            {editLayout && canWrite && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={autoArrangeFloor}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Auto-Arrange Grid</span>
                </button>
                {selectedLayoutTable && (
                  <>
                    <button
                      type="button"
                      onClick={() => rotateSelectedTable(15)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Rotate {selectedLayoutTable.tableNumber} (+15°)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openInspector(selectedLayoutTable)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Properties</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {editLayout && (
            <div className="px-4 py-2 text-xs bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-amber-800 dark:text-amber-300 flex items-center justify-between gap-4">
              <span>
                Drag any table on the floor canvas to reposition it (snaps to {settings.gridSnapPx}px grid). Click Save Layout when finished.
              </span>
              {layoutDirty && <span className="font-mono font-semibold whitespace-nowrap">Unsaved changes</span>}
            </div>
          )}

          {/* 2D Spatial Canvas */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            {floorLoading ? (
              <div className="h-[540px] flex items-center justify-center text-xs text-slate-500">Loading floor plan...</div>
            ) : floorTables.length === 0 ? (
              <div className="h-[420px] flex flex-col items-center justify-center text-center p-8">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No tables on this floor view</p>
                <p className="mt-1 text-xs text-slate-500">Adjust filters or add a new table to place on the floor.</p>
              </div>
            ) : (
              <div
                ref={canvasRef}
                className="relative min-w-[860px] w-full select-none"
                style={{
                  height: `${canvasHeight}px`,
                  backgroundImage:
                    'radial-gradient(circle, rgba(148, 163, 184, 0.25) 1px, transparent 1px)',
                  backgroundSize: `${Math.max(16, settings.gridSnapPx || 16)}px ${Math.max(16, settings.gridSnapPx || 16)}px`,
                }}
              >
                {floorTables.map((table) => {
                  const width = table.width ?? (table.shape === 'rect' ? 156 : 108);
                  const height = table.height ?? (table.shape === 'rect' ? 96 : 108);
                  const shapeClass = table.shape === 'round' ? 'rounded-full' : 'rounded-xl';
                  const isSelected = editLayout && selectedLayoutId === table._id;
                  const isJoinPicked = joinMode && joinSelection.includes(table._id);

                  return (
                    <div
                      key={table._id}
                      role="button"
                      tabIndex={0}
                      onPointerDown={(e) => handlePointerDownTable(e, table)}
                      onPointerMove={handlePointerMoveTable}
                      onPointerUp={() => handlePointerUpTable(table)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (joinMode) toggleJoinPick(table);
                          else openInspector(table);
                        }
                      }}
                      style={{
                        left: `${table.posX ?? 40}px`,
                        top: `${table.posY ?? 40}px`,
                        width: `${width}px`,
                        height: `${height}px`,
                        transform: `rotate(${table.rotation ?? 0}deg)`,
                      }}
                      className={`absolute border p-2.5 flex flex-col justify-between transition-shadow ${shapeClass} ${
                        STATUS_SURFACE[table.status]
                      } ${
                        editLayout
                          ? 'cursor-grab active:cursor-grabbing hover:shadow-md'
                          : 'cursor-pointer hover:shadow-md'
                      } ${isSelected ? 'ring-2 ring-slate-900 dark:ring-slate-100' : ''} ${
                        isJoinPicked ? 'ring-2 ring-emerald-600 shadow-md' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="inline-flex items-center gap-1.5 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[table.status]}`} />
                          <span className="font-mono text-xs font-bold truncate">{table.tableNumber}</span>
                        </div>
                        <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                          <Users className="w-3 h-3" />
                          <span>{table.seats}</span>
                        </span>
                      </div>

                      <div className="text-center leading-tight px-1">
                        <div className="text-[11px] font-medium truncate">
                          {table.status}
                          {table.isVip ? ' · VIP' : ''}
                        </div>
                        {table.currentBillTotal ? (
                          <div className="text-[11px] font-mono font-semibold tabular-nums truncate">
                            {format(table.currentBillTotal)}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {table.serverName || table.zone}
                          </div>
                        )}
                      </div>

                      <div className="text-[10px] text-slate-500 dark:text-slate-400 text-center truncate font-mono">
                        {table.currentOrderNumber || (table.combinedWith ? `Joined ${table.combinedWith}` : table.floorName || 'Floor')}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TABLES LIST (SERVER-PAGINATED, SEARCHABLE, SORTABLE) */}
      {activeTab === 'Tables List' && (
        <DataTable
          rows={listRows}
          rowKey={(r) => r._id}
          loading={listLoading}
          search={listSearch}
          onSearchChange={(v) => {
            setListSearch(v);
            setListPage(1);
          }}
          searchPlaceholder="Search table #, zone, floor, or server..."
          filterOptions={['All', 'Available', 'Occupied', 'Reserved', 'Cleaning']}
          activeFilter={listStatus}
          onFilterChange={(v) => {
            setListStatus(v);
            setListPage(1);
          }}
          toolbarExtra={
            <select
              value={listZone}
              onChange={(e) => {
                setListZone(e.target.value);
                setListPage(1);
              }}
              aria-label="Filter list by zone"
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {availableZones.map((z) => (
                <option key={z} value={z}>{z === 'All' ? 'All Zones' : z}</option>
              ))}
            </select>
          }
          sortBy={listSortBy}
          sortOrder={listSortOrder}
          onSortChange={handleSortList}
          meta={listMeta}
          onPageChange={setListPage}
          columns={[
            {
              key: 'tableNumber',
              label: 'Table #',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {r.tableNumber}
                    {r.isVip && <span className="ml-1.5 text-[11px] font-sans font-medium text-amber-600 dark:text-amber-400">· VIP</span>}
                  </div>
                  <div className="text-xs text-slate-500 capitalize">{r.shape} · {r.isAccessible !== false ? 'Accessible' : 'Standard'}</div>
                </div>
              ),
            },
            {
              key: 'floorName',
              label: 'Floor & Zone',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">{r.floorName || 'Ground Floor'}</div>
                  <div className="text-xs text-slate-500">{r.zone}</div>
                </div>
              ),
            },
            {
              key: 'seats',
              label: 'Capacity',
              sortable: true,
              align: 'right',
              render: (r) => (
                <span className="font-mono tabular-nums">
                  {r.seats} seats ({r.minCapacity ?? 1}–{r.maxCapacity ?? r.seats + 2})
                </span>
              ),
            },
            {
              key: 'minSpend',
              label: 'Min Spend',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono tabular-nums">{r.minSpend ? format(r.minSpend) : '—'}</span>,
            },
            {
              key: 'currentBillTotal',
              label: 'Active Check',
              sortable: true,
              align: 'right',
              render: (r) => (
                <div className="font-mono tabular-nums">
                  <div>{r.currentBillTotal ? format(r.currentBillTotal) : '—'}</div>
                  {r.currentOrderNumber && <div className="text-[11px] text-slate-500">{r.currentOrderNumber}</div>}
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <span className={`w-2 h-2 rounded-full ${STATUS_DOT[r.status]}`} />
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
                  {joinMode ? (
                    <button
                      type="button"
                      onClick={() => toggleJoinPick(r)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
                        joinSelection.includes(r._id)
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {joinSelection.includes(r._id) ? 'Selected' : 'Select'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openInspector(r)}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Inspect
                      </button>
                      {canWrite && r.combinedWith && (
                        <button
                          type="button"
                          onClick={() => handleUnjoinGroup(r)}
                          className="text-xs text-amber-600 hover:underline"
                        >
                          Unjoin
                        </button>
                      )}
                      {canWrite && r.status !== 'Occupied' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteTable(r)}
                          className="text-xs text-slate-500 hover:text-red-600"
                        >
                          Delete
                        </button>
                      )}
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 4: TABLE SETTINGS */}
      {activeTab === 'Table Settings' && (
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Timing & Seating Policy</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Controls default turn duration, reservation grace holds, and floor plan snap geometry.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Default Turn Time (min)</label>
                <input
                  type="number"
                  min={15}
                  max={360}
                  value={settings.defaultTurnMinutes}
                  onChange={(e) => setSettings((s) => ({ ...s, defaultTurnMinutes: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Reservation Grace (min)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={settings.reservationGraceMinutes}
                  onChange={(e) => setSettings((s) => ({ ...s, reservationGraceMinutes: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Auto-Cleaning Window (min)</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={settings.autoCleaningMinutes}
                  onChange={(e) => setSettings((s) => ({ ...s, autoCleaningMinutes: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Floor Grid Snap (px)</label>
                <input
                  type="number"
                  min={4}
                  max={48}
                  value={settings.gridSnapPx}
                  onChange={(e) => setSettings((s) => ({ ...s, gridSnapPx: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Max Party Size Without Banquet Approval</label>
              <input
                type="number"
                min={1}
                max={100}
                value={settings.defaultMaxPartySize}
                onChange={(e) => setSettings((s) => ({ ...s, defaultMaxPartySize: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <span>Enable online floor table selection for web bookings</span>
                <input
                  type="checkbox"
                  checked={settings.enableOnlineFloorBooking}
                  onChange={(e) => setSettings((s) => ({ ...s, enableOnlineFloorBooking: e.target.checked }))}
                  className="h-4 w-4 rounded"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <span>Allow staff to merge adjacent combinable tables</span>
                <input
                  type="checkbox"
                  checked={settings.allowTableMerge}
                  onChange={(e) => setSettings((s) => ({ ...s, allowTableMerge: e.target.checked }))}
                  className="h-4 w-4 rounded"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <span>Auto-hold assigned floor table when booking confirms</span>
                <input
                  type="checkbox"
                  checked={settings.autoReserveFromBooking}
                  onChange={(e) => setSettings((s) => ({ ...s, autoReserveFromBooking: e.target.checked }))}
                  className="h-4 w-4 rounded"
                />
              </label>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 flex flex-col justify-between">
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Floors & Dining Zones</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Configure floor levels and service zones selectable across floor plan and reservations.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium mb-2">Floors / Levels</label>
                <div className="flex flex-wrap gap-2 mb-2.5">
                  {settings.floors.map((fl) => (
                    <span
                      key={fl}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    >
                      <span>{fl}</span>
                      {canWrite && settings.floors.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, floors: s.floors.filter((x) => x !== fl) }))}
                          className="text-slate-400 hover:text-red-500"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canWrite && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newFloorInput}
                      onChange={(e) => setNewFloorInput(e.target.value)}
                      placeholder="Add floor name (e.g., Mezzanine)"
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={addFloorChip}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium mb-2">Service Zones</label>
                <div className="flex flex-wrap gap-2 mb-2.5">
                  {settings.zones.map((zn) => (
                    <span
                      key={zn}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                    >
                      <span>{zn}</span>
                      {canWrite && settings.zones.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, zones: s.zones.filter((x) => x !== zn) }))}
                          className="text-slate-400 hover:text-red-500"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canWrite && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newZoneInput}
                      onChange={(e) => setNewZoneInput(e.target.value)}
                      placeholder="Add zone (e.g., Chef Counter)"
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={addZoneChip}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>
            </div>

            {canWrite && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="btn-accent inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-lg disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingSettings ? 'Saving...' : 'Save Table Settings'}</span>
                </button>
              </div>
            )}
          </div>
        </form>
      )}

      {/* CREATE TABLE MODAL */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Add Floor Table" maxWidthClass="max-w-xl">
        <form onSubmit={handleCreateTable} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Table Number</label>
              <input
                type="text"
                required
                value={cTableNumber}
                onChange={(e) => setCTableNumber(e.target.value)}
                placeholder="T-14"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Floor Level</label>
              <select
                value={cFloorName}
                onChange={(e) => setCFloorName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {settings.floors.map((fl) => (
                  <option key={fl} value={fl}>{fl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Service Zone</label>
              <select
                value={cZone}
                onChange={(e) => setCZone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {settings.zones.map((zn) => (
                  <option key={zn} value={zn}>{zn}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Seats</label>
              <input
                type="number"
                min={1}
                max={24}
                value={cSeats}
                onChange={(e) => setCSeats(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Min Guests</label>
              <input
                type="number"
                min={1}
                max={24}
                value={cMinCap}
                onChange={(e) => setCMinCap(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Max Guests</label>
              <input
                type="number"
                min={1}
                max={30}
                value={cMaxCap}
                onChange={(e) => setCMaxCap(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Shape</label>
              <select
                value={cShape}
                onChange={(e) => setCShape(e.target.value as TableShape)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="square">Square</option>
                <option value="round">Round</option>
                <option value="rect">Rectangular</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Assigned Server</label>
              <input
                type="text"
                value={cServerName}
                onChange={(e) => setCServerName(e.target.value)}
                placeholder="Optional lead server"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Minimum Spend</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={cMinSpend}
                onChange={(e) => setCMinSpend(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={cIsVip} onChange={(e) => setCIsVip(e.target.checked)} />
              <span>VIP Table</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={cIsAccessible} onChange={(e) => setCIsAccessible(e.target.checked)} />
              <span>Wheelchair Accessible</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={cIsCombinable} onChange={(e) => setCIsCombinable(e.target.checked)} />
              <span>Combinable</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Host Stand Notes</label>
            <input
              type="text"
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              placeholder="Window corner, power outlet nearby..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Table
            </button>
          </div>
        </form>
      </Modal>

      {/* TABLE INSPECTOR / DETAIL MODAL */}
      <Modal
        isOpen={Boolean(inspectTable)}
        onClose={() => setInspectTable(null)}
        title={inspectTable ? `Table ${inspectTable.tableNumber} · ${inspectTable.zone}` : 'Table Details'}
        subtitle={inspectTable ? `${inspectTable.floorName || 'Ground Floor'} · ${inspectTable.seats} seats` : undefined}
        maxWidthClass="max-w-xl"
      >
        {inspectTable && (
          <div className="space-y-5">
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Quick Table Actions</span>
                {inspectTable.currentOrderNumber && (
                  <span className="font-mono text-slate-500">
                    Active: <strong className="text-slate-900 dark:text-slate-100">{inspectTable.currentOrderNumber}</strong> ·{' '}
                    {format(inspectTable.currentBillTotal ?? 0)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canPos && !isFeatureHidden('/pos') && (
                  <Link
                    to={`/pos?serviceType=Dine-In&table=${encodeURIComponent(inspectTable.tableNumber)}`}
                    className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    <span>Take POS Order (Table {inspectTable.tableNumber})</span>
                  </Link>
                )}
                {inspectTable.currentOrderNumber && canPos && (
                  <>
                    <Link
                      to={`/orders?search=${encodeURIComponent(inspectTable.currentOrderNumber)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      <span>Open Order</span>
                    </Link>
                    <Link
                      to={`/bills?search=${encodeURIComponent(inspectTable.currentOrderNumber)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Collect Pay / Bill</span>
                    </Link>
                  </>
                )}
                {inspectTable.currentOrderNumber && canKitchen && (
                  <Link
                    to={`/kitchen?search=${encodeURIComponent(inspectTable.currentOrderNumber)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <ChefHat className="w-3.5 h-3.5" />
                    <span>Kitchen Status</span>
                  </Link>
                )}
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Quick Status Switch</span>
                {inspectTable.currentOrderNumber && (
                  <span className="font-mono font-medium">
                    {inspectTable.currentOrderNumber} · {format(inspectTable.currentBillTotal ?? 0)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(['Available', 'Occupied', 'Reserved', 'Cleaning'] as TableStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={!canWrite && st !== inspectTable.status}
                    onClick={() => changeTableStatus(inspectTable, st)}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      inspectTable.status === st
                        ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-900'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              {inspectTable.combinedWith && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-medium">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Joined with: {inspectTable.combinedWith}</span>
                  </span>
                  {canWrite && (
                    <button
                      type="button"
                      disabled={joiningTables}
                      onClick={() => handleUnjoinGroup(inspectTable)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 rounded-md hover:bg-amber-50 dark:hover:bg-amber-950/30"
                    >
                      <Unlink className="w-3 h-3" />
                      <span>Separate Tables</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleSaveInspector} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Table #</label>
                  <input
                    type="text"
                    required
                    disabled={!canWrite}
                    value={editForm.tableNumber ?? ''}
                    onChange={(e) => setEditForm((f) => ({ ...f, tableNumber: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Floor</label>
                  <select
                    disabled={!canWrite}
                    value={editForm.floorName ?? 'Ground Floor'}
                    onChange={(e) => setEditForm((f) => ({ ...f, floorName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {Array.from(new Set([...settings.floors, editForm.floorName || 'Ground Floor'])).map((fl) => (
                      <option key={fl} value={fl}>{fl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Zone</label>
                  <select
                    disabled={!canWrite}
                    value={editForm.zone ?? 'Main Dining'}
                    onChange={(e) => setEditForm((f) => ({ ...f, zone: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {Array.from(new Set([...settings.zones, editForm.zone || 'Main Dining'])).map((zn) => (
                      <option key={zn} value={zn}>{zn}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Seats</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    disabled={!canWrite}
                    value={editForm.seats ?? 4}
                    onChange={(e) => setEditForm((f) => ({ ...f, seats: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Shape</label>
                  <select
                    disabled={!canWrite}
                    value={editForm.shape ?? 'square'}
                    onChange={(e) => setEditForm((f) => ({ ...f, shape: e.target.value as TableShape }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="square">Square</option>
                    <option value="round">Round</option>
                    <option value="rect">Rect</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Rotation (°)</label>
                  <input
                    type="number"
                    disabled={!canWrite}
                    value={editForm.rotation ?? 0}
                    onChange={(e) => setEditForm((f) => ({ ...f, rotation: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Min Spend</label>
                  <input
                    type="number"
                    min={0}
                    disabled={!canWrite}
                    value={editForm.minSpend ?? 0}
                    onChange={(e) => setEditForm((f) => ({ ...f, minSpend: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Assigned Server</label>
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={editForm.serverName ?? ''}
                    onChange={(e) => setEditForm((f) => ({ ...f, serverName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Combine With Table</label>
                  <select
                    disabled={!canWrite || !settings.allowTableMerge}
                    value={editForm.combinedWith ?? ''}
                    onChange={(e) => setEditForm((f) => ({ ...f, combinedWith: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="">None</option>
                    {floorTables
                      .filter((other) => other._id !== inspectTable._id && other.isCombinable !== false)
                      .map((other) => (
                        <option key={other._id} value={other.tableNumber}>
                          {other.tableNumber} ({other.seats} seats · {other.zone})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-5 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canWrite}
                    checked={Boolean(editForm.isVip)}
                    onChange={(e) => setEditForm((f) => ({ ...f, isVip: e.target.checked }))}
                  />
                  <span>VIP Table</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canWrite}
                    checked={editForm.isAccessible !== false}
                    onChange={(e) => setEditForm((f) => ({ ...f, isAccessible: e.target.checked }))}
                  />
                  <span>Accessible</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canWrite}
                    checked={editForm.isCombinable !== false}
                    onChange={(e) => setEditForm((f) => ({ ...f, isCombinable: e.target.checked }))}
                  />
                  <span>Combinable</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Table Notes</label>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={editForm.notes ?? ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
                <div>
                  {canWrite && inspectTable.status !== 'Occupied' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteTable(inspectTable)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Table</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectTable(null)}
                    className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    Close
                  </button>
                  {canWrite && (
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-60"
                    >
                      {savingEdit ? 'Saving...' : 'Save Changes'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </div>
  );
}
