import type { PaginationMeta } from '@restro/shared';
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Boxes,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  Lock,
  Minus,
  Package,
  PackageMinus,
  PackagePlus,
  Plus,
  Warehouse,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  InventoryOperationsTabs,
  type InventoryItemRef,
  type WarehouseRef,
} from '../components/inventory/InventoryOperationsTabs';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { enqueueOfflineMutationAction } from '../store/actions';
import { selectActiveBranchId, selectActiveTenant, selectIsOnline } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface InventoryRow extends InventoryItemRef {
  category: string;
  reorderLevel: number;
  status: string;
}

interface BatchRow {
  _id: string;
  batchNumber: string;
  itemName: string;
  sku: string;
  warehouseName: string;
  quantity: number;
  remainingQty: number;
  unit: string;
  unitCost: number;
  manufacturedDate: string;
  expiryDate: string;
  supplierName: string;
  status: 'Active' | 'Expiring Soon' | 'Expired' | 'Depleted';
  daysRemaining: number;
}

interface DashboardData {
  summary: {
    totalSkus: number;
    totalValuation: number;
    lowStockCount: number;
    warehouseCount: number;
    expiringSoonCount: number;
    expiredCount: number;
    activeReservationsCount: number;
    reservedUnits: number;
    pendingTransfersCount: number;
  };
  categoryValuation: Array<{ category: string; skuCount: number; valuation: number }>;
  warehouseSummary: Array<{
    _id: string;
    code: string;
    name: string;
    warehouseType: string;
    temperatureRange: string;
    skuCount: number;
    totalUnits: number;
    valuation: number;
  }>;
  expiringAlerts: Array<BatchRow & { computedStatus?: string }>;
  lowStockItems: InventoryRow[];
  recentMovements: Array<{
    _id: string;
    referenceNo: string;
    movementType: string;
    itemName: string;
    qtyChange: number;
    unit: string;
    warehouseName: string;
    createdAt: string;
  }>;
}

type InvTab =
  | 'dashboard'
  | 'items'
  | 'batches'
  | 'ledger'
  | 'adjustments'
  | 'counts'
  | 'issues'
  | 'receipts'
  | 'reservations'
  | 'transfers'
  | 'warehouses';

export function InventoryPage() {
  const dispatch = useAppDispatch();
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const isOnline = useAppSelector(selectIsOnline);
  const { format: formatMoney, symbol: currencySymbol } = useCurrency();

  const [tab, setTab] = useState<InvTab>('dashboard');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseRef[]>([]);
  const [allItems, setAllItems] = useState<InventoryRow[]>([]);

  // Items DataTable
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [warehouseFilter, setWarehouseFilter] = useState('All');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Batch Expiry
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [batchMeta, setBatchMeta] = useState<PaginationMeta>();
  const [batchPage, setBatchPage] = useState(1);
  const [batchSearch, setBatchSearch] = useState('');
  const [batchStatusFilter, setBatchStatusFilter] = useState('All');
  const [batchSortBy, setBatchSortBy] = useState('expiryDate');
  const [batchSortOrder, setBatchSortOrder] = useState<'asc' | 'desc'>('asc');
  const [batchModal, setBatchModal] = useState(false);
  const [bInvId, setBInvId] = useState('');
  const [bLot, setBLot] = useState('');
  const [bQty, setBQty] = useState(15);
  const [bExpiry, setBExpiry] = useState('2026-12-18');

  // Item Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryRow | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('Proteins');
  const [unit, setUnit] = useState('kg');
  const [currentStock, setCurrentStock] = useState(25);
  const [reorderLevel, setReorderLevel] = useState(10);
  const [unitCost, setUnitCost] = useState(14.5);
  const [supplierName, setSupplierName] = useState('');
  const [whId, setWhId] = useState('');

  const loadReferenceLists = async () => {
    const [whRes, itemsAllRes] = await Promise.all([
      apiClient.get('/supply/warehouses', { params: { limit: 100 } }),
      apiClient.get('/supply/inventory', { params: { limit: 100 } }),
    ]);
    const whs: WarehouseRef[] = whRes.data.items ?? [];
    const list: InventoryRow[] = itemsAllRes.data.items ?? [];
    setWarehouses(whs);
    setAllItems(list);
    if (!whId && whs[0]) setWhId(whs[0]._id);
    if (!bInvId && list[0]) setBInvId(list[0]._id);
  };

  const loadDashboard = () => {
    setLoading(true);
    apiClient
      .get('/supply/inventory/dashboard', { params: { branchId: branchId || undefined } })
      .then((res) => setDashboard(res.data))
      .finally(() => setLoading(false));
  };

  const loadItems = () => {
    setLoading(true);
    apiClient
      .get('/supply/inventory', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          warehouseId: warehouseFilter !== 'All' ? warehouseFilter : undefined,
          sortBy,
          sortOrder,
          branchId: branchId || undefined,
        },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  const loadBatches = () => {
    setLoading(true);
    apiClient
      .get('/supply/batches', {
        params: {
          page: batchPage,
          limit: 10,
          search: batchSearch || undefined,
          status: batchStatusFilter !== 'All' ? batchStatusFilter : undefined,
          sortBy: batchSortBy,
          sortOrder: batchSortOrder,
        },
      })
      .then((res) => {
        setBatches(res.data.items ?? []);
        setBatchMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadReferenceLists();
  }, [tenant?._id]);

  useEffect(() => {
    if (tab === 'dashboard') loadDashboard();
    else if (tab === 'items') loadItems();
    else if (tab === 'batches') loadBatches();
  }, [tab, page, search, statusFilter, warehouseFilter, sortBy, sortOrder, batchPage, batchSearch, batchStatusFilter, batchSortBy, batchSortOrder, branchId, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const handleBatchSort = (field: string) => {
    if (batchSortBy === field) setBatchSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setBatchSortBy(field);
      setBatchSortOrder('asc');
    }
  };

  const adjustStock = async (row: InventoryRow, delta: number) => {
    setRows((prev) =>
      prev.map((r) =>
        r._id === row._id
          ? {
              ...r,
              currentStock: Math.max(0, Number((r.currentStock + delta).toFixed(2))),
              status: r.currentStock + delta <= r.reorderLevel ? 'Low Stock' : 'In Stock',
            }
          : r,
      ),
    );
    if (!isOnline) {
      dispatch(
        enqueueOfflineMutationAction({
          id: `inv-${Date.now()}`,
          entity: 'inventory_adjust',
          action: 'ADJUST',
          payload: { itemId: row._id, delta, reason: 'Offline physical count' },
          createdAt: new Date().toISOString(),
        }),
      );
      return;
    }
    await apiClient.patch(`/supply/inventory/${row._id}/adjust`, { delta, reason: 'Quick adjustment' });
    loadItems();
    loadReferenceLists();
  };

  const openCreateItem = () => {
    setEditingItem(null);
    setName('');
    setSku('');
    setCategory('Proteins');
    setUnit('kg');
    setCurrentStock(25);
    setReorderLevel(10);
    setUnitCost(14.5);
    setSupplierName('');
    setWhId(warehouses[0]?._id || '');
    setItemModalOpen(true);
  };

  const openEditItem = (row: InventoryRow) => {
    setEditingItem(row);
    setName(row.name);
    setSku(row.sku);
    setCategory(row.category);
    setUnit(row.unit);
    setCurrentStock(row.currentStock);
    setReorderLevel(row.reorderLevel);
    setUnitCost(row.unitCost);
    setSupplierName(row.supplierName || '');
    setWhId(row.warehouseId || warehouses[0]?._id || '');
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (editingItem) {
      await apiClient.patch(`/supply/inventory/${editingItem._id}`, {
        name,
        category,
        unit,
        reorderLevel,
        unitCost,
        supplierName,
        warehouseId: whId || undefined,
      });
    } else {
      await apiClient.post('/supply/inventory', {
        branchId: branchId || undefined,
        warehouseId: whId || undefined,
        name,
        sku,
        category,
        unit,
        currentStock,
        reorderLevel,
        unitCost,
        supplierName,
      });
    }
    setItemModalOpen(false);
    loadItems();
    loadReferenceLists();
  };

  const createBatch = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/batches', {
      inventoryItemId: bInvId,
      batchNumber: bLot,
      quantity: bQty,
      expiryDate: bExpiry,
    });
    setBatchModal(false);
    setBLot('');
    loadBatches();
  };

  const writeOffBatch = async (id: string) => {
    await apiClient.patch(`/supply/batches/${id}/write-off`);
    loadBatches();
    loadReferenceLists();
  };

  const TABS: Array<{ id: InvTab; label: string; icon: typeof Package }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'items', label: 'Inventory Items', icon: Boxes },
    { id: 'batches', label: 'Batch Expiry', icon: CalendarClock },
    { id: 'ledger', label: 'Inventory Ledger', icon: BookOpen },
    { id: 'adjustments', label: 'Stock Adjustments', icon: AlertTriangle },
    { id: 'counts', label: 'Stock Counts', icon: ClipboardList },
    { id: 'issues', label: 'Stock Issues', icon: PackageMinus },
    { id: 'receipts', label: 'Stock Receipts', icon: PackagePlus },
    { id: 'reservations', label: 'Stock Reservations', icon: Lock },
    { id: 'transfers', label: 'Stock Transfers', icon: ArrowRightLeft },
    { id: 'warehouses', label: 'Warehouses', icon: Warehouse },
  ];

  const isOpSubTab =
    tab === 'ledger' ||
    tab === 'adjustments' ||
    tab === 'counts' ||
    tab === 'issues' ||
    tab === 'receipts' ||
    tab === 'reservations' ||
    tab === 'transfers' ||
    tab === 'warehouses';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory & Warehouse Management"
        subtitle="End-to-end inventory valuation, batch expiry control, stock counts, receipts, issues, reservations, inter-warehouse transfers, and immutable ledger."
        actions={
          <div className="flex items-center gap-2">
            {tab === 'items' && (
              <button type="button" onClick={openCreateItem} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Plus className="w-4 h-4" />
                <span>Add Inventory Item</span>
              </button>
            )}
            {tab === 'batches' && (
              <button type="button" onClick={() => setBatchModal(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Plus className="w-4 h-4" />
                <span>Register Batch / Lot</span>
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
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

      {/* TAB 1: INVENTORY DASHBOARD */}
      {tab === 'dashboard' && dashboard && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Stock Value</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{formatMoney(dashboard.summary.totalValuation)}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{dashboard.summary.totalSkus} active SKUs</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Low Stock SKUs</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-600">{dashboard.summary.lowStockCount}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Below par level</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Expiring Soon</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-600">{dashboard.summary.expiringSoonCount}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Within 7 days</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Expired Batches</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-red-600">{dashboard.summary.expiredCount}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Needs write-off</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Reserved Stock</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{dashboard.summary.reservedUnits}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{dashboard.summary.activeReservationsCount} holds</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Open Transfers</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{dashboard.summary.pendingTransfersCount}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">{dashboard.summary.warehouseCount} warehouses</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Warehouses &amp; Valuation</h3>
                <button type="button" onClick={() => setTab('warehouses')} className="text-xs text-accent hover:underline">Manage</button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dashboard.warehouseSummary.map((w) => (
                  <div key={w._id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium">{w.name} <span className="font-mono text-slate-400">({w.code})</span></div>
                      <div className="text-[11px] text-slate-500">{w.warehouseType} · {w.temperatureRange} · {w.skuCount} SKUs</div>
                    </div>
                    <div className="font-mono font-semibold">{formatMoney(w.valuation)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Expiring &amp; Expired Batch Alerts</h3>
                <button type="button" onClick={() => setTab('batches')} className="text-xs text-accent hover:underline">View All Batches</button>
              </div>
              {dashboard.expiringAlerts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">All active batches are within shelf life.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dashboard.expiringAlerts.map((b) => (
                    <div key={b._id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-medium">{b.itemName} <span className="font-mono text-slate-400">({b.batchNumber})</span></div>
                        <div className="text-[11px] text-slate-500">{b.remainingQty} {b.unit} · Exp {b.expiryDate}</div>
                      </div>
                      <span className={`font-medium ${b.computedStatus === 'Expired' ? 'text-red-600' : 'text-amber-600'}`}>
                        {b.computedStatus}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold">Category Valuation</h3>
              <div className="space-y-2">
                {dashboard.categoryValuation.map((c) => (
                  <div key={c.category} className="flex items-center justify-between text-xs">
                    <span>{c.category} <span className="text-slate-400">({c.skuCount} SKUs)</span></span>
                    <span className="font-mono font-semibold">{formatMoney(c.valuation)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Recent Ledger Movements</h3>
                <button type="button" onClick={() => setTab('ledger')} className="text-xs text-accent hover:underline">Full Ledger</button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dashboard.recentMovements.slice(0, 6).map((m) => (
                  <div key={m._id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium">{m.itemName} · <span className="text-slate-500">{m.movementType}</span></div>
                      <div className="text-[11px] text-slate-400">{m.referenceNo} · {m.warehouseName}</div>
                    </div>
                    <span className={`font-mono font-semibold ${m.qtyChange >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {m.qtyChange >= 0 ? '+' : ''}{m.qtyChange} {m.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INVENTORY ITEMS */}
      {tab === 'items' && (
        <DataTable
          rows={rows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search SKU, ingredient, warehouse, or supplier..."
          filterOptions={['All', 'In Stock', 'Low Stock']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          toolbarExtra={
            <select
              value={warehouseFilter}
              onChange={(e) => { setWarehouseFilter(e.target.value); setPage(1); }}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="All">All Warehouses</option>
              {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
            </select>
          }
          columns={[
            { key: 'sku', label: 'SKU', sortable: true, render: (r) => <span className="font-mono text-xs">{r.sku}</span> },
            {
              key: 'name',
              label: 'Ingredient & Warehouse',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div>
                  <div className="text-xs text-slate-500">{r.category} · {r.warehouseName || 'Main Store'}</div>
                </div>
              ),
            },
            {
              key: 'currentStock',
              label: 'On Hand / Avail',
              sortable: true,
              align: 'right',
              render: (r) => {
                const avail = Math.max(0, Number((r.currentStock - (r.reservedQty || 0)).toFixed(2)));
                return (
                  <div className="font-mono text-xs">
                    <div className="font-medium">{r.currentStock} {r.unit}</div>
                    {(r.reservedQty ?? 0) > 0 && (
                      <div className="text-[11px] text-amber-600">Avail: {avail} (Res: {r.reservedQty})</div>
                    )}
                  </div>
                );
              },
            },
            { key: 'reorderLevel', label: 'Par', sortable: true, align: 'right', render: (r) => <span className="font-mono text-xs text-slate-500">{r.reorderLevel} {r.unit}</span> },
            { key: 'unitCost', label: 'Unit Cost', sortable: true, align: 'right', render: (r) => <span className="font-mono">{formatMoney(r.unitCost)}</span> },
            { key: 'status', label: 'State', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.status === 'Low Stock' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{r.status}</span> },
            {
              key: 'adjust',
              label: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-1.5">
                  <button type="button" onClick={() => openEditItem(r)} className="px-2 py-1 text-xs font-medium text-accent hover:underline">
                    Edit
                  </button>
                  <button type="button" onClick={() => adjustStock(r, -1)} className="p-1.5 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800" title="Deduct 1">
                    <Minus className="w-3 h-3" />
                  </button>
                  <button type="button" onClick={() => adjustStock(r, 5)} className="p-1.5 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800" title="Add 5">
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 3: BATCH EXPIRY */}
      {tab === 'batches' && (
        <DataTable
          rows={batches}
          rowKey={(r) => r._id}
          loading={loading}
          search={batchSearch}
          onSearchChange={(v) => { setBatchSearch(v); setBatchPage(1); }}
          searchPlaceholder="Search batch #, item, or supplier..."
          filterOptions={['All', 'Active', 'Expiring Soon', 'Expired', 'Depleted']}
          activeFilter={batchStatusFilter}
          onFilterChange={(v) => { setBatchStatusFilter(v); setBatchPage(1); }}
          sortBy={batchSortBy}
          sortOrder={batchSortOrder}
          onSortChange={handleBatchSort}
          meta={batchMeta}
          onPageChange={setBatchPage}
          columns={[
            { key: 'batchNumber', label: 'Batch / Lot #', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.batchNumber}</span> },
            { key: 'itemName', label: 'Item & Warehouse', sortable: true, render: (r) => <div><div className="font-medium">{r.itemName}</div><div className="text-[11px] text-slate-500">{r.warehouseName} · {r.supplierName}</div></div> },
            { key: 'remainingQty', label: 'Remaining', sortable: true, align: 'right', render: (r) => <span className="font-mono text-xs">{r.remainingQty} / {r.quantity} {r.unit}</span> },
            {
              key: 'expiryDate',
              label: 'Expiry / Days Left',
              sortable: true,
              render: (r) => (
                <div className="font-mono text-xs">
                  <div>{r.expiryDate}</div>
                  <div className={`text-[11px] ${r.daysRemaining < 0 ? 'text-red-600' : r.daysRemaining <= 7 ? 'text-amber-600' : 'text-slate-500'}`}>
                    {r.daysRemaining < 0 ? `${Math.abs(r.daysRemaining)}d overdue` : `${r.daysRemaining}d left`}
                  </div>
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <span className={`text-xs font-medium ${r.status === 'Expired' ? 'text-red-600' : r.status === 'Expiring Soon' ? 'text-amber-600' : r.status === 'Depleted' ? 'text-slate-400' : 'text-emerald-600'}`}>
                  {r.status}
                </span>
              ),
            },
            {
              key: 'actions',
              label: 'Action',
              align: 'right',
              render: (r) =>
                r.remainingQty > 0 ? (
                  <button type="button" onClick={() => writeOffBatch(r._id)} className="text-xs font-medium text-red-600 hover:underline">
                    Write Off
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">Depleted</span>
                ),
            },
          ]}
        />
      )}

      {/* TABS 4-11: OPERATIONAL INVENTORY WORKFLOWS */}
      {isOpSubTab && (
        <InventoryOperationsTabs
          activeSubTab={tab}
          inventoryItems={allItems}
          warehouses={warehouses}
          onInventoryMutated={() => {
            loadReferenceLists();
            loadDashboard();
          }}
        />
      )}

      {/* ITEM MODAL */}
      <Modal isOpen={itemModalOpen} onClose={() => setItemModalOpen(false)} title={editingItem ? `Edit ${editingItem.name}` : 'Add Inventory Item'}>
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><label className="block text-xs font-medium mb-1">Ingredient Name</label><input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">SKU</label><input type="text" disabled={Boolean(editingItem)} value={sku} onChange={(e) => setSku(e.target.value)} placeholder="INV-109" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="block text-xs font-medium mb-1">Category</label><input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Unit</label><input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Unit Cost ({currencySymbol})</label><input type="number" step="0.01" min={0} value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {!editingItem && (
              <div><label className="block text-xs font-medium mb-1">Opening Stock</label><input type="number" min={0} value={currentStock} onChange={(e) => setCurrentStock(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            )}
            <div><label className="block text-xs font-medium mb-1">Reorder Par</label><input type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div>
              <label className="block text-xs font-medium mb-1">Warehouse</label>
              <select value={whId} onChange={(e) => setWhId(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
              </select>
            </div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Primary Supplier</label><input type="text" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setItemModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Ingredient</button>
          </div>
        </form>
      </Modal>

      {/* REGISTER BATCH MODAL */}
      <Modal isOpen={batchModal} onClose={() => setBatchModal(false)} title="Register Inventory Batch / Lot">
        <form onSubmit={createBatch} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Inventory Item</label>
            <select value={bInvId} onChange={(e) => setBInvId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {allItems.map((i) => <option key={i._id} value={i._id}>{i.name} ({i.unit})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="block text-xs font-medium mb-1">Batch / Lot #</label><input type="text" value={bLot} onChange={(e) => setBLot(e.target.value)} placeholder="Auto" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Quantity</label><input type="number" step="0.5" min={0.1} value={bQty} onChange={(e) => setBQty(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Expiry Date</label><input type="date" required value={bExpiry} onChange={(e) => setBExpiry(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBatchModal(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Register Batch</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
