import type { PaginationMeta } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface PurchaseOrderRow {
  _id: string;
  poNumber: string;
  supplierName: string;
  lines: Array<{ inventoryItemId?: string; itemName: string; qty: number; unitCost: number }>;
  totalAmount: number;
  expectedDate: string;
  status: string;
}

interface SupplierRow {
  _id: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  category: string;
  paymentTerms: string;
}

export function ProcurementPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const { format: formatMoney } = useCurrency();
  const [tab, setTab] = useState<'pos' | 'suppliers'>('pos');
  const [posRows, setPosRows] = useState<PurchaseOrderRow[]>([]);
  const [posMeta, setPosMeta] = useState<PaginationMeta>();
  const [supRows, setSupRows] = useState<SupplierRow[]>([]);
  const [supMeta, setSupMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [poModalOpen, setPoModalOpen] = useState(false);
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [invOptions, setInvOptions] = useState<Array<{ _id: string; name: string; unitCost: number }>>([]);
  const [selectedInvId, setSelectedInvId] = useState('');
  const [poSupplier, setPoSupplier] = useState('Central Milling Co.');
  const [poQty, setPoQty] = useState(40);
  const [expectedDate, setExpectedDate] = useState('2026-12-05');

  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supCategory, setSupCategory] = useState('Produce & Pantry');

  const loadData = () => {
    setLoading(true);
    if (tab === 'pos') {
      apiClient
        .get('/supply/purchase-orders', {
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
          setPosRows(res.data.items ?? []);
          setPosMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    } else {
      apiClient
        .get('/supply/suppliers', {
          params: { page, limit: 10, search: search || undefined, sortBy, sortOrder },
        })
        .then((res) => {
          setSupRows(res.data.items ?? []);
          setSupMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadData();
  }, [tab, page, search, statusFilter, sortBy, sortOrder, tenant?._id]);

  useEffect(() => {
    apiClient.get('/supply/inventory', { params: { limit: 100 } }).then((res) => {
      const items = res.data.items ?? [];
      setInvOptions(items);
      if (items[0]?._id) setSelectedInvId(items[0]._id);
    });
  }, [tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const receivePo = async (id: string) => {
    await apiClient.patch(`/supply/purchase-orders/${id}/receive`);
    loadData();
  };

  const handleCreatePo = async (e: FormEvent) => {
    e.preventDefault();
    const inv = invOptions.find((i) => i._id === selectedInvId);
    await apiClient.post('/supply/purchase-orders', {
      branchId: branchId || undefined,
      supplierName: poSupplier,
      expectedDate,
      lines: [
        {
          inventoryItemId: inv?._id,
          itemName: inv?.name ?? 'Supply Goods',
          qty: poQty,
          unitCost: inv?.unitCost ?? 12,
        },
      ],
    });
    setPoModalOpen(false);
    loadData();
  };

  const handleCreateSupplier = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/suppliers', {
      name: supName,
      contactPerson: supContact,
      email: supEmail,
      category: supCategory,
    });
    setSupModalOpen(false);
    setSupName('');
    setSupContact('');
    setSupEmail('');
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Procurement & Vendor Supply"
        subtitle="Create supplier purchase orders and receive stock directly into branch inventory and COGS accounts."
        actions={
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setSupModalOpen(true)} className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Add Supplier
            </button>
            <button type="button" onClick={() => setPoModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" />
              <span>New Purchase Order</span>
            </button>
          </div>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        <button type="button" onClick={() => { setTab('pos'); setPage(1); setSortBy('createdAt'); setSortOrder('desc'); }} className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === 'pos' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Purchase Orders
        </button>
        <button type="button" onClick={() => { setTab('suppliers'); setPage(1); setSortBy('name'); setSortOrder('asc'); }} className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === 'suppliers' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Vendors &amp; Suppliers
        </button>
      </div>

      {tab === 'pos' ? (
        <DataTable
          rows={posRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search PO number or supplier..."
          filterOptions={['All', 'Ordered', 'Received']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={posMeta}
          onPageChange={setPage}
          columns={[
            { key: 'poNumber', label: 'PO Number', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.poNumber}</span> },
            { key: 'supplierName', label: 'Vendor', sortable: true, render: (r) => <div><div className="font-medium">{r.supplierName}</div><div className="text-xs text-slate-500">{r.lines.map((l) => `${l.qty} × ${l.itemName}`).join(', ')}</div></div> },
            { key: 'expectedDate', label: 'Expected', sortable: true, render: (r) => <span className="font-mono text-xs">{r.expectedDate}</span> },
            { key: 'totalAmount', label: 'PO Total', align: 'right', sortable: true, render: (r) => <span className="font-mono font-medium">{formatMoney(r.totalAmount)}</span> },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
            {
              key: 'actions',
              label: 'Receiving',
              align: 'right',
              render: (r) =>
                r.status !== 'Received' ? (
                  <button type="button" onClick={() => receivePo(r._id)} className="text-xs font-medium text-accent hover:underline">
                    Receive Into Stock
                  </button>
                ) : (
                  <span className="text-xs text-emerald-600">Stocked</span>
                ),
            },
          ]}
        />
      ) : (
        <DataTable
          rows={supRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search supplier name or category..."
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={supMeta}
          onPageChange={setPage}
          columns={[
            { key: 'name', label: 'Supplier', sortable: true, render: (r) => <span className="font-medium text-slate-900 dark:text-slate-100">{r.name}</span> },
            { key: 'contactPerson', label: 'Contact', sortable: true, render: (r) => <div><div>{r.contactPerson}</div><div className="text-xs text-slate-500">{r.email}</div></div> },
            { key: 'category', label: 'Category', sortable: true, render: (r) => <span className="text-xs">{r.category}</span> },
            { key: 'paymentTerms', label: 'Terms', sortable: true, render: (r) => <span className="font-mono text-xs">{r.paymentTerms}</span> },
          ]}
        />
      )}

      <Modal isOpen={poModalOpen} onClose={() => setPoModalOpen(false)} title="Create Purchase Order">
        <form onSubmit={handleCreatePo} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Supplier</label>
            <input type="text" required value={poSupplier} onChange={(e) => setPoSupplier(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Inventory Item</label>
            <select value={selectedInvId} onChange={(e) => setSelectedInvId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {invOptions.map((opt) => (
                <option key={opt._id} value={opt._id}>
                  {opt.name} ({formatMoney(opt.unitCost)}/unit)
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Order Quantity</label>
              <input type="number" min={1} value={poQty} onChange={(e) => setPoQty(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Expected Delivery</label>
              <input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPoModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Issue PO</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={supModalOpen} onClose={() => setSupModalOpen(false)} title="Add Supplier">
        <form onSubmit={handleCreateSupplier} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Vendor Name</label>
            <input type="text" required value={supName} onChange={(e) => setSupName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Contact Person</label>
              <input type="text" value={supContact} onChange={(e) => setSupContact(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input type="email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <input type="text" value={supCategory} onChange={(e) => setSupCategory(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSupModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Supplier</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
