import type { PaginationMeta } from '@restro/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant } from '../store/selectors';

interface DeliveryRow {
  _id: string;
  orderNumber: string;
  customerName: string;
  deliveryAddress: string;
  provider: string;
  riderName: string;
  etaMinutes: number;
  deliveryFee: number;
  status: 'Pending Pickup' | 'Out for Delivery' | 'Delivered' | 'Cancelled';
}

export function DeliveryPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const [rows, setRows] = useState<DeliveryRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [editing, setEditing] = useState<DeliveryRow | null>(null);
  const [riderName, setRiderName] = useState('');
  const [etaMinutes, setEtaMinutes] = useState(20);

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/operations/deliveries', {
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

  const assignRider = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    await apiClient.patch(`/operations/deliveries/${editing._id}`, {
      riderName,
      etaMinutes,
      status: 'Out for Delivery',
    });
    setEditing(null);
    loadData();
  };

  const markDelivered = async (id: string) => {
    await apiClient.patch(`/operations/deliveries/${id}`, { status: 'Delivered' });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Delivery Fleet & Courier Dispatch"
        subtitle="Assign internal riders or external courier partners, monitor ETAs, and track proof of delivery."
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search order #, customer, address, or rider..."
        filterOptions={['All', 'Pending Pickup', 'Out for Delivery', 'Delivered', 'Cancelled']}
        activeFilter={statusFilter}
        onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          { key: 'orderNumber', label: 'Order #', sortable: true, render: (r) => <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{r.orderNumber}</span> },
          { key: 'customerName', label: 'Customer & Address', sortable: true, render: (r) => <div><div className="font-medium">{r.customerName}</div><div className="text-xs text-slate-500">{r.deliveryAddress}</div></div> },
          { key: 'provider', label: 'Fleet', sortable: true, render: (r) => <span className="text-xs">{r.provider}</span> },
          { key: 'riderName', label: 'Assigned Rider', sortable: true, render: (r) => <span className="text-xs font-medium">{r.riderName}</span> },
          { key: 'etaMinutes', label: 'ETA', sortable: true, align: 'right', render: (r) => <span className="font-mono text-xs">{r.etaMinutes} min</span> },
          { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
          {
            key: 'actions',
            label: 'Dispatch',
            align: 'right',
            render: (r) => (
              <div className="inline-flex items-center gap-2">
                {r.status === 'Pending Pickup' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(r);
                      setRiderName(r.riderName === 'Unassigned' ? 'Devon Ortiz' : r.riderName);
                      setEtaMinutes(r.etaMinutes);
                    }}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Assign Rider
                  </button>
                )}
                {r.status === 'Out for Delivery' && (
                  <button type="button" onClick={() => markDelivered(r._id)} className="text-xs font-medium text-emerald-600 hover:underline">
                    Mark Delivered
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title={`Assign Courier · ${editing?.orderNumber}`}>
        <form onSubmit={assignRider} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Rider / Courier Name</label>
            <input type="text" required value={riderName} onChange={(e) => setRiderName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Estimated ETA (minutes)</label>
            <input type="number" min={5} max={120} value={etaMinutes} onChange={(e) => setEtaMinutes(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Dispatch Rider</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
