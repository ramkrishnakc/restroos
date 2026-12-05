import type { PaginationMeta } from '@restro/shared';
import { Eye, Plus, Truck, UserCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DeliveryDetailModal } from '../components/delivery/DeliveryDetailModal';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectAuthUser } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface DeliveryRow {
  _id: string;
  trackingCode: string;
  orderNumber: string;
  customerName: string;
  customerPhone?: string;
  deliveryAddress: string;
  provider: string;
  partnerId?: string;
  driverId?: string;
  riderName: string;
  etaMinutes: number;
  deliveryFee: number;
  orderTotal: number;
  priority: string;
  status: string;
}

interface DriverItem {
  _id: string;
  driverCode: string;
  fullName: string;
  phone: string;
  email?: string;
  vehicleType: 'Motorbike' | 'Scooter' | 'E-Bike' | 'Car' | 'Van';
  vehiclePlate: string;
  zone: string;
  status: 'Available' | 'On Delivery' | 'Break' | 'Offline';
  activeJobCount: number;
  completedCount: number;
  onTimeRate: number;
  rating: number;
  currentLocationLabel: string;
}

interface PartnerItem {
  _id: string;
  partnerCode: string;
  name: string;
  partnerType: 'Internal Fleet' | 'Aggregator' | '3P Courier';
  commissionPct: number;
  avgPickupMinutes: number;
  slaMinutes: number;
  supportPhone?: string;
  webhookEndpoint?: string;
  status: 'Connected' | 'Paused' | 'Maintenance';
  isActive: boolean;
}

interface DashboardPayload {
  summary: {
    totalJobs: number;
    activeCount: number;
    unassignedCount: number;
    deliveredCount: number;
    failedCount: number;
    onTimeRate: number;
    avgEtaMinutes: number;
    availableDrivers: number;
    onDeliveryDrivers: number;
    totalDrivers: number;
    connectedPartners: number;
    deliveryFeeTotal: number;
    orderVolumeTotal: number;
  };
  stageCounts: Array<{ stage: string; count: number }>;
  byPartner: Array<{
    partnerId: string;
    name: string;
    partnerType: string;
    commissionPct: number;
    totalOrders: number;
    activeOrders: number;
    deliveredOrders: number;
    status: string;
  }>;
  activeDispatches: DeliveryRow[];
}

export function DeliveryPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const user = useAppSelector(selectAuthUser);
  const { format, symbol } = useCurrency();
  const canWrite =
    user?.permissions?.includes('delivery:write') ||
    user?.permissions?.includes('platform:manage');

  const [tab, setTab] = useState<'dashboard' | 'orders' | 'tracking' | 'drivers' | 'partners'>('dashboard');
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [rows, setRows] = useState<DeliveryRow[]>([]);
  const [liveJobs, setLiveJobs] = useState<DeliveryRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [partners, setPartners] = useState<PartnerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [driverFilter, setDriverFilter] = useState('All');
  const [providerFilter, setProviderFilter] = useState('All');
  const [trackingQuery, setTrackingQuery] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [detailId, setDetailId] = useState<string | null>(null);
  const [newJobModal, setNewJobModal] = useState(false);
  const [assignModal, setAssignModal] = useState<DeliveryRow | null>(null);
  const [driverModal, setDriverModal] = useState(false);
  const [editingDriver, setEditingDriver] = useState<DriverItem | null>(null);
  const [partnerModal, setPartnerModal] = useState(false);
  const [editingPartner, setEditingPartner] = useState<PartnerItem | null>(null);

  // Create job form
  const [jobCustomer, setJobCustomer] = useState('');
  const [jobPhone, setJobPhone] = useState('');
  const [jobAddress, setJobAddress] = useState('');
  const [jobProvider, setJobProvider] = useState('RestroOS Fleet');
  const [jobPriority, setJobPriority] = useState<'Standard' | 'Priority' | 'VIP'>('Standard');
  const [jobTotal, setJobTotal] = useState(45);
  const [jobFee, setJobFee] = useState(4.5);

  // Assign form
  const [assignDriverId, setAssignDriverId] = useState('');
  const [assignPartnerId, setAssignPartnerId] = useState('');
  const [assignEta, setAssignEta] = useState(20);

  // Driver form
  const [drvName, setDrvName] = useState('');
  const [drvPhone, setDrvPhone] = useState('');
  const [drvEmail, setDrvEmail] = useState('');
  const [drvVehicle, setDrvVehicle] = useState<DriverItem['vehicleType']>('Motorbike');
  const [drvPlate, setDrvPlate] = useState('');
  const [drvZone, setDrvZone] = useState('Central Zone');
  const [drvLocation, setDrvLocation] = useState('Main Dispatch Bay');

  // Partner form
  const [prtName, setPrtName] = useState('');
  const [prtType, setPrtType] = useState<PartnerItem['partnerType']>('Aggregator');
  const [prtComm, setPrtComm] = useState(15);
  const [prtPickup, setPrtPickup] = useState(12);
  const [prtSla, setPrtSla] = useState(35);
  const [prtPhone, setPrtPhone] = useState('');
  const [prtWebhook, setPrtWebhook] = useState('');

  const loadAll = () => {
    setLoading(true);
    setErrorMsg('');
    Promise.all([
      apiClient.get('/operations/deliveries/dashboard', { params: { branchId: branchId || undefined } }),
      apiClient.get('/operations/deliveries', {
        params: {
          page,
          limit: 12,
          search: search || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          driverId: driverFilter !== 'All' ? driverFilter : undefined,
          provider: providerFilter !== 'All' ? providerFilter : undefined,
          sortBy,
          sortOrder,
          branchId: branchId || undefined,
        },
      }),
      apiClient.get('/operations/deliveries', {
        params: {
          page: 1,
          limit: 50,
          status: 'Active',
          branchId: branchId || undefined,
        },
      }),
      apiClient.get('/operations/deliveries/drivers', { params: { branchId: branchId || undefined } }),
      apiClient.get('/operations/deliveries/partners'),
    ])
      .then(([dashRes, listRes, liveRes, drvRes, prtRes]) => {
        setDashboard(dashRes.data);
        setRows(listRes.data.items ?? []);
        setMeta(listRes.data.meta);
        setLiveJobs(liveRes.data.items ?? []);
        setDrivers(drvRes.data.items ?? []);
        setPartners(prtRes.data.items ?? []);
      })
      .catch((err) =>
        setErrorMsg(err?.response?.data?.message || 'Unable to load delivery operations data.')
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, [page, search, statusFilter, driverFilter, providerFilter, sortBy, sortOrder, branchId, tenant?._id]);

  const handleCreateJob = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiClient.post('/operations/deliveries', {
        branchId: branchId || undefined,
        customerName: jobCustomer,
        customerPhone: jobPhone,
        deliveryAddress: jobAddress,
        provider: jobProvider,
        priority: jobPriority,
        orderTotal: jobTotal,
        deliveryFee: jobFee,
      });
      setNewJobModal(false);
      setJobCustomer('');
      setJobPhone('');
      setJobAddress('');
      loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to create delivery dispatch.');
    }
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignModal) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/deliveries/${assignModal._id}/assign`, {
        driverId: assignDriverId || undefined,
        partnerId: assignPartnerId || undefined,
        etaMinutes: assignEta,
      });
      setAssignModal(null);
      loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to assign driver/partner.');
    }
  };

  const quickTrackStage = async (
    jobId: string,
    nextStatus: 'Picked Up' | 'Out for Delivery' | 'Delivered'
  ) => {
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/deliveries/${jobId}/track`, { status: nextStatus });
      loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to advance delivery stage.');
    }
  };

  const openCreateDriver = () => {
    setEditingDriver(null);
    setDrvName('');
    setDrvPhone('');
    setDrvEmail('');
    setDrvVehicle('Motorbike');
    setDrvPlate('');
    setDrvZone('Central Zone');
    setDrvLocation('Main Dispatch Bay');
    setDriverModal(true);
  };

  const openEditDriver = (d: DriverItem) => {
    setEditingDriver(d);
    setDrvName(d.fullName);
    setDrvPhone(d.phone);
    setDrvEmail(d.email || '');
    setDrvVehicle(d.vehicleType);
    setDrvPlate(d.vehiclePlate || '');
    setDrvZone(d.zone || 'Central Zone');
    setDrvLocation(d.currentLocationLabel || 'Main Dispatch Bay');
    setDriverModal(true);
  };

  const handleSaveDriver = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      if (editingDriver) {
        await apiClient.patch(`/operations/deliveries/drivers/${editingDriver._id}`, {
          fullName: drvName,
          phone: drvPhone,
          email: drvEmail,
          vehicleType: drvVehicle,
          vehiclePlate: drvPlate,
          zone: drvZone,
          currentLocationLabel: drvLocation,
        });
      } else {
        await apiClient.post('/operations/deliveries/drivers', {
          branchId: branchId || undefined,
          fullName: drvName,
          phone: drvPhone,
          email: drvEmail,
          vehicleType: drvVehicle,
          vehiclePlate: drvPlate,
          zone: drvZone,
        });
      }
      setDriverModal(false);
      setEditingDriver(null);
      loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to save driver.');
    }
  };

  const toggleDriverStatus = async (d: DriverItem, nextStatus: DriverItem['status']) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/deliveries/drivers/${d._id}`, { status: nextStatus });
      loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to update driver status.');
    }
  };

  const openCreatePartner = () => {
    setEditingPartner(null);
    setPrtName('');
    setPrtType('Aggregator');
    setPrtComm(15);
    setPrtPickup(12);
    setPrtSla(35);
    setPrtPhone('');
    setPrtWebhook('');
    setPartnerModal(true);
  };

  const openEditPartner = (p: PartnerItem) => {
    setEditingPartner(p);
    setPrtName(p.name);
    setPrtType(p.partnerType);
    setPrtComm(p.commissionPct);
    setPrtPickup(p.avgPickupMinutes || 12);
    setPrtSla(p.slaMinutes);
    setPrtPhone(p.supportPhone || '');
    setPrtWebhook(p.webhookEndpoint || '');
    setPartnerModal(true);
  };

  const handleSavePartner = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      if (editingPartner) {
        await apiClient.patch(`/operations/deliveries/partners/${editingPartner._id}`, {
          name: prtName,
          partnerType: prtType,
          commissionPct: prtComm,
          avgPickupMinutes: prtPickup,
          slaMinutes: prtSla,
          supportPhone: prtPhone,
          webhookEndpoint: prtWebhook,
        });
      } else {
        await apiClient.post('/operations/deliveries/partners', {
          name: prtName,
          partnerType: prtType,
          commissionPct: prtComm,
          avgPickupMinutes: prtPickup,
          slaMinutes: prtSla,
          supportPhone: prtPhone,
          webhookEndpoint: prtWebhook,
        });
      }
      setPartnerModal(false);
      setEditingPartner(null);
      loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to save delivery partner.');
    }
  };

  const togglePartnerStatus = async (p: PartnerItem) => {
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/deliveries/partners/${p._id}`, {
        status: p.status === 'Connected' ? 'Paused' : 'Connected',
        isActive: p.status !== 'Connected',
      });
      loadAll();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to update partner status.');
    }
  };

  const filteredLiveJobs = liveJobs.filter((j) => {
    if (!trackingQuery.trim()) return true;
    const q = trackingQuery.toLowerCase();
    return (
      (j.trackingCode || '').toLowerCase().includes(q) ||
      (j.orderNumber || '').toLowerCase().includes(q) ||
      (j.customerName || '').toLowerCase().includes(q) ||
      (j.riderName || '').toLowerCase().includes(q)
    );
  });

  const s = dashboard?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Delivery Command & Dispatch"
        subtitle="Manage delivery orders, live courier tracking, driver roster, and 3P delivery partners."
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openCreateDriver}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Add Driver</span>
              </button>
              <button
                type="button"
                onClick={() => setNewJobModal(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Dispatch</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {errorMsg && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            ['dashboard', 'Delivery Dashboard'],
            ['orders', 'Orders & Assignment'],
            ['tracking', `Live Tracking (${liveJobs.length})`],
            ['drivers', `Delivery Drivers (${drivers.length})`],
            ['partners', `Delivery Partners (${partners.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg ${
              tab === key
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
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Active Dispatches</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">{s.activeCount}</div>
              <div className="mt-1 text-xs text-slate-500">
                {s.unassignedCount} pending assignment · {s.avgEtaMinutes}m avg ETA
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Fleet Readiness</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-emerald-600">
                {s.availableDrivers} / {s.totalDrivers}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {s.onDeliveryDrivers} currently en route
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Delivery SLA Rate</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">{s.onTimeRate}%</div>
              <div className="mt-1 text-xs text-slate-500">
                {s.deliveredCount} delivered · {s.failedCount} failed
              </div>
            </div>
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Dispatch Volume</div>
              <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums">
                {format(s.orderVolumeTotal)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Fees {format(s.deliveryFeeTotal)} · {s.connectedPartners} partners
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold">Partner &amp; Aggregator Throughput</h2>
              </div>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4 font-medium">Partner</th>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium text-right">Fee %</th>
                    <th className="py-2.5 px-4 font-medium text-right">Orders</th>
                    <th className="py-2.5 px-4 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {(dashboard?.byPartner ?? []).map((p) => (
                    <tr key={p.partnerId}>
                      <td className="py-2.5 px-4 font-medium">{p.name}</td>
                      <td className="py-2.5 px-4 text-slate-500">{p.partnerType}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{p.commissionPct}%</td>
                      <td className="py-2.5 px-4 text-right font-mono">
                        {p.totalOrders} ({p.activeOrders} live)
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium text-emerald-600">{p.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Live Dispatch Queue</h2>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Open full queue
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {(dashboard?.activeDispatches ?? []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">No active deliveries right now.</div>
                ) : (
                  dashboard?.activeDispatches.map((job) => (
                    <div key={job._id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-medium">
                          <span className="font-mono">{job.trackingCode || job.orderNumber}</span> · {job.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {job.riderName} ({job.provider}) · {job.deliveryAddress}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailId(job._id)}
                        className="inline-flex items-center gap-1 text-accent hover:underline font-medium shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs">
            <div>
              <label className="text-[11px] text-slate-500 mr-2">Driver:</label>
              <select
                value={driverFilter}
                onChange={(e) => {
                  setDriverFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Drivers</option>
                {drivers.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-slate-500 mr-2">Partner Channel:</label>
              <select
                value={providerFilter}
                onChange={(e) => {
                  setProviderFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Partners</option>
                {partners.map((p) => (
                  <option key={p._id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DataTable
            rows={rows}
            rowKey={(r) => r._id}
            loading={loading}
            search={search}
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            searchPlaceholder="Search tracking #, order #, customer, address, or driver..."
            filterOptions={[
              'All',
              'Active',
              'Pending Pickup',
              'Assigned',
              'Picked Up',
              'Out for Delivery',
              'Delivered',
              'Failed',
              'Cancelled',
            ]}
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
                key: 'trackingCode',
                label: 'Tracking / Order',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="font-mono font-semibold">{r.trackingCode || r.orderNumber}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {r.orderNumber} · {r.priority}
                    </div>
                  </div>
                ),
              },
              {
                key: 'customerName',
                label: 'Customer & Dropoff',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="font-medium">{r.customerName}</div>
                    <div className="text-xs text-slate-500">{r.deliveryAddress}</div>
                  </div>
                ),
              },
              {
                key: 'riderName',
                label: 'Driver & Partner',
                sortable: true,
                render: (r) => (
                  <div>
                    <div className="font-medium">{r.riderName}</div>
                    <div className="text-[11px] text-slate-500">{r.provider}</div>
                  </div>
                ),
              },
              {
                key: 'etaMinutes',
                label: 'ETA',
                align: 'right',
                sortable: true,
                render: (r) => <span className="font-mono">{r.etaMinutes} min</span>,
              },
              {
                key: 'orderTotal',
                label: 'Order / Fee',
                align: 'right',
                sortable: true,
                render: (r) => (
                  <span className="font-mono tabular-nums">
                    {format(r.orderTotal)} / {format(r.deliveryFee)}
                  </span>
                ),
              },
              {
                key: 'status',
                label: 'Stage',
                sortable: true,
                render: (r) => (
                  <span
                    className={`text-xs font-medium ${
                      r.status === 'Delivered'
                        ? 'text-emerald-600'
                        : r.status === 'Failed' || r.status === 'Cancelled'
                          ? 'text-red-600'
                          : 'text-amber-600'
                    }`}
                  >
                    {r.status}
                  </span>
                ),
              },
              {
                key: 'actions',
                label: 'Actions',
                align: 'right',
                render: (r) => (
                  <div className="inline-flex items-center gap-3">
                    {canWrite && !['Delivered', 'Cancelled', 'Failed'].includes(r.status) && (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignModal(r);
                          setAssignDriverId(
                            r.driverId || drivers.find((d) => d.status === 'Available')?._id || ''
                          );
                          setAssignPartnerId(r.partnerId || '');
                          setAssignEta(r.etaMinutes || 20);
                        }}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Assign
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailId(r._id)}
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      Detail / Track
                    </button>
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {tab === 'tracking' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs">
            <div className="font-medium text-slate-700 dark:text-slate-300">
              Showing {filteredLiveJobs.length} active in-flight dispatches
            </div>
            <input
              type="text"
              value={trackingQuery}
              onChange={(e) => setTrackingQuery(e.target.value)}
              placeholder="Filter by tracking #, order #, customer, or rider..."
              className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg min-w-[240px]"
            />
          </div>
          {filteredLiveJobs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No active dispatches match your filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredLiveJobs.map((job) => (
                <div
                  key={job._id}
                  className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-mono font-semibold text-sm">
                        {job.trackingCode || job.orderNumber} · {job.customerName}
                      </div>
                      <div className="text-xs text-slate-500">{job.deliveryAddress}</div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-semibold text-amber-600">{job.status}</span>
                      <div className="text-[11px] font-mono text-slate-500">
                        ETA {job.etaMinutes} min · {job.priority}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span>
                      <Truck className="w-3.5 h-3.5 inline mr-1" />
                      {job.riderName} ({job.provider})
                    </span>
                    <div className="inline-flex items-center gap-2">
                      {canWrite && job.status === 'Assigned' && (
                        <button
                          type="button"
                          onClick={() => quickTrackStage(job._id, 'Picked Up')}
                          className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Picked Up
                        </button>
                      )}
                      {canWrite && job.status === 'Picked Up' && (
                        <button
                          type="button"
                          onClick={() => quickTrackStage(job._id, 'Out for Delivery')}
                          className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          En Route
                        </button>
                      )}
                      {canWrite && job.status === 'Out for Delivery' && (
                        <button
                          type="button"
                          onClick={() => quickTrackStage(job._id, 'Delivered')}
                          className="px-2 py-1 bg-emerald-600 text-white rounded hover:bg-emerald-700 font-medium"
                        >
                          Mark Delivered
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDetailId(job._id)}
                        className="font-medium text-accent hover:underline"
                      >
                        Detail / POD &rarr;
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'drivers' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Code</th>
                  <th className="py-2.5 px-4 font-medium">Driver</th>
                  <th className="py-2.5 px-4 font-medium">Vehicle &amp; Zone</th>
                  <th className="py-2.5 px-4 font-medium text-right">Active / Done</th>
                  <th className="py-2.5 px-4 font-medium text-right">On-Time / Rating</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                  {canWrite && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {drivers.map((d) => (
                  <tr key={d._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold">{d.driverCode}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{d.fullName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {d.phone} {d.email ? `· ${d.email}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div>
                        {d.vehicleType} {d.vehiclePlate ? `· ${d.vehiclePlate}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {d.zone} · {d.currentLocationLabel}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {d.activeJobCount} live · {d.completedCount} done
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {d.onTimeRate}% · {d.rating}★
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {canWrite ? (
                        <select
                          value={d.status}
                          onChange={(e) =>
                            toggleDriverStatus(d, e.target.value as DriverItem['status'])
                          }
                          className="px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
                        >
                          <option value="Available">Available</option>
                          <option value="On Delivery">On Delivery</option>
                          <option value="Break">Break</option>
                          <option value="Offline">Offline</option>
                        </select>
                      ) : (
                        <span>{d.status}</span>
                      )}
                    </td>
                    {canWrite && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEditDriver(d)}
                          className="text-accent hover:underline font-medium"
                        >
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'partners' && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={openCreatePartner}
                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Delivery Partner</span>
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Code</th>
                  <th className="py-2.5 px-4 font-medium">Partner Name</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium text-right">Commission</th>
                  <th className="py-2.5 px-4 font-medium text-right">Pickup / SLA</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                  {canWrite && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {partners.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold">{p.partnerCode}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{p.name}</div>
                      {p.supportPhone && (
                        <div className="text-[11px] text-slate-500 font-mono">{p.supportPhone}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500">{p.partnerType}</td>
                    <td className="py-2.5 px-4 text-right font-mono">{p.commissionPct}%</td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {p.avgPickupMinutes || 12}m / {p.slaMinutes}m
                    </td>
                    <td className="py-2.5 px-4 text-right font-medium">
                      <span className={p.status === 'Connected' ? 'text-emerald-600' : 'text-amber-600'}>
                        {p.status}
                      </span>
                    </td>
                    {canWrite && (
                      <td className="py-2.5 px-4 text-right space-x-3">
                        <button
                          type="button"
                          onClick={() => openEditPartner(p)}
                          className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePartnerStatus(p)}
                          className="text-accent hover:underline font-medium"
                        >
                          {p.status === 'Connected' ? 'Pause' : 'Reconnect'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <DeliveryDetailModal
        deliveryId={detailId}
        onClose={() => setDetailId(null)}
        onUpdated={loadAll}
        drivers={drivers}
        partners={partners}
        canWrite={Boolean(canWrite)}
      />

      <Modal isOpen={newJobModal} onClose={() => setNewJobModal(false)} title="Create Delivery Dispatch">
        <form onSubmit={handleCreateJob} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Customer Name</label>
              <input
                type="text"
                required
                value={jobCustomer}
                onChange={(e) => setJobCustomer(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Customer Phone</label>
              <input
                type="text"
                value={jobPhone}
                onChange={(e) => setJobPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Delivery Address</label>
            <input
              type="text"
              required
              value={jobAddress}
              onChange={(e) => setJobAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Partner</label>
              <select
                value={jobProvider}
                onChange={(e) => setJobProvider(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {partners.map((p) => (
                  <option key={p._id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={jobPriority}
                onChange={(e) => setJobPriority(e.target.value as 'Standard' | 'Priority' | 'VIP')}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Standard">Standard</option>
                <option value="Priority">Priority</option>
                <option value="VIP">VIP</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Order Total ({symbol})</label>
              <input
                type="number"
                step="0.01"
                value={jobTotal}
                onChange={(e) => setJobTotal(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Delivery Fee ({symbol})</label>
              <input
                type="number"
                step="0.01"
                value={jobFee}
                onChange={(e) => setJobFee(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewJobModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Queue Dispatch
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(assignModal)}
        onClose={() => setAssignModal(null)}
        title={`Assign Dispatch · ${assignModal?.orderNumber ?? ''}`}
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Delivery Driver</label>
            <select
              value={assignDriverId}
              onChange={(e) => setAssignDriverId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="">Select Driver...</option>
              {drivers.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.fullName} ({d.vehicleType} · {d.status})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Delivery Partner</label>
              <select
                value={assignPartnerId}
                onChange={(e) => setAssignPartnerId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Keep Current ({assignModal?.provider})</option>
                {partners.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">ETA (Minutes)</label>
              <input
                type="number"
                min={5}
                max={120}
                value={assignEta}
                onChange={(e) => setAssignEta(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssignModal(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Confirm Assignment
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={driverModal}
        onClose={() => {
          setDriverModal(false);
          setEditingDriver(null);
        }}
        title={editingDriver ? `Edit Driver · ${editingDriver.driverCode}` : 'Onboard Delivery Driver'}
      >
        <form onSubmit={handleSaveDriver} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input
                type="text"
                required
                value={drvName}
                onChange={(e) => setDrvName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input
                type="text"
                required
                value={drvPhone}
                onChange={(e) => setDrvPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input
                type="email"
                value={drvEmail}
                onChange={(e) => setDrvEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Vehicle</label>
              <select
                value={drvVehicle}
                onChange={(e) => setDrvVehicle(e.target.value as DriverItem['vehicleType'])}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Motorbike">Motorbike</option>
                <option value="E-Bike">E-Bike</option>
                <option value="Scooter">Scooter</option>
                <option value="Car">Car</option>
                <option value="Van">Van</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Plate #</label>
              <input
                type="text"
                value={drvPlate}
                onChange={(e) => setDrvPlate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Zone</label>
              <input
                type="text"
                value={drvZone}
                onChange={(e) => setDrvZone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          {editingDriver && (
            <div>
              <label className="block text-xs font-medium mb-1">Current Dispatch Bay / Location</label>
              <input
                type="text"
                value={drvLocation}
                onChange={(e) => setDrvLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDriverModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingDriver ? 'Save Driver Changes' : 'Save Driver'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={partnerModal}
        onClose={() => {
          setPartnerModal(false);
          setEditingPartner(null);
        }}
        title={editingPartner ? `Edit Partner · ${editingPartner.partnerCode}` : 'Add Delivery Partner'}
      >
        <form onSubmit={handleSavePartner} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Partner Name</label>
              <input
                type="text"
                required
                value={prtName}
                onChange={(e) => setPrtName(e.target.value)}
                placeholder="Wolt / Foodmandu / Grab"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Channel Type</label>
              <select
                value={prtType}
                onChange={(e) => setPrtType(e.target.value as PartnerItem['partnerType'])}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Aggregator">Aggregator</option>
                <option value="3P Courier">3P Courier</option>
                <option value="Internal Fleet">Internal Fleet</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Commission (%)</label>
              <input
                type="number"
                step="0.5"
                value={prtComm}
                onChange={(e) => setPrtComm(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Avg Pickup (min)</label>
              <input
                type="number"
                min={3}
                value={prtPickup}
                onChange={(e) => setPrtPickup(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target SLA (min)</label>
              <input
                type="number"
                min={10}
                value={prtSla}
                onChange={(e) => setPrtSla(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Support Phone</label>
              <input
                type="text"
                value={prtPhone}
                onChange={(e) => setPrtPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Webhook Endpoint</label>
              <input
                type="text"
                value={prtWebhook}
                onChange={(e) => setPrtWebhook(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPartnerModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingPartner ? 'Save Partner Changes' : 'Save Partner'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
