import {
  KPI_CATALOG,
  RoleKey,
  type CustomTargetKpi,
  type DashboardKpiDefinition,
  type DashboardPreference,
  type PaginationMeta,
} from '@restro/shared';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Building2,
  CalendarClock,
  ChefHat,
  CreditCard,
  FileText,
  Flame,
  Globe,
  LifeBuoy,
  Megaphone,
  Package,
  Plug,
  Plus,
  Shield,
  SlidersHorizontal,
  Store,
  Trash2,
  Truck,
  UserCog,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { isFeatureHidden } from '../config/hiddenFeatures';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import {
  setActiveBranchAction,
  setRolePerspectiveAction,
  switchTenantThunk,
  switchToPlatformModeThunk,
  updateUserAction,
} from '../store/actions';
import {
  selectActiveBranch,
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectHasAllBranchAccess,
  selectIsPlatformMode,
  selectIsSuperAdmin,
  selectRolePerspective,
  selectTenantFeatureMatrix,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface PlatformDashboardSection {
  totalTenants: number;
  activeTenants: number;
  suspendedTenants: number;
  trialTenants: number;
  mrr: number;
  openTickets: number;
  urgentTickets: number;
  activeBroadcasts: number;
  totalUsers: number;
  totalBranches?: number;
  totalOrders?: number;
  systemHealth: string;
  maintenanceMode: boolean;
  recentTickets: Array<{
    _id: string;
    ticketNumber: string;
    tenantName: string;
    subject: string;
    priority: string;
    status: string;
  }>;
  activeBroadcastList: Array<{
    _id: string;
    title: string;
    message: string;
    severity: string;
  }>;
  tenantHealthList: Array<{
    _id: string;
    name: string;
    slug?: string;
    venueType: string;
    currency?: string;
    status: string;
    subscriptionPlan: string;
    monthlyPrice: number;
    branchCount: number;
    userCount: number;
  }>;
}

interface BranchBreakdownRow {
  _id: string;
  name: string;
  code: string;
  status: string;
  managerName?: string;
  seatingCapacity: number;
  isFlagship: boolean;
  orderCount: number;
  revenue: number;
  totalTables: number;
  occupiedTables: number;
  isSelected: boolean;
}

interface DashboardData {
  platformMode?: boolean;
  perspective: string;
  branchScoped: boolean;
  availableKpis: DashboardKpiDefinition[];
  preferences: DashboardPreference;
  platform?: PlatformDashboardSection;
  branchBreakdown?: BranchBreakdownRow[];
  summary: Record<string, number> & {
    totalRevenue: number;
    orderCount: number;
    avgTicket: number;
    branchCount: number;
    userCount: number;
    roleCount: number;
    enabledIntegrations: number;
    occupiedTables: number;
    totalTables: number;
    upcomingReservations: number;
    activeKdsTickets: number;
    productionBatchCount: number;
    cateringEventCount: number;
    lowStockCount: number;
    pendingPoCount: number;
    retailItemCount: number;
    activeStaffCount: number;
    pendingLeaveCount: number;
    totalPayrollPending: number;
    flaggedReconciliations: number;
    capturedPaymentsTotal: number;
    activeDeliveries: number;
    deliveredCount: number;
    onlineOrderCount: number;
    customerCount: number;
  };
  channelBreakdown: Array<{ channel: string; amount: number }>;
  paymentSplit: Array<{ method: string; amount: number }>;
  topItems: Array<{ name: string; qty: number; revenue: number }>;
  recentOrders: Array<{
    _id: string;
    orderNumber: string;
    channel: string;
    serviceType: string;
    totalAmount: number;
    kitchenStatus: string;
    customerName: string;
  }>;
  kdsQueue: Array<{
    _id: string;
    orderNumber: string;
    station: string;
    status: string;
    priority: string;
    items: Array<{ name: string; qty: number }>;
  }>;
  lowStockAlerts: Array<{
    _id: string;
    name: string;
    sku: string;
    currentStock: number;
    reorderLevel: number;
    unit: string;
  }>;
  activeBatches: Array<{
    _id: string;
    batchCode: string;
    productName: string;
    plannedQty: number;
    producedQty: number;
    unit: string;
    status: string;
  }>;
  pendingLeaves: Array<{
    _id: string;
    employeeName: string;
    leaveType: string;
    startDate: string;
    daysCount: number;
    status: string;
  }>;
  activeDeliveryList: Array<{
    _id: string;
    orderNumber: string;
    customerName: string;
    riderName: string;
    etaMinutes: number;
    status: string;
  }>;
  accountHighlights: Array<{
    _id: string;
    code: string;
    name: string;
    accountType: string;
    balance: number;
  }>;
}

interface LedgerOrderRow {
  _id: string;
  orderNumber: string;
  channel: string;
  serviceType: string;
  totalAmount: number;
  kitchenStatus: string;
  customerName: string;
}

const TENANT_PERSPECTIVE_TABS: Array<{ key: RoleKey; label: string }> = [
  { key: RoleKey.TENANT_ADMIN, label: 'Tenant Admin' },
  { key: RoleKey.TENANT_OWNER, label: 'Owner' },
  { key: RoleKey.GENERAL_MANAGER, label: 'GM' },
  { key: RoleKey.CHEF_KITCHEN, label: 'Chef' },
  { key: RoleKey.CASHIER_POS, label: 'Cashier' },
  { key: RoleKey.HR_PAYROLL, label: 'HR & Payroll' },
  { key: RoleKey.DELIVERY_LEAD, label: 'Delivery' },
];

const WIDGET_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'channel_breakdown', label: 'Primary Operations / Channel Board' },
  { id: 'quick_actions', label: 'Operational Quick Actions & Alerts' },
  { id: 'order_ledger', label: 'Live Order Ledger Table' },
  { id: 'platform_health', label: 'Platform Tenant Fleet Snapshot (Super Admin)' },
  { id: 'recent_tickets', label: 'Platform Help Desk & Broadcast Feed (Super Admin)' },
];

const ROLE_BANNER_META: Record<
  string,
  { title: string; subtitle: string; toneClass: string; icon: ReactNode }
> = {
  [RoleKey.SUPER_ADMIN]: {
    title: 'Global Platform Control Plane',
    subtitle: 'Oversee tenants, subscriptions, feature matrices, help desk tickets, broadcasts, and security.',
    toneClass:
      'border-indigo-200 dark:border-indigo-900 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-100',
    icon: <Shield className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
  },
  [RoleKey.TENANT_OWNER]: {
    title: 'Company Ownership & Multi-Branch Financial Portfolio',
    subtitle: 'Consolidated revenue, branch-by-branch P&L pulse, payroll liability, and capital oversight.',
    toneClass:
      'border-emerald-200 dark:border-emerald-900 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100',
    icon: <Building2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
  },
  [RoleKey.TENANT_ADMIN]: {
    title: 'Tenant Workspace Governance & Infrastructure',
    subtitle: 'Manage all branches, user onboarding, custom RBAC matrices, integrations, and tax compliance.',
    toneClass:
      'border-violet-200 dark:border-violet-900 bg-violet-50/80 dark:bg-violet-950/40 text-violet-950 dark:text-violet-100',
    icon: <UserCog className="w-5 h-5 text-violet-600 dark:text-violet-400" />,
  },
  [RoleKey.GENERAL_MANAGER]: {
    title: 'Branch Floor & Shift Operations Command',
    subtitle: 'Supervise active dining tables, guest reservations, kitchen queue SLA, and branch shift closeouts.',
    toneClass:
      'border-sky-200 dark:border-sky-900 bg-sky-50/80 dark:bg-sky-950/40 text-sky-950 dark:text-sky-100',
    icon: <UtensilsCrossed className="w-5 h-5 text-sky-600 dark:text-sky-400" />,
  },
  [RoleKey.CHEF_KITCHEN]: {
    title: 'Culinary, Commissary & Inventory Prep Station',
    subtitle: 'Live KDS ticket queue, bakery production batches, catering schedules, and low-stock reorders.',
    toneClass:
      'border-orange-200 dark:border-orange-900 bg-orange-50/80 dark:bg-orange-950/40 text-orange-950 dark:text-orange-100',
    icon: <ChefHat className="w-5 h-5 text-orange-600 dark:text-orange-400" />,
  },
  [RoleKey.CASHIER_POS]: {
    title: 'Front-of-House Counter POS & Guest Checkout',
    subtitle: 'Fast order entry, card/cash tender splits, floor table billing, retail items, and loyalty guests.',
    toneClass:
      'border-teal-200 dark:border-teal-900 bg-teal-50/80 dark:bg-teal-950/40 text-teal-950 dark:text-teal-100',
    icon: <CreditCard className="w-5 h-5 text-teal-600 dark:text-teal-400" />,
  },
  [RoleKey.HR_PAYROLL]: {
    title: 'People Operations, Leave Approvals & Financial Ledger',
    subtitle: 'Approve staff leave requests, manage payroll disbursements, chart of accounts, and shift reconciliations.',
    toneClass:
      'border-rose-200 dark:border-rose-900 bg-rose-50/80 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100',
    icon: <Wallet className="w-5 h-5 text-rose-600 dark:text-rose-400" />,
  },
  [RoleKey.DELIVERY_LEAD]: {
    title: 'Fleet Dispatch & Online Aggregator Logistics',
    subtitle: 'Coordinate delivery riders, monitor ETAs, and process incoming UberEats, DoorDash, and direct orders.',
    toneClass:
      'border-cyan-200 dark:border-cyan-900 bg-cyan-50/80 dark:bg-cyan-950/40 text-cyan-950 dark:text-cyan-100',
    icon: <Truck className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />,
  },
  CUSTOM: {
    title: 'Branch Custom Role Workspace',
    subtitle: 'Focused branch dashboard tailored dynamically to your assigned RBAC permissions.',
    toneClass:
      'border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/60 text-slate-900 dark:text-slate-100',
    icon: <Store className="w-5 h-5 text-slate-600 dark:text-slate-400" />,
  },
};

function resolveMetricValue(data: DashboardData | null, metricKey: string): unknown {
  if (!data) return undefined;
  const [root, field] = metricKey.split('.');
  if (root === 'summary' && field) return data.summary?.[field];
  if (root === 'platform' && field) return (data.platform as unknown as Record<string, unknown>)?.[field];
  return undefined;
}

export function DashboardPage() {
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectAuthUser);
  const tenant = useAppSelector(selectActiveTenant);
  const activeBranch = useAppSelector(selectActiveBranch);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const perspective = useAppSelector(selectRolePerspective);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const isPlatformMode = useAppSelector(selectIsPlatformMode);
  const hasAllBranchAccess = useAppSelector(selectHasAllBranchAccess);
  const featureMatrix = useAppSelector(selectTenantFeatureMatrix);
  const { format } = useCurrency();

  const userPerms = useMemo(() => new Set(user?.permissions ?? []), [user?.permissions]);
  const canReadPos = !isPlatformMode && (isSuperAdmin || (userPerms.has('pos:read') && featureMatrix.pos !== false));

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const [ledgerRows, setLedgerRows] = useState<LedgerOrderRow[]>([]);
  const [ledgerMeta, setLedgerMeta] = useState<PaginationMeta>();
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerStatus, setLedgerStatus] = useState('All');
  const [ledgerSortBy, setLedgerSortBy] = useState('createdAt');
  const [ledgerSortOrder, setLedgerSortOrder] = useState<'asc' | 'desc'>('desc');

  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [draftPref, setDraftPref] = useState<DashboardPreference>({
    hiddenKpis: [],
    kpiOrder: [],
    hiddenWidgets: [],
    customKpis: [],
  });
  const [newCustomKpi, setNewCustomKpi] = useState<{
    label: string;
    metricKey: string;
    targetValue: number;
    targetDirection: 'gte' | 'lte';
  }>({
    label: '',
    metricKey: 'summary.totalRevenue',
    targetValue: 1000,
    targetDirection: 'gte',
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  const effectiveRequestPerspective = isPlatformMode
    ? RoleKey.SUPER_ADMIN
    : perspective === RoleKey.SUPER_ADMIN && isSuperAdmin
      ? RoleKey.TENANT_ADMIN
      : perspective;

  const loadDashboard = useCallback(() => {
    setLoading(true);
    apiClient
      .get('/finance/dashboard', {
        params: {
          branchId: isPlatformMode ? undefined : activeBranchId || undefined,
          perspective: effectiveRequestPerspective,
        },
      })
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [activeBranchId, effectiveRequestPerspective, isPlatformMode, tenant?._id]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const hiddenWidgets = data?.preferences?.hiddenWidgets ?? [];
  const activePerspective = isPlatformMode ? RoleKey.SUPER_ADMIN : data?.perspective ?? effectiveRequestPerspective;
  const showOrderLedger =
    !isPlatformMode &&
    activePerspective !== RoleKey.CHEF_KITCHEN &&
    activePerspective !== RoleKey.HR_PAYROLL &&
    canReadPos &&
    !hiddenWidgets.includes('order_ledger');

  useEffect(() => {
    if (!showOrderLedger) {
      setLedgerRows([]);
      return;
    }
    setLedgerLoading(true);
    apiClient
      .get('/operations/orders', {
        params: {
          branchId: activeBranchId || undefined,
          page: ledgerPage,
          limit: 8,
          search: ledgerSearch || undefined,
          status: ledgerStatus !== 'All' ? ledgerStatus : undefined,
          sortBy: ledgerSortBy,
          sortOrder: ledgerSortOrder,
        },
      })
      .then((res) => {
        setLedgerRows(res.data.items ?? []);
        setLedgerMeta(res.data.meta);
      })
      .finally(() => setLedgerLoading(false));
  }, [
    showOrderLedger,
    activeBranchId,
    tenant?._id,
    ledgerPage,
    ledgerSearch,
    ledgerStatus,
    ledgerSortBy,
    ledgerSortOrder,
  ]);

  const handleLedgerSort = (field: string) => {
    if (ledgerSortBy === field) {
      setLedgerSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setLedgerSortBy(field);
      setLedgerSortOrder('asc');
    }
    setLedgerPage(1);
  };

  const openCustomizeModal = () => {
    if (!data) return;
    const availableIds = data.availableKpis.map((k) => k.id);
    const existingOrder = data.preferences?.kpiOrder?.length ? data.preferences.kpiOrder : availableIds;
    setDraftPref({
      hiddenKpis: [...(data.preferences?.hiddenKpis ?? [])],
      kpiOrder: Array.from(new Set([...existingOrder, ...availableIds])),
      hiddenWidgets: [...(data.preferences?.hiddenWidgets ?? [])],
      customKpis: [...(data.preferences?.customKpis ?? [])],
    });
    const firstMetric = data.availableKpis[0]?.metricKey ?? 'summary.totalRevenue';
    setNewCustomKpi({ label: '', metricKey: firstMetric, targetValue: 100, targetDirection: 'gte' });
    setCustomizeOpen(true);
  };

  const toggleDraftKpi = (id: string) => {
    setDraftPref((prev) => ({
      ...prev,
      hiddenKpis: prev.hiddenKpis.includes(id)
        ? prev.hiddenKpis.filter((k) => k !== id)
        : [...prev.hiddenKpis, id],
    }));
  };

  const moveDraftKpi = (id: string, dir: -1 | 1) => {
    setDraftPref((prev) => {
      const idx = prev.kpiOrder.indexOf(id);
      if (idx < 0) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.kpiOrder.length) return prev;
      const nextOrder = [...prev.kpiOrder];
      [nextOrder[idx], nextOrder[nextIdx]] = [nextOrder[nextIdx], nextOrder[idx]];
      return { ...prev, kpiOrder: nextOrder };
    });
  };

  const toggleDraftWidget = (id: string) => {
    setDraftPref((prev) => ({
      ...prev,
      hiddenWidgets: prev.hiddenWidgets.includes(id)
        ? prev.hiddenWidgets.filter((w) => w !== id)
        : [...prev.hiddenWidgets, id],
    }));
  };

  const addCustomTarget = () => {
    if (!newCustomKpi.label.trim()) return;
    const created: CustomTargetKpi = {
      id: `custom_${Date.now()}`,
      label: newCustomKpi.label.trim(),
      metricKey: newCustomKpi.metricKey,
      targetValue: Number(newCustomKpi.targetValue) || 0,
      targetDirection: newCustomKpi.targetDirection,
    };
    setDraftPref((prev) => ({
      ...prev,
      customKpis: [...prev.customKpis, created],
    }));
    setNewCustomKpi((prev) => ({ ...prev, label: '' }));
  };

  const savePreferences = async () => {
    setSavingPrefs(true);
    try {
      const res = await apiClient.put('/finance/dashboard/preferences', {
        perspective: activePerspective,
        hiddenKpis: draftPref.hiddenKpis,
        kpiOrder: draftPref.kpiOrder,
        hiddenWidgets: draftPref.hiddenWidgets,
        customKpis: draftPref.customKpis,
      });
      if (res.data?.preferences) {
        setData((prev) => (prev ? { ...prev, preferences: res.data.preferences } : prev));
        dispatch(
          updateUserAction({
            dashboardConfigs: {
              ...(user?.dashboardConfigs ?? {}),
              [activePerspective]: res.data.preferences,
            },
          }),
        );
      }
      setCustomizeOpen(false);
    } finally {
      setSavingPrefs(false);
    }
  };

  const orderedVisibleKpis = useMemo(() => {
    if (!data) return [];
    const byId = new Map(data.availableKpis.map((k) => [k.id, k]));
    const order = data.preferences?.kpiOrder?.length
      ? data.preferences.kpiOrder
      : data.availableKpis.map((k) => k.id);
    const hidden = new Set(data.preferences?.hiddenKpis ?? []);
    const result: DashboardKpiDefinition[] = [];
    for (const id of order) {
      const def = byId.get(id);
      if (def && !hidden.has(id)) result.push(def);
    }
    for (const def of data.availableKpis) {
      if (!order.includes(def.id) && !hidden.has(def.id)) result.push(def);
    }
    return result;
  }, [data]);

  const formatKpiValue = (def: DashboardKpiDefinition, raw: unknown): string => {
    if (def.format === 'text') return String(raw ?? 'Healthy');
    const num = Number(raw ?? 0);
    if (def.format === 'currency') return format(num);
    if (def.format === 'percent') return `${num}%`;
    return num.toLocaleString();
  };

  const s = data?.summary;
  const maxChannelAmt = Math.max(1, ...(data?.channelBreakdown.map((c) => c.amount) ?? [1]));

  const quickActions = useMemo(() => {
    if (isPlatformMode) {
      return [
        {
          to: '/platform',
          icon: <Building2 className="w-4 h-4" />,
          title: 'Tenants, Subscriptions & Security',
          subtitle: `${data?.platform?.activeTenants ?? 0} active · ${data?.platform?.suspendedTenants ?? 0} frozen`,
          show: true,
        },
        {
          to: '/support',
          icon: <LifeBuoy className="w-4 h-4" />,
          title: 'Support Help Desk Queue',
          subtitle: `${data?.platform?.openTickets ?? 0} open tenant tickets`,
          show: true,
        },
        {
          to: '/integrations',
          icon: <Plug className="w-4 h-4" />,
          title: '3rd-Party Integrations',
          subtitle: 'Stripe Connect, email relays & webhooks',
          show: true,
        },
        {
          to: '/notifications',
          icon: <FileText className="w-4 h-4" />,
          title: 'Platform Audit & System Logs',
          subtitle: 'Inspect cross-platform events',
          show: true,
        },
      ].filter((a) => !isFeatureHidden(a.to));
    }

    const list: Array<{ to: string; icon: ReactNode; title: string; subtitle: string; show: boolean }> = [
      {
        to: '/pos',
        icon: <CreditCard className="w-4 h-4" />,
        title: 'Launch POS Terminal',
        subtitle: 'Ring dine-in, takeout, or retail items',
        show:
          (activePerspective === RoleKey.CASHIER_POS ||
            activePerspective === RoleKey.GENERAL_MANAGER ||
            activePerspective === RoleKey.TENANT_OWNER ||
            activePerspective === 'CUSTOM') &&
          (isSuperAdmin || (userPerms.has('pos:read') && featureMatrix.pos !== false)),
      },
      {
        to: '/tables',
        icon: <UtensilsCrossed className="w-4 h-4" />,
        title: 'Floor & Table Plan',
        subtitle: `${s?.occupiedTables ?? 0}/${s?.totalTables ?? 0} tables occupied`,
        show:
          (activePerspective === RoleKey.GENERAL_MANAGER ||
            activePerspective === RoleKey.CASHIER_POS ||
            activePerspective === 'CUSTOM') &&
          (isSuperAdmin || (userPerms.has('tables:read') && featureMatrix.tables !== false)),
      },
      {
        to: '/kitchen',
        icon: <ChefHat className="w-4 h-4" />,
        title: 'Kitchen Display (KDS)',
        subtitle: `${s?.activeKdsTickets ?? 0} active tickets in prep`,
        show: isSuperAdmin || (userPerms.has('kitchen:read') && featureMatrix.kitchen !== false),
      },
      {
        to: '/production',
        icon: <Flame className="w-4 h-4" />,
        title: 'Production & Bakery Prep',
        subtitle: `${s?.productionBatchCount ?? 0} active batches`,
        show:
          activePerspective === RoleKey.CHEF_KITCHEN &&
          (isSuperAdmin || (userPerms.has('production:read') && featureMatrix.production !== false)),
      },
      {
        to: '/inventory',
        icon: <Package className="w-4 h-4" />,
        title: 'Inventory & Stock',
        subtitle: `${s?.lowStockCount ?? 0} low-stock alerts`,
        show: isSuperAdmin || (userPerms.has('inventory:read') && featureMatrix.inventory !== false),
      },
      {
        to: '/delivery',
        icon: <Truck className="w-4 h-4" />,
        title: 'Delivery Dispatch Board',
        subtitle: `${s?.activeDeliveries ?? 0} active rider dispatches`,
        show: isSuperAdmin || (userPerms.has('delivery:read') && featureMatrix.delivery !== false),
      },
      {
        to: '/online-orders',
        icon: <Globe className="w-4 h-4" />,
        title: 'Online & Aggregator Orders',
        subtitle: `${s?.onlineOrderCount ?? 0} online channel orders`,
        show:
          activePerspective === RoleKey.DELIVERY_LEAD &&
          (isSuperAdmin || (userPerms.has('online_orders:read') && featureMatrix.onlineOrders !== false)),
      },
      {
        to: '/payroll',
        icon: <Wallet className="w-4 h-4" />,
        title: 'Payroll Disbursement',
        subtitle: `${format(s?.totalPayrollPending ?? 0)} pending`,
        show:
          (activePerspective === RoleKey.HR_PAYROLL || activePerspective === RoleKey.TENANT_OWNER) &&
          (isSuperAdmin || (userPerms.has('payroll:read') && featureMatrix.payroll !== false)),
      },
      {
        to: '/employees',
        icon: <Users className="w-4 h-4" />,
        title: 'Staff Directory & Leave',
        subtitle: `${s?.activeStaffCount ?? 0} active · ${s?.pendingLeaveCount ?? 0} leave pending`,
        show: isSuperAdmin || (userPerms.has('hr:read') && featureMatrix.hr !== false),
      },
      {
        to: '/org',
        icon: <UserCog className="w-4 h-4" />,
        title: 'Org, Users & RBAC',
        subtitle: `${s?.userCount ?? 0} users · ${s?.roleCount ?? 0} roles`,
        show:
          activePerspective === RoleKey.TENANT_ADMIN &&
          (isSuperAdmin || userPerms.has('users:read') || userPerms.has('roles:manage')),
      },
      {
        to: '/reports',
        icon: <BarChart3 className="w-4 h-4" />,
        title: 'Executive Reports & CSV',
        subtitle: 'Revenue, P&L & inventory exports',
        show:
          (activePerspective === RoleKey.TENANT_OWNER || activePerspective === RoleKey.HR_PAYROLL) &&
          (isSuperAdmin || (userPerms.has('reports:read') && featureMatrix.reports !== false)),
      },
      {
        to: '/support',
        icon: <LifeBuoy className="w-4 h-4" />,
        title: 'Support Help Desk',
        subtitle: 'Open or track platform support issues',
        show: isSuperAdmin || userPerms.has('support:read'),
      },
      {
        to: '/platform',
        icon: <Building2 className="w-4 h-4" />,
        title: 'Branches, Theme & IRD Settings',
        subtitle: `${s?.branchCount ?? 0} branches configured`,
        show:
          (activePerspective === RoleKey.TENANT_ADMIN || activePerspective === RoleKey.TENANT_OWNER) &&
          (isSuperAdmin ||
            userPerms.has('tenant:manage') ||
            userPerms.has('branch:manage') ||
            userPerms.has('theme:manage')),
      },
    ];
    return list.filter((a) => a.show && !isFeatureHidden(a.to)).slice(0, 6);
  }, [isPlatformMode, activePerspective, isSuperAdmin, userPerms, featureMatrix, s, data?.platform, format]);

  const customMetricCatalog = useMemo(() => {
    const base = data?.availableKpis?.length ? data.availableKpis : KPI_CATALOG;
    return base.filter((k) => k.format !== 'text');
  }, [data?.availableKpis]);

  const roleBanner = ROLE_BANNER_META[activePerspective] ?? ROLE_BANNER_META.CUSTOM;
  const branchBreakdown = data?.branchBreakdown ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          isPlatformMode
            ? 'Platform Super Admin Command Center'
            : `${tenant?.name ?? 'RestroOS'} — ${user?.roleName ?? activePerspective}`
        }
        subtitle={
          isPlatformMode
            ? `Global Multi-Tenant Governance · Signed in as ${user?.name} (${user?.email})`
            : `${activeBranch ? `${activeBranch.name} (${activeBranch.code})` : hasAllBranchAccess ? 'All Branches Consolidated' : 'Assigned Branch'} · ${tenant?.currency || 'NPR'} Workspace`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && !isPlatformMode && (
              <>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {TENANT_PERSPECTIVE_TABS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => dispatch(setRolePerspectiveAction(p.key))}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        activePerspective === p.key
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void dispatch(switchToPlatformModeThunk() as never)}
                  className="px-3 py-2 text-xs font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 rounded-lg"
                >
                  Exit to Platform Mode
                </button>
              </>
            )}
            <button
              type="button"
              onClick={openCustomizeModal}
              disabled={!data}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Customize KPIs</span>
            </button>
          </div>
        }
      />

      <div className={`flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border ${roleBanner.toneClass}`}>
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-black/5 dark:border-white/10 shrink-0">
            {roleBanner.icon}
          </div>
          <div>
            <div className="text-sm font-semibold">{roleBanner.title}</div>
            <p className="text-xs opacity-80 mt-0.5">{roleBanner.subtitle}</p>
          </div>
        </div>
        {!isPlatformMode && hasAllBranchAccess && branchBreakdown.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => dispatch(setActiveBranchAction(''))}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                !activeBranchId
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-transparent'
                  : 'bg-white/80 dark:bg-slate-900/80 border-slate-200 dark:border-slate-700 hover:bg-white'
              }`}
            >
              All Branches ({branchBreakdown.length})
            </button>
            {branchBreakdown.map((b) => (
              <button
                key={b._id}
                type="button"
                onClick={() => dispatch(setActiveBranchAction(b._id))}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                  activeBranchId === b._id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-transparent'
                    : 'bg-white/80 dark:bg-slate-900/80 border-slate-200 dark:border-slate-700 hover:bg-white'
                }`}
              >
                {b.code} · {b.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading || !s ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {orderedVisibleKpis.map((kpi) => {
              const rawVal = resolveMetricValue(data, kpi.metricKey);
              const warn =
                (kpi.id === 'low_stock_count' ||
                  kpi.id === 'platform_suspended_tenants' ||
                  kpi.id === 'reconciliation_flagged' ||
                  kpi.id === 'platform_open_tickets') &&
                Number(rawVal ?? 0) > 0;
              return (
                <MetricTile
                  key={kpi.id}
                  label={kpi.label}
                  value={formatKpiValue(kpi, rawVal)}
                  detail={
                    kpi.metricKey.startsWith('platform.')
                      ? 'Global platform telemetry'
                      : activeBranch
                        ? `Scoped to ${activeBranch.name}`
                        : 'All branches consolidated'
                  }
                  tone={warn ? 'warn' : 'ok'}
                />
              );
            })}

            {(data.preferences?.customKpis ?? []).map((custom) => {
              const rawVal = Number(resolveMetricValue(data, custom.metricKey) ?? 0);
              const met =
                custom.targetDirection === 'lte'
                  ? rawVal <= custom.targetValue
                  : rawVal >= custom.targetValue;
              const pct =
                custom.targetValue > 0
                  ? Math.min(100, Math.round((rawVal / custom.targetValue) * 100))
                  : 100;
              return (
                <div
                  key={custom.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                      {custom.label}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                        met
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {met ? 'On Target' : 'Tracking'}
                    </span>
                  </div>
                  <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                    {rawVal.toLocaleString()}
                  </div>
                  <div className="mt-2 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--accent-primary)' }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Target: {custom.targetDirection === 'lte' ? '≤' : '≥'} {custom.targetValue.toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>

          {isPlatformMode && data.platform ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {!hiddenWidgets.includes('platform_health') && (
                <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Multi-Tenant Fleet &amp; Workspace Switcher
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {data.platform.activeTenants} active · {data.platform.trialTenants} trial ·{' '}
                        {data.platform.suspendedTenants} suspended · Maintenance:{' '}
                        {data.platform.maintenanceMode ? 'ENABLED' : 'Normal'}
                      </p>
                    </div>
                    <Link
                      to="/platform"
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      <span>Manage Tenants</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2 pr-3 font-medium">Tenant</th>
                          <th className="py-2 px-3 font-medium">Plan</th>
                          <th className="py-2 px-3 font-medium">Status</th>
                          <th className="py-2 px-3 font-medium text-right">Branches / Users</th>
                          <th className="py-2 px-3 font-medium text-right">MRR</th>
                          <th className="py-2 pl-3 font-medium text-right">Workspace</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.platform.tenantHealthList.map((t) => (
                          <tr key={t._id}>
                            <td className="py-2.5 pr-3">
                              <div className="font-medium text-slate-900 dark:text-slate-100">{t.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {t.venueType} · {t.currency || 'NPR'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                              {t.subscriptionPlan}
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                  t.status === 'Suspended'
                                    ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                    : t.status === 'Trial'
                                      ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                                      : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                }`}
                              >
                                {t.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {t.branchCount} / {t.userCount}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              ${t.monthlyPrice.toFixed(0)}
                            </td>
                            <td className="py-2.5 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => void dispatch(switchTenantThunk(t._id) as never)}
                                className="btn-accent px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap"
                              >
                                Act as Admin
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {!hiddenWidgets.includes('recent_tickets') && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {isFeatureHidden('/support') ? 'Broadcasts' : 'Help Desk & Broadcasts'}
                    </h2>
                    {!isFeatureHidden('/support') && (
                      <Link to="/support" className="text-xs font-medium text-accent hover:underline">
                        Open Help Desk
                      </Link>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {data.platform.recentTickets.length === 0 ? (
                      <p className="text-xs text-slate-500">No support tickets filed yet.</p>
                    ) : (
                      data.platform.recentTickets.map((tk) => (
                        <div
                          key={tk._id}
                          className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold">{tk.ticketNumber}</span>
                            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              {tk.status} · {tk.priority}
                            </span>
                          </div>
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                            {tk.subject}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{tk.tenantName}</div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Megaphone className="w-3.5 h-3.5" /> Active Broadcasts
                      </span>
                      <span>{data.platform.activeBroadcasts}</span>
                    </div>
                    {data.platform.activeBroadcastList.map((b) => (
                      <div key={b._id} className="text-xs text-slate-600 dark:text-slate-400 truncate">
                        • <strong className="text-slate-800 dark:text-slate-200">{b.title}:</strong> {b.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {(activePerspective === RoleKey.TENANT_OWNER || activePerspective === RoleKey.TENANT_ADMIN) &&
                branchBreakdown.length > 0 && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {activePerspective === RoleKey.TENANT_OWNER
                            ? 'Branch Financial & Floor Portfolio'
                            : 'Tenant Branch Directory & Operational Scope'}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Click any branch card to scope live revenue, KDS, tables, and orders across the entire app.
                        </p>
                      </div>
                      <Link to="/platform" className="text-xs font-medium text-accent hover:underline">
                        Manage Branches
                      </Link>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {branchBreakdown.map((br) => {
                        const selected = activeBranchId === br._id;
                        return (
                          <button
                            key={br._id}
                            type="button"
                            onClick={() => dispatch(setActiveBranchAction(selected ? '' : br._id))}
                            className={`text-left p-4 rounded-xl border transition-all ${
                              selected
                                ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 ring-1 ring-emerald-500'
                                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold text-accent">{br.code}</span>
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                                {br.status}
                              </span>
                            </div>
                            <div className="mt-1.5 font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {br.name}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Manager: {br.managerName || 'Assigned'} · {br.seatingCapacity} seats
                            </div>
                            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {format(br.revenue)}
                              </span>
                              <span className="text-slate-500 tabular-nums">
                                {br.orderCount} orders · {br.occupiedTables}/{br.totalTables} tables
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              {(!hiddenWidgets.includes('channel_breakdown') || !hiddenWidgets.includes('quick_actions')) && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {!hiddenWidgets.includes('channel_breakdown') && (
                    <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                            {activePerspective === RoleKey.CHEF_KITCHEN
                              ? 'Live Kitchen Queue & Commissary Production'
                              : activePerspective === RoleKey.HR_PAYROLL
                                ? 'Pending Leave Approvals & Financial Accounts'
                                : activePerspective === RoleKey.DELIVERY_LEAD
                                  ? 'Active Delivery Dispatch Board'
                                  : activePerspective === RoleKey.CASHIER_POS
                                    ? 'Payment Tender Split & Top Counter Items'
                                    : activePerspective === RoleKey.GENERAL_MANAGER
                                      ? 'Floor Service Pulse & Channel Revenue'
                                      : 'Channel Revenue Distribution'}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {activeBranch ? `Branch: ${activeBranch.name}` : 'Real-time workspace aggregation'}
                          </p>
                        </div>
                        <Link
                          to={
                            activePerspective === RoleKey.CHEF_KITCHEN
                              ? '/kitchen'
                              : activePerspective === RoleKey.HR_PAYROLL && !isFeatureHidden('/payroll')
                                ? '/payroll'
                                : activePerspective === RoleKey.HR_PAYROLL
                                  ? '/reports'
                                  : activePerspective === RoleKey.DELIVERY_LEAD && !isFeatureHidden('/delivery')
                                    ? '/delivery'
                                    : activePerspective === RoleKey.DELIVERY_LEAD
                                      ? '/orders'
                                      : activePerspective === RoleKey.CASHIER_POS && !isFeatureHidden('/pos')
                                        ? '/pos'
                                        : activePerspective === RoleKey.CASHIER_POS
                                          ? '/orders'
                                          : '/reports'
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                        >
                          <span>Open Full View</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>

                      {activePerspective === RoleKey.CHEF_KITCHEN ? (
                        <div className="space-y-6">
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {data.kdsQueue.length === 0 ? (
                              <p className="py-4 text-sm text-slate-500">All kitchen tickets are served.</p>
                            ) : (
                              data.kdsQueue.map((ticket) => (
                                <div key={ticket._id} className="py-3 flex items-center justify-between gap-4 text-sm">
                                  <div>
                                    <div className="font-medium text-slate-900 dark:text-slate-100 font-mono">
                                      {ticket.orderNumber} · {ticket.station}
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                      {ticket.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                                    </div>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded text-xs font-medium tabular-nums ${
                                      ticket.priority === 'Rush'
                                        ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    }`}
                                  >
                                    {ticket.priority === 'Rush' ? 'RUSH · ' : ''}
                                    {ticket.status}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>

                          {!isFeatureHidden('/production') && (
                            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                              <div className="flex items-center justify-between">
                                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  Active Production &amp; Bakery Batches
                                </h3>
                                <Link to="/production" className="text-xs text-accent hover:underline">
                                  View Production
                                </Link>
                              </div>
                              {data.activeBatches.length === 0 ? (
                                <p className="text-xs text-slate-500">No batches scheduled for this branch.</p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {data.activeBatches.map((batch) => {
                                    const pct = batch.plannedQty
                                      ? Math.min(100, Math.round((batch.producedQty / batch.plannedQty) * 100))
                                      : 0;
                                    return (
                                      <div
                                        key={batch._id}
                                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1.5"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-mono font-semibold">{batch.batchCode}</span>
                                          <span className="text-[11px] text-slate-500">{batch.status}</span>
                                        </div>
                                        <div className="font-medium text-slate-900 dark:text-slate-100">
                                          {batch.productName}
                                        </div>
                                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                          <div
                                            className="h-full bg-orange-500 rounded-full"
                                            style={{ width: `${pct}%` }}
                                          />
                                        </div>
                                        <div className="text-[11px] text-slate-500 tabular-nums">
                                          {batch.producedQty} / {batch.plannedQty} {batch.unit}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : activePerspective === RoleKey.HR_PAYROLL ? (
                        <div className="space-y-6">
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {data.pendingLeaves.length === 0 ? (
                              <p className="py-4 text-sm text-slate-500">No pending leave requests in this scope.</p>
                            ) : (
                              data.pendingLeaves.map((leave) => (
                                <div key={leave._id} className="py-3 flex items-center justify-between gap-4 text-sm">
                                  <div>
                                    <div className="font-medium text-slate-900 dark:text-slate-100">
                                      {leave.employeeName}
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                      {leave.leaveType} · Starting {leave.startDate} ({leave.daysCount} days)
                                    </div>
                                  </div>
                                  {isFeatureHidden('/leave') ? (
                                    <span className="px-2.5 py-1 text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded">
                                      {leave.status}
                                    </span>
                                  ) : (
                                    <Link
                                      to="/leave"
                                      className="px-2.5 py-1 text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded"
                                    >
                                      Review ({leave.status})
                                    </Link>
                                  )}
                                </div>
                              ))
                            )}
                          </div>

                          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                            <div className="flex items-center justify-between">
                              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Chart of Accounts Highlights
                              </h3>
                              <Link to="/finance" className="text-xs text-accent hover:underline">
                                Open Finance Ledger
                              </Link>
                            </div>
                            {data.accountHighlights.map((acc) => (
                              <div
                                key={acc._id}
                                className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
                              >
                                <div>
                                  <span className="font-mono text-slate-400 mr-2">{acc.code}</span>
                                  <span className="font-medium text-slate-800 dark:text-slate-200">{acc.name}</span>
                                  <span className="ml-2 text-[11px] text-slate-500">({acc.accountType})</span>
                                </div>
                                <span className="font-mono font-semibold tabular-nums">
                                  {format(acc.balance)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : activePerspective === RoleKey.DELIVERY_LEAD ? (
                        <div className="space-y-6">
                          <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {data.activeDeliveryList.length === 0 ? (
                              <p className="py-4 text-sm text-slate-500">No delivery dispatches in this branch.</p>
                            ) : (
                              data.activeDeliveryList.map((dlv) => (
                                <div key={dlv._id} className="py-3 flex items-center justify-between gap-4 text-sm">
                                  <div>
                                    <div className="font-medium text-slate-900 dark:text-slate-100 font-mono">
                                      {dlv.orderNumber} · {dlv.customerName}
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                      Rider: {dlv.riderName} · ETA {dlv.etaMinutes}m
                                    </div>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded text-xs font-medium ${
                                      dlv.status === 'Out for Delivery'
                                        ? 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    }`}
                                  >
                                    {dlv.status}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>

                          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                              Channel Dispatch Volume
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              {data.channelBreakdown.map((ch) => (
                                <div
                                  key={ch.channel}
                                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                                >
                                  <div className="text-slate-500">{ch.channel}</div>
                                  <div className="mt-1 font-mono font-semibold text-sm">{format(ch.amount)}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ) : activePerspective === RoleKey.CASHIER_POS ? (
                        <div className="space-y-5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {(data.paymentSplit.length > 0
                              ? data.paymentSplit
                              : [{ method: 'No captured tender yet', amount: 0 }]
                            ).map((ps) => (
                              <div
                                key={ps.method}
                                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40"
                              >
                                <div className="text-xs text-slate-500">{ps.method}</div>
                                <div className="mt-1 text-lg font-semibold font-mono tabular-nums">
                                  {format(ps.amount)}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                            <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                              Fast-Moving Counter Items
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {data.topItems.map((item) => (
                                <div key={item.name} className="flex items-center justify-between text-xs py-1.5">
                                  <span className="text-slate-700 dark:text-slate-300 truncate pr-2">{item.name}</span>
                                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                                    {item.qty} sold · {format(item.revenue)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {activePerspective === RoleKey.GENERAL_MANAGER && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                                <div className="text-[11px] text-slate-500">Floor Tables</div>
                                <div className="mt-1 text-base font-semibold font-mono">
                                  {s.occupiedTables} / {s.totalTables} Busy
                                </div>
                              </div>
                              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                                <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                                  <CalendarClock className="w-3 h-3" /> Bookings
                                </div>
                                <div className="mt-1 text-base font-semibold font-mono">
                                  {s.upcomingReservations} Active
                                </div>
                              </div>
                              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                                <div className="text-[11px] text-slate-500">Kitchen Queue</div>
                                <div className="mt-1 text-base font-semibold font-mono">
                                  {s.activeKdsTickets} Tickets
                                </div>
                              </div>
                              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                                <div className="text-[11px] text-slate-500">Dispatches</div>
                                <div className="mt-1 text-base font-semibold font-mono">
                                  {s.activeDeliveries} En Route
                                </div>
                              </div>
                            </div>
                          )}

                          {data.channelBreakdown.length === 0 ? (
                            <p className="text-xs text-slate-500">No channel sales recorded for this branch scope yet.</p>
                          ) : (
                            data.channelBreakdown.map((ch) => {
                              const widthPct = Math.max(6, Math.round((ch.amount / maxChannelAmt) * 100));
                              return (
                                <div key={ch.channel} className="space-y-1.5">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-medium text-slate-700 dark:text-slate-300">
                                      {ch.channel}
                                    </span>
                                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                                      {format(ch.amount)}
                                    </span>
                                  </div>
                                  <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden">
                                    <div
                                      className="h-full rounded-md transition-all"
                                      style={{ width: `${widthPct}%`, backgroundColor: 'var(--accent-primary)' }}
                                    />
                                  </div>
                                </div>
                              );
                            })
                          )}

                          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                            <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                              Top Performing Items
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {data.topItems.map((item) => (
                                <div key={item.name} className="flex items-center justify-between text-xs py-1.5">
                                  <span className="text-slate-700 dark:text-slate-300 truncate pr-2">{item.name}</span>
                                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                                    {item.qty} sold · {format(item.revenue)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {!hiddenWidgets.includes('quick_actions') && (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Role Workspace Actions
                      </h2>
                      <div className="grid grid-cols-1 gap-2.5">
                        {quickActions.map((qa) => (
                          <QuickNavLink
                            key={qa.to}
                            to={qa.to}
                            icon={qa.icon}
                            title={qa.title}
                            subtitle={qa.subtitle}
                          />
                        ))}
                      </div>

                      {data.lowStockAlerts.length > 0 && (isSuperAdmin || userPerms.has('inventory:read')) && (
                        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                          <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            Immediate Reorder Alerts
                          </div>
                          {data.lowStockAlerts.map((inv) => (
                            <div key={inv._id} className="flex items-center justify-between text-xs">
                              <span className="text-slate-700 dark:text-slate-300 truncate pr-2">{inv.name}</span>
                              <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                                {inv.currentStock}/{inv.reorderLevel} {inv.unit}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {showOrderLedger && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Live Order Ledger
                    </h2>
                    <Link to="/orders" className="text-xs font-medium text-accent hover:underline">
                      View Full Order Console
                    </Link>
                  </div>
                  <DataTable
                    rows={ledgerRows}
                    rowKey={(r) => r._id}
                    loading={ledgerLoading}
                    search={ledgerSearch}
                    onSearchChange={(v) => {
                      setLedgerSearch(v);
                      setLedgerPage(1);
                    }}
                    searchPlaceholder="Search order #, guest, channel..."
                    filterOptions={['All', 'Completed', 'Preparing', 'Ready', 'Pending', 'Cancelled']}
                    activeFilter={ledgerStatus}
                    onFilterChange={(v) => {
                      setLedgerStatus(v);
                      setLedgerPage(1);
                    }}
                    sortBy={ledgerSortBy}
                    sortOrder={ledgerSortOrder}
                    onSortChange={handleLedgerSort}
                    meta={ledgerMeta}
                    onPageChange={setLedgerPage}
                    columns={[
                      {
                        key: 'orderNumber',
                        label: 'Order',
                        sortable: true,
                        render: (o) => (
                          <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                            {o.orderNumber}
                          </span>
                        ),
                      },
                      {
                        key: 'customerName',
                        label: 'Guest',
                        sortable: true,
                        render: (o) => <span>{o.customerName}</span>,
                      },
                      {
                        key: 'channel',
                        label: 'Channel',
                        sortable: true,
                        render: (o) => <span className="text-slate-500">{o.channel}</span>,
                      },
                      {
                        key: 'serviceType',
                        label: 'Service',
                        sortable: true,
                        render: (o) => <span className="text-slate-500">{o.serviceType}</span>,
                      },
                      {
                        key: 'kitchenStatus',
                        label: 'Kitchen',
                        sortable: true,
                        render: (o) => <span className="text-xs font-medium">{o.kitchenStatus}</span>,
                      },
                      {
                        key: 'totalAmount',
                        label: 'Total',
                        align: 'right',
                        sortable: true,
                        render: (o) => (
                          <span className="font-mono tabular-nums font-medium">{format(o.totalAmount)}</span>
                        ),
                      },
                    ]}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}

      <Modal
        isOpen={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Customize Role Dashboard & KPIs"
        subtitle={`Saved per user for the ${activePerspective} perspective.`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              KPI Cards &amp; Display Order
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-60 overflow-y-auto">
              {draftPref.kpiOrder.map((id, idx) => {
                const def = data?.availableKpis.find((k) => k.id === id);
                if (!def) return null;
                const visible = !draftPref.hiddenKpis.includes(id);
                return (
                  <div key={id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visible}
                        onChange={() => toggleDraftKpi(id)}
                        className="rounded border-slate-300"
                      />
                      <span className="font-medium text-slate-800 dark:text-slate-200">{def.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">{def.format}</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveDraftKpi(id, -1)}
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                        aria-label="Move KPI up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draftPref.kpiOrder.length - 1}
                        onClick={() => moveDraftKpi(id, 1)}
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                        aria-label="Move KPI down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Custom Target KPIs
            </div>
            {draftPref.customKpis.length > 0 && (
              <div className="space-y-1.5">
                {draftPref.customKpis.map((ck) => (
                  <div
                    key={ck.id}
                    className="flex items-center justify-between px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <div>
                      <span className="font-medium">{ck.label}</span>{' '}
                      <span className="font-mono text-slate-500">
                        ({ck.metricKey} {ck.targetDirection === 'lte' ? '≤' : '≥'} {ck.targetValue})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftPref((prev) => ({
                          ...prev,
                          customKpis: prev.customKpis.filter((x) => x.id !== ck.id),
                        }))
                      }
                      className="text-rose-600 hover:underline p-1"
                      aria-label="Remove custom KPI"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
              <input
                type="text"
                placeholder="Custom KPI label (e.g. Daily Revenue Goal)"
                value={newCustomKpi.label}
                onChange={(e) => setNewCustomKpi((p) => ({ ...p, label: e.target.value }))}
                className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <select
                value={newCustomKpi.metricKey}
                onChange={(e) => setNewCustomKpi((p) => ({ ...p, metricKey: e.target.value }))}
                className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {customMetricCatalog.map((m) => (
                  <option key={m.id} value={m.metricKey}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                value={newCustomKpi.targetDirection}
                onChange={(e) =>
                  setNewCustomKpi((p) => ({ ...p, targetDirection: e.target.value as 'gte' | 'lte' }))
                }
                className="sm:col-span-1 px-1.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="gte">≥</option>
                <option value="lte">≤</option>
              </select>
              <input
                type="number"
                value={newCustomKpi.targetValue}
                onChange={(e) => setNewCustomKpi((p) => ({ ...p, targetValue: Number(e.target.value) }))}
                className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <button
                type="button"
                onClick={addCustomTarget}
                className="sm:col-span-1 inline-flex items-center justify-center px-2.5 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg"
                aria-label="Add custom KPI"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Dashboard Sections
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WIDGET_OPTIONS.filter(
                (w) =>
                  isPlatformMode ||
                  (w.id !== 'platform_health' && w.id !== 'recent_tickets'),
              ).map((w) => (
                <label
                  key={w.id}
                  className="flex items-center gap-2 p-2.5 text-xs border border-slate-200 dark:border-slate-800 rounded-lg cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={!draftPref.hiddenWidgets.includes(w.id)}
                    onChange={() => toggleDraftWidget(w.id)}
                    className="rounded border-slate-300"
                  />
                  <span>{w.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setCustomizeOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingPrefs}
              onClick={() => void savePreferences()}
              className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {savingPrefs ? 'Saving...' : 'Save Dashboard Layout'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function MetricTile({
  label,
  value,
  detail,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  detail: string;
  tone?: 'neutral' | 'warn' | 'ok';
}) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div
        className={`mt-2 text-2xl font-semibold tracking-tight tabular-nums ${
          tone === 'warn' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {value}
      </div>
      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</div>
    </div>
  );
}

function QuickNavLink({
  to,
  icon,
  title,
  subtitle,
}: {
  to: string;
  icon: ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between p-3 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{title}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{subtitle}</div>
        </div>
      </div>
      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
    </Link>
  );
}
