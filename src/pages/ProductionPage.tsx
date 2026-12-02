import type { PaginationMeta } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant } from '../store/selectors';

interface BatchRow {
  _id: string;
  batchCode: string;
  productName: string;
  department: string;
  plannedQty: number;
  producedQty: number;
  wasteQty: number;
  unit: string;
  leadChef: string;
  status: 'Planned' | 'In Progress' | 'Completed';
}

export function ProductionPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [modalOpen, setModalOpen] = useState(false);

  const [productName, setProductName] = useState('');
  const [department, setDepartment] = useState('Bakery & Pastry Lab');
  const [plannedQty, setPlannedQty] = useState(60);
  const [unit, setUnit] = useState('loaves');

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/operations/production', {
        params: { page, limit: 10, search: search || undefined, status: statusFilter !== 'All' ? statusFilter : undefined, sortBy, sortOrder },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, search, statusFilter, sortBy, sortOrder, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/production', {
      branchId: branchId || undefined,
      productName,
      department,
      plannedQty,
      unit,
    });
    setModalOpen(false);
    setProductName('');
    loadData();
  };

  const advanceBatch = async (row: BatchRow) => {
    if (row.status === 'Planned') {
      await apiClient.patch(`/operations/production/${row._id}`, { status: 'In Progress' });
    } else if (row.status === 'In Progress') {
      await apiClient.patch(`/operations/production/${row._id}`, {
        status: 'Completed',
        producedQty: row.plannedQty,
      });
    }
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production & Prep Batches"
        subtitle="Track bakery bakes, coffee roasts, house sauces, and central commissary batch yields."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>Schedule Batch</span>
          </button>
        }
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search batch code, product, or chef..."
        filterOptions={['All', 'Planned', 'In Progress', 'Completed']}
        activeFilter={statusFilter}
        onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          { key: 'batchCode', label: 'Batch Code', sortable: true, render: (r) => <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{r.batchCode}</span> },
          { key: 'productName', label: 'Product', sortable: true, render: (r) => <div><div className="font-medium">{r.productName}</div><div className="text-xs text-slate-500">{r.department} · Lead: {r.leadChef}</div></div> },
          { key: 'planned', label: 'Planned', align: 'right', render: (r) => <span className="font-mono">{r.plannedQty} {r.unit}</span> },
          { key: 'produced', label: 'Produced', align: 'right', render: (r) => <span className="font-mono">{r.producedQty} {r.unit}</span> },
          { key: 'waste', label: 'Waste', align: 'right', render: (r) => <span className="font-mono text-xs text-slate-500">{r.wasteQty} {r.unit}</span> },
          { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
          {
            key: 'actions',
            label: 'Action',
            align: 'right',
            render: (r) =>
              r.status !== 'Completed' ? (
                <button type="button" onClick={() => advanceBatch(r)} className="text-xs font-medium text-accent hover:underline">
                  {r.status === 'Planned' ? 'Start Batch' : 'Complete Batch'}
                </button>
              ) : (
                <span className="text-xs text-emerald-600">Yield Logged</span>
              ),
          },
        ]}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Schedule Production Batch">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Product / Prep Name</label>
            <input type="text" required value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="Cold Brew Concentrate" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input type="text" value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Planned Qty</label>
              <input type="number" min={1} value={plannedQty} onChange={(e) => setPlannedQty(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit</label>
              <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Batch</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
