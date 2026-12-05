import {
  ALL_PERMISSIONS,
  CURRENCY_PRESETS,
  DEFAULT_TENANT_FEATURES,
  PERMISSION_CATALOG,
  PRIVILEGED_ADMIN_PERMISSIONS,
  resolveCurrencySymbol,
  RoleKey,
  SUBSCRIPTION_PLANS,
  TENANT_FEATURE_DEFINITIONS,
  TENANT_THEME_PRESETS,
  VenueType,
  type PaginationMeta,
  type TenantThemeConfig,
} from '@restro/shared';
import {
  Bell,
  CreditCard,
  Edit2,
  KeyRound,
  LifeBuoy,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import {
  fetchWorkspaceContext,
  setThemeAction,
  switchTenantThunk,
  switchToPlatformModeThunk,
} from '../store/actions';
import {
  selectActiveTenant,
  selectHasPermission,
  selectIsPlatformMode,
  selectIsSuperAdmin,
  selectThemeConfig,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';

type PlatformTab =
  | 'tenants'
  | 'branches'
  | 'subscriptions'
  | 'support'
  | 'broadcasts'
  | 'settings'
  | 'roles'
  | 'theme'
  | 'ird'
  | 'health';

interface TenantRow {
  _id: string;
  name: string;
  slug: string;
  venueType: string;
  currency: string;
  currencySymbol?: string;
  timezone: string;
  taxRate: number;
  status: string;
  subscriptionPlan: string;
  legalName?: string;
  branchCount?: number;
  userCount?: number;
  subscriptionStatus?: string;
  maxBranches?: number;
  maxUsers?: number;
  monthlyPrice?: number;
  featureMatrix?: Record<string, boolean>;
  ownerContact?: { name: string; email: string } | null;
  adminContact?: { name: string; email: string } | null;
}

interface BranchRow {
  _id: string;
  name: string;
  code: string;
  address: string;
  phone?: string;
  managerName?: string;
  seatingCapacity: number;
  isFlagship: boolean;
  status: 'Open' | 'Closed' | 'Maintenance';
}

interface SubscriptionRow {
  _id: string;
  tenantId: string;
  tenantName?: string;
  venueType?: string;
  planName: string;
  billingCycle: 'Monthly' | 'Annual';
  monthlyPrice: number;
  maxBranches: number;
  maxUsers: number;
  branchesUsed?: number;
  usersUsed?: number;
  status: 'Active' | 'Trial' | 'Past Due' | 'Cancelled';
  renewalDate: string;
  billingEmail?: string;
  paymentMethodLast4?: string;
  autoRenew?: boolean;
  lastBilledAt?: string;
  features?: string[];
  notes?: string;
}

interface SubscriptionPlanRow {
  _id: string;
  code: string;
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPrice?: number;
  maxBranches: number;
  maxUsers: number;
  features: string[];
  featureMatrix: Record<string, boolean>;
  isActive: boolean;
  sortOrder: number;
}

interface SupportTicketComment {
  authorName: string;
  authorRole: string;
  isPlatformStaff: boolean;
  message: string;
  createdAt: string;
}

interface SupportTicketRow {
  _id: string;
  tenantId: string;
  tenantName: string;
  branchId?: string;
  branchName?: string;
  branchCode?: string;
  ticketNumber: string;
  subject: string;
  description: string;
  category: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Open' | 'In Progress' | 'Waiting on Tenant' | 'Resolved' | 'Closed';
  createdByName: string;
  createdByEmail: string;
  assignedToName?: string;
  resolutionSummary?: string;
  comments: SupportTicketComment[];
  createdAt: string;
}

interface BroadcastRow {
  _id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  targetScope: 'ALL_TENANTS' | 'SPECIFIC_TENANTS';
  targetTenantIds: string[];
  isActive: boolean;
  expiresAt?: string;
  createdByName?: string;
  createdAt: string;
}

interface PlatformSettingsData {
  appName: string;
  supportEmail: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  defaultCurrency: string;
  defaultTimezone: string;
  defaultTaxRate: number;
  securityPolicy: {
    minPasswordLength: number;
    requireUppercaseAndNumber: boolean;
    enforceTwoFactorForAdmins: boolean;
    sessionTimeoutMinutes: number;
    maxFailedLogins: number;
    allowCustomRoles: boolean;
  };
  defaultFeatureMatrix: Record<string, boolean>;
}

interface PlatformRoleRow {
  _id: string;
  key: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
  tenantId?: string;
  tenantName: string;
  tenantStatus: string;
  userCount: number;
  permissionsCount: number;
}

interface PlatformOverviewData {
  isPlatformAdmin: boolean;
  summary: {
    totalTenants: number;
    activeTenants: number;
    trialTenants: number;
    suspendedTenants: number;
    totalBranches: number;
    openBranches: number;
    totalUsers: number;
    activeUsers: number;
    activeSubscriptions: number;
    pastDueSubscriptions: number;
    openSupportTickets?: number;
    urgentSupportTickets?: number;
    activeBroadcasts?: number;
    maintenanceMode?: boolean;
    mrr: number;
    arr: number;
  };
}

interface HealthData {
  status: string;
  uptimeSeconds: number;
  nodeVersion: string;
  database: { engine: string; state: string; host: string };
  redis?: {
    mode: string;
    connected: boolean;
    latencyMs?: number;
    keysCount?: number;
    message?: string;
  };
  storageProvider: string;
  memoryMb: { rss: number; heapUsed: number; heapTotal: number };
  counts: {
    tenants: number;
    branches: number;
    users: number;
    orders: number;
    openTickets?: number;
  };
  checkedAt: string;
}

const PRIVILEGED_SET = new Set<string>(PRIVILEGED_ADMIN_PERMISSIONS);

function getApiError(err: unknown, fallback: string): string {
  const maybe = err as { response?: { data?: { message?: string | string[] } } };
  const msg = maybe?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

function getTextColor(r: BranchRow | TenantRow | SubscriptionRow, str?: string): string {
  if (str === 's' && r.status === 'Trial') {
    return 'text-blue-600';
  }
  if (['Open', 'Active'].includes(r.status)) {
    return 'text-emerald-600';
  }
  if (['Maintenance', 'Trial'].includes(r.status)) {
    return 'text-amber-600';
  }
  return 'text-rose-600';
}

function getTicketStatusTone(status: string): string {
  if (status === 'Open') return 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900';
  if (status === 'In Progress') return 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900';
  if (status === 'Waiting on Tenant') return 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-900';
  return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900';
}

function getPriorityTone(priority: string): string {
  if (priority === 'Urgent') return 'text-rose-600 font-semibold';
  if (priority === 'High') return 'text-amber-600 font-semibold';
  if (priority === 'Medium') return 'text-blue-600';
  return 'text-slate-500';
}

export function PlatformTenantsPage() {
  const dispatch = useAppDispatch();
  const activeTenant = useAppSelector(selectActiveTenant);
  const theme = useAppSelector(selectThemeConfig);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const isPlatformMode = useAppSelector(selectIsPlatformMode);
  const hasPlatformPerm = useAppSelector(s => selectHasPermission(s, 'platform:manage'));
  const isPlatformAdmin = isSuperAdmin || hasPlatformPerm;
  const canManageTenant = useAppSelector(s => selectHasPermission(s, 'tenant:manage'));
  const canManageBranches = useAppSelector(s => selectHasPermission(s, 'branch:manage'));
  const canManageSubs = useAppSelector(s => selectHasPermission(s, 'subscriptions:manage'));
  const canManageTheme = useAppSelector(s => selectHasPermission(s, 'theme:manage'));
  const { format: formatMoney } = useCurrency();

  const visibleTabs = useMemo(() => {
    const list: Array<{ id: PlatformTab; label: string }> = [];
    if (isPlatformAdmin || canManageTenant) list.push({ id: 'tenants', label: 'Tenants' });
    if (!isPlatformMode && (isPlatformAdmin || canManageBranches))
      list.push({ id: 'branches', label: 'Branches' });
    if (isPlatformAdmin || canManageSubs)
      list.push({ id: 'subscriptions', label: 'Subscriptions & Billing' });
    if (isPlatformAdmin) {
      list.push({ id: 'support', label: 'Support Help Desk' });
      list.push({ id: 'broadcasts', label: 'Broadcasts' });
      list.push({ id: 'settings', label: 'Global Settings & Security' });
      list.push({ id: 'roles', label: 'Platform Roles & Access' });
    }
    if (!isPlatformMode && (isPlatformAdmin || canManageTheme))
      list.push({ id: 'theme', label: 'Tenant Theme' });
    if (!isPlatformMode && (isPlatformAdmin || canManageTenant))
      list.push({ id: 'ird', label: 'Currency & IRD Tax' });
    list.push({ id: 'health', label: 'App Health' });
    return list;
  }, [
    isPlatformMode,
    isPlatformAdmin,
    canManageTenant,
    canManageBranches,
    canManageSubs,
    canManageTheme,
  ]);

  const [tab, setTab] = useState<PlatformTab>('tenants');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [overview, setOverview] = useState<PlatformOverviewData | null>(null);

  const [tenantRows, setTenantRows] = useState<TenantRow[]>([]);
  const [branchRows, setBranchRows] = useState<BranchRow[]>([]);
  const [subs, setSubs] = useState<SubscriptionRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanRow[]>([]);
  const [subTenantsList, setSubTenantsList] = useState<Array<{ _id: string; name: string }>>([]);
  const [usage, setUsage] = useState<{ branchesUsed: number; usersUsed: number }>({
    branchesUsed: 0,
    usersUsed: 0,
  });
  const [health, setHealth] = useState<HealthData | null>(null);

  // Support Help Desk state
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [ticketSummary, setTicketSummary] = useState({
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    urgent: 0,
  });
  const [supportTenantFilter, setSupportTenantFilter] = useState('ALL');
  const [supportBranchFilter, setSupportBranchFilter] = useState('ALL');
  const [supportBranches, setSupportBranches] = useState<Array<{ _id: string; name: string; code: string }>>([]);
  const [ticketModal, setTicketModal] = useState<SupportTicketRow | null>(null);
  const [triageStatus, setTriageStatus] = useState('Open');
  const [triagePriority, setTriagePriority] = useState('Medium');
  const [triageAssignee, setTriageAssignee] = useState('');
  const [triageResolution, setTriageResolution] = useState('');
  const [triageComment, setTriageComment] = useState('');

  // Broadcasts state
  const [broadcastRows, setBroadcastRows] = useState<BroadcastRow[]>([]);
  const [allTenantsForPicker, setAllTenantsForPicker] = useState<Array<{ _id: string; name: string }>>([]);
  const [broadcastModal, setBroadcastModal] = useState(false);
  const [bcTitle, setBcTitle] = useState('');
  const [bcMessage, setBcMessage] = useState('');
  const [bcSeverity, setBcSeverity] = useState<'info' | 'warning' | 'critical' | 'success'>('info');
  const [bcScope, setBcScope] = useState<'ALL_TENANTS' | 'SPECIFIC_TENANTS'>('ALL_TENANTS');
  const [bcTargetTenantIds, setBcTargetTenantIds] = useState<string[]>([]);
  const [bcExpiresAt, setBcExpiresAt] = useState('');

  // Global Settings & Security state
  const [globalSettings, setGlobalSettings] = useState<PlatformSettingsData | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);

  // Cross-Platform Roles state
  const [platformRoles, setPlatformRoles] = useState<PlatformRoleRow[]>([]);
  const [roleTenantFilter, setRoleTenantFilter] = useState('ALL');
  const [editingRole, setEditingRole] = useState<PlatformRoleRow | null>(null);
  const [rolePermsDraft, setRolePermsDraft] = useState<string[]>([]);
  const [roleDescDraft, setRoleDescDraft] = useState('');

  // Feature Matrix Modal state
  const [featureTenant, setFeatureTenant] = useState<TenantRow | null>(null);
  const [featureDraft, setFeatureDraft] = useState<Record<string, boolean>>({});
  const [featureSaving, setFeatureSaving] = useState(false);

  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Provision / Edit Tenant modal
  const [tenantModal, setTenantModal] = useState(false);
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [tName, setTName] = useState('');
  const [tLegalName, setTLegalName] = useState('');
  const [tVenueType, setTVenueType] = useState<string>(VenueType.CAFE);
  const [tPlan, setTPlan] = useState(SUBSCRIPTION_PLANS[1].name);
  const [tCycle, setTCycle] = useState<'Monthly' | 'Annual'>('Monthly');
  const [tBillingEmail, setTBillingEmail] = useState('');
  const [tCurrency, setTCurrency] = useState('NPR');
  const [tCurrencySymbol, setTCurrencySymbol] = useState('Rs.');
  const [tStatus, setTStatus] = useState('Active');
  const [tTaxRate, setTTaxRate] = useState(13);
  const [tOwnerName, setTOwnerName] = useState('');
  const [tOwnerEmail, setTOwnerEmail] = useState('');
  const [tOwnerPassword, setTOwnerPassword] = useState('');
  const [tAdminName, setTAdminName] = useState('');
  const [tAdminEmail, setTAdminEmail] = useState('');
  const [tAdminPassword, setTAdminPassword] = useState('');
  const [tFeatures, setTFeatures] = useState<Record<string, boolean>>({ ...DEFAULT_TENANT_FEATURES });

  // Create / Edit Branch modal
  const [branchModal, setBranchModal] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [bName, setBName] = useState('');
  const [bCode, setBCode] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bManager, setBManager] = useState('');
  const [bSeats, setBSeats] = useState(50);
  const [bStatus, setBStatus] = useState<'Open' | 'Closed' | 'Maintenance'>('Open');
  const [bFlagship, setBFlagship] = useState(false);

  // Subscription Create / Edit modal
  const [subModal, setSubModal] = useState(false);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [sTenantId, setSTenantId] = useState('');
  const [sPlanName, setSPlanName] = useState(SUBSCRIPTION_PLANS[1].name);
  const [sCycle, setSCycle] = useState<'Monthly' | 'Annual'>('Monthly');
  const [sPrice, setSPrice] = useState(179);
  const [sMaxBranches, setSMaxBranches] = useState(5);
  const [sMaxUsers, setSMaxUsers] = useState(60);
  const [sStatus, setSStatus] = useState<'Active' | 'Trial' | 'Past Due' | 'Cancelled'>('Active');
  const [sRenewalDate, setSRenewalDate] = useState('');
  const [sBillingEmail, setSBillingEmail] = useState('');
  const [sLast4, setSLast4] = useState('4242');
  const [sAutoRenew, setSAutoRenew] = useState(true);
  const [sNotes, setSNotes] = useState('');
  const [sApplyPlanFeatures, setSApplyPlanFeatures] = useState(false);

  // DB Subscription Plan Catalog Modal
  const [planModal, setPlanModal] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pTagline, setPTagline] = useState('');
  const [pMonthlyPrice, setPMonthlyPrice] = useState(99);
  const [pAnnualPrice, setPAnnualPrice] = useState(990);
  const [pMaxBranches, setPMaxBranches] = useState(5);
  const [pMaxUsers, setPMaxUsers] = useState(40);
  const [pFeaturesText, setPFeaturesText] = useState('');
  const [pIsActive, setPIsActive] = useState(true);
  const [pSortOrder, setPSortOrder] = useState(1);
  const [pFeatureMatrix, setPFeatureMatrix] = useState<Record<string, boolean>>({ ...DEFAULT_TENANT_FEATURES });
  const [pSyncTenantsOnPlan, setPSyncTenantsOnPlan] = useState(false);
  const [planSaving, setPlanSaving] = useState(false);

  // Theme & Brand Tagline
  const [themeSaving, setThemeSaving] = useState(false);
  const [brandTagline, setBrandTagline] = useState(
    theme.brandTagline || 'Hospitality Operations Suite'
  );

  // IRD & Currency
  const [irdLegalName, setIrdLegalName] = useState('');
  const [irdPan, setIrdPan] = useState('');
  const [irdVatNo, setIrdVatNo] = useState('');
  const [irdFiscalYear, setIrdFiscalYear] = useState('2083/84');
  const [irdVatRate, setIrdVatRate] = useState(13);
  const [irdServiceCharge, setIrdServiceCharge] = useState(10);
  const [irdPrefix, setIrdPrefix] = useState('IRD-INV');
  const [irdCbms, setIrdCbms] = useState(true);
  const [currencyCode, setCurrencyCode] = useState('NPR');
  const [currencySymbol, setCurrencySymbol] = useState('Rs.');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountTitle, setBankAccountTitle] = useState('');
  const [qrMerchantCode, setQrMerchantCode] = useState('');
  const [mobileBankingProvider, setMobileBankingProvider] = useState('');
  const [mobileBankingNumber, setMobileBankingNumber] = useState('');
  const [irdSaving, setIrdSaving] = useState(false);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some(t => t.id === tab)) {
      setTab(visibleTabs[0].id);
    }
  }, [visibleTabs, tab]);

  const planCatalog: SubscriptionPlanRow[] = useMemo(() => {
    if (plans.length > 0) return plans;
    return SUBSCRIPTION_PLANS.map((p, idx) => ({
      _id: p.id,
      code: p.id,
      name: p.name,
      tagline: p.tagline,
      monthlyPrice: p.monthlyPrice,
      annualPrice: p.monthlyPrice * 10,
      maxBranches: p.maxBranches,
      maxUsers: p.maxUsers,
      features: [...p.features],
      featureMatrix: { ...DEFAULT_TENANT_FEATURES },
      isActive: true,
      sortOrder: idx + 1,
    }));
  }, [plans]);

  const loadPlans = () => {
    apiClient
      .get('/platform/plans', { params: { includeInactive: isPlatformAdmin ? 'true' : undefined } })
      .then(res => {
        if (Array.isArray(res.data?.items)) setPlans(res.data.items);
      })
      .catch(() => {});
  };

  const loadOverview = () => {
    apiClient
      .get('/platform/overview')
      .then(res => setOverview(res.data))
      .catch(() => {});
  };

  const loadTabData = () => {
    setLoading(true);
    if (tab === 'tenants') {
      apiClient
        .get('/platform/tenants', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            category: categoryFilter !== 'All' ? categoryFilter : undefined,
            sortBy: sortBy || 'createdAt',
            sortOrder,
          },
        })
        .then(res => {
          setTenantRows(res.data.items ?? []);
          setMeta(res.data.meta);
        })
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to load tenants.') })
        )
        .finally(() => setLoading(false));
    } else if (tab === 'branches') {
      apiClient
        .get('/platform/branches', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy: sortBy || 'isFlagship',
            sortOrder,
          },
        })
        .then(res => {
          setBranchRows(res.data.items ?? []);
          setMeta(res.data.meta);
        })
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to load branches.') })
        )
        .finally(() => setLoading(false));
    } else if (tab === 'subscriptions') {
      Promise.all([
        apiClient.get('/platform/subscriptions', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            category: categoryFilter !== 'All' ? categoryFilter : undefined,
            sortBy: sortBy || 'createdAt',
            sortOrder,
          },
        }),
        apiClient
          .get('/platform/plans', { params: { includeInactive: isPlatformAdmin ? 'true' : undefined } })
          .catch(() => null),
      ])
        .then(([subRes, plansRes]) => {
          setSubs(subRes.data.items ?? []);
          setMeta(subRes.data.meta);
          if (subRes.data.usage) setUsage(subRes.data.usage);
          if (Array.isArray(subRes.data.tenants)) setSubTenantsList(subRes.data.tenants);
          if (Array.isArray(plansRes?.data?.items)) {
            setPlans(plansRes.data.items);
          } else if (Array.isArray(subRes.data.plans)) {
            setPlans(subRes.data.plans);
          }
        })
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to load subscriptions.') })
        )
        .finally(() => setLoading(false));
    } else if (tab === 'support' && isPlatformAdmin) {
      Promise.all([
        apiClient.get('/platform/support-tickets', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            priority: categoryFilter !== 'All' ? categoryFilter : undefined,
            tenantId: supportTenantFilter !== 'ALL' ? supportTenantFilter : undefined,
            branchId: supportBranchFilter !== 'ALL' ? supportBranchFilter : undefined,
            sortBy: sortBy || 'createdAt',
            sortOrder,
          },
        }),
        allTenantsForPicker.length === 0
          ? apiClient.get('/platform/tenants', { params: { page: 1, limit: 100 } }).catch(() => null)
          : Promise.resolve(null),
      ])
        .then(([res, tRes]) => {
          setTickets(res.data.items ?? []);
          setMeta(res.data.meta);
          if (res.data.summary) setTicketSummary(res.data.summary);
          if (tRes?.data?.items) {
            setAllTenantsForPicker(
              (tRes.data.items ?? []).map((t: TenantRow) => ({ _id: t._id, name: t.name }))
            );
          }
        })
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to load support tickets.') })
        )
        .finally(() => setLoading(false));
    } else if (tab === 'broadcasts' && isPlatformAdmin) {
      Promise.all([
        apiClient.get('/platform/broadcasts', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy: sortBy || 'createdAt',
            sortOrder,
          },
        }),
        apiClient.get('/platform/tenants', { params: { page: 1, limit: 100 } }),
      ])
        .then(([bcRes, tRes]) => {
          setBroadcastRows(bcRes.data.items ?? []);
          setMeta(bcRes.data.meta);
          setAllTenantsForPicker(
            (tRes.data.items ?? []).map((t: TenantRow) => ({ _id: t._id, name: t.name }))
          );
        })
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to load broadcasts.') })
        )
        .finally(() => setLoading(false));
    } else if (tab === 'settings' && isPlatformAdmin) {
      apiClient
        .get('/platform/settings')
        .then(res => setGlobalSettings(res.data))
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to load global settings.') })
        )
        .finally(() => setLoading(false));
    } else if (tab === 'roles' && isPlatformAdmin) {
      Promise.all([
        apiClient.get('/platform/roles', {
          params: {
            search: search || undefined,
            tenantId: roleTenantFilter !== 'ALL' ? roleTenantFilter : undefined,
          },
        }),
        apiClient.get('/platform/tenants', { params: { page: 1, limit: 100 } }),
      ])
        .then(([rRes, tRes]) => {
          setPlatformRoles(rRes.data.items ?? []);
          setAllTenantsForPicker(
            (tRes.data.items ?? []).map((t: TenantRow) => ({ _id: t._id, name: t.name }))
          );
        })
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to load platform roles.') })
        )
        .finally(() => setLoading(false));
    } else if (tab === 'health') {
      apiClient
        .get('/platform/health')
        .then(res => setHealth(res.data))
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to check platform health.') })
        )
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
    loadPlans();
    if (activeTenant) {
      setIrdLegalName(activeTenant.legalName || activeTenant.name || '');
      setIrdPan(activeTenant.panNumber || '604829135');
      setIrdVatNo(activeTenant.vatNumber || activeTenant.panNumber || '604829135');
      setIrdFiscalYear(activeTenant.fiscalYear || '2083/84');
      setIrdVatRate(activeTenant.vatRate ?? activeTenant.taxRate ?? 13);
      setIrdServiceCharge(activeTenant.serviceChargeRate ?? 10);
      setIrdPrefix(activeTenant.irdInvoicePrefix || 'IRD-INV');
      setIrdCbms(activeTenant.irdCbmsEnabled !== false);
      const code = activeTenant.currency || 'NPR';
      setCurrencyCode(code);
      setCurrencySymbol(resolveCurrencySymbol(code, activeTenant.currencySymbol));
      setBankName(activeTenant.bankName || '');
      setBankAccountNumber(activeTenant.bankAccountNumber || '');
      setBankAccountTitle(activeTenant.bankAccountTitle || activeTenant.legalName || activeTenant.name || '');
      setQrMerchantCode(activeTenant.qrMerchantCode || '');
      setMobileBankingProvider(activeTenant.mobileBankingProvider || '');
      setMobileBankingNumber(activeTenant.mobileBankingNumber || '');
      setBrandTagline(theme.brandTagline || 'Hospitality Operations Suite');
    }
  }, [activeTenant?._id]);

  useEffect(() => {
    if (!isPlatformAdmin || supportTenantFilter === 'ALL') {
      setSupportBranches([]);
      return;
    }
    apiClient
      .get('/platform/branches', { params: { tenantId: supportTenantFilter, limit: 50 } })
      .then(res => setSupportBranches(res.data?.items ?? []))
      .catch(() => setSupportBranches([]));
  }, [isPlatformAdmin, supportTenantFilter]);

  useEffect(() => {
    loadTabData();
  }, [
    tab,
    page,
    search,
    statusFilter,
    categoryFilter,
    roleTenantFilter,
    supportTenantFilter,
    supportBranchFilter,
    sortBy,
    sortOrder,
    activeTenant?._id,
  ]);

  const switchTab = (next: PlatformTab) => {
    setTab(next);
    setPage(1);
    setSearch('');
    setStatusFilter('All');
    setCategoryFilter('All');
    if (next === 'branches') {
      setSortBy('isFlagship');
      setSortOrder('desc');
    } else {
      setSortBy('createdAt');
      setSortOrder('desc');
    }
  };

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  // Tenant CRUD
  const openCreateTenant = () => {
    const defaultPlan = planCatalog.find(p => p.isActive !== false) ?? planCatalog[0];
    setEditingTenantId(null);
    setTName('');
    setTLegalName('');
    setTVenueType(VenueType.CAFE);
    setTPlan(defaultPlan?.name ?? SUBSCRIPTION_PLANS[1].name);
    setTCycle('Monthly');
    setTBillingEmail('');
    setTCurrency('NPR');
    setTCurrencySymbol('Rs.');
    setTStatus('Active');
    setTTaxRate(13);
    setTOwnerName('');
    setTOwnerEmail('');
    setTOwnerPassword('');
    setTAdminName('');
    setTAdminEmail('');
    setTAdminPassword('');
    setTFeatures({ ...DEFAULT_TENANT_FEATURES, ...(defaultPlan?.featureMatrix ?? {}) });
    setTenantModal(true);
  };

  const openEditTenant = (t: TenantRow) => {
    setEditingTenantId(t._id);
    setTName(t.name);
    setTLegalName(t.legalName || '');
    setTVenueType(t.venueType);
    setTPlan(t.subscriptionPlan);
    setTCurrency(t.currency);
    setTCurrencySymbol(resolveCurrencySymbol(t.currency, t.currencySymbol));
    setTStatus(t.status);
    setTTaxRate(t.taxRate ?? 13);
    setTenantModal(true);
  };

  const saveTenant = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    try {
      if (editingTenantId) {
        await apiClient.patch(`/platform/tenants/${editingTenantId}`, {
          name: tName,
          legalName: tLegalName || undefined,
          venueType: tVenueType,
          currency: tCurrency,
          currencySymbol: tCurrencySymbol,
          taxRate: tTaxRate,
          ...(isPlatformAdmin ? { status: tStatus, subscriptionPlan: tPlan } : {}),
        });
        setBanner({ type: 'success', text: `Updated tenant "${tName}".` });
        await dispatch(fetchWorkspaceContext() as never);
      } else {
        const res = await apiClient.post('/platform/tenants', {
          name: tName,
          venueType: tVenueType,
          subscriptionPlan: tPlan,
          billingCycle: tCycle,
          billingEmail: tBillingEmail || undefined,
          currency: tCurrency,
          currencySymbol: tCurrencySymbol,
          taxRate: tTaxRate,
          status: tStatus,
          ownerName: tOwnerName || undefined,
          ownerEmail: tOwnerEmail || undefined,
          ownerPassword: tOwnerPassword || undefined,
          adminName: tAdminName || undefined,
          adminEmail: tAdminEmail || undefined,
          adminPassword: tAdminPassword || undefined,
          featureMatrix: tFeatures,
        });
        const ownerMail = res.data?.ownerUser?.email;
        const adminMail = res.data?.adminUser?.email;
        setBanner({
          type: 'success',
          text: `Provisioned tenant "${tName}" with Owner (${ownerMail ?? 'auto'}) & Admin (${adminMail ?? 'auto'}).`,
        });
        await dispatch(switchTenantThunk(res.data._id) as never);
      }
      setTenantModal(false);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save tenant.') });
    }
  };

  const toggleTenantStatus = async (t: TenantRow) => {
    try {
      const next = t.status === 'Suspended' ? 'Active' : 'Suspended';
      await apiClient.patch(`/platform/tenants/${t._id}`, { status: next });
      setBanner({
        type: 'success',
        text:
          next === 'Suspended'
            ? `${t.name} suspended and all tenant data/actions frozen.`
            : `${t.name} reactivated and unfrozen.`,
      });
      await dispatch(fetchWorkspaceContext() as never);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to update tenant status.') });
    }
  };

  const deleteTenant = async (t: TenantRow) => {
    try {
      await apiClient.delete(`/platform/tenants/${t._id}`);
      setBanner({ type: 'success', text: `Deprovisioned tenant "${t.name}".` });
      await dispatch(fetchWorkspaceContext() as never);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete tenant.') });
    }
  };

  // Feature Matrix Modal
  const openFeatureModal = (t: TenantRow) => {
    setFeatureTenant(t);
    setFeatureDraft({ ...DEFAULT_TENANT_FEATURES, ...(t.featureMatrix ?? {}) });
  };

  const saveFeatureMatrix = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    if (!featureTenant) return;
    setFeatureSaving(true);
    try {
      await apiClient.patch(`/platform/tenants/${featureTenant._id}/features`, {
        featureMatrix: featureDraft,
      });
      setBanner({
        type: 'success',
        text: `Updated feature matrix for "${featureTenant.name}".`,
      });
      setFeatureTenant(null);
      await dispatch(fetchWorkspaceContext() as never);
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to update feature matrix.') });
    } finally {
      setFeatureSaving(false);
    }
  };

  // Branch CRUD
  const openCreateBranch = () => {
    setEditingBranchId(null);
    setBName('');
    setBCode('');
    setBAddress('');
    setBPhone('');
    setBManager('');
    setBSeats(50);
    setBStatus('Open');
    setBFlagship(false);
    setBranchModal(true);
  };

  const openEditBranch = (b: BranchRow) => {
    setEditingBranchId(b._id);
    setBName(b.name);
    setBCode(b.code);
    setBAddress(b.address);
    setBPhone(b.phone || '');
    setBManager(b.managerName || '');
    setBSeats(b.seatingCapacity);
    setBStatus(b.status);
    setBFlagship(Boolean(b.isFlagship));
    setBranchModal(true);
  };

  const saveBranch = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    try {
      const payload = {
        name: bName,
        code: bCode,
        address: bAddress,
        phone: bPhone,
        managerName: bManager,
        seatingCapacity: bSeats,
        status: bStatus,
        isFlagship: bFlagship,
      };
      if (editingBranchId) {
        await apiClient.patch(`/platform/branches/${editingBranchId}`, payload);
        setBanner({ type: 'success', text: `Updated branch "${bName}".` });
      } else {
        await apiClient.post('/platform/branches', payload);
        setBanner({ type: 'success', text: `Created branch "${bName}".` });
      }
      setBranchModal(false);
      await dispatch(fetchWorkspaceContext() as never);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save branch.') });
    }
  };

  const deleteBranch = async (b: BranchRow) => {
    try {
      await apiClient.delete(`/platform/branches/${b._id}`);
      setBanner({ type: 'success', text: `Deleted branch "${b.name}".` });
      await dispatch(fetchWorkspaceContext() as never);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete branch.') });
    }
  };

  // Theme & IRD
  const saveTheme = async (next: Partial<TenantThemeConfig>) => {
    setThemeSaving(true);
    try {
      const merged = { ...theme, brandTagline, ...next };
      const res = await apiClient.patch('/platform/theme', merged);
      if (res.data?.themeConfig) {
        dispatch(setThemeAction(res.data.themeConfig));
        setBanner({ type: 'success', text: 'Workspace theme & branding updated.' });
      }
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to update theme.') });
    } finally {
      setThemeSaving(false);
    }
  };

  const saveIrdConfig = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    setIrdSaving(true);
    try {
      await apiClient.patch('/platform/ird-config', {
        legalName: irdLegalName,
        panNumber: irdPan,
        vatNumber: irdVatNo,
        fiscalYear: irdFiscalYear,
        vatRate: irdVatRate,
        serviceChargeRate: irdServiceCharge,
        irdInvoicePrefix: irdPrefix,
        irdCbmsEnabled: irdCbms,
        currency: currencyCode,
        currencySymbol,
        bankName,
        bankAccountNumber,
        bankAccountTitle,
        qrMerchantCode,
        mobileBankingProvider,
        mobileBankingNumber,
      });
      await dispatch(fetchWorkspaceContext() as never);
      setBanner({
        type: 'success',
        text: `Saved Currency (${currencyCode} / ${currencySymbol}), IRD Tax & Settlement Account settings.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save IRD configuration.') });
    } finally {
      setIrdSaving(false);
    }
  };

  // Subscription CRUD & Renewal
  const openCreateSub = () => {
    setEditingSubId(null);
    setSTenantId(activeTenant?._id ?? subTenantsList[0]?._id ?? '');
    const preset = planCatalog.find(p => p.isActive !== false) ?? planCatalog[0];
    setSPlanName(preset.name);
    setSCycle('Monthly');
    setSPrice(preset.monthlyPrice);
    setSMaxBranches(preset.maxBranches);
    setSMaxUsers(preset.maxUsers);
    setSStatus('Active');
    setSRenewalDate('');
    setSBillingEmail('');
    setSLast4('4242');
    setSAutoRenew(true);
    setSNotes('');
    setSApplyPlanFeatures(true);
    setSubModal(true);
  };

  const openEditSub = (sub: SubscriptionRow) => {
    setEditingSubId(sub._id);
    setSTenantId(sub.tenantId);
    setSPlanName(sub.planName);
    setSCycle(sub.billingCycle);
    setSPrice(sub.monthlyPrice);
    setSMaxBranches(sub.maxBranches);
    setSMaxUsers(sub.maxUsers);
    setSStatus(sub.status);
    setSRenewalDate(sub.renewalDate || '');
    setSBillingEmail(sub.billingEmail || '');
    setSLast4(sub.paymentMethodLast4 || '4242');
    setSAutoRenew(sub.autoRenew !== false);
    setSNotes(sub.notes || '');
    setSApplyPlanFeatures(false);
    setSubModal(true);
  };

  const applyPlanPreset = (planName: string) => {
    setSPlanName(planName);
    const preset = planCatalog.find(p => p.name === planName);
    if (preset) {
      setSPrice(preset.monthlyPrice);
      setSMaxBranches(preset.maxBranches);
      setSMaxUsers(preset.maxUsers);
    }
  };

  const saveSub = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    try {
      const payload = {
        tenantId: sTenantId || undefined,
        planName: sPlanName,
        billingCycle: sCycle,
        monthlyPrice: sPrice,
        maxBranches: sMaxBranches,
        maxUsers: sMaxUsers,
        status: sStatus,
        renewalDate: sRenewalDate || undefined,
        billingEmail: sBillingEmail,
        paymentMethodLast4: sLast4,
        autoRenew: sAutoRenew,
        notes: sNotes,
        applyPlanFeatureMatrix: sApplyPlanFeatures,
      };
      if (editingSubId) {
        await apiClient.patch(`/platform/subscriptions/${editingSubId}`, payload);
        setBanner({ type: 'success', text: `Updated subscription to ${sPlanName} (${sStatus}).` });
      } else {
        await apiClient.post('/platform/subscriptions', payload);
        setBanner({ type: 'success', text: `Provisioned ${sPlanName} subscription.` });
      }
      setSubModal(false);
      await dispatch(fetchWorkspaceContext() as never);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save subscription.') });
    }
  };

  const renewSub = async (sub: SubscriptionRow) => {
    try {
      const res = await apiClient.post(`/platform/subscriptions/${sub._id}/renew`, {});
      setBanner({
        type: 'success',
        text: `Renewed ${sub.planName} through ${res.data.renewalDate}.`,
      });
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to renew subscription.') });
    }
  };

  const deleteSub = async (sub: SubscriptionRow) => {
    try {
      await apiClient.delete(`/platform/subscriptions/${sub._id}`);
      setBanner({
        type: 'success',
        text: `Removed subscription record for ${sub.tenantName || 'tenant'}.`,
      });
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to remove subscription.') });
    }
  };

  // Database Subscription Plan CRUD (SUPER_ADMIN only)
  const openCreatePlan = () => {
    setEditingPlanId(null);
    setPCode('');
    setPName('');
    setPTagline('');
    setPMonthlyPrice(99);
    setPAnnualPrice(990);
    setPMaxBranches(5);
    setPMaxUsers(50);
    setPFeaturesText('POS Terminal & Billing\nKitchen Display System\nInventory & Stock Control');
    setPIsActive(true);
    setPSortOrder(planCatalog.length + 1);
    setPFeatureMatrix({ ...DEFAULT_TENANT_FEATURES });
    setPSyncTenantsOnPlan(false);
    setPlanModal(true);
  };

  const openEditPlan = (plan: SubscriptionPlanRow) => {
    setEditingPlanId(plan._id);
    setPCode(plan.code);
    setPName(plan.name);
    setPTagline(plan.tagline || '');
    setPMonthlyPrice(plan.monthlyPrice);
    setPAnnualPrice(plan.annualPrice ?? plan.monthlyPrice * 10);
    setPMaxBranches(plan.maxBranches);
    setPMaxUsers(plan.maxUsers);
    setPFeaturesText((plan.features ?? []).join('\n'));
    setPIsActive(plan.isActive !== false);
    setPSortOrder(plan.sortOrder ?? 1);
    setPFeatureMatrix({ ...DEFAULT_TENANT_FEATURES, ...(plan.featureMatrix ?? {}) });
    setPSyncTenantsOnPlan(false);
    setPlanModal(true);
  };

  const savePlan = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    setPlanSaving(true);
    try {
      const features = pFeaturesText
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean);
      const payload = {
        code: pCode || undefined,
        name: pName,
        tagline: pTagline,
        monthlyPrice: pMonthlyPrice,
        annualPrice: pAnnualPrice,
        maxBranches: pMaxBranches,
        maxUsers: pMaxUsers,
        features,
        featureMatrix: pFeatureMatrix,
        isActive: pIsActive,
        sortOrder: pSortOrder,
        syncTenantsOnPlan: editingPlanId ? pSyncTenantsOnPlan : undefined,
      };
      if (editingPlanId) {
        await apiClient.patch(`/platform/plans/${editingPlanId}`, payload);
        setBanner({ type: 'success', text: `Updated subscription plan "${pName}".` });
      } else {
        await apiClient.post('/platform/plans', payload);
        setBanner({ type: 'success', text: `Created subscription plan "${pName}".` });
      }
      setPlanModal(false);
      await dispatch(fetchWorkspaceContext() as never);
      loadPlans();
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save subscription plan.') });
    } finally {
      setPlanSaving(false);
    }
  };

  const deletePlan = async (plan: SubscriptionPlanRow) => {
    try {
      await apiClient.delete(`/platform/plans/${plan._id}`);
      setBanner({ type: 'success', text: `Deleted plan "${plan.name}".` });
      loadPlans();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete plan.') });
    }
  };

  // Support Tickets triage
  const openTicketTriage = (t: SupportTicketRow) => {
    setTicketModal(t);
    setTriageStatus(t.status);
    setTriagePriority(t.priority);
    setTriageAssignee(t.assignedToName || 'Platform Support');
    setTriageResolution(t.resolutionSummary || '');
    setTriageComment('');
  };

  const saveTicketTriage = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    if (!ticketModal) return;
    try {
      const res = await apiClient.patch(`/platform/support-tickets/${ticketModal._id}`, {
        status: triageStatus,
        priority: triagePriority,
        assignedToName: triageAssignee,
        resolutionSummary: triageResolution,
        comment: triageComment.trim() || undefined,
      });
      setTicketModal(res.data);
      setTriageComment('');
      setBanner({
        type: 'success',
        text: `Updated support ticket ${ticketModal.ticketNumber} (${triageStatus}).`,
      });
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to update support ticket.') });
    }
  };

  const deleteTicket = async (t: SupportTicketRow) => {
    try {
      await apiClient.delete(`/platform/support-tickets/${t._id}`);
      setBanner({ type: 'success', text: `Deleted ticket ${t.ticketNumber}.` });
      if (ticketModal?._id === t._id) setTicketModal(null);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete ticket.') });
    }
  };

  // Broadcasts
  const openCreateBroadcast = () => {
    setBcTitle('');
    setBcMessage('');
    setBcSeverity('info');
    setBcScope('ALL_TENANTS');
    setBcTargetTenantIds([]);
    setBcExpiresAt('');
    setBroadcastModal(true);
  };

  const saveBroadcast = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    try {
      await apiClient.post('/platform/broadcasts', {
        title: bcTitle,
        message: bcMessage,
        severity: bcSeverity,
        targetScope: bcScope,
        targetTenantIds: bcScope === 'SPECIFIC_TENANTS' ? bcTargetTenantIds : [],
        expiresAt: bcExpiresAt || undefined,
      });
      setBanner({ type: 'success', text: `Published platform broadcast "${bcTitle}".` });
      setBroadcastModal(false);
      await dispatch(fetchWorkspaceContext() as never);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to publish broadcast.') });
    }
  };

  const toggleBroadcast = async (bc: BroadcastRow) => {
    try {
      await apiClient.patch(`/platform/broadcasts/${bc._id}`, { isActive: !bc.isActive });
      setBanner({
        type: 'success',
        text: `${bc.title} ${bc.isActive ? 'paused' : 'activated'}.`,
      });
      await dispatch(fetchWorkspaceContext() as never);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to update broadcast.') });
    }
  };

  const deleteBroadcast = async (bc: BroadcastRow) => {
    try {
      await apiClient.delete(`/platform/broadcasts/${bc._id}`);
      setBanner({ type: 'success', text: `Deleted broadcast "${bc.title}".` });
      await dispatch(fetchWorkspaceContext() as never);
      loadOverview();
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to delete broadcast.') });
    }
  };

  // Global Settings & Security
  const saveGlobalSettings = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    if (!globalSettings) return;
    setSettingsSaving(true);
    try {
      const res = await apiClient.patch('/platform/settings', globalSettings);
      setGlobalSettings(res.data);
      setBanner({
        type: 'success',
        text: 'Global platform configuration & security policies saved.',
      });
      loadOverview();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to save global settings.') });
    } finally {
      setSettingsSaving(false);
    }
  };

  // Platform Roles editor
  const openRoleEditor = (r: PlatformRoleRow) => {
    setEditingRole(r);
    setRolePermsDraft([...r.permissions]);
    setRoleDescDraft(r.description || '');
  };

  const saveRolePermissions = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    if (!editingRole) return;
    try {
      await apiClient.patch(`/platform/roles/${editingRole._id}`, {
        permissions: rolePermsDraft,
        description: roleDescDraft,
      });
      setBanner({
        type: 'success',
        text: `Updated permissions for ${editingRole.name} (${editingRole.tenantName}).`,
      });
      setEditingRole(null);
      loadTabData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiError(err, 'Failed to update role permissions.') });
    }
  };

  const groupedCatalog = useMemo(() => {
    const groups = new Map<string, typeof PERMISSION_CATALOG>();
    for (const item of PERMISSION_CATALOG) {
      const list = groups.get(item.module) ?? [];
      list.push(item);
      groups.set(item.module, list);
    }
    return Array.from(groups.entries());
  }, []);

  const activeSub = subs.find(s => String(s.tenantId) === String(activeTenant?._id)) ?? subs[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform, Tenants, Governance & Health"
        subtitle="Manage hospitality tenants, module feature matrices, support help desk, broadcasts, platform security policies, roles, billing, and health."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && !isPlatformMode && (
              <button
                type="button"
                onClick={() => void dispatch(switchToPlatformModeThunk() as never)}
                className="px-3.5 py-2 text-xs font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-800 rounded-lg"
              >
                Return to Platform Mode
              </button>
            )}
            {!isPlatformMode && canManageBranches && (
              <button
                type="button"
                onClick={openCreateBranch}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Add Branch
              </button>
            )}
            {isPlatformAdmin && tab === 'subscriptions' && (
              <>
                <button
                  type="button"
                  onClick={openCreatePlan}
                  className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  New Plan
                </button>
                <button
                  type="button"
                  onClick={openCreateSub}
                  className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Provision Subscription
                </button>
              </>
            )}
            {isPlatformAdmin && tab === 'broadcasts' && (
              <button
                type="button"
                onClick={openCreateBroadcast}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Bell className="w-4 h-4" />
                <span>Publish Broadcast</span>
              </button>
            )}
            {isPlatformAdmin && (
              <button
                type="button"
                onClick={openCreateTenant}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Provision Tenant</span>
              </button>
            )}
          </div>
        }
      />

      {banner && (
        <div
          className={`flex items-center justify-between px-4 py-3 rounded-xl border text-xs font-medium ${
            banner.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Workspaces</div>
            <div className="text-xl font-semibold font-mono mt-1">
              {overview.summary.activeTenants} / {overview.summary.totalTenants} Active
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {overview.summary.trialTenants} trial · {overview.summary.suspendedTenants} suspended
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Branches &amp; Venues</div>
            <div className="text-xl font-semibold font-mono mt-1">
              {overview.summary.openBranches} / {overview.summary.totalBranches} Open
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {overview.summary.activeUsers} active users provisioned
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Monthly Recurring Revenue</div>
            <div className="text-xl font-semibold font-mono mt-1">
              {formatMoney(overview.summary.mrr)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {overview.summary.activeSubscriptions} active plans ·{' '}
              {overview.summary.pastDueSubscriptions} past due
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">
              {isPlatformAdmin ? 'Help Desk & Broadcasts' : 'Annual Run Rate (ARR)'}
            </div>
            {isPlatformAdmin ? (
              <>
                <div className="text-xl font-semibold font-mono mt-1">
                  {overview.summary.openSupportTickets ?? 0} Open Tickets
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {overview.summary.urgentSupportTickets ?? 0} urgent ·{' '}
                  {overview.summary.activeBroadcasts ?? 0} broadcasts ·{' '}
                  {overview.summary.maintenanceMode ? 'Maintenance ON' : 'Live'}
                </div>
              </>
            ) : (
              <>
                <div className="text-xl font-semibold font-mono mt-1">
                  {formatMoney(overview.summary.arr)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Tenant Workspace Scope</div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {visibleTabs.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => switchTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === t.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'tenants' && (
        <DataTable
          rows={tenantRows}
          rowKey={r => r._id}
          loading={loading}
          search={search}
          onSearchChange={v => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search tenants, venue types, slugs..."
          filterOptions={['All', 'Active', 'Trial', 'Suspended']}
          activeFilter={statusFilter}
          onFilterChange={v => {
            setStatusFilter(v);
            setPage(1);
          }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          toolbarExtra={
            <select
              value={categoryFilter}
              onChange={e => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="All">All Venue Concepts</option>
              {Object.values(VenueType).map(v => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          }
          columns={[
            {
              key: 'name',
              label: 'Tenant Workspace',
              sortable: true,
              render: r => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div>
                  <div className="text-[11px] font-mono text-slate-400">{r.slug}</div>
                  {(r.ownerContact || r.adminContact) && (
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {r.ownerContact ? `Owner: ${r.ownerContact.email}` : ''}
                      {r.ownerContact && r.adminContact ? ' · ' : ''}
                      {r.adminContact ? `Admin: ${r.adminContact.email}` : ''}
                    </div>
                  )}
                </div>
              ),
            },
            {
              key: 'venueType',
              label: 'Venue',
              sortable: true,
              render: r => <span className="text-xs">{r.venueType}</span>,
            },
            {
              key: 'subscriptionPlan',
              label: 'Plan & Quotas',
              sortable: true,
              render: r => {
                const enabledFeatures = Object.values(r.featureMatrix ?? DEFAULT_TENANT_FEATURES).filter(Boolean).length;
                return (
                  <div>
                    <div className="text-xs font-medium">{r.subscriptionPlan}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {r.branchCount ?? 0}/{r.maxBranches ?? 5} br · {r.userCount ?? 0}/
                      {r.maxUsers ?? 60} usr · {enabledFeatures}/{TENANT_FEATURE_DEFINITIONS.length} modules
                    </div>
                  </div>
                );
              },
            },
            {
              key: 'currency',
              label: 'Currency / Tax',
              sortable: true,
              render: r => (
                <span className="font-mono text-xs">
                  {r.currency} ({resolveCurrencySymbol(r.currency, r.currencySymbol)}) · {r.taxRate}%
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: r => (
                <span className={`text-xs font-medium ${getTextColor(r)}`}>
                  {r.status === 'Suspended' ? 'Suspended (Frozen)' : r.status}
                </span>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: r => {
                const isCurrent = !isPlatformMode && r._id === activeTenant?._id;
                return (
                  <div className="inline-flex flex-wrap items-center justify-end gap-2">
                    {isPlatformAdmin &&
                      (isCurrent ? (
                        <button
                          type="button"
                          onClick={() => void dispatch(switchToPlatformModeThunk() as never)}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-800"
                        >
                          Exit Acting
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void dispatch(switchTenantThunk(r._id) as never)}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-md btn-accent"
                        >
                          Act as Admin
                        </button>
                      ))}
                    {isPlatformAdmin && (
                      <button
                        type="button"
                        onClick={() => openFeatureModal(r)}
                        className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                      >
                        <Sliders className="w-3 h-3" /> Features
                      </button>
                    )}
                    {canManageTenant && (
                      <button
                        type="button"
                        onClick={() => openEditTenant(r)}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Edit
                      </button>
                    )}
                    {isPlatformAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleTenantStatus(r)}
                          className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5"
                        >
                          <ShieldAlert className="w-3 h-3" />{' '}
                          {r.status === 'Suspended' ? 'Activate' : 'Suspend'}
                        </button>
                        {!isCurrent && (
                          <button
                            type="button"
                            onClick={() => deleteTenant(r)}
                            className="text-xs font-medium text-rose-600 hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      )}

      {tab === 'branches' && (
        <DataTable
          rows={branchRows}
          rowKey={r => r._id}
          loading={loading}
          search={search}
          onSearchChange={v => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search branch name, code, address, manager..."
          filterOptions={['All', 'Open', 'Closed', 'Maintenance']}
          activeFilter={statusFilter}
          onFilterChange={v => {
            setStatusFilter(v);
            setPage(1);
          }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          columns={[
            {
              key: 'code',
              label: 'Code',
              sortable: true,
              render: r => (
                <span className="font-mono text-xs font-semibold text-accent">{r.code}</span>
              ),
            },
            {
              key: 'name',
              label: 'Branch Location',
              sortable: true,
              render: r => (
                <div>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-slate-500">{r.address}</div>
                </div>
              ),
            },
            {
              key: 'managerName',
              label: 'Manager',
              sortable: true,
              render: r => <span>{r.managerName || 'Unassigned'}</span>,
            },
            {
              key: 'seatingCapacity',
              label: 'Seats',
              align: 'right',
              sortable: true,
              render: r => <span className="font-mono">{r.seatingCapacity}</span>,
            },
            {
              key: 'isFlagship',
              label: 'Tier',
              sortable: true,
              render: r => (
                <span className="text-xs font-medium">
                  {r.isFlagship ? 'Flagship' : 'Standard'}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: r => (
                <span className={`text-xs font-medium ${getTextColor(r)}`}>{r.status}</span>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: r => (
                <div className="inline-flex items-center gap-2">
                  {canManageBranches && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditBranch(r)}
                        className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteBranch(r)}
                        className="text-xs font-medium text-rose-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'subscriptions' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Active Workspace Branch Quota</span>
                <span className="font-mono font-semibold">
                  {usage.branchesUsed} / {activeSub?.maxBranches ?? 5}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full"
                  style={{
                    width: `${Math.min(100, Math.round((usage.branchesUsed / Math.max(1, activeSub?.maxBranches ?? 5)) * 100))}%`,
                  }}
                />
              </div>
              <div className="text-[11px] text-slate-500">
                {activeSub?.planName ?? 'Growth Multi-Branch'} plan capacity
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Active Workspace Licensed Users</span>
                <span className="font-mono font-semibold">
                  {usage.usersUsed} / {activeSub?.maxUsers ?? 60}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full"
                  style={{
                    width: `${Math.min(100, Math.round((usage.usersUsed / Math.max(1, activeSub?.maxUsers ?? 60)) * 100))}%`,
                  }}
                />
              </div>
              <div className="text-[11px] text-slate-500">
                Status: {activeSub?.status ?? 'Active'} · Renews {activeSub?.renewalDate ?? '—'}
              </div>
            </div>
          </div>

          {!isPlatformAdmin && (
            <div className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Subscriptions, billing quotas, and module entitlements are managed centrally by Platform Super Admin. Contact support to upgrade or modify your plan.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {planCatalog
              .filter(plan => plan.isActive !== false)
              .map(plan => {
                const isCurrent = activeSub?.planName === plan.name;
                const enabledCount = Object.values(plan.featureMatrix ?? DEFAULT_TENANT_FEATURES).filter(Boolean).length;
                return (
                  <div
                    key={plan._id || plan.code}
                    className={`bg-white dark:bg-slate-900 border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                      isCurrent
                        ? 'border-emerald-600 ring-1 ring-emerald-600/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{plan.name}</span>
                        {isCurrent && (
                          <span className="text-[10px] font-semibold text-emerald-600">CURRENT</span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{plan.tagline}</p>
                      <div className="mt-2 font-mono text-lg font-semibold">
                        {formatMoney(plan.monthlyPrice)}
                        <span className="text-xs font-normal text-slate-500">/mo</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {plan.maxBranches} br · {plan.maxUsers} users · {enabledCount} modules
                      </div>
                      <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                        {(plan.features ?? []).map(f => (
                          <li key={f}>• {f}</li>
                        ))}
                      </ul>
                    </div>
                    {isPlatformAdmin && activeSub && !isCurrent && (
                      <button
                        type="button"
                        onClick={() => {
                          apiClient
                            .patch(`/platform/subscriptions/${activeSub._id}`, {
                              planName: plan.name,
                              monthlyPrice: plan.monthlyPrice,
                              maxBranches: plan.maxBranches,
                              maxUsers: plan.maxUsers,
                              applyPlanFeatureMatrix: true,
                            })
                            .then(() => {
                              setBanner({
                                type: 'success',
                                text: `Switched workspace to ${plan.name} and synced module features.`,
                              });
                              dispatch(fetchWorkspaceContext() as never);
                              loadOverview();
                              loadTabData();
                            })
                            .catch(err =>
                              setBanner({
                                type: 'error',
                                text: getApiError(err, 'Failed to switch plan.'),
                              })
                            );
                        }}
                        className="w-full py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Switch to {plan.name}
                      </button>
                    )}
                  </div>
                );
              })}
          </div>

          {isPlatformAdmin && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">
                    Database Subscription Plan Catalog &amp; Default Feature Matrices
                  </h3>
                  <p className="text-xs text-slate-500">
                    Manage pricing tiers, user/branch quotas, and default module entitlements stored in MongoDB.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreatePlan}
                  className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" /> Create Plan
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Plan &amp; Code</th>
                      <th className="py-2 pr-3 font-medium">Pricing</th>
                      <th className="py-2 pr-3 font-medium">Quotas</th>
                      <th className="py-2 pr-3 font-medium">Modules Enabled</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {planCatalog.map(plan => {
                      const modCount = Object.values(plan.featureMatrix ?? DEFAULT_TENANT_FEATURES).filter(Boolean).length;
                      return (
                        <tr key={plan._id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{plan.name}</div>
                            <div className="text-[11px] font-mono text-slate-400">{plan.code}</div>
                          </td>
                          <td className="py-2.5 pr-3 font-mono">
                            {formatMoney(plan.monthlyPrice)}/mo · {formatMoney(plan.annualPrice ?? plan.monthlyPrice * 10)}/yr
                          </td>
                          <td className="py-2.5 pr-3 font-mono">
                            {plan.maxBranches} br · {plan.maxUsers} usr
                          </td>
                          <td className="py-2.5 pr-3 font-mono">
                            {modCount}/{TENANT_FEATURE_DEFINITIONS.length} modules
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`text-xs font-medium ${plan.isActive !== false ? 'text-emerald-600' : 'text-slate-400'}`}
                            >
                              {plan.isActive !== false ? 'Active' : 'Archived'}
                            </span>
                          </td>
                          <td className="py-2.5 text-right space-x-3">
                            <button
                              type="button"
                              onClick={() => openEditPlan(plan)}
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              Edit Plan &amp; Matrix
                            </button>
                            <button
                              type="button"
                              onClick={() => void deletePlan(plan)}
                              className="text-xs font-medium text-rose-600 hover:underline"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <DataTable
            rows={subs}
            rowKey={r => r._id}
            loading={loading}
            search={search}
            onSearchChange={v => {
              setSearch(v);
              setPage(1);
            }}
            searchPlaceholder="Search tenant, plan, billing email..."
            filterOptions={['All', 'Active', 'Trial', 'Past Due', 'Cancelled']}
            activeFilter={statusFilter}
            onFilterChange={v => {
              setStatusFilter(v);
              setPage(1);
            }}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            toolbarExtra={
              <select
                value={categoryFilter}
                onChange={e => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Billing Cycles</option>
                <option value="Monthly">Monthly</option>
                <option value="Annual">Annual</option>
              </select>
            }
            columns={[
              {
                key: 'tenantName',
                label: 'Tenant',
                sortable: true,
                render: r => (
                  <div>
                    <div className="font-medium">{r.tenantName || 'Workspace'}</div>
                    <div className="text-[11px] text-slate-500">
                      {r.billingEmail || r.venueType || 'No billing email'}
                    </div>
                  </div>
                ),
              },
              {
                key: 'planName',
                label: 'Subscription Plan',
                sortable: true,
                render: r => (
                  <div>
                    <div className="font-medium">{r.planName}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Card •••• {r.paymentMethodLast4 || '4242'} ·{' '}
                      {r.autoRenew === false ? 'Manual' : 'Auto-renew'}
                    </div>
                  </div>
                ),
              },
              {
                key: 'billingCycle',
                label: 'Cycle',
                sortable: true,
                render: r => <span className="text-xs">{r.billingCycle}</span>,
              },
              {
                key: 'monthlyPrice',
                label: 'Monthly Rate',
                align: 'right',
                sortable: true,
                render: r => (
                  <span className="font-mono font-semibold">{formatMoney(r.monthlyPrice)}</span>
                ),
              },
              {
                key: 'maxBranches',
                label: 'Quotas',
                align: 'right',
                sortable: true,
                render: r => (
                  <span className="font-mono text-xs">
                    {r.branchesUsed ?? 0}/{r.maxBranches} br · {r.usersUsed ?? 0}/{r.maxUsers} usr
                  </span>
                ),
              },
              {
                key: 'renewalDate',
                label: 'Renewal',
                sortable: true,
                render: r => <span className="font-mono text-xs">{r.renewalDate}</span>,
              },
              {
                key: 'status',
                label: 'Status',
                sortable: true,
                render: r => (
                  <span className={`text-xs font-medium ${getTextColor(r, 's')}`}>{r.status}</span>
                ),
              },
              {
                key: 'actions',
                label: 'Billing',
                align: 'right',
                render: r => (
                  <div className="inline-flex items-center gap-2">
                    {isPlatformAdmin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditSub(r)}
                          className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> Manage
                        </button>
                        <button
                          type="button"
                          onClick={() => renewSub(r)}
                          className="text-xs font-medium text-emerald-600 hover:underline inline-flex items-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Renew
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSub(r)}
                          className="text-xs font-medium text-rose-600 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-400">Read-only</span>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {tab === 'support' && isPlatformAdmin && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { label: 'Total Tickets', val: ticketSummary.total },
              { label: 'Open Queue', val: ticketSummary.open },
              { label: 'In Progress', val: ticketSummary.inProgress },
              { label: 'Resolved / Closed', val: ticketSummary.resolved },
              { label: 'Urgent SLA', val: ticketSummary.urgent },
            ].map(card => (
              <div
                key={card.label}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5"
              >
                <div className="text-[11px] text-slate-500">{card.label}</div>
                <div className="text-lg font-semibold font-mono mt-0.5">{card.val}</div>
              </div>
            ))}
          </div>

          <DataTable
            rows={tickets}
            rowKey={r => r._id}
            loading={loading}
            search={search}
            onSearchChange={v => {
              setSearch(v);
              setPage(1);
            }}
            searchPlaceholder="Search ticket #, tenant, subject, creator..."
            filterOptions={['All', 'Open', 'In Progress', 'Waiting on Tenant', 'Resolved', 'Closed']}
            activeFilter={statusFilter}
            onFilterChange={v => {
              setStatusFilter(v);
              setPage(1);
            }}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            toolbarExtra={
              <div className="flex flex-wrap items-center gap-2">
                {allTenantsForPicker.length > 0 && (
                  <select
                    value={supportTenantFilter}
                    onChange={e => {
                      setSupportTenantFilter(e.target.value);
                      setSupportBranchFilter('ALL');
                      setPage(1);
                    }}
                    className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="ALL">All Tenants</option>
                    {allTenantsForPicker.map(t => (
                      <option key={t._id} value={t._id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
                {supportBranches.length > 0 && (
                  <select
                    value={supportBranchFilter}
                    onChange={e => {
                      setSupportBranchFilter(e.target.value);
                      setPage(1);
                    }}
                    className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="ALL">All Branches</option>
                    {supportBranches.map(b => (
                      <option key={b._id} value={b._id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={categoryFilter}
                  onChange={e => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="All">All Priorities</option>
                  <option value="Urgent">Urgent</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            }
            columns={[
              {
                key: 'ticketNumber',
                label: 'Ticket',
                sortable: true,
                render: r => (
                  <div>
                    <div className="font-mono text-xs font-semibold text-accent">
                      {r.ticketNumber}
                    </div>
                    <div className="text-[11px] text-slate-500">{r.category}</div>
                  </div>
                ),
              },
              {
                key: 'tenantName',
                label: 'Tenant, Branch & Reporter',
                sortable: true,
                render: r => (
                  <div>
                    <div className="text-xs font-medium">
                      {r.tenantName}
                      {r.branchName ? (
                        <span className="text-slate-500 font-normal">
                          {' '}· {r.branchName}{r.branchCode ? ` (${r.branchCode})` : ''}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {r.createdByName} ({r.createdByEmail})
                    </div>
                  </div>
                ),
              },
              {
                key: 'subject',
                label: 'Issue',
                sortable: true,
                render: r => (
                  <div className="max-w-xs">
                    <div className="text-xs font-medium truncate">{r.subject}</div>
                    <div className="text-[11px] text-slate-500 truncate">{r.description}</div>
                  </div>
                ),
              },
              {
                key: 'priority',
                label: 'Priority',
                sortable: true,
                render: r => <span className={`text-xs ${getPriorityTone(r.priority)}`}>{r.priority}</span>,
              },
              {
                key: 'status',
                label: 'Status',
                sortable: true,
                render: r => (
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-medium ${getTicketStatusTone(r.status)}`}
                  >
                    {r.status}
                  </span>
                ),
              },
              {
                key: 'actions',
                label: 'Help Desk',
                align: 'right',
                render: r => (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openTicketTriage(r)}
                      className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
                    >
                      <LifeBuoy className="w-3.5 h-3.5" /> Triage &amp; Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTicket(r)}
                      className="text-xs font-medium text-rose-600 hover:underline inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {tab === 'broadcasts' && isPlatformAdmin && (
        <DataTable
          rows={broadcastRows}
          rowKey={r => r._id}
          loading={loading}
          search={search}
          onSearchChange={v => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search broadcast title or message..."
          filterOptions={['All', 'Active', 'Inactive']}
          activeFilter={statusFilter}
          onFilterChange={v => {
            setStatusFilter(v);
            setPage(1);
          }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          columns={[
            {
              key: 'title',
              label: 'Broadcast Announcement',
              sortable: true,
              render: r => (
                <div className="max-w-md">
                  <div className="font-medium text-xs">{r.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{r.message}</div>
                </div>
              ),
            },
            {
              key: 'severity',
              label: 'Severity',
              sortable: true,
              render: r => (
                <span className="text-xs font-mono uppercase font-semibold">{r.severity}</span>
              ),
            },
            {
              key: 'targetScope',
              label: 'Audience',
              sortable: true,
              render: r => (
                <span className="text-xs">
                  {r.targetScope === 'ALL_TENANTS'
                    ? 'All Tenants'
                    : `${r.targetTenantIds?.length ?? 0} Selected Tenants`}
                </span>
              ),
            },
            {
              key: 'isActive',
              label: 'State',
              sortable: true,
              render: r => (
                <span
                  className={`text-xs font-medium ${r.isActive ? 'text-emerald-600' : 'text-slate-500'}`}
                >
                  {r.isActive ? 'Active' : 'Paused'}
                </span>
              ),
            },
            {
              key: 'expiresAt',
              label: 'Expires',
              render: r => (
                <span className="text-xs font-mono text-slate-500">
                  {r.expiresAt ? new Date(r.expiresAt).toLocaleDateString() : 'Never'}
                </span>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: r => (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleBroadcast(r)}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    {r.isActive ? 'Pause' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteBroadcast(r)}
                    className="text-xs font-medium text-rose-600 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'settings' && isPlatformAdmin && globalSettings && (
        <form onSubmit={saveGlobalSettings} className="space-y-6 max-w-4xl">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-accent" />
              <h3 className="text-base font-semibold">Application Global Settings</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="gAppName" className="block text-xs font-medium mb-1">
                  Platform Application Name
                </label>
                <input
                  id="gAppName"
                  type="text"
                  value={globalSettings.appName}
                  onChange={e =>
                    setGlobalSettings({ ...globalSettings, appName: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="gSupportEmail" className="block text-xs font-medium mb-1">
                  Platform Help Desk Email
                </label>
                <input
                  id="gSupportEmail"
                  type="email"
                  value={globalSettings.supportEmail}
                  onChange={e =>
                    setGlobalSettings({ ...globalSettings, supportEmail: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="gCurr" className="block text-xs font-medium mb-1">
                  Default Currency Code
                </label>
                <input
                  id="gCurr"
                  type="text"
                  value={globalSettings.defaultCurrency}
                  onChange={e =>
                    setGlobalSettings({
                      ...globalSettings,
                      defaultCurrency: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="gTax" className="block text-xs font-medium mb-1">
                  Default Tax / VAT Rate (%)
                </label>
                <input
                  id="gTax"
                  type="number"
                  step="0.1"
                  value={globalSettings.defaultTaxRate}
                  onChange={e =>
                    setGlobalSettings({
                      ...globalSettings,
                      defaultTaxRate: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="gTimezone" className="block text-xs font-medium mb-1">
                  Default Timezone
                </label>
                <input
                  id="gTimezone"
                  type="text"
                  value={globalSettings.defaultTimezone}
                  onChange={e =>
                    setGlobalSettings({ ...globalSettings, defaultTimezone: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                <input
                  type="checkbox"
                  checked={globalSettings.maintenanceMode}
                  onChange={e =>
                    setGlobalSettings({ ...globalSettings, maintenanceMode: e.target.checked })
                  }
                  className="rounded"
                />
                <span>
                  Enable Global Maintenance Mode (blocks non-Super Admin access with HTTP 503)
                </span>
              </label>
              <input
                type="text"
                value={globalSettings.maintenanceMessage}
                onChange={e =>
                  setGlobalSettings({ ...globalSettings, maintenanceMessage: e.target.value })
                }
                placeholder="Scheduled platform maintenance message..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-accent" />
              <h3 className="text-base font-semibold">Platform Security &amp; Identity Policy</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="secMinLen" className="block text-xs font-medium mb-1">
                  Min Password Length
                </label>
                <input
                  id="secMinLen"
                  type="number"
                  min={6}
                  max={32}
                  value={globalSettings.securityPolicy.minPasswordLength}
                  onChange={e =>
                    setGlobalSettings({
                      ...globalSettings,
                      securityPolicy: {
                        ...globalSettings.securityPolicy,
                        minPasswordLength: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="secSession" className="block text-xs font-medium mb-1">
                  Session Timeout (min)
                </label>
                <input
                  id="secSession"
                  type="number"
                  min={15}
                  value={globalSettings.securityPolicy.sessionTimeoutMinutes}
                  onChange={e =>
                    setGlobalSettings({
                      ...globalSettings,
                      securityPolicy: {
                        ...globalSettings.securityPolicy,
                        sessionTimeoutMinutes: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="secMaxFail" className="block text-xs font-medium mb-1">
                  Max Failed Logins
                </label>
                <input
                  id="secMaxFail"
                  type="number"
                  min={3}
                  value={globalSettings.securityPolicy.maxFailedLogins}
                  onChange={e =>
                    setGlobalSettings({
                      ...globalSettings,
                      securityPolicy: {
                        ...globalSettings.securityPolicy,
                        maxFailedLogins: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={globalSettings.securityPolicy.requireUppercaseAndNumber}
                  onChange={e =>
                    setGlobalSettings({
                      ...globalSettings,
                      securityPolicy: {
                        ...globalSettings.securityPolicy,
                        requireUppercaseAndNumber: e.target.checked,
                      },
                    })
                  }
                  className="rounded"
                />
                <span>Require uppercase &amp; digit in passwords</span>
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={globalSettings.securityPolicy.enforceTwoFactorForAdmins}
                  onChange={e =>
                    setGlobalSettings({
                      ...globalSettings,
                      securityPolicy: {
                        ...globalSettings.securityPolicy,
                        enforceTwoFactorForAdmins: e.target.checked,
                      },
                    })
                  }
                  className="rounded"
                />
                <span>Enforce 2FA for Owner/Admin logins</span>
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={globalSettings.securityPolicy.allowCustomRoles}
                  onChange={e =>
                    setGlobalSettings({
                      ...globalSettings,
                      securityPolicy: {
                        ...globalSettings.securityPolicy,
                        allowCustomRoles: e.target.checked,
                      },
                    })
                  }
                  className="rounded"
                />
                <span>Allow Tenants to create Custom Roles</span>
              </label>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">Default Tenant Feature Matrix</h3>
                <p className="text-xs text-slate-500">
                  Modules enabled by default whenever a new hospitality tenant is provisioned.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {TENANT_FEATURE_DEFINITIONS.map(def => (
                <label
                  key={def.key}
                  className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={globalSettings.defaultFeatureMatrix?.[def.key] !== false}
                    onChange={e =>
                      setGlobalSettings({
                        ...globalSettings,
                        defaultFeatureMatrix: {
                          ...DEFAULT_TENANT_FEATURES,
                          ...(globalSettings.defaultFeatureMatrix ?? {}),
                          [def.key]: e.target.checked,
                        },
                      })
                    }
                    className="mt-0.5 rounded"
                  />
                  <div>
                    <div className="font-medium">{def.label}</div>
                    <div className="text-[11px] text-slate-500">{def.description}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                disabled={settingsSaving}
                className="btn-accent px-5 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
              >
                {settingsSaving ? 'Saving...' : 'Save Global & Security Policies'}
              </button>
            </div>
          </div>
        </form>
      )}

      {tab === 'roles' && isPlatformAdmin && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search role key, name, or tenant..."
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg w-64"
              />
              <select
                value={roleTenantFilter}
                onChange={e => setRoleTenantFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="ALL">All Scopes (Global + Tenants)</option>
                <option value="GLOBAL">Global Platform Roles Only</option>
                {allTenantsForPicker.map(t => (
                  <option key={t._id} value={t._id}>
                    Tenant: {t.name}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-xs text-slate-500 font-mono">
              {platformRoles.length} roles across platform
            </span>
          </div>

          <DataTable
            rows={platformRoles}
            rowKey={r => r._id}
            loading={loading}
            columns={[
              {
                key: 'name',
                label: 'Role',
                render: r => (
                  <div>
                    <div className="font-medium text-xs flex items-center gap-1.5">
                      <span>{r.name}</span>
                      {r.isSystem ? (
                        <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          System
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 text-[10px] rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300">
                          Custom
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">{r.key}</div>
                  </div>
                ),
              },
              {
                key: 'tenantName',
                label: 'Workspace Scope',
                render: r => (
                  <div>
                    <div className="text-xs font-medium">{r.tenantName}</div>
                    <div className="text-[11px] text-slate-500">{r.tenantStatus}</div>
                  </div>
                ),
              },
              {
                key: 'permissionsCount',
                label: 'Permissions',
                align: 'right',
                render: r => (
                  <span className="font-mono text-xs">{r.permissionsCount} / {ALL_PERMISSIONS.length}</span>
                ),
              },
              {
                key: 'userCount',
                label: 'Assigned Users',
                align: 'right',
                render: r => <span className="font-mono text-xs">{r.userCount}</span>,
              },
              {
                key: 'actions',
                label: 'Governance',
                align: 'right',
                render: r => (
                  <button
                    type="button"
                    onClick={() => openRoleEditor(r)}
                    className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
                  >
                    <KeyRound className="w-3.5 h-3.5" /> Inspect / Edit
                  </button>
                ),
              },
            ]}
          />
        </div>
      )}

      {tab === 'theme' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6 max-w-2xl">
          <div>
            <h3 className="text-base font-semibold">Tenant Brand Palette ({activeTenant?.name})</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Persisted per tenant in MongoDB and applied live across the UI.
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="brandTagline" className="block text-xs font-medium">
              Workspace Brand Tagline
            </label>
            <div className="flex items-center gap-2">
              <input
                id="brandTagline"
                type="text"
                value={brandTagline}
                onChange={e => setBrandTagline(e.target.value)}
                placeholder="Hospitality Operations Suite"
                className="flex-1 px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <button
                type="button"
                disabled={themeSaving}
                onClick={() => saveTheme({ brandTagline })}
                className="btn-accent px-4 py-2 text-xs font-medium rounded-lg"
              >
                Save Tagline
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {Object.entries(TENANT_THEME_PRESETS).map(([key, preset]) => {
              const selected = theme.presetName === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={themeSaving}
                  onClick={() =>
                    saveTheme({
                      presetName: key as TenantThemeConfig['presetName'],
                      accentPrimary: preset.accentPrimary,
                      accentHover: preset.accentHover,
                    })
                  }
                  className={`p-3.5 text-left border rounded-xl transition-colors ${
                    selected
                      ? 'border-slate-900 dark:border-slate-100 bg-slate-50 dark:bg-slate-800/70'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div
                    className="w-6 h-6 rounded-md mb-2"
                    style={{ backgroundColor: preset.accentPrimary }}
                  />
                  <div className="text-xs font-semibold">{preset.label}</div>
                  <div className="text-[11px] font-mono text-slate-500">{preset.accentPrimary}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xs font-medium mb-2">Surface Mode</div>
              <div className="flex items-center gap-2">
                {(['light', 'dark'] as const).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => saveTheme({ mode })}
                    className={`px-4 py-2 text-xs font-medium rounded-lg border capitalize ${
                      theme.mode === mode
                        ? 'btn-accent border-transparent'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {mode} Mode
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium mb-2">Data Grid Density</div>
              <div className="flex items-center gap-2">
                {(['comfortable', 'compact'] as const).map(density => (
                  <button
                    key={density}
                    type="button"
                    onClick={() => saveTheme({ density })}
                    className={`px-4 py-2 text-xs font-medium rounded-lg border capitalize ${
                      theme.density === density
                        ? 'btn-accent border-transparent'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {density}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'ird' && (
        <form
          onSubmit={saveIrdConfig}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 max-w-2xl"
        >
          <div>
            <h3 className="text-base font-semibold">
              Customizable Currency &amp; IRD Tax Billing ({activeTenant?.name})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize workspace currency &amp; display symbol alongside Seller Legal Name, PAN/VAT
              registration, and CBMS invoice rules.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Workspace Currency &amp; Symbol
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="curr"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  Currency Preset
                </label>
                <select
                  id="curr"
                  value={
                    CURRENCY_PRESETS.some(p => p.code === currencyCode) ? currencyCode : 'CUSTOM'
                  }
                  onChange={e => {
                    const nextCode = e.target.value;
                    if (nextCode === 'CUSTOM') return;
                    setCurrencyCode(nextCode);
                    setCurrencySymbol(resolveCurrencySymbol(nextCode));
                  }}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {CURRENCY_PRESETS.map(p => (
                    <option key={p.code} value={p.code}>
                      {p.code} — {p.name} ({p.symbol})
                    </option>
                  ))}
                  <option value="CUSTOM">Custom Currency...</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="curr_code"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  Currency Code
                </label>
                <input
                  id="curr_code"
                  type="text"
                  required
                  value={currencyCode}
                  onChange={e => {
                    const code = e.target.value.toUpperCase();
                    setCurrencyCode(code);
                    if (code === 'NPR') setCurrencySymbol('Rs.');
                  }}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="currencySymbol"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  Currency Symbol
                </label>
                <input
                  id="currencySymbol"
                  type="text"
                  required
                  value={currencySymbol}
                  onChange={e => setCurrencySymbol(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="irdLegalName" className="block text-xs font-medium mb-1">
                Registered Legal Entity Name
              </label>
              <input
                id="irdLegalName"
                type="text"
                required
                value={irdLegalName}
                onChange={e => setIrdLegalName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="irdPan" className="block text-xs font-medium mb-1">
                IRD PAN Number
              </label>
              <input
                id="irdPan"
                type="text"
                required
                value={irdPan}
                onChange={e => setIrdPan(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="irdVatNo" className="block text-xs font-medium mb-1">
                VAT Registration No.
              </label>
              <input
                id="irdVatNo"
                type="text"
                value={irdVatNo}
                onChange={e => setIrdVatNo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="irdFiscalYear" className="block text-xs font-medium mb-1">
                Active Fiscal Year
              </label>
              <input
                id="irdFiscalYear"
                type="text"
                required
                value={irdFiscalYear}
                onChange={e => setIrdFiscalYear(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="irdPrefix" className="block text-xs font-medium mb-1">
                Invoice Number Prefix
              </label>
              <input
                id="irdPrefix"
                type="text"
                required
                value={irdPrefix}
                onChange={e => setIrdPrefix(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="irdVatRate" className="block text-xs font-medium mb-1">
                Standard VAT Rate (%)
              </label>
              <input
                id="irdVatRate"
                type="number"
                step="0.1"
                min={0}
                max={50}
                value={irdVatRate}
                onChange={e => setIrdVatRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="irdServiceCharge" className="block text-xs font-medium mb-1">
                Service Charge (%)
              </label>
              <input
                id="irdServiceCharge"
                type="number"
                step="0.1"
                min={0}
                max={25}
                value={irdServiceCharge}
                onChange={e => setIrdServiceCharge(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <label
            htmlFor="irdCbms"
            className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300"
          >
            <input
              id="irdCbms"
              type="checkbox"
              checked={irdCbms}
              onChange={e => setIrdCbms(e.target.checked)}
              className="rounded"
            />
            <span>Enable real-time IRD CBMS invoice verification &amp; reprint tracking</span>
          </label>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Payment &amp; Settlement Accounts (QR, Bank Transfer &amp; Mobile Banking)
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                These verified settlement accounts are automatically embedded and locked into dynamic
                payment QRs so scanned bills cannot be tampered with.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="bankName"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  Bank Name
                </label>
                <input
                  id="bankName"
                  type="text"
                  placeholder="e.g. Nabil Bank Ltd."
                  value={bankName}
                  onChange={e => setBankName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="bankAccountNumber"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  Bank Account Number
                </label>
                <input
                  id="bankAccountNumber"
                  type="text"
                  placeholder="e.g. 0110017504921"
                  value={bankAccountNumber}
                  onChange={e => setBankAccountNumber(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="bankAccountTitle"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  Account Holder / Title
                </label>
                <input
                  id="bankAccountTitle"
                  type="text"
                  placeholder="Registered business account title"
                  value={bankAccountTitle}
                  onChange={e => setBankAccountTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="qrMerchantCode"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  QR / Fonepay Merchant Code
                </label>
                <input
                  id="qrMerchantCode"
                  type="text"
                  placeholder="e.g. FONEPAY-884120"
                  value={qrMerchantCode}
                  onChange={e => setQrMerchantCode(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="mobileBankingProvider"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  Mobile Banking / Wallet Provider
                </label>
                <input
                  id="mobileBankingProvider"
                  type="text"
                  placeholder="e.g. eSewa / Khalti / Fonepay"
                  value={mobileBankingProvider}
                  onChange={e => setMobileBankingProvider(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="mobileBankingNumber"
                  className="block text-[11px] font-medium mb-1 text-slate-600 dark:text-slate-400"
                >
                  Mobile Banking Account / Wallet ID
                </label>
                <input
                  id="mobileBankingNumber"
                  type="text"
                  placeholder="e.g. 9801122334"
                  value={mobileBankingNumber}
                  onChange={e => setMobileBankingNumber(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              disabled={irdSaving}
              className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {irdSaving ? 'Saving...' : 'Save Currency & IRD Settings'}
            </button>
          </div>
        </form>
      )}

      {tab === 'health' && health && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={loadTabData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Telemetry
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Runtime Status</div>
              <div className="mt-1 text-xl font-semibold text-emerald-600">{health.status}</div>
              <div className="mt-1 text-xs font-mono text-slate-500">
                Node {health.nodeVersion} · {health.uptimeSeconds}s uptime
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Database Connectivity</div>
              <div className="mt-1 text-xl font-semibold">{health.database.state}</div>
              <div className="mt-1 text-xs font-mono text-slate-500">{health.database.engine}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Redis Cache &amp; Security</div>
              <div
                className={`mt-1 text-xl font-semibold ${
                  health.redis?.connected ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {health.redis?.mode === 'redis' ? 'Redis Active' : 'Memory Fallback'}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-500">
                {typeof health.redis?.latencyMs === 'number' ? `${health.redis.latencyMs}ms · ` : ''}
                {health.redis?.keysCount ?? 0} cached keys
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Memory Footprint</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums">
                {health.memoryMb.heapUsed} MB
              </div>
              <div className="mt-1 text-xs font-mono text-slate-500">
                RSS {health.memoryMb.rss} MB · {health.storageProvider}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Live Collection Counts</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums">
                {health.counts.orders} Orders
              </div>
              <div className="mt-1 text-xs font-mono text-slate-500">
                {health.counts.tenants} tenants · {health.counts.branches} branches ·{' '}
                {health.counts.users} users · {health.counts.openTickets ?? 0} open tickets
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tenant Provision / Edit Modal */}
      <Modal
        isOpen={tenantModal}
        onClose={() => setTenantModal(false)}
        title={editingTenantId ? 'Edit Hospitality Tenant' : 'Provision Hospitality Tenant'}
      >
        <form onSubmit={saveTenant} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          <div>
            <label htmlFor="tName" className="block text-xs font-medium mb-1">
              Brand / Tenant Name
            </label>
            <input
              id="tName"
              type="text"
              required
              value={tName}
              onChange={e => setTName(e.target.value)}
              placeholder="Aurora Rooftop Lounge & Grill"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          {editingTenantId && (
            <div>
              <label htmlFor="tLegalName" className="block text-xs font-medium mb-1">
                Registered Legal Name
              </label>
              <input
                id="tLegalName"
                type="text"
                value={tLegalName}
                onChange={e => setTLegalName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tVenueType" className="block text-xs font-medium mb-1">
                Venue Concept
              </label>
              <select
                id="tVenueType"
                value={tVenueType}
                onChange={e => setTVenueType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {Object.values(VenueType).map(v => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tPlan" className="block text-xs font-medium mb-1">
                Subscription Tier
              </label>
              <select
                id="tPlan"
                value={tPlan}
                onChange={e => {
                  const chosenName = e.target.value;
                  setTPlan(chosenName);
                  if (!editingTenantId) {
                    const matched = planCatalog.find(p => p.name === chosenName);
                    if (matched?.featureMatrix) {
                      setTFeatures({ ...DEFAULT_TENANT_FEATURES, ...matched.featureMatrix });
                    }
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {planCatalog
                  .filter(p => p.isActive !== false || p.name === tPlan)
                  .map(p => (
                    <option key={p._id || p.code} value={p.name}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          {!editingTenantId && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tCycle" className="block text-xs font-medium mb-1">
                    Billing Cycle
                  </label>
                  <select
                    id="tCycle"
                    value={tCycle}
                    onChange={e => setTCycle(e.target.value as 'Monthly' | 'Annual')}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="Monthly">Monthly</option>
                    <option value="Annual">Annual</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tBillingEmail" className="block text-xs font-medium mb-1">
                    Billing Email
                  </label>
                  <input
                    id="tBillingEmail"
                    type="email"
                    value={tBillingEmail}
                    onChange={e => setTBillingEmail(e.target.value)}
                    placeholder="finance@venue.io"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Initial Tenant Owner &amp; Tenant Admin Accounts (Auto-Provisioned)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={tOwnerName}
                    onChange={e => setTOwnerName(e.target.value)}
                    placeholder="Owner Name (auto)"
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="email"
                    value={tOwnerEmail}
                    onChange={e => setTOwnerEmail(e.target.value)}
                    placeholder="Owner Email (auto)"
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="password"
                    value={tOwnerPassword}
                    onChange={e => setTOwnerPassword(e.target.value)}
                    placeholder="Owner Password (default)"
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={tAdminName}
                    onChange={e => setTAdminName(e.target.value)}
                    placeholder="Admin Name (auto)"
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="email"
                    value={tAdminEmail}
                    onChange={e => setTAdminEmail(e.target.value)}
                    placeholder="Admin Email (auto)"
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <input
                    type="password"
                    value={tAdminPassword}
                    onChange={e => setTAdminPassword(e.target.value)}
                    placeholder="Admin Password (default)"
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
            </>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="tCurrency" className="block text-xs font-medium mb-1">
                Currency
              </label>
              <select
                id="tCurrency"
                value={tCurrency}
                onChange={e => {
                  const code = e.target.value;
                  setTCurrency(code);
                  setTCurrencySymbol(resolveCurrencySymbol(code));
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {CURRENCY_PRESETS.map(p => (
                  <option key={p.code} value={p.code}>
                    {p.code} ({p.symbol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tCurrencySymbol" className="block text-xs font-medium mb-1">
                Symbol
              </label>
              <input
                id="tCurrencySymbol"
                type="text"
                required
                value={tCurrencySymbol}
                onChange={e => setTCurrencySymbol(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="tTaxRate" className="block text-xs font-medium mb-1">
                Tax Rate (%)
              </label>
              <input
                id="tTaxRate"
                type="number"
                step="0.1"
                min={0}
                max={50}
                value={tTaxRate}
                onChange={e => setTTaxRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          {!editingTenantId && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium">Initial Tenant Feature Matrix</div>
              <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                {TENANT_FEATURE_DEFINITIONS.map(def => (
                  <label key={def.key} className="flex items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={tFeatures[def.key] !== false}
                      onChange={e => setTFeatures({ ...tFeatures, [def.key]: e.target.checked })}
                      className="rounded"
                    />
                    <span className="truncate">{def.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {isPlatformAdmin && (
            <div>
              <label htmlFor="tStatus" className="block text-xs font-medium mb-1">
                Lifecycle Status
              </label>
              <select
                id="tStatus"
                value={tStatus}
                onChange={e => setTStatus(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Active">Active</option>
                <option value="Trial">Trial</option>
                {editingTenantId && <option value="Suspended">Suspended (Freeze Tenant)</option>}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTenantModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingTenantId ? 'Save Changes' : 'Provision Tenant'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Tenant Feature Matrix Modal */}
      <Modal
        isOpen={Boolean(featureTenant)}
        onClose={() => setFeatureTenant(null)}
        title={`Feature Matrix — ${featureTenant?.name ?? ''}`}
      >
        <form onSubmit={saveFeatureMatrix} className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Toggle which modules are accessible inside this tenant workspace.</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFeatureDraft({ ...DEFAULT_TENANT_FEATURES })}
                className="text-accent hover:underline"
              >
                Enable All
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
            {TENANT_FEATURE_DEFINITIONS.map(def => (
              <label
                key={def.key}
                className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={featureDraft[def.key] !== false}
                  onChange={e =>
                    setFeatureDraft({ ...featureDraft, [def.key]: e.target.checked })
                  }
                  className="mt-0.5 rounded"
                />
                <div>
                  <div className="font-medium">{def.label}</div>
                  <div className="text-[11px] text-slate-500">{def.description}</div>
                </div>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFeatureTenant(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={featureSaving}
              className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {featureSaving ? 'Saving...' : 'Save Feature Matrix'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Support Ticket Triage Modal */}
      <Modal
        isOpen={Boolean(ticketModal)}
        onClose={() => setTicketModal(null)}
        title={ticketModal ? `${ticketModal.ticketNumber} · ${ticketModal.tenantName}` : 'Ticket'}
      >
        {ticketModal && (
          <form onSubmit={saveTicketTriage} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold">{ticketModal.subject}</div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-wrap">
                {ticketModal.description}
              </p>
              <div className="text-[11px] text-slate-500 mt-2">
                {ticketModal.branchName
                  ? `Branch: ${ticketModal.branchName}${ticketModal.branchCode ? ` (${ticketModal.branchCode})` : ''} · `
                  : ''}
                Submitted by {ticketModal.createdByName} ({ticketModal.createdByEmail}) ·{' '}
                {ticketModal.category}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium mb-1">Status</label>
                <select
                  value={triageStatus}
                  onChange={e => setTriageStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Waiting on Tenant">Waiting on Tenant</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Priority</label>
                <select
                  value={triagePriority}
                  onChange={e => setTriagePriority(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Assignee</label>
                <input
                  type="text"
                  value={triageAssignee}
                  onChange={e => setTriageAssignee(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1">Resolution Summary</label>
              <input
                type="text"
                value={triageResolution}
                onChange={e => setTriageResolution(e.target.value)}
                placeholder="Summary of fix or action taken..."
                className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>

            {ticketModal.comments?.length > 0 && (
              <div className="space-y-2 max-h-40 overflow-y-auto p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                {ticketModal.comments.map((c, idx) => (
                  <div
                    key={idx}
                    className={`p-2 rounded text-xs ${
                      c.isPlatformStaff
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'bg-slate-50 dark:bg-slate-950'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">
                      {c.authorName} · {c.authorRole}
                    </div>
                    <div className="mt-0.5">{c.message}</div>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium mb-1">
                Post Super Admin Reply (optional)
              </label>
              <textarea
                rows={2}
                value={triageComment}
                onChange={e => setTriageComment(e.target.value)}
                placeholder="Write a visible update to the tenant..."
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTicketModal(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Close
              </button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
                Save Triage Update
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Publish Broadcast Modal */}
      <Modal
        isOpen={broadcastModal}
        onClose={() => setBroadcastModal(false)}
        title="Publish Platform Broadcast"
      >
        <form onSubmit={saveBroadcast} className="space-y-4">
          <div>
            <label htmlFor="bcTitle" className="block text-xs font-medium mb-1">
              Headline
            </label>
            <input
              id="bcTitle"
              type="text"
              required
              value={bcTitle}
              onChange={e => setBcTitle(e.target.value)}
              placeholder="Scheduled POS Gateway Maintenance Window"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="bcMessage" className="block text-xs font-medium mb-1">
              Announcement Message
            </label>
            <textarea
              id="bcMessage"
              rows={3}
              required
              value={bcMessage}
              onChange={e => setBcMessage(e.target.value)}
              placeholder="Details shown across target tenant workspaces..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bcSeverity" className="block text-xs font-medium mb-1">
                Severity
              </label>
              <select
                id="bcSeverity"
                value={bcSeverity}
                onChange={e =>
                  setBcSeverity(e.target.value as 'info' | 'warning' | 'critical' | 'success')
                }
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="info">Info</option>
                <option value="success">Success / Release</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical Alert</option>
              </select>
            </div>
            <div>
              <label htmlFor="bcExpiresAt" className="block text-xs font-medium mb-1">
                Expires At (optional)
              </label>
              <input
                id="bcExpiresAt"
                type="date"
                value={bcExpiresAt}
                onChange={e => setBcExpiresAt(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label htmlFor="bcScope" className="block text-xs font-medium mb-1">
              Target Audience
            </label>
            <select
              id="bcScope"
              value={bcScope}
              onChange={e => setBcScope(e.target.value as 'ALL_TENANTS' | 'SPECIFIC_TENANTS')}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="ALL_TENANTS">All Tenants Platform-Wide</option>
              <option value="SPECIFIC_TENANTS">Specific Tenants Only</option>
            </select>
          </div>
          {bcScope === 'SPECIFIC_TENANTS' && (
            <div className="max-h-36 overflow-y-auto p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
              {allTenantsForPicker.map(t => (
                <label key={t._id} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={bcTargetTenantIds.includes(t._id)}
                    onChange={e =>
                      setBcTargetTenantIds(prev =>
                        e.target.checked ? [...prev, t._id] : prev.filter(id => id !== t._id)
                      )
                    }
                    className="rounded"
                  />
                  <span>{t.name}</span>
                </label>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBroadcastModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Publish Broadcast
            </button>
          </div>
        </form>
      </Modal>

      {/* Platform Role Permission Editor Modal */}
      <Modal
        isOpen={Boolean(editingRole)}
        onClose={() => setEditingRole(null)}
        title={
          editingRole
            ? `${editingRole.name} (${editingRole.key}) · ${editingRole.tenantName}`
            : 'Edit Role'
        }
      >
        {editingRole && (
          <form onSubmit={saveRolePermissions} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            {editingRole.key === RoleKey.SUPER_ADMIN && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
                SUPER_ADMIN automatically holds all platform permissions and cannot be downgraded.
              </div>
            )}
            {!editingRole.isSystem && (
              <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 text-xs text-indigo-800 dark:text-indigo-300">
                Custom roles cannot be granted Super Admin, Tenant Admin, or Tenant Owner privileged
                permissions.
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">Role Description</label>
              <input
                type="text"
                value={roleDescDraft}
                onChange={e => setRoleDescDraft(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>

            <div className="space-y-3">
              {groupedCatalog.map(([moduleName, perms]) => (
                <div
                  key={moduleName}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {moduleName}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {perms.map(p => {
                      const isSuperLock = editingRole.key === RoleKey.SUPER_ADMIN;
                      const isBlockedCustom = !editingRole.isSystem && PRIVILEGED_SET.has(p.key);
                      const isPlatformOnlyBlocked =
                        editingRole.key !== RoleKey.SUPER_ADMIN && p.key === 'platform:manage';
                      const disabled = isSuperLock || isBlockedCustom || isPlatformOnlyBlocked;
                      return (
                        <label
                          key={p.key}
                          className={`flex items-center gap-2 text-xs ${disabled ? 'opacity-50' : 'cursor-pointer'}`}
                        >
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={rolePermsDraft.includes(p.key)}
                            onChange={e =>
                              setRolePermsDraft(prev =>
                                e.target.checked
                                  ? [...prev, p.key]
                                  : prev.filter(k => k !== p.key)
                              )
                            }
                            className="rounded"
                          />
                          <span>{p.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRole(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
                Save Role Permissions
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Branch Modal */}
      <Modal
        isOpen={branchModal}
        onClose={() => setBranchModal(false)}
        title={editingBranchId ? 'Edit Branch Location' : 'Create Branch Location'}
      >
        <form onSubmit={saveBranch} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bName" className="block text-xs font-medium mb-1">
                Branch Name
              </label>
              <input
                id="bName"
                type="text"
                required
                value={bName}
                onChange={e => setBName(e.target.value)}
                placeholder="Marina Bay Bistro"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="bCode" className="block text-xs font-medium mb-1">
                Branch Code
              </label>
              <input
                id="bCode"
                type="text"
                value={bCode}
                onChange={e => setBCode(e.target.value)}
                placeholder="SH-MAR"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label htmlFor="bAddress" className="block text-xs font-medium mb-1">
              Street Address
            </label>
            <input
              id="bAddress"
              type="text"
              required
              value={bAddress}
              onChange={e => setBAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bManager" className="block text-xs font-medium mb-1">
                Branch Manager
              </label>
              <input
                id="bManager"
                type="text"
                value={bManager}
                onChange={e => setBManager(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="bPhone" className="block text-xs font-medium mb-1">
                Phone
              </label>
              <input
                id="bPhone"
                type="text"
                value={bPhone}
                onChange={e => setBPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bSeats" className="block text-xs font-medium mb-1">
                Seating Capacity
              </label>
              <input
                id="bSeats"
                type="number"
                min={0}
                value={bSeats}
                onChange={e => setBSeats(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="bStatus" className="block text-xs font-medium mb-1">
                Operational Status
              </label>
              <select
                id="bStatus"
                value={bStatus}
                onChange={e => setBStatus(e.target.value as BranchRow['status'])}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Open">Open</option>
                <option value="Closed">Closed</option>
                <option value="Maintenance">Maintenance</option>
              </select>
            </div>
          </div>
          <label htmlFor="bFlagship" className="flex items-center gap-2 text-xs">
            <input
              id="bFlagship"
              type="checkbox"
              checked={bFlagship}
              onChange={e => setBFlagship(e.target.checked)}
              className="rounded"
            />
            <span>Mark as Flagship Location</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBranchModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Branch
            </button>
          </div>
        </form>
      </Modal>

      {/* Subscription Modal */}
      <Modal
        isOpen={subModal}
        onClose={() => setSubModal(false)}
        title={editingSubId ? 'Manage Subscription & Quotas' : 'Provision Subscription'}
      >
        <form onSubmit={saveSub} className="space-y-4">
          {!editingSubId && subTenantsList.length > 0 && (
            <div>
              <label htmlFor="sTenantId" className="block text-xs font-medium mb-1">
                Tenant Workspace
              </label>
              <select
                id="sTenantId"
                value={sTenantId}
                onChange={e => setSTenantId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {subTenantsList.map(t => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sPlanName" className="block text-xs font-medium mb-1">
                Plan Tier
              </label>
              <select
                id="sPlanName"
                value={sPlanName}
                onChange={e => applyPlanPreset(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {planCatalog
                  .filter(p => p.isActive !== false || p.name === sPlanName)
                  .map(p => (
                    <option key={p._id || p.code} value={p.name}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="sCycle" className="block text-xs font-medium mb-1">
                Billing Cycle
              </label>
              <select
                id="sCycle"
                value={sCycle}
                onChange={e => setSCycle(e.target.value as 'Monthly' | 'Annual')}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Monthly">Monthly</option>
                <option value="Annual">Annual</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="sPrice" className="block text-xs font-medium mb-1">
                Monthly Rate
              </label>
              <input
                id="sPrice"
                type="number"
                min={0}
                value={sPrice}
                onChange={e => setSPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="sMaxBranches" className="block text-xs font-medium mb-1">
                Max Branches
              </label>
              <input
                id="sMaxBranches"
                type="number"
                min={1}
                value={sMaxBranches}
                onChange={e => setSMaxBranches(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="sMaxUsers" className="block text-xs font-medium mb-1">
                Max Users
              </label>
              <input
                id="sMaxUsers"
                type="number"
                min={1}
                value={sMaxUsers}
                onChange={e => setSMaxUsers(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ssStatus" className="block text-xs font-medium mb-1">
                Billing Status
              </label>
              <select
                id="ssStatus"
                value={sStatus}
                onChange={e => setSStatus(e.target.value as SubscriptionRow['status'])}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Active">Active</option>
                <option value="Trial">Trial</option>
                <option value="Past Due">Past Due</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label htmlFor="sRenewalDate" className="block text-xs font-medium mb-1">
                Next Renewal Date
              </label>
              <input
                id="sRenewalDate"
                type="date"
                value={sRenewalDate}
                onChange={e => setSRenewalDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ssBillingEmail" className="block text-xs font-medium mb-1">
                Billing Contact Email
              </label>
              <input
                id="ssBillingEmail"
                type="email"
                value={sBillingEmail}
                onChange={e => setSBillingEmail(e.target.value)}
                placeholder="billing@company.com"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="sLast4" className="block text-xs font-medium mb-1">
                Card Last 4 Digits
              </label>
              <input
                id="sLast4"
                type="text"
                maxLength={4}
                value={sLast4}
                onChange={e => setSLast4(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label htmlFor="sNotes" className="block text-xs font-medium mb-1">
              Billing Notes
            </label>
            <input
              id="sNotes"
              type="text"
              value={sNotes}
              onChange={e => setSNotes(e.target.value)}
              placeholder="Enterprise SLA discount or PO reference..."
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={sAutoRenew}
              onChange={e => setSAutoRenew(e.target.checked)}
              className="rounded"
            />
            <span>Enable automatic subscription renewal on due date</span>
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={sApplyPlanFeatures}
              onChange={e => setSApplyPlanFeatures(e.target.checked)}
              className="rounded"
            />
            <span>Apply selected plan&apos;s default module feature matrix to this tenant</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSubModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Subscription
            </button>
          </div>
        </form>
      </Modal>

      {/* Database Subscription Plan Modal */}
      <Modal
        isOpen={planModal}
        onClose={() => setPlanModal(false)}
        title={editingPlanId ? `Edit Subscription Plan — ${pName}` : 'Create Subscription Plan'}
      >
        <form onSubmit={savePlan} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Plan Name</label>
              <input
                type="text"
                required
                value={pName}
                onChange={e => setPName(e.target.value)}
                placeholder="Enterprise Flagship"
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Plan Code</label>
              <input
                type="text"
                value={pCode}
                disabled={Boolean(editingPlanId)}
                onChange={e => setPCode(e.target.value)}
                placeholder="enterprise-flagship"
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-60"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Tagline</label>
            <input
              type="text"
              value={pTagline}
              onChange={e => setPTagline(e.target.value)}
              placeholder="Multi-venue hospitality & full finance suite"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Monthly ($)</label>
              <input
                type="number"
                min={0}
                value={pMonthlyPrice}
                onChange={e => setPMonthlyPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Annual ($)</label>
              <input
                type="number"
                min={0}
                value={pAnnualPrice}
                onChange={e => setPAnnualPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Max Branches</label>
              <input
                type="number"
                min={1}
                value={pMaxBranches}
                onChange={e => setPMaxBranches(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Max Users</label>
              <input
                type="number"
                min={1}
                value={pMaxUsers}
                onChange={e => setPMaxUsers(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Included Features (one per line)</label>
            <textarea
              rows={3}
              value={pFeaturesText}
              onChange={e => setPFeaturesText(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>Default Module Feature Matrix</span>
              <button
                type="button"
                onClick={() => setPFeatureMatrix({ ...DEFAULT_TENANT_FEATURES })}
                className="text-accent hover:underline text-[11px]"
              >
                Enable All
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              {TENANT_FEATURE_DEFINITIONS.map(def => (
                <label key={def.key} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pFeatureMatrix[def.key] !== false}
                    onChange={e =>
                      setPFeatureMatrix({ ...pFeatureMatrix, [def.key]: e.target.checked })
                    }
                    className="rounded"
                  />
                  <span className="truncate">{def.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 items-center">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={pIsActive}
                onChange={e => setPIsActive(e.target.checked)}
                className="rounded"
              />
              <span>Plan Active for Tenant Assignment</span>
            </label>
            <div>
              <label className="block text-[11px] font-medium mb-1">Sort Order</label>
              <input
                type="number"
                value={pSortOrder}
                onChange={e => setPSortOrder(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          {editingPlanId && (
            <label className="flex items-center gap-2 text-xs text-indigo-700 dark:text-indigo-300">
              <input
                type="checkbox"
                checked={pSyncTenantsOnPlan}
                onChange={e => setPSyncTenantsOnPlan(e.target.checked)}
                className="rounded"
              />
              <span>Propagate this feature matrix to all tenants currently on this plan</span>
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPlanModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={planSaving}
              className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {planSaving ? 'Saving...' : editingPlanId ? 'Save Plan Changes' : 'Create Plan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
