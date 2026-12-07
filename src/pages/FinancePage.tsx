import type { BillSplitDTO, PaginationMeta, PaymentQrSessionDTO } from '@restro/shared';
import { CreditCard, ExternalLink, Landmark, Plus, Printer, Receipt, Split } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BillSplitModal, type SplittableOrderShape } from '../components/billing/BillSplitModal';
import { IrdBillModal } from '../components/billing/IrdBillModal';
import { PaymentSettlementModal } from '../components/billing/PaymentSettlementModal';
import { ServiceFlowBar } from '../components/operations/ServiceFlowBar';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { isFeatureHidden } from '../config/hiddenFeatures';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranch,
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectIsSuperAdmin,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface UnpaidOrderRow extends SplittableOrderShape {
  irdInvoiceNumber?: string;
  customerName: string;
  serviceType: string;
  tableNumber?: string;
  joinedTableNumbers?: string[];
  paymentMethod: string;
  paymentStatus?: 'Paid' | 'Pending' | 'Refunded' | 'Partial';
  orderStatus?: string;
  isSplitBill?: boolean;
  billSplits?: BillSplitDTO[];
  createdAt: string;
}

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

type FinanceTab = 'unpaid' | 'payments' | 'accounts';

export function FinancePage() {
  const [searchParams] = useSearchParams();
  const tenant = useAppSelector(selectActiveTenant);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const activeBranch = useAppSelector(selectActiveBranch);
  const user = useAppSelector(selectAuthUser);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const canViewAccounting = Boolean(
    isSuperAdmin ||
      user?.permissions?.includes('accounting:read') ||
      user?.permissions?.includes('platform:manage'),
  );
  const { format, symbol } = useCurrency();

  const [tab, setTab] = useState<FinanceTab>(() => {
    const q = searchParams.get('tab');
    return q === 'payments' || q === 'accounts' || q === 'unpaid' ? q : 'unpaid';
  });
  const [unpaidOrders, setUnpaidOrders] = useState<UnpaidOrderRow[]>([]);
  const [unpaidMeta, setUnpaidMeta] = useState<PaginationMeta>();
  const [unpaidTotalCount, setUnpaidTotalCount] = useState(0);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [payMeta, setPayMeta] = useState<PaginationMeta>();
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [accMeta, setAccMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [flowRefresh, setFlowRefresh] = useState(0);

  const [printOrderId, setPrintOrderId] = useState<string | null>(null);
  const [splitOrderTarget, setSplitOrderTarget] = useState<UnpaidOrderRow | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    orderId: string;
    orderNumber: string;
    balanceDue: number;
    initialMethod?: string;
    initialQrSession?: PaymentQrSessionDTO | null;
    isDineIn?: boolean;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState('Asset');
  const [balance, setBalance] = useState(0);

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'unpaid' || qTab === 'payments' || qTab === 'accounts') {
      setTab(qTab);
      setPage(1);
    }
    const qSearch = searchParams.get('search');
    if (qSearch !== null) {
      setSearch(qSearch);
      setPage(1);
    }
  }, [searchParams]);

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/operations/orders', {
        params: { page: 1, limit: 1, paymentStatus: 'Unpaid', branchId: activeBranchId || undefined },
      })
      .then((res) => setUnpaidTotalCount(res.data.meta?.total ?? 0))
      .catch(() => {});

    if (tab === 'unpaid') {
      apiClient
        .get('/operations/orders', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            paymentStatus: statusFilter === 'Partial' ? 'Partial' : 'Unpaid',
            branchId: activeBranchId || undefined,
            sortBy,
            sortOrder,
          },
        })
        .then((res) => {
          setUnpaidOrders(res.data.items ?? []);
          setUnpaidMeta(res.data.meta);
        })
        .finally(() => setLoading(false));
    } else if (tab === 'payments') {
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
  }, [tab, page, search, statusFilter, sortBy, sortOrder, activeBranchId, tenant?._id]);

  const refreshAfterMutation = () => {
    setFlowRefresh((n) => n + 1);
    loadData();
  };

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
    refreshAfterMutation();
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
        subtitle="Collect open cash/card/QR payments for unpaid orders, review captured transactions, and manage ledger accounts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/bills"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Bills &amp; Receipts</span>
            </Link>
            {canViewAccounting && !isFeatureHidden('/accounting') && (
              <Link
                to="/accounting"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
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

      <ServiceFlowBar currentStage="payments" refreshTrigger={flowRefresh} />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => {
            setTab('unpaid');
            setStatusFilter('All');
            setPage(1);
            setSortBy('createdAt');
            setSortOrder('desc');
          }}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
            tab === 'unpaid' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Collect Unpaid Orders ({unpaidTotalCount})
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('payments');
            setStatusFilter('All');
            setPage(1);
            setSortBy('createdAt');
            setSortOrder('desc');
          }}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
            tab === 'payments' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Payment Transactions
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('accounts');
            setStatusFilter('All');
            setPage(1);
            setSortBy('code');
            setSortOrder('asc');
          }}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
            tab === 'accounts' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Chart of Accounts
        </button>
      </div>

      {tab === 'unpaid' ? (
        <DataTable
          rows={unpaidOrders}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search unpaid order #, table, or guest name..."
          filterOptions={['All', 'Partial']}
          activeFilter={statusFilter}
          onFilterChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={unpaidMeta}
          onPageChange={setPage}
          columns={[
            {
              key: 'orderNumber',
              label: 'Order #',
              sortable: true,
              render: (r) => (
                <div>
                  <Link
                    to={`/orders?orderId=${r._id}`}
                    className="font-mono text-xs font-semibold text-accent hover:underline inline-flex items-center gap-1"
                  >
                    <span>{r.orderNumber}</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </Link>
                  <div className="font-mono text-[11px] text-slate-500">{r.irdInvoiceNumber || 'Pending Bill'}</div>
                </div>
              ),
            },
            {
              key: 'customerName',
              label: 'Guest & Table',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.customerName}</div>
                  <div className="text-[11px] text-slate-500">
                    {r.joinedTableNumbers && r.joinedTableNumbers.length > 1
                      ? `Tables ${r.joinedTableNumbers.join(' + ')}`
                      : r.tableNumber
                        ? `Table ${r.tableNumber}`
                        : r.serviceType}
                    {' · '}
                    {new Date(r.createdAt).toLocaleTimeString()}
                  </div>
                </div>
              ),
            },
            {
              key: 'paymentStatus',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                    {r.paymentStatus === 'Pending' ? 'Unpaid' : r.paymentStatus || 'Unpaid'}
                    {r.isSplitBill ? ` (${r.billSplits?.length ?? 0} splits)` : ''}
                  </div>
                  <div className="text-[11px] text-slate-500">{r.paymentMethod}</div>
                </div>
              ),
            },
            {
              key: 'totalAmount',
              label: 'Balance Due',
              align: 'right',
              sortable: true,
              render: (r) => {
                const paidAmt = r.paidAmount ?? 0;
                const due = Math.max(0, Number((r.totalAmount - paidAmt).toFixed(2)));
                return (
                  <div>
                    <div className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {format(due)}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      Total {format(r.totalAmount)}
                    </div>
                  </div>
                );
              },
            },
            {
              key: 'actions',
              label: 'Collect',
              align: 'right',
              render: (r) => {
                const paidAmt = r.paidAmount ?? 0;
                const due = Math.max(0, Number((r.totalAmount - paidAmt).toFixed(2)));
                return (
                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSettleTarget({
                          orderId: r._id,
                          orderNumber: r.orderNumber,
                          balanceDue: due,
                          initialMethod: r.paymentMethod === 'Pay Later' ? 'QR Payment' : r.paymentMethod,
                          isDineIn: r.serviceType === 'Dine-In',
                        })
                      }
                      className="btn-accent inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Collect Pay / QR</span>
                    </button>
                    {paidAmt === 0 && (
                      <button
                        type="button"
                        onClick={() => setSplitOrderTarget(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap"
                      >
                        <Split className="w-3.5 h-3.5" />
                        <span>Split</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPrintOrderId(r._id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Bill</span>
                    </button>
                  </div>
                );
              },
            },
          ]}
        />
      ) : tab === 'payments' ? (
        <DataTable
          rows={payments}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search payment ref, order #, or gateway..."
          filterOptions={['All', 'Captured', 'Pending', 'Refunded']}
          activeFilter={statusFilter}
          onFilterChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={payMeta}
          onPageChange={setPage}
          columns={[
            { key: 'referenceNumber', label: 'Reference', sortable: true, render: (r) => <span className="font-mono font-medium">{r.referenceNumber}</span> },
            {
              key: 'orderNumber',
              label: 'Order',
              sortable: true,
              render: (r) =>
                r.orderNumber ? (
                  <Link
                    to={`/orders?search=${encodeURIComponent(r.orderNumber)}`}
                    className="font-mono text-xs text-accent hover:underline"
                  >
                    {r.orderNumber}
                  </Link>
                ) : (
                  <span className="font-mono text-xs">—</span>
                ),
            },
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
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Search account code or name..."
          filterOptions={['All', 'Asset', 'Liability', 'Revenue', 'Expense', 'Equity']}
          activeFilter={statusFilter}
          onFilterChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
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
        branchFallback={activeBranch}
        onPrinted={refreshAfterMutation}
      />

      <BillSplitModal
        isOpen={Boolean(splitOrderTarget)}
        onClose={() => setSplitOrderTarget(null)}
        order={splitOrderTarget}
        onSplitSaved={() => {
          setSplitOrderTarget(null);
          refreshAfterMutation();
        }}
      />

      {settleTarget && (
        <PaymentSettlementModal
          isOpen={Boolean(settleTarget)}
          onClose={() => setSettleTarget(null)}
          onOpenBill={() => {
            const id = settleTarget.orderId;
            setSettleTarget(null);
            setPrintOrderId(id);
          }}
          orderId={settleTarget.orderId}
          orderNumber={settleTarget.orderNumber}
          balanceDue={settleTarget.balanceDue}
          initialMethod={settleTarget.initialMethod}
          initialQrSession={settleTarget.initialQrSession}
          tenant={tenant}
          isDineIn={settleTarget.isDineIn}
          onSettled={refreshAfterMutation}
        />
      )}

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
