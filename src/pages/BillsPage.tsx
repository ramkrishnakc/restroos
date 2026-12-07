import type { BillSplitDTO, PaginationMeta, PaymentQrSessionDTO } from '@restro/shared';
import {
  CheckCircle2,
  ChefHat,
  CreditCard,
  ExternalLink,
  Printer,
  Receipt,
  Split,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BillSplitModal } from '../components/billing/BillSplitModal';
import { IrdBillModal } from '../components/billing/IrdBillModal';
import { PaymentSettlementModal } from '../components/billing/PaymentSettlementModal';
import { ServiceFlowBar } from '../components/operations/ServiceFlowBar';
import { DataTable, type DataColumn } from '../components/ui/DataTable';
import { PageHeader } from '../components/ui/PageHeader';
import { isFeatureHidden } from '../config/hiddenFeatures';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranch,
  selectActiveBranchId,
  selectActiveTenant,
  selectIsSuperAdmin,
  selectAuthUser,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface BillOrderRow {
  _id: string;
  orderNumber: string;
  irdInvoiceNumber?: string;
  invoiceType?: 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE';
  channel: string;
  serviceType: string;
  tableNumber?: string;
  joinedTableNumbers?: string[];
  customerName: string;
  buyerPan?: string;
  items: Array<{
    menuItemId?: string;
    name: string;
    qty: number;
    unitPrice: number;
    isTaxExempt?: boolean;
  }>;
  subtotal: number;
  discountAmount: number;
  serviceChargeAmount?: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
  paidAmount?: number;
  paymentMethod: string;
  paymentStatus?: 'Paid' | 'Pending' | 'Refunded' | 'Partial';
  isSplitBill?: boolean;
  billSplits?: BillSplitDTO[];
  orderStatus?: string;
  status: string;
  printCount?: number;
  createdAt: string;
}

type BillTabFilter = 'All' | 'Unpaid' | 'Paid' | 'Refunded';

export function BillsPage() {
  const [searchParams] = useSearchParams();
  const tenant = useAppSelector(selectActiveTenant);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const activeBranch = useAppSelector(selectActiveBranch);
  const user = useAppSelector(selectAuthUser);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const { format } = useCurrency();

  const canKitchen = Boolean(
    isSuperAdmin ||
      user?.permissions?.includes('platform:manage') ||
      user?.permissions?.includes('kitchen:read'),
  );

  const [rows, setRows] = useState<BillOrderRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [unpaidCount, setUnpaidCount] = useState(0);
  const [paidCount, setPaidCount] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [paymentFilter, setPaymentFilter] = useState<BillTabFilter>(() => {
    const p = searchParams.get('paymentStatus');
    return p === 'Unpaid' || p === 'Paid' || p === 'Refunded' ? p : 'All';
  });
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [billOrderId, setBillOrderId] = useState<string | null>(null);
  const [billSplitId, setBillSplitId] = useState<string | undefined>(undefined);
  const [splitOrderTarget, setSplitOrderTarget] = useState<BillOrderRow | null>(null);
  const [settleTarget, setSettleTarget] = useState<{
    orderId: string;
    orderNumber: string;
    balanceDue: number;
    initialMethod?: string;
    initialQrSession?: PaymentQrSessionDTO | null;
    isDineIn?: boolean;
  } | null>(null);

  useEffect(() => {
    const qSearch = searchParams.get('search');
    if (qSearch !== null) {
      setSearch(qSearch);
      setPage(1);
    }
    const qPay = searchParams.get('paymentStatus');
    if (qPay === 'Unpaid' || qPay === 'Paid' || qPay === 'Refunded' || qPay === 'All') {
      setPaymentFilter(qPay);
      setPage(1);
    }
  }, [searchParams]);

  const loadBills = async () => {
    setLoading(true);
    try {
      const [listRes, unpaidRes, paidRes] = await Promise.all([
        apiClient.get('/operations/orders', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            paymentStatus: paymentFilter !== 'All' ? paymentFilter : undefined,
            branchId: activeBranchId || undefined,
            sortBy,
            sortOrder,
          },
        }),
        apiClient.get('/operations/orders', {
          params: { page: 1, limit: 1, paymentStatus: 'Unpaid', branchId: activeBranchId || undefined },
        }),
        apiClient.get('/operations/orders', {
          params: { page: 1, limit: 1, paymentStatus: 'Paid', branchId: activeBranchId || undefined },
        }),
      ]);
      setRows(listRes.data.items ?? []);
      setMeta(listRes.data.meta ?? { page: 1, limit: 10, total: 0, totalPages: 1 });
      setUnpaidCount(unpaidRes.data.meta?.total ?? 0);
      setPaidCount(paidRes.data.meta?.total ?? 0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBills();
  }, [page, search, paymentFilter, sortBy, sortOrder, activeBranchId, tenant?._id]);

  const handleRefresh = () => {
    setRefreshTick((t) => t + 1);
    void loadBills();
  };

  const columns: DataColumn<BillOrderRow>[] = [
    {
      key: 'irdInvoiceNumber',
      label: 'Bill / Invoice #',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
            {r.irdInvoiceNumber || r.orderNumber}
          </div>
          <Link
            to={`/orders?orderId=${r._id}`}
            className="font-mono text-[11px] text-accent hover:underline inline-flex items-center gap-1"
          >
            <span>{r.orderNumber}</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </Link>
        </div>
      ),
    },
    {
      key: 'customerName',
      label: 'Guest & Table',
      sortable: true,
      render: (r) => (
        <div>
          <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{r.customerName}</div>
          <div className="text-[11px] text-slate-500">
            {r.joinedTableNumbers && r.joinedTableNumbers.length > 1
              ? `Tables ${r.joinedTableNumbers.join(' + ')}`
              : r.tableNumber
                ? `Table ${r.tableNumber}`
                : r.serviceType}
            {' · '}
            {new Date(r.createdAt).toLocaleDateString()}
          </div>
        </div>
      ),
    },
    {
      key: 'paymentStatus',
      label: 'Bill Status',
      sortable: true,
      render: (r) => {
        const st = r.paymentStatus || 'Paid';
        const balance = Math.max(0, Number((r.totalAmount - (r.paidAmount ?? (st === 'Paid' ? r.totalAmount : 0))).toFixed(2)));
        return (
          <div>
            <div
              className={`text-xs font-semibold ${
                st === 'Paid'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : st === 'Refunded'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {st === 'Pending' ? 'Unpaid' : st}
              {r.isSplitBill ? ` (${r.billSplits?.length ?? 0} splits)` : ''}
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              {balance > 0.01 ? `Due: ${format(balance)}` : r.paymentMethod}
            </div>
          </div>
        );
      },
    },
    {
      key: 'totalAmount',
      label: 'Bill Total',
      sortable: true,
      align: 'right',
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold tabular-nums">{format(r.totalAmount)}</div>
          <div className="font-mono text-[11px] text-slate-500 tabular-nums">
            Printed {r.printCount ?? 0}x
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (r) => {
        const paidAmt = r.paidAmount ?? (r.paymentStatus === 'Paid' ? r.totalAmount : 0);
        const balanceDue = Math.max(0, Number((r.totalAmount - paidAmt).toFixed(2)));
        const isUnpaid =
          balanceDue > 0.01 &&
          r.orderStatus !== 'Cancelled' &&
          r.orderStatus !== 'Refunded' &&
          r.paymentStatus !== 'Refunded';

        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
            {isUnpaid && (
              <button
                type="button"
                onClick={() =>
                  setSettleTarget({
                    orderId: r._id,
                    orderNumber: r.orderNumber,
                    balanceDue,
                    initialMethod: r.paymentMethod,
                    isDineIn: r.serviceType === 'Dine-In',
                  })
                }
                className="btn-accent inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Collect Pay</span>
              </button>
            )}
            {isUnpaid && (r.paidAmount ?? 0) === 0 && (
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
              onClick={() => {
                setBillSplitId(undefined);
                setBillOrderId(r._id);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>View / Print</span>
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bills & Tax Receipts"
        subtitle="Open any guest bill to collect payment, split checks between guests, or print Estimated and IRD tax bills (58mm / 80mm / A4)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!isFeatureHidden('/pos') && (
              <Link
                to="/pos"
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>New POS Order</span>
              </Link>
            )}
            {canKitchen && (
              <Link
                to="/kitchen"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <ChefHat className="w-3.5 h-3.5" />
                <span>Kitchen</span>
              </Link>
            )}
          </div>
        }
      />

      <ServiceFlowBar currentStage="bills" refreshTrigger={refreshTick} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => {
            setPaymentFilter('Unpaid');
            setPage(1);
          }}
          className={`text-left bg-white dark:bg-slate-900 border rounded-xl p-4 transition-colors ${
            paymentFilter === 'Unpaid'
              ? 'border-amber-500 ring-1 ring-amber-500/30'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="text-xs text-slate-500">Unpaid / Open Bills</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {unpaidCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Click to collect payment or split</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setPaymentFilter('Paid');
            setPage(1);
          }}
          className={`text-left bg-white dark:bg-slate-900 border rounded-xl p-4 transition-colors ${
            paymentFilter === 'Paid'
              ? 'border-emerald-500 ring-1 ring-emerald-500/30'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="text-xs text-slate-500">Paid &amp; Settled Bills</div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {paidCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Click to view or reprint receipts</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setPaymentFilter('All');
            setPage(1);
          }}
          className={`text-left bg-white dark:bg-slate-900 border rounded-xl p-4 transition-colors ${
            paymentFilter === 'All'
              ? 'border-accent ring-1 ring-emerald-500/20'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>All Issued Bills</span>
          </div>
          <div className="mt-1 text-2xl font-semibold font-mono tabular-nums">{unpaidCount + paidCount}</div>
          <div className="mt-1 text-[11px] text-slate-500">Thermal 80mm &amp; A4 Tax Invoice ready</div>
        </button>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => {
          setPage(1);
          setSearch(v);
        }}
        searchPlaceholder="Search bill #, order #, guest name, or table..."
        filterOptions={['All', 'Unpaid', 'Paid', 'Refunded']}
        activeFilter={paymentFilter}
        onFilterChange={(v) => {
          setPage(1);
          setPaymentFilter(v as BillTabFilter);
        }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(field) => {
          if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
          else {
            setSortBy(field);
            setSortOrder('desc');
          }
        }}
        meta={meta}
        onPageChange={setPage}
      />

      <IrdBillModal
        isOpen={Boolean(billOrderId)}
        onClose={() => {
          setBillOrderId(null);
          setBillSplitId(undefined);
        }}
        orderId={billOrderId}
        initialSplitId={billSplitId}
        sellerFallback={tenant}
        branchFallback={activeBranch}
        onPrinted={handleRefresh}
      />

      <BillSplitModal
        isOpen={Boolean(splitOrderTarget)}
        onClose={() => setSplitOrderTarget(null)}
        order={splitOrderTarget}
        onSplitSaved={() => {
          setSplitOrderTarget(null);
          handleRefresh();
        }}
      />

      {settleTarget && (
        <PaymentSettlementModal
          isOpen={Boolean(settleTarget)}
          onClose={() => setSettleTarget(null)}
          onOpenBill={() => {
            const id = settleTarget.orderId;
            setSettleTarget(null);
            setBillSplitId(undefined);
            setBillOrderId(id);
          }}
          orderId={settleTarget.orderId}
          orderNumber={settleTarget.orderNumber}
          balanceDue={settleTarget.balanceDue}
          initialMethod={settleTarget.initialMethod}
          initialQrSession={settleTarget.initialQrSession}
          tenant={tenant}
          isDineIn={settleTarget.isDineIn}
          onSettled={handleRefresh}
        />
      )}
    </div>
  );
}
