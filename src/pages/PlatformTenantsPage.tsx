import {
  CURRENCY_PRESETS,
  resolveCurrencySymbol,
  SUBSCRIPTION_PLANS,
  TENANT_THEME_PRESETS,
  VenueType,
  type PaginationMeta,
  type TenantThemeConfig,
} from '@restro/shared';
import { CreditCard, Edit2, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { fetchWorkspaceContext, setThemeAction, switchTenantThunk } from '../store/actions';
import { selectActiveTenant, selectHasPermission, selectThemeConfig } from '../store/selectors';
import { useCurrency } from '../utils/currency';

type PlatformTab = 'tenants' | 'branches' | 'theme' | 'ird' | 'subscriptions' | 'health';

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
    mrr: number;
    arr: number;
  };
}

interface HealthData {
  status: string;
  uptimeSeconds: number;
  nodeVersion: string;
  database: { engine: string; state: string; host: string };
  storageProvider: string;
  memoryMb: { rss: number; heapUsed: number; heapTotal: number };
  counts: { tenants: number; branches: number; users: number; orders: number };
  checkedAt: string;
}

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

export function PlatformTenantsPage() {
  const dispatch = useAppDispatch();
  const activeTenant = useAppSelector(selectActiveTenant);
  const theme = useAppSelector(selectThemeConfig);
  const isPlatformAdmin = useAppSelector(s => selectHasPermission(s, 'platform:manage'));
  const canManageTenant = useAppSelector(s => selectHasPermission(s, 'tenant:manage'));
  const canManageBranches = useAppSelector(s => selectHasPermission(s, 'branch:manage'));
  const canManageSubs = useAppSelector(s => selectHasPermission(s, 'subscriptions:manage'));
  const { format: formatMoney } = useCurrency();

  const [tab, setTab] = useState<PlatformTab>('tenants');
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [overview, setOverview] = useState<PlatformOverviewData | null>(null);

  const [tenantRows, setTenantRows] = useState<TenantRow[]>([]);
  const [branchRows, setBranchRows] = useState<BranchRow[]>([]);
  const [subs, setSubs] = useState<SubscriptionRow[]>([]);
  const [subTenantsList, setSubTenantsList] = useState<Array<{ _id: string; name: string }>>([]);
  const [usage, setUsage] = useState<{ branchesUsed: number; usersUsed: number }>({
    branchesUsed: 0,
    usersUsed: 0,
  });
  const [health, setHealth] = useState<HealthData | null>(null);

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
  const [irdSaving, setIrdSaving] = useState(false);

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
      apiClient
        .get('/platform/subscriptions', {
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
          setSubs(res.data.items ?? []);
          setMeta(res.data.meta);
          if (res.data.usage) setUsage(res.data.usage);
          if (Array.isArray(res.data.tenants)) setSubTenantsList(res.data.tenants);
        })
        .catch(err =>
          setBanner({ type: 'error', text: getApiError(err, 'Failed to load subscriptions.') })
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
      setBrandTagline(theme.brandTagline || 'Hospitality Operations Suite');
    }
  }, [activeTenant?._id]);

  useEffect(() => {
    loadTabData();
  }, [tab, page, search, statusFilter, categoryFilter, sortBy, sortOrder, activeTenant?._id]);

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
    setEditingTenantId(null);
    setTName('');
    setTLegalName('');
    setTVenueType(VenueType.CAFE);
    setTPlan(SUBSCRIPTION_PLANS[1].name);
    setTCycle('Monthly');
    setTBillingEmail('');
    setTCurrency('NPR');
    setTCurrencySymbol('Rs.');
    setTStatus('Active');
    setTTaxRate(13);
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
        });
        setBanner({
          type: 'success',
          text: `Provisioned tenant "${tName}" and switched workspace.`,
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
      setBanner({ type: 'success', text: `${t.name} status set to ${next}.` });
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
      });
      await dispatch(fetchWorkspaceContext() as never);
      setBanner({
        type: 'success',
        text: `Saved Currency (${currencyCode} / ${currencySymbol}) & IRD Tax settings.`,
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
    const preset = SUBSCRIPTION_PLANS[1];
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
    setSubModal(true);
  };

  const applyPlanPreset = (planName: string) => {
    setSPlanName(planName);
    const preset = SUBSCRIPTION_PLANS.find(p => p.name === planName);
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

  const activeSub = subs.find(s => String(s.tenantId) === String(activeTenant?._id)) ?? subs[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform, Tenants, Subscriptions & Health"
        subtitle="Manage multi-tenant hospitality groups, branches, tenant branding, IRD tax & currency rules, billing plans, and runtime health."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManageBranches && (
              <button
                type="button"
                onClick={openCreateBranch}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Add Branch
              </button>
            )}
            {canManageSubs && tab === 'subscriptions' && (
              <button
                type="button"
                onClick={openCreateSub}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Provision Subscription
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
            <div className="text-xs text-slate-500">Annual Run Rate (ARR)</div>
            <div className="text-xl font-semibold font-mono mt-1">
              {formatMoney(overview.summary.arr)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {overview.isPlatformAdmin ? 'Global Super Admin Scope' : 'Tenant Workspace Scope'}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {[
          { id: 'tenants', label: 'Tenants' },
          { id: 'branches', label: 'Branches' },
          { id: 'subscriptions', label: 'Subscriptions & Billing' },
          { id: 'theme', label: 'Tenant Theme' },
          { id: 'ird', label: 'Currency & IRD Tax' },
          { id: 'health', label: 'App Health' },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => switchTab(t.id as PlatformTab)}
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
              render: r => (
                <div>
                  <div className="text-xs font-medium">{r.subscriptionPlan}</div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {r.branchCount ?? 0}/{r.maxBranches ?? 5} branches · {r.userCount ?? 0}/
                    {r.maxUsers ?? 60} users
                  </div>
                </div>
              ),
            },
            {
              key: 'currency',
              label: 'Currency / Tax',
              sortable: true,
              render: r => (
                <span className="font-mono text-xs">
                  {r.currency} ({resolveCurrencySymbol(r.currency, r.currencySymbol)}) · {r.taxRate}
                  %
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
              render: r => {
                const isCurrent = r._id === activeTenant?._id;
                return (
                  <div className="inline-flex items-center gap-2">
                    {isPlatformAdmin && (
                      <button
                        type="button"
                        disabled={isCurrent}
                        onClick={() => dispatch(switchTenantThunk(r._id) as never)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                          isCurrent ? 'bg-slate-100 dark:bg-slate-800 text-slate-500' : 'btn-accent'
                        }`}
                      >
                        {isCurrent ? 'Active' : 'Switch'}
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
                    {isPlatformAdmin && r.slug !== 'saffron-hearth' && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleTenantStatus(r)}
                          className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-0.5"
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

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {SUBSCRIPTION_PLANS.map(plan => {
              const isCurrent = activeSub?.planName === plan.name;
              return (
                <div
                  key={plan.id}
                  className={`bg-white dark:bg-slate-900 border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                    isCurrent
                      ? 'border-emerald-600 ring-1 ring-emerald-600/30'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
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
                    <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                      {plan.features.map(f => (
                        <li key={f}>• {f}</li>
                      ))}
                    </ul>
                  </div>
                  {canManageSubs && activeSub && !isCurrent && (
                    <button
                      type="button"
                      onClick={() => {
                        apiClient
                          .patch(`/platform/subscriptions/${activeSub._id}`, {
                            planName: plan.name,
                            monthlyPrice: plan.monthlyPrice,
                            maxBranches: plan.maxBranches,
                            maxUsers: plan.maxUsers,
                          })
                          .then(() => {
                            setBanner({
                              type: 'success',
                              text: `Switched workspace to ${plan.name}.`,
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
                    {canManageSubs && (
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
                      </>
                    )}
                  </div>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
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
                {health.counts.users} users
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tenant Modal */}
      <Modal
        isOpen={tenantModal}
        onClose={() => setTenantModal(false)}
        title={editingTenantId ? 'Edit Hospitality Tenant' : 'Provision Hospitality Tenant'}
      >
        <form onSubmit={saveTenant} className="space-y-4">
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
                onChange={e => setTPlan(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {SUBSCRIPTION_PLANS.map(p => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {!editingTenantId && (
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
                {editingTenantId && <option value="Suspended">Suspended</option>}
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
                {SUBSCRIPTION_PLANS.map(p => (
                  <option key={p.id} value={p.name}>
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
    </div>
  );
}
