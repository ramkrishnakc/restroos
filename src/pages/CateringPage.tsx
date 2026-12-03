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

interface CateringRow {
  _id: string;
  eventName: string;
  clientName: string;
  clientContact: string;
  eventDate: string;
  venueAddress: string;
  guestCount: number;
  packageName: string;
  totalValue: number;
  depositPaid: number;
  status: string;
}

export function CateringPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const { format: formatMoney, symbol: currencySymbol } = useCurrency();
  const [rows, setRows] = useState<CateringRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('eventDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [modalOpen, setModalOpen] = useState(false);

  const [eventName, setEventName] = useState('');
  const [clientName, setClientName] = useState('');
  const [eventDate, setEventDate] = useState('2026-12-22');
  const [guestCount, setGuestCount] = useState(80);
  const [packageName, setPackageName] = useState('Grand Bistro & Craft Bar');
  const [totalValue, setTotalValue] = useState(6400);
  const [depositPaid, setDepositPaid] = useState(2000);

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/operations/catering', {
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
    await apiClient.post('/operations/catering', {
      branchId: branchId || undefined,
      eventName,
      clientName,
      eventDate,
      guestCount,
      packageName,
      totalValue,
      depositPaid,
    });
    setModalOpen(false);
    setEventName('');
    setClientName('');
    loadData();
  };

  const advanceStatus = async (row: CateringRow) => {
    const next = row.status === 'Proposal' ? 'Confirmed' : row.status === 'Confirmed' ? 'In Production' : 'Completed';
    await apiClient.patch(`/operations/catering/${row._id}`, { status: next });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catering & Banquet Events"
        subtitle="Manage corporate events, hotel banquets, offsite hospitality packages, and deposit balances."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>Book Catering Event</span>
          </button>
        }
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search event, client, or package..."
        filterOptions={['All', 'Proposal', 'Confirmed', 'In Production', 'Completed']}
        activeFilter={statusFilter}
        onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          { key: 'eventName', label: 'Event', sortable: true, render: (r) => <div><div className="font-medium text-slate-900 dark:text-slate-100">{r.eventName}</div><div className="text-xs text-slate-500">{r.clientName} · {r.packageName}</div></div> },
          { key: 'eventDate', label: 'Event Date', sortable: true, render: (r) => <span className="font-mono text-xs">{r.eventDate}</span> },
          { key: 'guestCount', label: 'Guests', sortable: true, align: 'right', render: (r) => <span className="font-mono">{r.guestCount}</span> },
          { key: 'totalValue', label: 'Contract Value', sortable: true, align: 'right', render: (r) => <span className="font-mono font-medium">{formatMoney(r.totalValue)}</span> },
          { key: 'balance', label: 'Balance Due', align: 'right', render: (r) => <span className="font-mono text-xs">{formatMoney(Math.max(0, r.totalValue - r.depositPaid))}</span> },
          { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
          {
            key: 'actions',
            label: 'Action',
            align: 'right',
            render: (r) =>
              r.status !== 'Completed' ? (
                <button type="button" onClick={() => advanceStatus(r)} className="text-xs font-medium text-accent hover:underline">
                  Advance Stage
                </button>
              ) : (
                <span className="text-xs text-emerald-600">Delivered</span>
              ),
          },
        ]}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Book Catering Event">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Event Name</label>
              <input type="text" required value={eventName} onChange={(e) => setEventName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Client Organization</label>
              <input type="text" required value={clientName} onChange={(e) => setClientName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Event Date</label>
              <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Guest Count</label>
              <input type="number" min={10} value={guestCount} onChange={(e) => setGuestCount(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Hospitality Package</label>
            <input type="text" value={packageName} onChange={(e) => setPackageName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Contract Value ({currencySymbol})</label>
              <input type="number" min={100} value={totalValue} onChange={(e) => setTotalValue(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Deposit Paid ({currencySymbol})</label>
              <input type="number" min={0} value={depositPaid} onChange={(e) => setDepositPaid(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Event</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
