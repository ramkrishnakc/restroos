import type { PaginationMeta } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectBranches } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface ReconRow {
  _id: string;
  shiftDate: string;
  branchName: string;
  expectedCash: number;
  countedCash: number;
  expectedCard: number;
  settledCard: number;
  variance: number;
  notes: string;
  status: string;
  reconciledBy: string;
}

export function ReconciliationPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const { format, formatSigned, symbol } = useCurrency();
  const [rows, setRows] = useState<ReconRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('shiftDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [modalOpen, setModalOpen] = useState(false);

  const [shiftDate, setShiftDate] = useState('2026-11-30');
  const [expectedCash, setExpectedCash] = useState(950);
  const [countedCash, setCountedCash] = useState(950);
  const [expectedCard, setExpectedCard] = useState(4200);
  const [settledCard, setSettledCard] = useState(4200);
  const [notes, setNotes] = useState('');

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/finance/reconciliations', {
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
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, search, statusFilter, sortBy, sortOrder, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/finance/reconciliations', {
      branchId: activeBranchId || branches[0]?._id,
      shiftDate,
      expectedCash,
      countedCash,
      expectedCard,
      settledCard,
      notes,
    });
    setModalOpen(false);
    setNotes('');
    loadData();
  };

  const approveRecon = async (id: string) => {
    await apiClient.patch(`/finance/reconciliations/${id}/approve`);
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shift & Settlement Reconciliation"
        subtitle="Compare POS expected cash drawers and merchant card batches against physical closeout counts."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>Submit Closeout</span>
          </button>
        }
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search branch or shift date..."
        filterOptions={['All', 'Pending Review', 'Reconciled', 'Flagged']}
        activeFilter={statusFilter}
        onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          { key: 'shiftDate', label: 'Shift Date', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.shiftDate}</span> },
          { key: 'branchName', label: 'Branch', sortable: true, render: (r) => <div><div className="font-medium">{r.branchName}</div><div className="text-xs text-slate-500">{r.notes || 'Standard shift closeout'}</div></div> },
          { key: 'expectedCash', label: 'Cash (Exp / Count)', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs">{format(r.expectedCash)} / {format(r.countedCash)}</span> },
          { key: 'expectedCard', label: 'Card (Exp / Settled)', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs">{format(r.expectedCard)} / {format(r.settledCard)}</span> },
          { key: 'variance', label: 'Variance', align: 'right', sortable: true, render: (r) => <span className={`font-mono font-semibold ${Math.abs(r.variance) > 25 ? 'text-red-600' : r.variance === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>{formatSigned(r.variance)}</span> },
          { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
          {
            key: 'actions',
            label: 'Sign-off',
            align: 'right',
            render: (r) =>
              r.status !== 'Reconciled' ? (
                <button type="button" onClick={() => approveRecon(r._id)} className="text-xs font-medium text-accent hover:underline">
                  Approve Closeout
                </button>
              ) : (
                <span className="text-xs text-slate-500">By {r.reconciledBy}</span>
              ),
          },
        ]}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Submit Shift Reconciliation">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Shift Date</label>
            <input type="date" value={shiftDate} onChange={(e) => setShiftDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="block text-xs font-medium mb-1">Expected Cash ({symbol})</label><input type="number" step="0.01" value={expectedCash} onChange={(e) => setExpectedCash(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Counted Drawer Cash ({symbol})</label><input type="number" step="0.01" value={countedCash} onChange={(e) => setCountedCash(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="block text-xs font-medium mb-1">Expected Card ({symbol})</label><input type="number" step="0.01" value={expectedCard} onChange={(e) => setExpectedCard(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Settled Batch Card ({symbol})</label><input type="number" step="0.01" value={settledCard} onChange={(e) => setSettledCard(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Variance Note</label>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Record Closeout</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
