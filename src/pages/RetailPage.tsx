import type { PaginationMeta } from '@restro/shared';
import { Plus, ShoppingCart } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { posAddCartItemAction } from '../store/actions';
import { selectActiveTenant } from '../store/selectors';

interface RetailRow {
  _id: string;
  name: string;
  sku: string;
  category: string;
  itemType: 'menu' | 'retail';
  kitchenStation: string;
  price: number;
  cost: number;
  stockQty: number;
  isAvailable: boolean;
}

export function RetailPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const tenant = useAppSelector(selectActiveTenant);

  const [rows, setRows] = useState<RetailRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [itemTypeFilter, setItemTypeFilter] = useState('retail');
  const [sortBy, setSortBy] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('Retail Coffee');
  const [itemType, setItemType] = useState<'retail' | 'menu'>('retail');
  const [price, setPrice] = useState(18);
  const [cost, setCost] = useState(6.5);
  const [stockQty, setStockQty] = useState(40);

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/operations/menu', {
        params: {
          page,
          limit: 10,
          itemType: itemTypeFilter !== 'All' ? itemTypeFilter : undefined,
          search: search || undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, search, itemTypeFilter, sortBy, sortOrder, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/menu', {
      name,
      sku,
      category,
      itemType,
      price,
      cost,
      stockQty,
      kitchenStation: itemType === 'retail' ? 'Barista' : 'Hot Line',
    });
    setModalOpen(false);
    setName('');
    setSku('');
    loadData();
  };

  const addToPos = (row: RetailRow) => {
    dispatch(
      posAddCartItemAction({
        menuItemId: row._id,
        name: row.name,
        sku: row.sku,
        qty: 1,
        unitPrice: row.price,
        kitchenStation: row.kitchenStation,
      }),
    );
    navigate('/pos');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Retail Items & Menu Catalog"
        subtitle="Manage packaged merchandise, whole-bean coffee, bakery loaves, bottled mixers, and dish margins."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>Add Catalog Item</span>
          </button>
        }
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search item name, SKU, or category..."
        filterOptions={['retail', 'menu', 'All']}
        activeFilter={itemTypeFilter}
        onFilterChange={(v) => { setItemTypeFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          { key: 'sku', label: 'SKU', render: (r) => <span className="font-mono text-xs">{r.sku}</span> },
          { key: 'name', label: 'Item Name', sortable: true, render: (r) => <div><div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div><div className="text-xs text-slate-500">{r.category} · {r.itemType}</div></div> },
          { key: 'price', label: 'Retail Price', sortable: true, align: 'right', render: (r) => <span className="font-mono font-medium">${r.price.toFixed(2)}</span> },
          { key: 'margin', label: 'Margin', align: 'right', render: (r) => <span className="font-mono text-xs text-emerald-600">{r.price > 0 ? Math.round(((r.price - r.cost) / r.price) * 100) : 0}%</span> },
          { key: 'stockQty', label: 'On Hand', sortable: true, align: 'right', render: (r) => <span className="font-mono">{r.stockQty}</span> },
          {
            key: 'actions',
            label: 'POS Action',
            align: 'right',
            render: (r) => (
              <button type="button" onClick={() => addToPos(r)} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Sell in POS</span>
              </button>
            ),
          },
        ]}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Retail or Menu Item">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Item Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">SKU</label>
              <input type="text" value={sku} onChange={(e) => setSku(e.target.value)} placeholder="RTL-305" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Catalog Type</label>
              <select value={itemType} onChange={(e) => setItemType(e.target.value as 'retail' | 'menu')} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="retail">Retail Packaged Item</option>
                <option value="menu">Prepared Menu Item</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Price ($)</label>
              <input type="number" step="0.01" min={0} value={price} onChange={(e) => setPrice(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit Cost ($)</label>
              <input type="number" step="0.01" min={0} value={cost} onChange={(e) => setCost(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Initial Stock</label>
              <input type="number" min={0} value={stockQty} onChange={(e) => setStockQty(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Item</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
