import { TENANT_THEME_PRESETS, VenueType, type TenantThemeConfig } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { fetchWorkspaceContext, setThemeAction, switchTenantThunk } from '../store/actions';
import { selectActiveTenant, selectBranches, selectTenants, selectThemeConfig } from '../store/selectors';

interface SubscriptionRow {
  _id: string;
  tenantId: string;
  planName: string;
  billingCycle: 'Monthly' | 'Annual';
  monthlyPrice: number;
  maxBranches: number;
  maxUsers: number;
  status: string;
  renewalDate: string;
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

export function PlatformTenantsPage() {
  const dispatch = useAppDispatch();
  const activeTenant = useAppSelector(selectActiveTenant);
  const tenants = useAppSelector(selectTenants);
  const branches = useAppSelector(selectBranches);
  const theme = useAppSelector(selectThemeConfig);

  const [tab, setTab] = useState<'tenants' | 'branches' | 'theme' | 'subscriptions' | 'health'>('tenants');
  const [subs, setSubs] = useState<SubscriptionRow[]>([]);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [usage, setUsage] = useState<{ branchesUsed: number; usersUsed: number }>({ branchesUsed: 0, usersUsed: 0 });

  const [tenantModal, setTenantModal] = useState(false);
  const [tName, setTName] = useState('');
  const [tVenueType, setTVenueType] = useState<string>(VenueType.CAFE);
  const [tPlan, setTPlan] = useState('Growth Multi-Branch');

  const [branchModal, setBranchModal] = useState(false);
  const [bName, setBName] = useState('');
  const [bCode, setBCode] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bManager, setBManager] = useState('');
  const [bSeats, setBSeats] = useState(50);

  const [themeSaving, setThemeSaving] = useState(false);

  const loadExtras = () => {
    apiClient.get('/platform/subscriptions').then((res) => {
      setSubs(res.data.items ?? []);
      if (res.data.usage) setUsage(res.data.usage);
    });
    apiClient.get('/platform/health').then((res) => setHealth(res.data));
  };

  useEffect(() => {
    loadExtras();
  }, [activeTenant?._id]);

  const createTenant = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiClient.post('/platform/tenants', { name: tName, venueType: tVenueType, subscriptionPlan: tPlan });
    setTenantModal(false);
    setTName('');
    await dispatch(switchTenantThunk(res.data._id) as never);
    loadExtras();
  };

  const createBranch = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/platform/branches', {
      name: bName,
      code: bCode,
      address: bAddress,
      managerName: bManager,
      seatingCapacity: bSeats,
    });
    setBranchModal(false);
    setBName('');
    setBCode('');
    setBAddress('');
    await dispatch(fetchWorkspaceContext() as never);
    loadExtras();
  };

  const saveTheme = async (next: Partial<TenantThemeConfig>) => {
    setThemeSaving(true);
    try {
      const merged = { ...theme, ...next };
      const res = await apiClient.patch('/platform/theme', merged);
      if (res.data?.themeConfig) {
        dispatch(setThemeAction(res.data.themeConfig));
      }
    } finally {
      setThemeSaving(false);
    }
  };

  const upgradeSub = async (sub: SubscriptionRow, planName: string, price: number, maxBranches: number) => {
    await apiClient.patch(`/platform/subscriptions/${sub._id}`, { planName, monthlyPrice: price, maxBranches });
    loadExtras();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform, Tenants, Theme & App Health"
        subtitle="Manage multi-tenant hospitality groups, branches, tenant-wise branding themes, billing plans, and runtime health."
        actions={
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setBranchModal(true)} className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Add Branch
            </button>
            <button type="button" onClick={() => setTenantModal(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" />
              <span>Provision Tenant</span>
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        {[
          { id: 'tenants', label: 'Tenants' },
          { id: 'branches', label: 'Branches' },
          { id: 'theme', label: 'Tenant Theme' },
          { id: 'subscriptions', label: 'Subscriptions' },
          { id: 'health', label: 'App Health' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === t.id ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'tenants' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tenants.map((t) => {
            const isActive = t._id === activeTenant?._id;
            return (
              <div key={t._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">{t.venueType} · {t.subscriptionPlan}</div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{t.name}</h3>
                  <div className="mt-2 text-xs text-slate-500 font-mono">
                    {t.currency} · Tax {t.taxRate}% · {t.timezone}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-medium text-emerald-600">{t.status}</span>
                  <button
                    type="button"
                    disabled={isActive}
                    onClick={() => dispatch(switchTenantThunk(t._id) as never)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-lg ${isActive ? 'bg-slate-100 dark:bg-slate-800 text-slate-500' : 'btn-accent'}`}
                  >
                    {isActive ? 'Active Workspace' : 'Switch Into Tenant'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'branches' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {branches.map((b) => (
            <div key={b._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-accent">{b.code}</span>
                <span className="text-xs text-slate-500">{b.isFlagship ? 'Flagship' : 'Branch'} · {b.status}</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{b.name}</h3>
              <p className="text-xs text-slate-500">{b.address}</p>
              <div className="pt-2 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                Manager: {b.managerName || 'Unassigned'} · {b.seatingCapacity} seats
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'theme' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6 max-w-2xl">
          <div>
            <h3 className="text-base font-semibold">Tenant Brand Palette ({activeTenant?.name})</h3>
            <p className="text-xs text-slate-500 mt-0.5">Persisted per tenant in MongoDB and applied live across the UI.</p>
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
                    selected ? 'border-slate-900 dark:border-slate-100 bg-slate-50 dark:bg-slate-800/70' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="w-6 h-6 rounded-md mb-2" style={{ backgroundColor: preset.accentPrimary }} />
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
                {(['light', 'dark'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => saveTheme({ mode })}
                    className={`px-4 py-2 text-xs font-medium rounded-lg border capitalize ${
                      theme.mode === mode ? 'btn-accent border-transparent' : 'border-slate-200 dark:border-slate-700'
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
                {(['comfortable', 'compact'] as const).map((density) => (
                  <button
                    key={density}
                    type="button"
                    onClick={() => saveTheme({ density })}
                    className={`px-4 py-2 text-xs font-medium rounded-lg border capitalize ${
                      theme.density === density ? 'btn-accent border-transparent' : 'border-slate-200 dark:border-slate-700'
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

      {tab === 'subscriptions' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Current Branch Quota</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">{usage.branchesUsed} active branches</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="text-xs text-slate-500">Current Licensed Seats</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">{usage.usersUsed} provisioned users</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {subs.map((sub) => (
              <div key={sub._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold">{sub.planName}</h3>
                  <span className="font-mono text-sm font-semibold">${sub.monthlyPrice}/mo</span>
                </div>
                <div className="text-xs text-slate-500 font-mono">
                  {sub.billingCycle} · Up to {sub.maxBranches} branches · {sub.maxUsers} users · Renews {sub.renewalDate}
                </div>
                <div className="flex gap-2 pt-2">
                  <button type="button" onClick={() => upgradeSub(sub, 'Enterprise Hospitality', 349, 15)} className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
                    Set Enterprise ($349)
                  </button>
                  <button type="button" onClick={() => upgradeSub(sub, 'Growth Multi-Branch', 179, 5)} className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
                    Set Growth ($179)
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'health' && health && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs text-slate-500">Runtime Status</div>
            <div className="mt-1 text-xl font-semibold text-emerald-600">{health.status}</div>
            <div className="mt-1 text-xs font-mono text-slate-500">Node {health.nodeVersion} · {health.uptimeSeconds}s uptime</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs text-slate-500">Database Connectivity</div>
            <div className="mt-1 text-xl font-semibold">{health.database.state}</div>
            <div className="mt-1 text-xs font-mono text-slate-500">{health.database.engine}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs text-slate-500">Memory Footprint</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{health.memoryMb.heapUsed} MB</div>
            <div className="mt-1 text-xs font-mono text-slate-500">RSS {health.memoryMb.rss} MB · Storage: {health.storageProvider}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs text-slate-500">Live Collection Counts</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{health.counts.orders} Orders</div>
            <div className="mt-1 text-xs font-mono text-slate-500">{health.counts.tenants} tenants · {health.counts.branches} branches · {health.counts.users} users</div>
          </div>
        </div>
      )}

      <Modal isOpen={tenantModal} onClose={() => setTenantModal(false)} title="Provision Hospitality Tenant">
        <form onSubmit={createTenant} className="space-y-4">
          <div><label className="block text-xs font-medium mb-1">Brand / Tenant Name</label><input type="text" required value={tName} onChange={(e) => setTName(e.target.value)} placeholder="Aurora Rooftop Lounge & Grill" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Venue Concept</label>
              <select value={tVenueType} onChange={(e) => setTVenueType(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {Object.values(VenueType).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Subscription Tier</label>
              <select value={tPlan} onChange={(e) => setTPlan(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Growth Multi-Branch">Growth Multi-Branch</option>
                <option value="Enterprise Hospitality">Enterprise Hospitality</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTenantModal(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Provision Tenant</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={branchModal} onClose={() => setBranchModal(false)} title="Create Branch Location">
        <form onSubmit={createBranch} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Branch Name</label><input type="text" required value={bName} onChange={(e) => setBName(e.target.value)} placeholder="Marina Bay Bistro" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Branch Code</label><input type="text" value={bCode} onChange={(e) => setBCode(e.target.value)} placeholder="SH-MAR" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Street Address</label><input type="text" required value={bAddress} onChange={(e) => setBAddress(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Branch Manager</label><input type="text" value={bManager} onChange={(e) => setBManager(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Seating Capacity</label><input type="number" min={0} value={bSeats} onChange={(e) => setBSeats(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBranchModal(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Branch</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
