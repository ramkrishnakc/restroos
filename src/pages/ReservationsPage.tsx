import type { PaginationMeta } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectBranches } from '../store/selectors';

interface ReservationRow {
  _id: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  partySize: number;
  reservationTime: string;
  tableNumber: string;
  notes: string;
  status: string;
}

export function ReservationsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';

  const [rows, setRows] = useState<ReservationRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('reservationTime');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [modalOpen, setModalOpen] = useState(false);

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [partySize, setPartySize] = useState(4);
  const [reservationTime, setReservationTime] = useState('2026-12-01 19:30');
  const [tableNumber, setTableNumber] = useState('T-02');
  const [notes, setNotes] = useState('');

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/operations/reservations', {
        params: { page, limit: 10, search: search || undefined, status: statusFilter !== 'All' ? statusFilter : undefined, sortBy, sortOrder, branchId: activeBranchId || undefined },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [page, search, statusFilter, sortBy, sortOrder, activeBranchId, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/reservations', {
      branchId: effectiveBranchId,
      guestName,
      guestPhone,
      partySize,
      reservationTime,
      tableNumber,
      notes,
    });
    setModalOpen(false);
    setGuestName('');
    setGuestPhone('');
    setNotes('');
    loadData();
  };

  const updateStatus = async (id: string, status: string) => {
    await apiClient.patch(`/operations/reservations/${id}`, { status });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reservations & Guest Seating"
        subtitle="Manage bookings, party sizes, table holds, and host-stand check-ins."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>New Reservation</span>
          </button>
        }
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search guest, phone, or table..."
        filterOptions={['All', 'Confirmed', 'Seated', 'Completed', 'Cancelled']}
        activeFilter={statusFilter}
        onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          { key: 'guestName', label: 'Guest', sortable: true, render: (r) => <div><div className="font-medium text-slate-900 dark:text-slate-100">{r.guestName}</div><div className="text-xs text-slate-500">{r.guestPhone}</div></div> },
          { key: 'reservationTime', label: 'Date & Time', sortable: true, render: (r) => <span className="font-mono text-xs tabular-nums">{r.reservationTime}</span> },
          { key: 'partySize', label: 'Party', sortable: true, align: 'right', render: (r) => <span className="font-mono">{r.partySize} guests</span> },
          { key: 'tableNumber', label: 'Table', sortable: true, render: (r) => <span className="font-mono text-xs">{r.tableNumber || 'Unassigned'}</span> },
          { key: 'notes', label: 'Notes', render: (r) => <span className="text-xs text-slate-500">{r.notes || '—'}</span> },
          { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
          {
            key: 'actions',
            label: 'Actions',
            align: 'right',
            render: (r) => (
              <div className="inline-flex items-center gap-2">
                {r.status === 'Confirmed' && (
                  <button type="button" onClick={() => updateStatus(r._id, 'Seated')} className="text-xs font-medium text-accent hover:underline">
                    Seat Guest
                  </button>
                )}
                {r.status === 'Seated' && (
                  <button type="button" onClick={() => updateStatus(r._id, 'Completed')} className="text-xs font-medium text-emerald-600 hover:underline">
                    Complete
                  </button>
                )}
                {r.status === 'Confirmed' && (
                  <button type="button" onClick={() => updateStatus(r._id, 'Cancelled')} className="text-xs text-slate-500 hover:text-red-600">
                    Cancel
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Create Reservation">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Guest Name</label>
              <input type="text" required value={guestName} onChange={(e) => setGuestName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input type="text" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Party Size</label>
              <input type="number" min={1} max={30} value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Table</label>
              <input type="text" value={tableNumber} onChange={(e) => setTableNumber(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Time Slot</label>
              <input type="text" value={reservationTime} onChange={(e) => setReservationTime(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Dietary & Occasion Notes</label>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Book Table</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
