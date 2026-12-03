import type { PaginationMeta } from '@restro/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface CustomerRow {
  _id: string;
  name: string;
  email: string;
  phone: string;
  tier: string;
  loyaltyPoints: number;
  visitsCount: number;
  lifetimeSpend: number;
  dietaryPreferences: string;
}

interface CampaignRow {
  _id: string;
  name: string;
  promoCode: string;
  discountType: 'Percentage' | 'Fixed';
  discountValue: number;
  targetSegment: string;
  channel: string;
  redemptions: number;
  revenueAttributed: number;
  status: 'Active' | 'Paused' | 'Ended';
}

export function CustomersMarketingPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const { format: formatMoney } = useCurrency();
  const [tab, setTab] = useState<'customers' | 'marketing'>('customers');
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [custMeta, setCustMeta] = useState<PaginationMeta>();
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [campMeta, setCampMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [modalOpen, setModalOpen] = useState(false);
  const [f1, setF1] = useState('');
  const [f2, setF2] = useState('');
  const [f3, setF3] = useState('');
  const [f4, setF4] = useState('');

  const loadData = () => {
    setLoading(true);
    if (tab === 'customers') {
      apiClient
        .get('/finance/customers', {
          params: { page, limit: 10, search: search || undefined, status: filter !== 'All' ? filter : undefined, sortBy, sortOrder },
        })
        .then((res) => {
          setCustomers(res.data.items ?? []);
          setCustMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    } else {
      apiClient
        .get('/finance/campaigns', {
          params: { page, limit: 10, search: search || undefined, status: filter !== 'All' ? filter : undefined, sortBy, sortOrder },
        })
        .then((res) => {
          setCampaigns(res.data.items ?? []);
          setCampMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadData();
  }, [tab, page, search, filter, sortBy, sortOrder, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (tab === 'customers') {
      await apiClient.post('/finance/customers', {
        name: f1,
        email: f2,
        phone: f3,
        dietaryPreferences: f4,
        tier: 'Silver',
      });
    } else {
      await apiClient.post('/finance/campaigns', {
        name: f1,
        promoCode: f2,
        discountType: 'Percentage',
        discountValue: Number(f3) || 10,
        targetSegment: f4 || 'All Guests',
      });
    }
    setModalOpen(false);
    setF1('');
    setF2('');
    setF3('');
    setF4('');
    loadData();
  };

  const toggleCampaign = async (c: CampaignRow) => {
    const next = c.status === 'Active' ? 'Paused' : 'Active';
    await apiClient.patch(`/finance/campaigns/${c._id}`, { status: next });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers (CRM) & Marketing"
        subtitle="Track guest loyalty tiers, dietary preferences, and live POS promo code campaigns."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>{tab === 'customers' ? 'Add Guest Profile' : 'Launch Campaign'}</span>
          </button>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        <button type="button" onClick={() => { setTab('customers'); setFilter('All'); setPage(1); setSortBy('createdAt'); setSortOrder('desc'); }} className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === 'customers' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Guest CRM Directory
        </button>
        <button type="button" onClick={() => { setTab('marketing'); setFilter('All'); setPage(1); setSortBy('createdAt'); setSortOrder('desc'); }} className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === 'marketing' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Promo Campaigns
        </button>
      </div>

      {tab === 'customers' ? (
        <DataTable
          rows={customers}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          filterOptions={['All', 'VIP', 'Gold', 'Silver', 'Regular']}
          activeFilter={filter}
          onFilterChange={(v) => { setFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={custMeta}
          onPageChange={setPage}
          columns={[
            { key: 'name', label: 'Guest', sortable: true, render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.email} · {r.phone}</div></div> },
            { key: 'tier', label: 'Loyalty Tier', sortable: true, render: (r) => <span className="text-xs font-medium">{r.tier}</span> },
            { key: 'loyaltyPoints', label: 'Points', align: 'right', sortable: true, render: (r) => <span className="font-mono">{r.loyaltyPoints.toLocaleString()} pts</span> },
            { key: 'visitsCount', label: 'Visits', align: 'right', sortable: true, render: (r) => <span className="font-mono">{r.visitsCount}</span> },
            { key: 'lifetimeSpend', label: 'Lifetime Spend', align: 'right', sortable: true, render: (r) => <span className="font-mono font-semibold">{formatMoney(r.lifetimeSpend)}</span> },
            { key: 'dietaryPreferences', label: 'Dietary Notes', render: (r) => <span className="text-xs text-slate-500">{r.dietaryPreferences || '—'}</span> },
          ]}
        />
      ) : (
        <DataTable
          rows={campaigns}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          filterOptions={['All', 'Active', 'Paused']}
          activeFilter={filter}
          onFilterChange={(v) => { setFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={campMeta}
          onPageChange={setPage}
          columns={[
            { key: 'name', label: 'Campaign', sortable: true, render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.targetSegment} · {r.channel}</div></div> },
            { key: 'promoCode', label: 'POS Promo Code', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.promoCode}</span> },
            { key: 'discountValue', label: 'Offer', sortable: true, render: (r) => <span className="font-mono text-xs">{r.discountType === 'Percentage' ? `${r.discountValue}% Off` : `${formatMoney(r.discountValue)} Off`}</span> },
            { key: 'redemptions', label: 'Uses', align: 'right', sortable: true, render: (r) => <span className="font-mono">{r.redemptions}</span> },
            { key: 'revenueAttributed', label: 'Attributed Revenue', align: 'right', sortable: true, render: (r) => <span className="font-mono font-semibold">{formatMoney(r.revenueAttributed)}</span> },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <span className="text-xs font-medium">{r.status}</span> },
            {
              key: 'actions',
              label: 'Toggle',
              align: 'right',
              render: (r) => (
                <button type="button" onClick={() => toggleCampaign(r)} className="text-xs font-medium text-accent hover:underline">
                  {r.status === 'Active' ? 'Pause' : 'Activate'}
                </button>
              ),
            },
          ]}
        />
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={tab === 'customers' ? 'Add Guest Profile' : 'Launch Marketing Campaign'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div><label className="block text-xs font-medium mb-1">{tab === 'customers' ? 'Guest Full Name' : 'Campaign Title'}</label><input type="text" required value={f1} onChange={(e) => setF1(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">{tab === 'customers' ? 'Email' : 'Promo Code'}</label><input type="text" required value={f2} onChange={(e) => setF2(e.target.value)} placeholder={tab === 'customers' ? 'guest@domain.com' : 'HAPPYHOUR20'} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">{tab === 'customers' ? 'Phone' : 'Discount %'}</label><input type="text" value={f3} onChange={(e) => setF3(e.target.value)} placeholder={tab === 'customers' ? '+1 415 555 0199' : '15'} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div><label className="block text-xs font-medium mb-1">{tab === 'customers' ? 'Dietary Preferences' : 'Target Segment'}</label><input type="text" value={f4} onChange={(e) => setF4(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
