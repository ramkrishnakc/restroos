import { ChefHat, Flame } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant } from '../store/selectors';

interface TicketRow {
  _id: string;
  orderNumber: string;
  station: string;
  serviceType: string;
  tableNumber: string;
  items: Array<{ name: string; qty: number; notes?: string }>;
  priority: 'Normal' | 'Rush';
  status: 'Queued' | 'Preparing' | 'Ready' | 'Served';
  createdAt: string;
}

const STATIONS = ['All', 'Grill', 'Hot Line', 'Barista', 'Bakery', 'Bar'];
const STATUSES = ['All', 'Queued', 'Preparing', 'Ready', 'Served'];

export function KitchenDisplayPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [station, setStation] = useState('All');
  const [status, setStatus] = useState('All');

  const fetchTickets = () => {
    setLoading(true);
    apiClient
      .get('/operations/kitchen-tickets', {
        params: {
          limit: 40,
          branchId: branchId || undefined,
          category: station !== 'All' ? station : undefined,
          status: status !== 'All' ? status : undefined,
        },
      })
      .then((res) => setTickets(res.data.items ?? []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTickets();
  }, [branchId, station, status, tenant?._id]);

  const advanceTicket = async (ticket: TicketRow) => {
    const order: Array<TicketRow['status']> = ['Queued', 'Preparing', 'Ready', 'Served'];
    const idx = order.indexOf(ticket.status);
    const nextStatus = order[Math.min(order.length - 1, idx + 1)];
    await apiClient.patch(`/operations/kitchen-tickets/${ticket._id}`, { status: nextStatus });
    fetchTickets();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kitchen Display System (KDS)"
        subtitle="Live culinary, bakery, barista, and bar preparation tickets synced from POS and online orders."
        actions={
          <button
            type="button"
            onClick={fetchTickets}
            className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Refresh Queue
          </button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {STATIONS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStation(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                station === st
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                status === s
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <ChefHat className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No active kitchen tickets</p>
          <p className="text-xs text-slate-500 mt-1">New POS or online orders will automatically route to their prep station here.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tickets.map((ticket) => (
            <div
              key={ticket._id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {ticket.orderNumber}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {ticket.station} · {ticket.serviceType} {ticket.tableNumber ? `· Table ${ticket.tableNumber}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-medium">
                    {ticket.priority === 'Rush' && (
                      <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                        <Flame className="w-3.5 h-3.5" />
                        <span>Rush</span>
                      </span>
                    )}
                    <span className="text-slate-700 dark:text-slate-300">{ticket.status}</span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                  {ticket.items.map((item, idx) => (
                    <div key={idx} className="py-2 text-sm">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        <span className="font-mono mr-2">{item.qty}×</span>
                        {item.name}
                      </div>
                      {item.notes && (
                        <div className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">Note: {item.notes}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {new Date(ticket.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                {ticket.status !== 'Served' ? (
                  <button
                    type="button"
                    onClick={() => advanceTicket(ticket)}
                    className="btn-accent px-3.5 py-1.5 text-xs font-medium rounded-lg"
                  >
                    {ticket.status === 'Queued'
                      ? 'Start Prep'
                      : ticket.status === 'Preparing'
                        ? 'Mark Ready'
                        : 'Mark Served'}
                  </button>
                ) : (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Completed</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
