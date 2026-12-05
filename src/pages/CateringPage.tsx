import type { PaginationMeta } from '@restro/shared';
import { Eye, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CateringEventDetailModal } from '../components/catering/CateringEventDetailModal';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectAuthUser } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface CateringEventRow {
  _id: string;
  eventNumber: string;
  eventName: string;
  clientName: string;
  eventDate: string;
  venueAddress: string;
  guestCount: number;
  packageName: string;
  totalValue: number;
  depositPaid: number;
  status: string;
}

interface InquiryItem {
  _id: string;
  inquiryNumber: string;
  clientName: string;
  organization: string;
  eventType: string;
  eventDate: string;
  estimatedGuests: number;
  estimatedBudget: number;
  status: string;
}

interface QuoteItem {
  _id: string;
  quoteNumber: string;
  clientName: string;
  eventName: string;
  eventDate: string;
  guestCount: number;
  packageName: string;
  totalQuoteValue: number;
  projectedMarginPct: number;
  status: string;
}

interface ContractItem {
  _id: string;
  contractNumber: string;
  eventId: string;
  eventName: string;
  clientName: string;
  eventDate: string;
  contractValue: number;
  depositRequired: number;
  depositPaid: number;
  signedByClient: string;
  status: string;
}

interface PackageItem {
  _id: string;
  packageCode: string;
  name: string;
  tier: string;
  pricePerGuest: number;
  costPerGuest: number;
  minGuests: number;
  serviceStyle: string;
  includedCourses: string[];
}

interface MenuCatalogItem {
  _id: string;
  menuCode: string;
  name: string;
  cuisineStyle: string;
  courseType: string;
  pricePerGuest: number;
  foodCostPerGuest: number;
  items: Array<{ name: string; course: string; dietaryTag?: string }>;
}

interface EquipmentCatalogItem {
  _id: string;
  itemCode: string;
  name: string;
  category: string;
  totalQty: number;
  allocatedQty: number;
  unitRentalRate: number;
  condition: string;
}

interface DashboardPayload {
  summary: {
    totalEvents: number;
    upcomingEventsCount: number;
    pipelineValue: number;
    depositsCollected: number;
    balanceOutstanding: number;
    grossMarginPct: number;
    openInquiries: number;
    activeQuotes: number;
    signedContracts: number;
    equipmentUtilizationPct: number;
    allocatedEquipUnits: number;
    totalEquipUnits: number;
    openPrepTasks: number;
    staffShiftsCount: number;
  };
  upcomingEvents: CateringEventRow[];
  recentInquiries: InquiryItem[];
  pendingContracts: ContractItem[];
}

export function CateringPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const user = useAppSelector(selectAuthUser);
  const { format, symbol } = useCurrency();
  const canWrite =
    user?.permissions?.includes('catering:write') ||
    user?.permissions?.includes('platform:manage');

  const [tab, setTab] = useState<
    'dashboard' | 'events' | 'inquiries' | 'quotes' | 'contracts' | 'catalogs' | 'equipment'
  >('dashboard');

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [events, setEvents] = useState<CateringEventRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [menus, setMenus] = useState<MenuCatalogItem[]>([]);
  const [equipment, setEquipment] = useState<EquipmentCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('eventDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [detailEventId, setDetailEventId] = useState<string | null>(null);
  const [eventModal, setEventModal] = useState(false);
  const [inquiryModal, setInquiryModal] = useState(false);
  const [quoteModal, setQuoteModal] = useState(false);
  const [signContract, setSignContract] = useState<ContractItem | null>(null);
  const [pkgModal, setPkgModal] = useState(false);
  const [eqModal, setEqModal] = useState(false);

  // Forms
  const [evName, setEvName] = useState('');
  const [evClient, setEvClient] = useState('');
  const [evDate, setEvDate] = useState('2026-12-26');
  const [evGuests, setEvGuests] = useState(80);
  const [evPkg, setEvPkg] = useState('Signature Heritage Banquet');
  const [evValue, setEvValue] = useState(6400);
  const [evDeposit, setEvDeposit] = useState(1500);

  const [inqClient, setInqClient] = useState('');
  const [inqOrg, setInqOrg] = useState('');
  const [inqType, setInqType] = useState('Corporate Gala');
  const [inqDate, setInqDate] = useState('2027-01-18');
  const [inqGuests, setInqGuests] = useState(100);
  const [inqBudget, setInqBudget] = useState(6500);

  const [qtClient, setQtClient] = useState('');
  const [qtEvent, setQtEvent] = useState('');
  const [qtDate, setQtDate] = useState('2027-01-12');
  const [qtGuests, setQtGuests] = useState(100);
  const [qtUnitPrice, setQtUnitPrice] = useState(58);
  const [qtUnitCost, setQtUnitCost] = useState(21);

  const [signName, setSignName] = useState('');
  const [signDeposit, setSignDeposit] = useState(0);

  const [pkgName, setPkgName] = useState('');
  const [pkgTier, setPkgTier] = useState('Signature');
  const [pkgPrice, setPkgPrice] = useState(62);
  const [pkgCost, setPkgCost] = useState(22);

  const [eqName, setEqName] = useState('');
  const [eqCat, setEqCat] = useState('Chafing & Heating');
  const [eqTotal, setEqTotal] = useState(12);
  const [eqRate, setEqRate] = useState(20);

  const loadAll = () => {
    setLoading(true);
    Promise.all([
      apiClient.get('/operations/catering/dashboard', { params: { branchId: branchId || undefined } }),
      apiClient.get('/operations/catering/events', {
        params: {
          page,
          limit: 12,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          sortBy,
          sortOrder,
          branchId: branchId || undefined,
        },
      }),
      apiClient.get('/operations/catering/inquiries'),
      apiClient.get('/operations/catering/quotes'),
      apiClient.get('/operations/catering/contracts'),
      apiClient.get('/operations/catering/packages'),
      apiClient.get('/operations/catering/menus'),
      apiClient.get('/operations/catering/equipment'),
    ])
      .then(([dRes, eRes, iRes, qRes, cRes, pRes, mRes, eqRes]) => {
        setDashboard(dRes.data);
        setEvents(eRes.data.items ?? []);
        setMeta(eRes.data.meta);
        setInquiries(iRes.data.items ?? []);
        setQuotes(qRes.data.items ?? []);
        setContracts(cRes.data.items ?? []);
        setPackages(pRes.data.items ?? []);
        setMenus(mRes.data.items ?? []);
        setEquipment(eqRes.data.items ?? []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, [page, search, statusFilter, sortBy, sortOrder, branchId, tenant?._id]);

  const createEvent = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/catering/events', {
      branchId: branchId || undefined,
      eventName: evName,
      clientName: evClient,
      eventDate: evDate,
      guestCount: evGuests,
      packageName: evPkg,
      totalValue: evValue,
      depositPaid: evDeposit,
    });
    setEventModal(false);
    setEvName('');
    setEvClient('');
    loadAll();
  };

  const createInquiry = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/catering/inquiries', {
      clientName: inqClient,
      organization: inqOrg,
      eventType: inqType,
      eventDate: inqDate,
      estimatedGuests: inqGuests,
      estimatedBudget: inqBudget,
    });
    setInquiryModal(false);
    setInqClient('');
    setInqOrg('');
    loadAll();
  };

  const convertInquiryToQuote = async (id: string) => {
    await apiClient.post(`/operations/catering/inquiries/${id}/convert-quote`, {});
    setTab('quotes');
    loadAll();
  };

  const createQuote = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/catering/quotes', {
      clientName: qtClient,
      eventName: qtEvent,
      eventDate: qtDate,
      guestCount: qtGuests,
      lineItems: [
        {
          category: 'Package & Menu',
          description: `${qtEvent} (${qtGuests} guests)`,
          qty: qtGuests,
          unitPrice: qtUnitPrice,
          unitCost: qtUnitCost,
        },
      ],
    });
    setQuoteModal(false);
    setQtClient('');
    setQtEvent('');
    loadAll();
  };

  const convertQuoteToEvent = async (id: string) => {
    const res = await apiClient.post(`/operations/catering/quotes/${id}/convert-event`);
    loadAll();
    if (res.data?.event?._id) {
      setTab('events');
      setDetailEventId(res.data.event._id);
    }
  };

  const submitContractSign = async (e: FormEvent) => {
    e.preventDefault();
    if (!signContract) return;
    await apiClient.patch(`/operations/catering/contracts/${signContract._id}`, {
      signedByClient: signName,
      depositPaid: signDeposit,
      status: 'Signed',
    });
    setSignContract(null);
    loadAll();
  };

  const createPackage = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/catering/packages', {
      name: pkgName,
      tier: pkgTier,
      pricePerGuest: pkgPrice,
      costPerGuest: pkgCost,
    });
    setPkgModal(false);
    setPkgName('');
    loadAll();
  };

  const createEquipment = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/catering/equipment', {
      name: eqName,
      category: eqCat,
      totalQty: eqTotal,
      unitRentalRate: eqRate,
    });
    setEqModal(false);
    setEqName('');
    loadAll();
  };

  const s = dashboard?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catering & Banquet Operations"
        subtitle="End-to-end catering workflow: inquiries, quotes, contracts, event execution, costs, equipment, staff, kitchen production, and logistics."
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setInquiryModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Inquiry</span>
              </button>
              <button
                type="button"
                onClick={() => setEventModal(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Book Event</span>
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            ['dashboard', 'Catering Dashboard'],
            ['events', `Events (${events.length})`],
            ['inquiries', `Inquiries (${inquiries.length})`],
            ['quotes', `Quotes (${quotes.length})`],
            ['contracts', `Contracts (${contracts.length})`],
            ['catalogs', 'Packages & Menus'],
            ['equipment', `Equipments (${equipment.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg ${
              tab === k
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'dashboard' && s && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Event Pipeline Value</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">
                {format(s.pipelineValue)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {s.upcomingEventsCount} upcoming · {format(s.depositsCollected)} deposits collected
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Gross Banquet Margin</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-600">
                {s.grossMarginPct}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Balance due {format(s.balanceOutstanding)}
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Sales Funnel</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">
                {s.openInquiries} / {s.activeQuotes} / {s.signedContracts}
              </div>
              <div className="mt-1 text-xs text-slate-500">Inquiries / Quotes / Signed Contracts</div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Ops &amp; Equipment</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">
                {s.equipmentUtilizationPct}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {s.openPrepTasks} prep tasks · {s.staffShiftsCount} staff shifts
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Upcoming Catering Events</h2>
                <button
                  type="button"
                  onClick={() => setTab('events')}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  All events
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(dashboard?.upcomingEvents ?? []).map((ev) => (
                  <div key={ev._id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium">
                        {ev.eventName} · <span className="font-mono">{ev.eventDate}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ev.clientName} · {ev.guestCount} guests · {format(ev.totalValue)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailEventId(ev._id)}
                      className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Open Workspace</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Recent Inquiries &amp; Contracts</h2>
                <button
                  type="button"
                  onClick={() => setTab('inquiries')}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Manage pipeline
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(dashboard?.recentInquiries ?? []).map((iq) => (
                  <div key={iq._id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium">
                        {iq.clientName} {iq.organization ? `(${iq.organization})` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {iq.eventType} · {iq.eventDate} · {iq.estimatedGuests} guests · {iq.status}
                      </div>
                    </div>
                    {canWrite && iq.status !== 'Converted' && iq.status !== 'Quoted' && (
                      <button
                        type="button"
                        onClick={() => convertInquiryToQuote(iq._id)}
                        className="text-accent hover:underline font-medium shrink-0"
                      >
                        Create Quote
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'events' && (
        <DataTable
          rows={events}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search event #, event name, client, or package..."
          filterOptions={['All', 'Proposal', 'Confirmed', 'In Production', 'Completed', 'Cancelled']}
          activeFilter={statusFilter}
          onFilterChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(f) => {
            if (sortBy === f) setSortOrder((p) => (p === 'asc' ? 'desc' : 'asc'));
            else {
              setSortBy(f);
              setSortOrder('asc');
            }
          }}
          meta={meta}
          onPageChange={setPage}
          columns={[
            {
              key: 'eventName',
              label: 'Event & Client',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    <span className="font-mono text-xs text-slate-500 mr-1.5">{r.eventNumber}</span>
                    {r.eventName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {r.clientName} · {r.packageName}
                  </div>
                </div>
              ),
            },
            {
              key: 'eventDate',
              label: 'Date',
              sortable: true,
              render: (r) => <span className="font-mono text-xs">{r.eventDate}</span>,
            },
            {
              key: 'guestCount',
              label: 'Guests',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono">{r.guestCount}</span>,
            },
            {
              key: 'totalValue',
              label: 'Contract',
              sortable: true,
              align: 'right',
              render: (r) => <span className="font-mono font-semibold">{format(r.totalValue)}</span>,
            },
            {
              key: 'depositPaid',
              label: 'Balance Due',
              align: 'right',
              render: (r) => (
                <span className="font-mono text-xs">
                  {format(Math.max(0, r.totalValue - r.depositPaid))}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => <span className="text-xs font-medium">{r.status}</span>,
            },
            {
              key: 'actions',
              label: 'Workspace',
              align: 'right',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => setDetailEventId(r._id)}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Open Event Details
                </button>
              ),
            },
          ]}
        />
      )}

      {tab === 'inquiries' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 font-medium">Inquiry #</th>
                <th className="py-2.5 px-4 font-medium">Client / Organization</th>
                <th className="py-2.5 px-4 font-medium">Event &amp; Date</th>
                <th className="py-2.5 px-4 font-medium text-right">Guests</th>
                <th className="py-2.5 px-4 font-medium text-right">Est. Budget</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                {canWrite && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {inquiries.map((iq) => (
                <tr key={iq._id}>
                  <td className="py-2.5 px-4 font-mono font-semibold">{iq.inquiryNumber}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium">{iq.clientName}</div>
                    <div className="text-[11px] text-slate-500">{iq.organization}</div>
                  </td>
                  <td className="py-2.5 px-4">
                    <div>{iq.eventType}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{iq.eventDate}</div>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono">{iq.estimatedGuests}</td>
                  <td className="py-2.5 px-4 text-right font-mono">{format(iq.estimatedBudget)}</td>
                  <td className="py-2.5 px-4 font-medium">{iq.status}</td>
                  {canWrite && (
                    <td className="py-2.5 px-4 text-right">
                      {iq.status !== 'Quoted' && iq.status !== 'Converted' ? (
                        <button
                          type="button"
                          onClick={() => convertInquiryToQuote(iq._id)}
                          className="text-accent hover:underline font-medium"
                        >
                          Convert to Quote
                        </button>
                      ) : (
                        <span className="text-slate-400">{iq.status}</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'quotes' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setQuoteModal(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Catering Quote</span>
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Quote #</th>
                  <th className="py-2.5 px-4 font-medium">Event &amp; Client</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium text-right">Guests</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Quote</th>
                  <th className="py-2.5 px-4 font-medium text-right">Margin</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  {canWrite && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {quotes.map((q) => (
                  <tr key={q._id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{q.quoteNumber}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{q.eventName}</div>
                      <div className="text-[11px] text-slate-500">{q.clientName}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono">{q.eventDate}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{q.guestCount}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">
                      {format(q.totalQuoteValue)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-emerald-600">
                      {q.projectedMarginPct}%
                    </td>
                    <td className="py-2.5 px-4 font-medium">{q.status}</td>
                    {canWrite && (
                      <td className="py-2.5 px-4 text-right">
                        {q.status !== 'Converted' ? (
                          <button
                            type="button"
                            onClick={() => convertQuoteToEvent(q._id)}
                            className="text-accent hover:underline font-medium"
                          >
                            Convert to Event &amp; Contract
                          </button>
                        ) : (
                          <span className="text-emerald-600">Converted</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'contracts' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 font-medium">Contract #</th>
                <th className="py-2.5 px-4 font-medium">Event &amp; Client</th>
                <th className="py-2.5 px-4 font-medium text-right">Value</th>
                <th className="py-2.5 px-4 font-medium text-right">Deposit Paid / Req</th>
                <th className="py-2.5 px-4 font-medium">Signed By</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                {canWrite && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {contracts.map((c) => (
                <tr key={c._id}>
                  <td className="py-2.5 px-4 font-mono font-semibold">{c.contractNumber}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium">{c.eventName}</div>
                    <div className="text-[11px] text-slate-500">
                      {c.clientName} · {c.eventDate}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold">
                    {format(c.contractValue)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono">
                    {format(c.depositPaid)} / {format(c.depositRequired)}
                  </td>
                  <td className="py-2.5 px-4">{c.signedByClient || 'Awaiting signature'}</td>
                  <td className="py-2.5 px-4 font-medium">{c.status}</td>
                  {canWrite && (
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSignContract(c);
                          setSignName(c.signedByClient || c.clientName);
                          setSignDeposit(c.depositPaid || c.depositRequired);
                        }}
                        className="text-accent hover:underline font-medium"
                      >
                        Sign / Update Deposit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'catalogs' && (
        <div className="space-y-6">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPkgModal(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Catering Package</span>
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {packages.map((p) => (
              <div
                key={p._id}
                className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-slate-500">{p.packageCode} · {p.tier}</span>
                  <span className="font-mono font-semibold text-base">{format(p.pricePerGuest)}/guest</span>
                </div>
                <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{p.name}</div>
                <div className="text-slate-500">
                  {p.serviceStyle} · Min {p.minGuests} guests · Est Cost {format(p.costPerGuest)}/guest
                </div>
                <div className="pt-1 text-slate-600 dark:text-slate-300">
                  {p.includedCourses.join(' · ')}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold">Catering Banquet Menus</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {menus.map((m) => (
                <div key={m._id} className="p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-sm">
                      <span className="font-mono text-xs text-slate-500 mr-2">{m.menuCode}</span>
                      {m.name}
                    </div>
                    <div className="font-mono font-semibold">
                      {format(m.pricePerGuest)}/guest (Food cost {format(m.foodCostPerGuest)})
                    </div>
                  </div>
                  <div className="text-slate-500">
                    {m.cuisineStyle} · {m.courseType}
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">
                    {m.items.map((it) => `${it.course}: ${it.name}${it.dietaryTag ? ` (${it.dietaryTag})` : ''}`).join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'equipment' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setEqModal(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Catering Equipment</span>
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Code</th>
                  <th className="py-2.5 px-4 font-medium">Equipment Item</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium text-right">Available / Total</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rental Rate</th>
                  <th className="py-2.5 px-4 font-medium text-right">Condition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {equipment.map((eq) => (
                  <tr key={eq._id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{eq.itemCode}</td>
                    <td className="py-2.5 px-4 font-medium">{eq.name}</td>
                    <td className="py-2.5 px-4 text-slate-500">{eq.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">
                      {eq.totalQty - eq.allocatedQty} / {eq.totalQty}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">{format(eq.unitRentalRate)}</td>
                    <td className="py-2.5 px-4 text-right">{eq.condition}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CateringEventDetailModal
        eventId={detailEventId}
        onClose={() => setDetailEventId(null)}
        onUpdated={loadAll}
        canWrite={Boolean(canWrite)}
      />

      {/* Modals */}
      <Modal isOpen={eventModal} onClose={() => setEventModal(false)} title="Book Catering Event">
        <form onSubmit={createEvent} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Name</label>
              <input
                type="text"
                required
                value={evName}
                onChange={(e) => setEvName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Client Name</label>
              <input
                type="text"
                required
                value={evClient}
                onChange={(e) => setEvClient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Date</label>
              <input
                type="date"
                value={evDate}
                onChange={(e) => setEvDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Guest Count</label>
              <input
                type="number"
                min={10}
                value={evGuests}
                onChange={(e) => setEvGuests(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Package</label>
            <input
              type="text"
              value={evPkg}
              onChange={(e) => setEvPkg(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Total Value ({symbol})</label>
              <input
                type="number"
                value={evValue}
                onChange={(e) => setEvValue(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Deposit Paid ({symbol})</label>
              <input
                type="number"
                value={evDeposit}
                onChange={(e) => setEvDeposit(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEventModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Event
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={inquiryModal} onClose={() => setInquiryModal(false)} title="Log Catering Inquiry">
        <form onSubmit={createInquiry} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Client Contact</label>
              <input
                type="text"
                required
                value={inqClient}
                onChange={(e) => setInqClient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Organization</label>
              <input
                type="text"
                value={inqOrg}
                onChange={(e) => setInqOrg(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Event Type</label>
              <input
                type="text"
                value={inqType}
                onChange={(e) => setInqType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Date</label>
              <input
                type="date"
                value={inqDate}
                onChange={(e) => setInqDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Estimated Guests</label>
              <input
                type="number"
                value={inqGuests}
                onChange={(e) => setInqGuests(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Budget ({symbol})</label>
              <input
                type="number"
                value={inqBudget}
                onChange={(e) => setInqBudget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setInquiryModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Inquiry
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={quoteModal} onClose={() => setQuoteModal(false)} title="Create Catering Quote">
        <form onSubmit={createQuote} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Client Name</label>
              <input
                type="text"
                required
                value={qtClient}
                onChange={(e) => setQtClient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Event Name</label>
              <input
                type="text"
                required
                value={qtEvent}
                onChange={(e) => setQtEvent(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input
                type="date"
                value={qtDate}
                onChange={(e) => setQtDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Guests</label>
              <input
                type="number"
                value={qtGuests}
                onChange={(e) => setQtGuests(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Price/Guest</label>
              <input
                type="number"
                value={qtUnitPrice}
                onChange={(e) => setQtUnitPrice(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Cost/Guest</label>
              <input
                type="number"
                value={qtUnitCost}
                onChange={(e) => setQtUnitCost(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuoteModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Generate Quote
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(signContract)}
        onClose={() => setSignContract(null)}
        title={`Contract Sign-Off · ${signContract?.contractNumber ?? ''}`}
      >
        <form onSubmit={submitContractSign} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Signed By Client Representative</label>
            <input
              type="text"
              required
              value={signName}
              onChange={(e) => setSignName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Deposit Received ({symbol})</label>
            <input
              type="number"
              step="0.01"
              value={signDeposit}
              onChange={(e) => setSignDeposit(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSignContract(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Record Signature &amp; Deposit
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={pkgModal} onClose={() => setPkgModal(false)} title="Create Catering Package">
        <form onSubmit={createPackage} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Package Name</label>
              <input
                type="text"
                required
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tier</label>
              <select
                value={pkgTier}
                onChange={(e) => setPkgTier(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Essential">Essential</option>
                <option value="Signature">Signature</option>
                <option value="Executive">Executive</option>
                <option value="Royal">Royal</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Price / Guest ({symbol})</label>
              <input
                type="number"
                value={pkgPrice}
                onChange={(e) => setPkgPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Est. Cost / Guest ({symbol})</label>
              <input
                type="number"
                value={pkgCost}
                onChange={(e) => setPkgCost(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPkgModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Package
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={eqModal} onClose={() => setEqModal(false)} title="Add Catering Equipment">
        <form onSubmit={createEquipment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Equipment Name</label>
              <input
                type="text"
                required
                value={eqName}
                onChange={(e) => setEqName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={eqCat}
                onChange={(e) => setEqCat(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Chafing & Heating">Chafing &amp; Heating</option>
                <option value="Tableware & Glass">Tableware &amp; Glass</option>
                <option value="Linen & Decor">Linen &amp; Decor</option>
                <option value="Bar & Beverage">Bar &amp; Beverage</option>
                <option value="Transport & Warmers">Transport &amp; Warmers</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Total Stock Qty</label>
              <input
                type="number"
                min={1}
                value={eqTotal}
                onChange={(e) => setEqTotal(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Rental Rate ({symbol})</label>
              <input
                type="number"
                value={eqRate}
                onChange={(e) => setEqRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEqModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Equipment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
