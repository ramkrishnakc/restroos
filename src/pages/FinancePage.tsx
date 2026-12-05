import type { PaginationMeta } from '@restro/shared';
import { Landmark, Plus, Printer } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { IrdBillModal } from '../components/billing/IrdBillModal';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant, selectAuthUser } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface PaymentRow {
  _id: string;
  referenceNumber: string;
  orderNumber: string;
  amount: number;
  tipAmount: number;
  method: string;
  gateway: string;
  status: string;
  createdAt: string;
}

interface AccountRow {
  _id: string;
  code: string;
  name: string;
  accountType: string;
  balance: number;
  status: string;
}

export function FinancePage() {
  const tenant = useAppSelector(selectActiveTenant);
  const user = useAppSelector(selectAuthUser);
  const canViewAccounting = Boolean(
    user?.permissions?.includes('accounting:read') || user?.permissions?.includes('platform:manage'),
  );
  const { format, symbol } = useCurrency();
  const [tab, setTab] = useState<'payments' | 'accounts'>('payments');
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [payMeta, setPayMeta] = useState<PaginationMeta>();
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [accMeta, setAccMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [printOrderId, setPrintOrderId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState('Asset');
  const [balance, setBalance] = useState(0);

  const loadData = () => {
    setLoading(true);
    if (tab === 'payments') {
      apiClient
        .get('/finance/payments', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        })
        .then((res) => {
          setPayments(res.data.items ?? []);
          setPayMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    } else {
      apiClient
        .get('/finance/accounts', {
          params: {
            page,
            limit: 15,
            search: search || undefined,
            category: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        })
        .then((res) => {
          setAccounts(res.data.items ?? []);
          setAccMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    }
  };

  useEffect(() => {
    loadData();
  }, [tab, page, search, statusFilter, sortBy, sortOrder, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const handleRefund = async (id: string) => {
    await apiClient.patch(`/finance/payments/${id}/refund`);
    loadData();
  };

  const openIrdBillForOrder = async (orderNumber: string) => {
    if (!orderNumber) return;
    const res = await apiClient.get('/operations/orders', { params: { search: orderNumber, limit: 1 } });
    const match = res.data.items?.[0];
    if (match?._id) setPrintOrderId(match._id);
  };

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/finance/accounts', { code, name, accountType, balance });
    setModalOpen(false);
    setCode('');
    setName('');
    setBalance(0);
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Financial Accounts"
        subtitle="Audit captured terminal settlements, print IRD VAT bills, issue refunds, and inspect your Chart of Accounts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canViewAccounting && (
              <Link
                to="/accounting"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
              >
                <Landmark className="w-3.5 h-3.5" />
                <span>Accounting Suite</span>
              </Link>
            )}
            {tab === 'accounts' && (
              <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
                <Plus className="w-4 h-4" />
                <span>Add Ledger Account</span>
              </button>
            )}
          </div>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        <button type="button" onClick={() => { setTab('payments'); setStatusFilter('All'); setPage(1); setSortBy('createdAt'); setSortOrder('desc'); }} className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === 'payments' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Payment Transactions
        </button>
        <button type="button" onClick={() => { setTab('accounts'); setStatusFilter('All'); setPage(1); setSortBy('code'); setSortOrder('asc'); }} className={`px-3.5 py-1.5 text-xs font-medium rounded-md ${tab === 'accounts' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Chart of Accounts
        </button>
      </div>

      {tab === 'payments' ? (
        <DataTable
          rows={payments}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search payment ref, order #, or gateway..."
          filterOptions={['All', 'Captured', 'Pending', 'Refunded']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={payMeta}
          onPageChange={setPage}
          columns={[
            { key: 'referenceNumber', label: 'Reference', sortable: true, render: (r) => <span className="font-mono font-medium">{r.referenceNumber}</span> },
            { key: 'orderNumber', label: 'Order', sortable: true, render: (r) => <span className="font-mono text-xs">{r.orderNumber || '—'}</span> },
            { key: 'method', label: 'Method & Gateway', sortable: true, render: (r) => <div><div>{r.method}</div><div className="text-xs text-slate-500">{r.gateway}</div></div> },
            { key: 'tipAmount', label: 'Tip', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs">{format(r.tipAmount)}</span> },
            { key: 'amount', label: 'Amount', align: 'right', sortable: true, render: (r) => <span className="font-mono font-semibold">{format(r.amount)}</span> },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.status === 'Refunded' ? 'text-red-600' : 'text-emerald-600'}`}>{r.status}</span> },
            {
              key: 'actions',
              label: 'Action',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-3">
                  {r.orderNumber && (
                    <button
                      type="button"
                      onClick={() => openIrdBillForOrder(r.orderNumber)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-accent"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>IRD Bill</span>
                    </button>
                  )}
                  {r.status === 'Captured' ? (
                    <button type="button" onClick={() => handleRefund(r._id)} className="text-xs text-red-600 hover:underline">
                      Issue Refund
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </div>
              ),
            },
          ]}
        />
      ) : (
        <DataTable
          rows={accounts}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search account code or name..."
          filterOptions={['All', 'Asset', 'Liability', 'Revenue', 'Expense', 'Equity']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={accMeta}
          onPageChange={setPage}
          columns={[
            { key: 'code', label: 'Code', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.code}</span> },
            { key: 'name', label: 'Account Name', sortable: true, render: (r) => <span className="font-medium">{r.name}</span> },
            { key: 'accountType', label: 'Classification', sortable: true, render: (r) => <span className="text-xs">{r.accountType}</span> },
            { key: 'balance', label: 'Ledger Balance', align: 'right', sortable: true, render: (r) => <span className="font-mono font-semibold">{format(r.balance)}</span> },
          ]}
        />
      )}

      <IrdBillModal
        isOpen={Boolean(printOrderId)}
        onClose={() => setPrintOrderId(null)}
        orderId={printOrderId}
        sellerFallback={tenant}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Create Financial Account">
        <form onSubmit={handleCreateAccount} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><label className="block text-xs font-medium mb-1">GL Code</label><input type="text" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="4200" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select value={accountType} onChange={(e) => setAccountType(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Asset">Asset</option>
                <option value="Liability">Liability</option>
                <option value="Revenue">Revenue</option>
                <option value="Expense">Expense</option>
                <option value="Equity">Equity</option>
              </select>
            </div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Account Name</label><input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Private Dining & Events Revenue" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div><label className="block text-xs font-medium mb-1">Opening Balance ({symbol})</label><input type="number" step="0.01" value={balance} onChange={(e) => setBalance(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Account</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
