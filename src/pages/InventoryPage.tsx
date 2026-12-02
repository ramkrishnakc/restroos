import type { PaginationMeta } from '@restro/shared';
import { Minus, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { enqueueOfflineMutationAction } from '../store/actions';
import { selectActiveBranchId, selectActiveTenant, selectIsOnline } from '../store/selectors';

interface InventoryRow {
  _id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
  unitCost: number;
  supplierName: string;
  status: string;
}

export function InventoryPage() {
  const dispatch = useAppDispatch();
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const isOnline = useAppSelector(selectIsOnline);

  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('Proteins');
  const [unit, setUnit] = useState('kg');
  const [currentStock, setCurrentStock] = useState(25);
  const [reorderLevel, setReorderLevel] = useState(10);
  const [unitCost, setUnitCost] = useState(14.5);
  const [supplierName, setSupplierName] = useState('');

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/supply/inventory', {
        params: { page, limit: 10, search: search || undefined, status: statusFilter !== 'All' ? statusFilter : undefined, sortBy, sortOrder, branchId: branchId || undefined },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, search, statusFilter, sortBy, sortOrder, branchId, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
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
    loadData();
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/inventory', {
      branchId: branchId || undefined,
      name,
      sku,
      category,
      unit,
      currentStock,
      reorderLevel,
      unitCost,
      supplierName,
    });
    setModalOpen(false);
    setName('');
    setSku('');
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory & Ingredient Stock"
        subtitle="Real-time par levels, reorder alerts, valuation, and offline-capable stock count adjustments."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>Add Ingredient</span>
          </button>
        }
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search SKU, ingredient, or supplier..."
        filterOptions={['All', 'In Stock', 'Low Stock']}
        activeFilter={statusFilter}
        onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          { key: 'sku', label: 'SKU', sortable: true, render: (r) => <span className="font-mono text-xs">{r.sku}</span> },
          { key: 'name', label: 'Ingredient', sortable: true, render: (r) => <div><div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div><div className="text-xs text-slate-500">{r.category} · {r.supplierName || 'General'}</div></div> },
          { key: 'currentStock', label: 'On Hand', sortable: true, align: 'right', render: (r) => <span className="font-mono font-medium">{r.currentStock} {r.unit}</span> },
          { key: 'reorderLevel', label: 'Reorder Par', align: 'right', render: (r) => <span className="font-mono text-xs text-slate-500">{r.reorderLevel} {r.unit}</span> },
          { key: 'unitCost', label: 'Unit Cost', sortable: true, align: 'right', render: (r) => <span className="font-mono">${r.unitCost.toFixed(2)}</span> },
          { key: 'status', label: 'State', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.status === 'Low Stock' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{r.status}</span> },
          {
            key: 'adjust',
            label: 'Count Adjust',
            align: 'right',
            render: (r) => (
              <div className="inline-flex items-center gap-1.5">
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

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Inventory Item">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Ingredient Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">SKU</label>
              <input type="text" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="INV-109" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit</label>
              <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit Cost ($)</label>
              <input type="number" step="0.01" min={0} value={unitCost} onChange={(e) => setUnitCost(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Current Stock</label>
              <input type="number" min={0} value={currentStock} onChange={(e) => setCurrentStock(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reorder Par</label>
              <input type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Supplier</label>
              <input type="text" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Ingredient</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
