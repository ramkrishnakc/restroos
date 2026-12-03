import type { PaginationMeta } from '@restro/shared';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Plus, Search, Users } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { enqueueOfflineMutationAction } from '../store/actions';
import { selectActiveBranchId, selectActiveTenant, selectBranches, selectIsOnline } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface TableRow {
  _id: string;
  tableNumber: string;
  zone: string;
  seats: number;
  shape: 'round' | 'square' | 'rect';
  status: 'Available' | 'Occupied' | 'Reserved' | 'Cleaning';
  currentOrderNumber?: string;
  currentBillTotal?: number;
}

const NEXT_STATUS: Record<TableRow['status'], TableRow['status']> = {
  Available: 'Occupied',
  Occupied: 'Cleaning',
  Cleaning: 'Available',
  Reserved: 'Occupied',
};

export function FloorTablesPage() {
  const dispatch = useAppDispatch();
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const isOnline = useAppSelector(selectIsOnline);
  const { format } = useCurrency();

  const [tables, setTables] = useState<TableRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('tableNumber');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [modalOpen, setModalOpen] = useState(false);
  const [tableNumber, setTableNumber] = useState('');
  const [zone, setZone] = useState('Main Dining');
  const [seats, setSeats] = useState(4);
  const [shape, setShape] = useState<'round' | 'square' | 'rect'>('square');

  const fetchTables = () => {
    setLoading(true);
    apiClient
      .get('/operations/tables', {
        params: {
          page,
          limit: 20,
          branchId: activeBranchId || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          search: search || undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setTables(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTables();
  }, [activeBranchId, statusFilter, search, sortBy, sortOrder, page, tenant?._id]);

  const cycleStatus = async (table: TableRow) => {
    const next = NEXT_STATUS[table.status];
    setTables((prev) => prev.map((t) => (t._id === table._id ? { ...t, status: next } : t)));
    if (!isOnline) {
      dispatch(
        enqueueOfflineMutationAction({
          id: `tbl-${Date.now()}`,
          entity: 'table_status',
          action: 'UPDATE',
          payload: { tableId: table._id, status: next },
          createdAt: new Date().toISOString(),
        }),
      );
      return;
    }
    await apiClient.patch(`/operations/tables/${table._id}`, { status: next });
    fetchTables();
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveBranchId) return;
    await apiClient.post('/operations/tables', {
      branchId: effectiveBranchId,
      tableNumber,
      zone,
      seats,
      shape,
    });
    setModalOpen(false);
    setTableNumber('');
    fetchTables();
  };

  const zones = Array.from(new Set(tables.map((t) => t.zone)));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Floor & Table Management"
        subtitle="Interactive dining room, patio, lounge, and bar seating occupancy across branches."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
          >
            <Plus className="w-4 h-4" />
            <span>Add Table</span>
          </button>
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search table # or zone..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
            {['All', 'Available', 'Occupied', 'Reserved', 'Cleaning'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => { setStatusFilter(s); setPage(1); }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  statusFilter === s
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => { setSortBy(e.target.value); setPage(1); }}
            className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <option value="tableNumber">Sort: Table #</option>
            <option value="zone">Sort: Zone</option>
            <option value="seats">Sort: Seats</option>
            <option value="status">Sort: Status</option>
          </select>
          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            {sortOrder === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
            <span>{sortOrder.toUpperCase()}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-32 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : zones.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <p className="text-sm font-medium">No tables match the current filter</p>
        </div>
      ) : (
        <div className="space-y-8">
          {zones.map((z) => (
            <div key={z} className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{z}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {tables
                  .filter((t) => t.zone === z)
                  .map((table) => {
                    const statusStyle =
                      table.status === 'Occupied'
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20'
                        : table.status === 'Reserved'
                          ? 'border-sky-300 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20'
                          : table.status === 'Cleaning'
                            ? 'border-slate-300 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-800/40'
                            : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20';
                    return (
                      <button
                        key={table._id}
                        type="button"
                        onClick={() => cycleStatus(table)}
                        className={`text-left p-4 border rounded-xl transition-colors hover:opacity-90 ${statusStyle}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                            {table.tableNumber}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs text-slate-500 tabular-nums">
                            <Users className="w-3.5 h-3.5" />
                            <span>{table.seats}</span>
                          </span>
                        </div>
                        <div className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                          {table.status}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                          {table.currentOrderNumber
                            ? `${table.currentOrderNumber} · ${format(table.currentBillTotal ?? 0)}`
                            : `Shape: ${table.shape} · Click to cycle`}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      )}

      {meta && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-slate-500">
          <span className="tabular-nums">
            Showing page <strong className="text-slate-900 dark:text-slate-100">{meta.page}</strong> of{' '}
            <strong className="text-slate-900 dark:text-slate-100">{meta.totalPages}</strong> ·{' '}
            <strong className="text-slate-900 dark:text-slate-100">{meta.total}</strong> total tables
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={meta.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Previous
            </button>
            <button
              type="button"
              disabled={meta.page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Floor Table">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Table Number</label>
              <input
                type="text"
                required
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                placeholder="T-09"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Seats</label>
              <input
                type="number"
                min={1}
                max={24}
                value={seats}
                onChange={(e) => setSeats(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Floor Zone</label>
              <input
                type="text"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Shape</label>
              <select
                value={shape}
                onChange={(e) => setShape(e.target.value as 'round' | 'square' | 'rect')}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="square">Square</option>
                <option value="round">Round</option>
                <option value="rect">Rectangular</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Table
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
