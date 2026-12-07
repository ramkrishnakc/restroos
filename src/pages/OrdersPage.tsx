import {
  SUPPORTED_PAYMENT_METHODS,
  type BillSplitDTO,
  type PaginationMeta,
  type PaymentQrSessionDTO,
} from '@restro/shared';
import {
  CheckCircle2,
  ChefHat,
  ClipboardList,
  CreditCard,
  Eye,
  Link2,
  Lock,
  Minus,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Split,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BillSplitModal } from '../components/billing/BillSplitModal';
import { IrdBillModal } from '../components/billing/IrdBillModal';
import { PaymentSettlementModal } from '../components/billing/PaymentSettlementModal';
import { ServiceFlowBar } from '../components/operations/ServiceFlowBar';
import { DataTable, type DataColumn } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranch,
  selectActiveBranchId,
  selectActiveTenant,
  selectBranches,
  selectHasPermission,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';

type OrderStatusType =
  | 'Pending'
  | 'Confirmed'
  | 'Preparing'
  | 'Ready'
  | 'Served'
  | 'Completed'
  | 'Cancelled'
  | 'Refunded';

interface OrderItemLine {
  menuItemId?: string;
  name: string;
  sku?: string;
  qty: number;
  unitPrice: number;
  kitchenStation?: string;
  notes?: string;
  isTaxExempt?: boolean;
  modifiers?: Array<{ groupName: string; optionName: string; priceDelta: number }>;
}

interface OrderRow {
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
  buyerAddress?: string;
  items: OrderItemLine[];
  subtotal: number;
  discountAmount: number;
  serviceChargeAmount?: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
  paidAmount?: number;
  cashTendered?: number;
  changeDue?: number;
  paymentReference?: string;
  paymentMethod: string;
  paymentStatus?: 'Paid' | 'Pending' | 'Refunded' | 'Partial';
  isSplitBill?: boolean;
  billSplits?: BillSplitDTO[];
  status: string;
  orderStatus?: OrderStatusType;
  kitchenStatus?: string;
  orderNotes?: string;
  cancelledReason?: string;
  cashierName?: string;
  printCount?: number;
  createdAt: string;
}

interface OrdersSummary {
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  cancelledOrRefunded: number;
  totalRevenue: number;
  avgOrderValue: number;
}

interface KitchenTicketMini {
  _id: string;
  ticketNumber: string;
  station: string;
  status: string;
  priority: string;
  items: Array<{ name: string; qty: number }>;
}

interface PaymentMini {
  _id: string;
  referenceNumber: string;
  amount: number;
  tipAmount: number;
  method: string;
  gateway: string;
  status: string;
}

interface CatalogPickItem {
  _id: string;
  name: string;
  sku: string;
  category: string;
  itemType: 'menu' | 'retail';
  kitchenStation: string;
  price: number;
  stockQty: number;
  isAvailable: boolean;
  isTaxExempt?: boolean;
}

const ORDER_STATUS_OPTIONS: Array<'All' | OrderStatusType> = [
  'All',
  'Pending',
  'Confirmed',
  'Preparing',
  'Ready',
  'Served',
  'Completed',
  'Cancelled',
  'Refunded',
];

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Completed':
    case 'Served':
      return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'Preparing':
    case 'Confirmed':
    case 'Pending':
      return 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'Ready':
      return 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    case 'Cancelled':
    case 'Refunded':
      return 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

export function OrdersPage() {
  const [searchParams] = useSearchParams();
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const activeBranch = useAppSelector(selectActiveBranch);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const canKitchen = useAppSelector((s) => selectHasPermission(s, 'kitchen:read'));
  const { format } = useCurrency();

  const [summary, setSummary] = useState<OrdersSummary>({
    totalOrders: 0,
    activeOrders: 0,
    completedOrders: 0,
    cancelledOrRefunded: 0,
    totalRevenue: 0,
    avgOrderValue: 0,
  });
  const [rows, setRows] = useState<OrderRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [flowRefresh, setFlowRefresh] = useState(0);

  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'All' | OrderStatusType>(() => {
    const q = searchParams.get('orderStatus') as OrderStatusType | null;
    return q && ORDER_STATUS_OPTIONS.includes(q) ? q : 'All';
  });
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>(() => searchParams.get('paymentStatus') || 'All');
  const [channelFilter, setChannelFilter] = useState('All');
  const [serviceTypeFilter, setServiceTypeFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  // Order detail modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<OrderRow | null>(null);
  const [linkedTickets, setLinkedTickets] = useState<KitchenTicketMini[]>([]);
  const [linkedPayments, setLinkedPayments] = useState<PaymentMini[]>([]);
  const [editCustomer, setEditCustomer] = useState('');
  const [editTable, setEditTable] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState('Card');
  const [editNotes, setEditNotes] = useState('');
  const [cancelReason, setCancelReason] = useState('Customer requested cancellation');
  const [restockOnCancel, setRestockOnCancel] = useState(true);
  const [savingAction, setSavingAction] = useState(false);

  // Create manual order modal
  const [createOpen, setCreateOpen] = useState(false);
  const [catalog, setCatalog] = useState<CatalogPickItem[]>([]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [draftItems, setDraftItems] = useState<Array<{ item: CatalogPickItem; qty: number }>>([]);
  const [newBranchId, setNewBranchId] = useState(effectiveBranchId);
  const [newChannel, setNewChannel] = useState('POS');
  const [newServiceType, setNewServiceType] = useState('Dine-In');
  const [newTableNumber, setNewTableNumber] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('Walk-In Guest');
  const [newPaymentMethod, setNewPaymentMethod] = useState('Card');
  const [newDeliveryAddress, setNewDeliveryAddress] = useState('');
  const [newBuyerPan, setNewBuyerPan] = useState('');
  const [newOrderNotes, setNewOrderNotes] = useState('');
  const [newInitialStatus, setNewInitialStatus] = useState<'Confirmed' | 'Pending' | 'Completed'>('Confirmed');
  const [newJoinedTables, setNewJoinedTables] = useState<string[]>([]);
  const [newCashTendered, setNewCashTendered] = useState('');
  const [newSplitEnabled, setNewSplitEnabled] = useState(false);
  const [newSplitWays, setNewSplitWays] = useState(2);
  const [newSplitMethod, setNewSplitMethod] = useState('Pay Later');
  const [createError, setCreateError] = useState('');
  const [creatingOrder, setCreatingOrder] = useState(false);

  // Branch tables & join/split/settlement modals
  const [branchTables, setBranchTables] = useState<Array<{ _id: string; tableNumber: string; seats: number; status: string; isCombinable?: boolean; combinedWith?: string }>>([]);
  const [joinPickTables, setJoinPickTables] = useState<string[]>([]);
  const [billOrderId, setBillOrderId] = useState<string | null>(null);
  const [billSplitId, setBillSplitId] = useState<string | undefined>(undefined);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [settleTarget, setSettleTarget] = useState<{
    orderId: string;
    orderNumber: string;
    balanceDue: number;
    splitId?: string;
    splitLabel?: string;
    initialMethod?: string;
    initialQrSession?: PaymentQrSessionDTO | null;
    isDineIn?: boolean;
  } | null>(null);

  const loadData = () => {
    setLoading(true);
    setFlowRefresh((n) => n + 1);
    Promise.all([
      apiClient.get('/operations/orders/summary', {
        params: { branchId: activeBranchId || undefined },
      }),
      apiClient.get('/operations/orders', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          orderStatus: orderStatusFilter !== 'All' ? orderStatusFilter : undefined,
          paymentStatus: paymentStatusFilter !== 'All' ? paymentStatusFilter : undefined,
          channel: channelFilter !== 'All' ? channelFilter : undefined,
          serviceType: serviceTypeFilter !== 'All' ? serviceTypeFilter : undefined,
          branchId: activeBranchId || undefined,
          sortBy,
          sortOrder,
        },
      }),
    ])
      .then(([sumRes, listRes]) => {
        setSummary(sumRes.data);
        setRows(listRes.data.items ?? []);
        setMeta(listRes.data.meta ?? { page: 1, limit: 10, total: 0, totalPages: 1 });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const qSearch = searchParams.get('search');
    if (qSearch !== null) {
      setSearch(qSearch);
      setPage(1);
    }
    const qPay = searchParams.get('paymentStatus');
    if (qPay !== null) {
      setPaymentStatusFilter(qPay || 'All');
      setPage(1);
    }
    const qOrderStatus = searchParams.get('orderStatus') as OrderStatusType | null;
    if (qOrderStatus && ORDER_STATUS_OPTIONS.includes(qOrderStatus)) {
      setOrderStatusFilter(qOrderStatus);
      setPage(1);
    }
  }, [searchParams]);

  useEffect(() => {
    const qOrderId = searchParams.get('orderId');
    if (!qOrderId) return;
    setDetailOpen(true);
    setDetailLoading(true);
    refreshOrderDetail(qOrderId).finally(() => setDetailLoading(false));
  }, [searchParams]);

  useEffect(() => {
    loadData();
  }, [page, search, orderStatusFilter, paymentStatusFilter, channelFilter, serviceTypeFilter, sortBy, sortOrder, activeBranchId, tenant?._id]);

  useEffect(() => {
    if (!newBranchId && effectiveBranchId) setNewBranchId(effectiveBranchId);
  }, [effectiveBranchId, newBranchId]);

  const loadTables = () => {
    apiClient
      .get('/operations/tables', { params: { limit: 100, branchId: activeBranchId || undefined } })
      .then((res) => setBranchTables(res.data.items ?? []))
      .catch(() => {});
  };

  useEffect(() => {
    loadTables();
  }, [activeBranchId, tenant?._id]);

  const refreshOrderDetail = async (id: string) => {
    const res = await apiClient.get(`/operations/orders/${id}`);
    const ord = res.data.order as OrderRow;
    setSelectedOrder(ord);
    setLinkedTickets(res.data.tickets ?? []);
    setLinkedPayments(res.data.payments ?? []);
    setEditCustomer(ord.customerName || '');
    setEditTable(ord.tableNumber || '');
    setEditPaymentMethod(ord.paymentMethod || 'Card');
    setEditNotes(ord.orderNotes || '');
    setJoinPickTables([]);
  };

  const openOrderDetail = async (row: OrderRow) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setSelectedOrder(row);
    setEditCustomer(row.customerName || '');
    setEditTable(row.tableNumber || '');
    setEditPaymentMethod(row.paymentMethod || 'Card');
    setEditNotes(row.orderNotes || '');
    setJoinPickTables([]);
    try {
      await refreshOrderDetail(row._id);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleJoinTablesToOrder = async () => {
    if (!selectedOrder || joinPickTables.length === 0) return;
    setSavingAction(true);
    try {
      await apiClient.post(`/operations/orders/${selectedOrder._id}/join-tables`, {
        tableNumbers: joinPickTables,
      });
      await refreshOrderDetail(selectedOrder._id);
      loadData();
      loadTables();
    } finally {
      setSavingAction(false);
    }
  };

  const handleSaveDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSavingAction(true);
    try {
      const res = await apiClient.patch(`/operations/orders/${selectedOrder._id}`, {
        customerName: editCustomer,
        tableNumber: editTable,
        paymentMethod: editPaymentMethod,
        orderNotes: editNotes,
      });
      setSelectedOrder(res.data);
      loadData();
    } finally {
      setSavingAction(false);
    }
  };

  const handleStatusChange = async (
    nextStatus: OrderStatusType,
    extra?: { restockOnCancel?: boolean; cancelledReason?: string; paymentStatus?: 'Paid' | 'Pending' | 'Refunded' | 'Partial' },
  ) => {
    if (!selectedOrder) return;
    setSavingAction(true);
    try {
      const res = await apiClient.patch(`/operations/orders/${selectedOrder._id}`, {
        orderStatus: nextStatus,
        ...(extra?.paymentStatus ? { paymentStatus: extra.paymentStatus } : {}),
        ...(extra?.cancelledReason ? { cancelledReason: extra.cancelledReason } : {}),
        ...(extra?.restockOnCancel !== undefined ? { restockOnCancel: extra.restockOnCancel } : {}),
      });
      setSelectedOrder(res.data);
      loadData();
    } finally {
      setSavingAction(false);
    }
  };

  const openCreateModal = async () => {
    setCreateOpen(true);
    setDraftItems([]);
    setCatalogSearch('');
    setNewJoinedTables([]);
    setNewCashTendered('');
    setNewSplitEnabled(false);
    setNewSplitWays(2);
    setNewSplitMethod('Pay Later');
    setCreateError('');
    const res = await apiClient.get('/operations/menu', { params: { limit: 120 } });
    setCatalog(res.data.items ?? []);
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalog.filter(
      (it) =>
        it.isAvailable &&
        (!q || it.name.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q) || it.category.toLowerCase().includes(q)),
    );
  }, [catalog, catalogSearch]);

  const addDraftItem = (item: CatalogPickItem) => {
    setDraftItems((prev) => {
      const idx = prev.findIndex((p) => p.item._id === item._id);
      if (idx >= 0) {
        return prev.map((p, i) => (i === idx ? { ...p, qty: p.qty + 1 } : p));
      }
      return [...prev, { item, qty: 1 }];
    });
  };

  const updateDraftQty = (id: string, delta: number) => {
    setDraftItems((prev) =>
      prev
        .map((p) => (p.item._id === id ? { ...p, qty: p.qty + delta } : p))
        .filter((p) => p.qty > 0),
    );
  };

  const draftSubtotal = draftItems.reduce((s, d) => s + d.item.price * d.qty, 0);
  const vatRate = tenant?.vatRate ?? tenant?.taxRate ?? 13;
  const draftTaxable = draftItems.filter((d) => !d.item.isTaxExempt).reduce((s, d) => s + d.item.price * d.qty, 0);
  const draftVat = Number(((draftTaxable * vatRate) / 100).toFixed(2));
  const draftTotal = Number((draftSubtotal + draftVat).toFixed(2));
  const newNumericCash = newCashTendered.trim() ? Number(newCashTendered) : draftTotal;
  const newCashChangeDue = Math.max(0, Number((newNumericCash - draftTotal).toFixed(2)));

  const parsePartnerTables = (tableNum: string): string[] => {
    const tbl = branchTables.find((t) => t.tableNumber.toLowerCase() === tableNum.trim().toLowerCase());
    if (!tbl?.combinedWith) return [];
    return tbl.combinedWith
      .split(/[,+]/)
      .map((s) => s.trim())
      .filter((n) => Boolean(n) && n !== tbl.tableNumber);
  };

  const handleToggleCreateJoinTable = (tableNumber: string) => {
    const partners = parsePartnerTables(tableNumber);
    setNewJoinedTables((prev) => {
      const exists = prev.includes(tableNumber);
      if (exists) {
        const next = prev.filter((n) => n !== tableNumber);
        if (newTableNumber === tableNumber) setNewTableNumber(next[0] || '');
        return next;
      }
      const next = Array.from(new Set([...prev, tableNumber, ...partners]));
      if (!newTableNumber.trim()) setNewTableNumber(tableNumber);
      return next;
    });
  };

  const handleCreateOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (draftItems.length === 0) return;
    setCreateError('');
    if (!newSplitEnabled && newPaymentMethod === 'Cash' && newCashTendered.trim() && newNumericCash < draftTotal - 0.01) {
      setCreateError(`Cash tendered (${format(newNumericCash)}) cannot be less than ${format(draftTotal)}.`);
      return;
    }

    setCreatingOrder(true);
    const combinedTables =
      newServiceType === 'Dine-In'
        ? Array.from(new Set([...(newTableNumber.trim() ? [newTableNumber.trim()] : []), ...newJoinedTables]))
        : [];
    const splitConfig = newSplitEnabled
      ? {
          splitMode: 'equal' as const,
          count: newSplitWays,
          splits: Array.from({ length: newSplitWays }, (_, idx) => ({
            label: `Guest ${idx + 1}`,
            customerName: `Guest ${idx + 1}`,
            paymentMethod: newSplitMethod,
          })),
        }
      : undefined;

    try {
      const res = await apiClient.post('/operations/orders', {
        branchId: newBranchId || effectiveBranchId,
        channel: newChannel,
        serviceType: newServiceType,
        tableNumber: newServiceType === 'Dine-In' ? (combinedTables[0] || newTableNumber) : '',
        joinedTableNumbers: combinedTables,
        customerName: newCustomerName || 'Walk-In Guest',
        paymentMethod: newPaymentMethod,
        cashTendered:
          !newSplitEnabled && newPaymentMethod === 'Cash'
            ? newNumericCash
            : undefined,
        deliveryAddress: newServiceType === 'Delivery' ? newDeliveryAddress : undefined,
        buyerPan: newBuyerPan || undefined,
        orderNotes: newOrderNotes || undefined,
        orderStatus: newInitialStatus,
        splitConfig,
        items: draftItems.map((d) => ({
          menuItemId: d.item._id,
          name: d.item.name,
          sku: d.item.sku,
          qty: d.qty,
          unitPrice: d.item.price,
          kitchenStation: d.item.kitchenStation || 'Hot Line',
          isTaxExempt: Boolean(d.item.isTaxExempt),
        })),
      });
      setCreateOpen(false);
      loadData();
      loadTables();
      if (res.data?.initialQrSession) {
        const qrSess = res.data.initialQrSession as PaymentQrSessionDTO;
        setSettleTarget({
          orderId: res.data._id,
          orderNumber: res.data.orderNumber,
          balanceDue: qrSess.fixedAmount,
          splitId: qrSess.splitId || undefined,
          splitLabel: qrSess.splitLabel || undefined,
          initialMethod: 'QR Payment',
          initialQrSession: qrSess,
          isDineIn: res.data.serviceType === 'Dine-In',
        });
      } else if (res.data?._id) {
        setBillSplitId(undefined);
        setBillOrderId(res.data._id);
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setCreateError(msg || 'Failed to place order.');
    } finally {
      setCreatingOrder(false);
    }
  };

  const columns: DataColumn<OrderRow>[] = [
    {
      key: 'orderNumber',
      label: 'Order & IRD Invoice',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{r.orderNumber}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.irdInvoiceNumber || 'Pending Invoice'}</div>
        </div>
      ),
    },
    {
      key: 'customerName',
      label: 'Customer & Table',
      sortable: true,
      render: (r) => (
        <div>
          <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{r.customerName}</div>
          <div className="text-[11px] text-slate-500">
            {r.joinedTableNumbers && r.joinedTableNumbers.length > 1
              ? `Tables ${r.joinedTableNumbers.join(' + ')}`
              : r.tableNumber
                ? `Table ${r.tableNumber}`
                : r.buyerPan
                  ? `PAN: ${r.buyerPan}`
                  : new Date(r.createdAt).toLocaleString()}
          </div>
        </div>
      ),
    },
    {
      key: 'channel',
      label: 'Channel / Mode',
      sortable: true,
      render: (r) => (
        <div>
          <div className="text-xs font-medium">{r.channel}</div>
          <div className="text-[11px] text-slate-500">{r.serviceType}</div>
        </div>
      ),
    },
    {
      key: 'items',
      label: 'Items',
      render: (r) => (
        <div className="text-xs max-w-[230px]">
          <div className="truncate font-medium">
            {r.items?.slice(0, 2).map((i) => `${i.qty}× ${i.name}`).join(', ')}
          </div>
          {(r.items?.length ?? 0) > 2 && (
            <div className="text-[11px] text-slate-500">+{r.items.length - 2} more items</div>
          )}
        </div>
      ),
    },
    {
      key: 'orderStatus',
      label: 'Order Status',
      sortable: true,
      render: (r) => {
        const st = r.orderStatus || r.status || 'Completed';
        return (
          <span className={`inline-flex px-2 py-0.5 text-[11px] font-medium rounded-md border ${getStatusBadgeClass(st)}`}>
            {st}
          </span>
        );
      },
    },
    {
      key: 'paymentMethod',
      label: 'Payment',
      sortable: true,
      render: (r) => (
        <div>
          <div className="text-xs font-medium">
            {r.paymentMethod}
            {r.isSplitBill ? ` (${r.billSplits?.length ?? 0} splits)` : ''}
          </div>
          <div className="text-[11px] text-slate-500">{r.paymentStatus || 'Paid'}</div>
        </div>
      ),
    },
    {
      key: 'totalAmount',
      label: 'Total',
      sortable: true,
      align: 'right',
      render: (r) => (
        <div>
          <div className="text-xs font-semibold tabular-nums">{format(r.totalAmount)}</div>
          <div className="text-[11px] text-slate-500 tabular-nums">VAT {format(r.taxAmount)}</div>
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
        const canCollect =
          balanceDue > 0.01 &&
          r.orderStatus !== 'Cancelled' &&
          r.orderStatus !== 'Refunded' &&
          r.paymentStatus !== 'Refunded';

        return (
          <div className="inline-flex items-center justify-end gap-1.5">
            {canCollect && (
              <button
                type="button"
                onClick={() =>
                  setSettleTarget({
                    orderId: r._id,
                    orderNumber: r.orderNumber,
                    balanceDue,
                    initialMethod: r.paymentMethod === 'Pay Later' ? 'QR Payment' : r.paymentMethod,
                    isDineIn: r.serviceType === 'Dine-In',
                  })
                }
                className="btn-accent inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Pay</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openOrderDetail(r)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Manage</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBillSplitId(undefined);
                setBillOrderId(r._id);
              }}
              title="View or Print Tax Bill"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Bill</span>
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders Management"
        subtitle="Track order prep status, collect pending payments, split checks, and print guest bills in one place."
        actions={
          <button
            type="button"
            onClick={openCreateModal}
            className="btn-accent inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg"
          >
            <Plus className="w-4 h-4" />
            <span>Create Order</span>
          </button>
        }
      />

      <ServiceFlowBar currentStage="orders" refreshTrigger={flowRefresh} />

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Orders</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{summary.totalOrders}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active / In-Flight</div>
          <div className="mt-1 text-2xl font-semibold text-amber-600 tabular-nums">{summary.activeOrders}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Completed</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-600 tabular-nums">{summary.completedOrders}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Cancelled / Refunded</div>
          <div className="mt-1 text-2xl font-semibold text-red-600 tabular-nums">{summary.cancelledOrRefunded}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Net Revenue</div>
          <div className="mt-1 text-xl font-semibold tabular-nums">{format(summary.totalRevenue)}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Avg. Order Value</div>
          <div className="mt-1 text-xl font-semibold tabular-nums">{format(summary.avgOrderValue)}</div>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(val) => {
          setPage(1);
          setSearch(val);
        }}
        searchPlaceholder="Search order #, IRD invoice, customer, table..."
        filterOptions={ORDER_STATUS_OPTIONS}
        activeFilter={orderStatusFilter}
        onFilterChange={(val) => {
          setPage(1);
          setOrderStatusFilter(val as 'All' | OrderStatusType);
        }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(field) => {
          if (sortBy === field) {
            setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
          } else {
            setSortBy(field);
            setSortOrder('desc');
          }
        }}
        meta={meta}
        onPageChange={setPage}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={paymentStatusFilter}
              onChange={(e) => {
                setPage(1);
                setPaymentStatusFilter(e.target.value);
              }}
              aria-label="Filter by payment status"
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="All">All Payments</option>
              <option value="Unpaid">Unpaid / Balance Due</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial</option>
              <option value="Refunded">Refunded</option>
            </select>
            <select
              value={channelFilter}
              onChange={(e) => {
                setPage(1);
                setChannelFilter(e.target.value);
              }}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="All">All Channels</option>
              <option value="POS">POS</option>
              <option value="Online">Online (All)</option>
              <option value="Table QR">Table QR</option>
              <option value="Online Direct">Online Direct</option>
              <option value="UberEats">UberEats</option>
              <option value="DoorDash">DoorDash</option>
              <option value="Retail POS">Retail POS</option>
            </select>
            <select
              value={serviceTypeFilter}
              onChange={(e) => {
                setPage(1);
                setServiceTypeFilter(e.target.value);
              }}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="All">All Modes</option>
              <option value="Dine-In">Dine-In</option>
              <option value="Takeout">Takeout</option>
              <option value="Delivery">Delivery</option>
              <option value="Retail Sale">Retail Sale</option>
            </select>
          </div>
        }
      />

      {/* Order Detail & Management Modal */}
      <Modal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : 'Order Details'}
        subtitle={
          selectedOrder
            ? `${selectedOrder.irdInvoiceNumber || ''} · ${selectedOrder.channel} · ${selectedOrder.serviceType}`
            : ''
        }
        maxWidthClass="max-w-4xl"
      >
        {detailLoading || !selectedOrder ? (
          <div className="py-10 text-center text-xs text-slate-500">Loading order details...</div>
        ) : (
          <div className="space-y-5">
            {/* 4-Stage Order Progress Journey */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs">
                <div className="text-[11px] text-slate-500">1. Order Placed</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedOrder.channel} · {selectedOrder.serviceType}
                </div>
              </div>
              {canKitchen ? (
                <Link
                  to={`/kitchen?search=${encodeURIComponent(selectedOrder.orderNumber)}`}
                  className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-accent rounded-lg text-xs transition-colors"
                >
                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span>2. Kitchen Prep</span>
                    <ChefHat className="w-3.5 h-3.5 text-accent" />
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedOrder.kitchenStatus || 'Queued'} · Open KDS
                  </div>
                </Link>
              ) : (
                <div className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                  <div className="text-[11px] text-slate-500">2. Kitchen Prep</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedOrder.kitchenStatus || 'Queued'}
                  </div>
                </div>
              )}
              <div
                className={`p-2.5 border rounded-lg text-xs ${
                  (selectedOrder.paymentStatus || 'Paid') === 'Paid'
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                    : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                }`}
              >
                <div className="text-[11px] text-slate-500">3. Payment</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedOrder.paymentStatus === 'Pending' ? 'Unpaid' : selectedOrder.paymentStatus || 'Paid'} ·{' '}
                  {selectedOrder.paymentMethod}
                </div>
              </div>
              <Link
                to={`/bills?search=${encodeURIComponent(selectedOrder.orderNumber)}`}
                className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-accent rounded-lg text-xs transition-colors"
              >
                <div className="text-[11px] text-slate-500 flex items-center justify-between">
                  <span>4. Tax Bill</span>
                  <Receipt className="w-3.5 h-3.5 text-accent" />
                </div>
                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                  {selectedOrder.irdInvoiceNumber || 'View in Bills'}
                </div>
              </Link>
            </div>

            {/* Status Action Bar */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Current Status:</span>
                <span
                  className={`inline-flex px-2.5 py-1 text-xs font-semibold rounded-md border ${getStatusBadgeClass(
                    selectedOrder.orderStatus || selectedOrder.status,
                  )}`}
                >
                  {selectedOrder.orderStatus || selectedOrder.status}
                </span>
                <span className="text-xs text-slate-500 ml-2">
                  Payment: <strong>{selectedOrder.paymentStatus || 'Paid'}</strong> ({selectedOrder.paymentMethod})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['Confirmed', 'Preparing', 'Ready', 'Served', 'Completed'] as OrderStatusType[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={savingAction || (selectedOrder.orderStatus || selectedOrder.status) === st}
                    onClick={() => handleStatusChange(st)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md disabled:opacity-45"
                  >
                    {st}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setBillSplitId(undefined);
                    setBillOrderId(selectedOrder._id);
                  }}
                  className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print IRD Bill</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Items, Bill Splitting & Settlement */}
              <div className="lg:col-span-2 space-y-4">
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <ClipboardList className="w-3.5 h-3.5" /> Order Line Items
                      {selectedOrder.joinedTableNumbers && selectedOrder.joinedTableNumbers.length > 1 && (
                        <span className="ml-2 px-2 py-0.5 text-[11px] font-mono bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded">
                          Joined: {selectedOrder.joinedTableNumbers.join(' + ')}
                        </span>
                      )}
                    </span>
                    <span className="text-slate-500">{selectedOrder.items.length} line(s)</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedOrder.items.map((it, idx) => (
                      <div key={idx} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {it.qty}× {it.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {it.sku ? `SKU: ${it.sku} · ` : ''}Station: {it.kitchenStation || 'Hot Line'}
                            {it.isTaxExempt ? ' · Tax Exempt' : ''}
                          </div>
                          {it.modifiers && it.modifiers.length > 0 && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              + {it.modifiers.map((m) => m.optionName).join(', ')}
                            </div>
                          )}
                          {it.notes && <div className="text-[11px] text-amber-600 mt-0.5">Note: {it.notes}</div>}
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <div className="font-semibold">{format(it.qty * it.unitPrice)}</div>
                          <div className="text-[11px] text-slate-500">{format(it.unitPrice)} ea</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Subtotal</span>
                      <span className="tabular-nums">{format(selectedOrder.subtotal)}</span>
                    </div>
                    {selectedOrder.discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-600">
                        <span>Discount</span>
                        <span className="tabular-nums">-{format(selectedOrder.discountAmount)}</span>
                      </div>
                    )}
                    {(selectedOrder.serviceChargeAmount ?? 0) > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Service Charge</span>
                        <span className="tabular-nums">{format(selectedOrder.serviceChargeAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-500">VAT / Tax</span>
                      <span className="tabular-nums">{format(selectedOrder.taxAmount)}</span>
                    </div>
                    {selectedOrder.tipAmount > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Tip</span>
                        <span className="tabular-nums">{format(selectedOrder.tipAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-semibold pt-1.5 border-t border-slate-200 dark:border-slate-800">
                      <span>Grand Total</span>
                      <span className="tabular-nums">{format(selectedOrder.totalAmount)}</span>
                    </div>
                    <div className="flex justify-between text-xs pt-1">
                      <span className="text-slate-500">Paid / Remaining Balance</span>
                      <span className="font-mono tabular-nums">
                        <strong className="text-emerald-600">{format(selectedOrder.paidAmount ?? (selectedOrder.paymentStatus === 'Paid' ? selectedOrder.totalAmount : 0))}</strong>
                        {' / '}
                        <strong className="text-amber-600">
                          {format(Math.max(0, selectedOrder.totalAmount - (selectedOrder.paidAmount ?? (selectedOrder.paymentStatus === 'Paid' ? selectedOrder.totalAmount : 0))))}
                        </strong>
                      </span>
                    </div>
                    {(selectedOrder.cashTendered ?? 0) > 0 && (
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Cash Tendered / Change Due</span>
                        <span className="font-mono tabular-nums">
                          {format(selectedOrder.cashTendered)} / {format(selectedOrder.changeDue ?? 0)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bill Splits & Settlement Controls */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <Split className="w-3.5 h-3.5 text-accent" />
                      <span>Bill Splitting &amp; Payment Settlement</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedOrder.orderStatus !== 'Cancelled' &&
                        selectedOrder.orderStatus !== 'Refunded' &&
                        (selectedOrder.paidAmount ?? 0) === 0 && (
                          <button
                            type="button"
                            onClick={() => setSplitModalOpen(true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Split className="w-3 h-3" />
                            <span>{selectedOrder.isSplitBill ? 'Edit Splits' : 'Split Bill'}</span>
                          </button>
                        )}
                      {selectedOrder.orderStatus !== 'Cancelled' &&
                        selectedOrder.orderStatus !== 'Refunded' &&
                        !selectedOrder.isSplitBill &&
                        Math.max(0, selectedOrder.totalAmount - (selectedOrder.paidAmount ?? 0)) > 0.01 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSettleTarget({
                                orderId: selectedOrder._id,
                                orderNumber: selectedOrder.orderNumber,
                                balanceDue: Math.max(0, selectedOrder.totalAmount - (selectedOrder.paidAmount ?? 0)),
                                initialMethod: selectedOrder.paymentMethod,
                                isDineIn: selectedOrder.serviceType === 'Dine-In',
                              })
                            }
                            className="btn-accent inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg"
                          >
                            <CreditCard className="w-3 h-3" />
                            <span>Pay / Show QR</span>
                          </button>
                        )}
                    </div>
                  </div>

                  {selectedOrder.isSplitBill && selectedOrder.billSplits && selectedOrder.billSplits.length > 0 ? (
                    <div className="space-y-2">
                      {selectedOrder.billSplits.map((sp) => (
                        <div
                          key={sp.splitId}
                          className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-semibold">
                              {sp.label} · <span className="font-mono">{format(sp.amountDue)}</span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {sp.paymentMethod} ·{' '}
                              <span
                                className={
                                  sp.paymentStatus === 'Paid'
                                    ? 'text-emerald-600 font-semibold'
                                    : 'text-amber-600 font-semibold'
                                }
                              >
                                {sp.paymentStatus}
                              </span>
                              {sp.paymentReference ? ` · Ref ${sp.paymentReference}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {sp.paymentStatus !== 'Paid' &&
                              selectedOrder.orderStatus !== 'Cancelled' &&
                              selectedOrder.orderStatus !== 'Refunded' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSettleTarget({
                                      orderId: selectedOrder._id,
                                      orderNumber: selectedOrder.orderNumber,
                                      splitId: sp.splitId,
                                      splitLabel: sp.label,
                                      balanceDue: Number((sp.amountDue - (sp.paidAmount || 0)).toFixed(2)),
                                      initialMethod: sp.paymentMethod,
                                    })
                                  }
                                  className="btn-accent px-2.5 py-1 text-[11px] font-medium rounded-md"
                                >
                                  Pay / QR
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => {
                                setBillSplitId(sp.splitId);
                                setBillOrderId(selectedOrder._id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-white dark:hover:bg-slate-900"
                            >
                              <Printer className="w-3 h-3" />
                              <span>Print Split</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500">
                      Single consolidated bill · Status: <strong>{selectedOrder.paymentStatus || 'Paid'}</strong>
                    </div>
                  )}
                </div>

                {/* Linked KDS Tickets & Payments */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                    <div className="text-xs font-semibold">Linked Kitchen Tickets</div>
                    {linkedTickets.length === 0 ? (
                      <div className="text-xs text-slate-500">No kitchen tickets linked.</div>
                    ) : (
                      linkedTickets.map((tk) => (
                        <div key={tk._id} className="p-2 bg-slate-50 dark:bg-slate-950 rounded-lg text-xs flex items-center justify-between">
                          <div>
                            <div className="font-mono font-medium">{tk.ticketNumber} · {tk.station}</div>
                            <div className="text-[11px] text-slate-500">{tk.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</div>
                          </div>
                          <span className="px-2 py-0.5 text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                            {tk.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                    <div className="text-xs font-semibold">Payment Records</div>
                    {linkedPayments.length === 0 ? (
                      <div className="text-xs text-slate-500">No payment ledger records found.</div>
                    ) : (
                      linkedPayments.map((pay) => (
                        <div key={pay._id} className="p-2 bg-slate-50 dark:bg-slate-950 rounded-lg text-xs flex items-center justify-between">
                          <div>
                            <div className="font-mono font-medium">{pay.referenceNumber}</div>
                            <div className="text-[11px] text-slate-500">{pay.method} · {pay.gateway}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-semibold tabular-nums">{format(pay.amount)}</div>
                            <div className="text-[11px] text-slate-500">{pay.status}</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Edit Info & Cancel/Refund */}
              <div className="space-y-4">
                <form onSubmit={handleSaveDetails} className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-semibold">Order Details</div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Customer Name</label>
                    <input
                      type="text"
                      value={editCustomer}
                      onChange={(e) => setEditCustomer(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Table #</label>
                      <input
                        type="text"
                        value={editTable}
                        onChange={(e) => setEditTable(e.target.value)}
                        placeholder="Optional"
                        className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Payment</label>
                      <select
                        value={editPaymentMethod}
                        onChange={(e) => setEditPaymentMethod(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                      >
                        {SUPPORTED_PAYMENT_METHODS.map((pm) => (
                          <option key={pm} value={pm}>
                            {pm}
                          </option>
                        ))}
                        <option value="Split Bill">Split Bill</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Order Notes</label>
                    <textarea
                      rows={2}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingAction}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Save Changes</span>
                  </button>
                </form>

                {selectedOrder.serviceType === 'Dine-In' &&
                  selectedOrder.orderStatus !== 'Cancelled' &&
                  selectedOrder.orderStatus !== 'Refunded' &&
                  branchTables.length > 0 && (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5 text-accent" />
                        <span>Join Additional Tables</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {branchTables
                          .filter(
                            (t) =>
                              t.isCombinable !== false &&
                              t.tableNumber !== selectedOrder.tableNumber &&
                              !(selectedOrder.joinedTableNumbers ?? []).includes(t.tableNumber),
                          )
                          .map((t) => {
                            const picked = joinPickTables.includes(t.tableNumber);
                            return (
                              <button
                                key={t._id}
                                type="button"
                                onClick={() =>
                                  setJoinPickTables((prev) =>
                                    picked ? prev.filter((n) => n !== t.tableNumber) : [...prev, t.tableNumber],
                                  )
                                }
                                className={`px-2 py-1 text-[11px] font-mono rounded border ${
                                  picked
                                    ? 'border-accent bg-accent-soft font-semibold'
                                    : 'border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {t.tableNumber} ({t.seats})
                              </button>
                            );
                          })}
                      </div>
                      {joinPickTables.length > 0 && (
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={handleJoinTablesToOrder}
                          className="w-full btn-accent py-1.5 text-xs font-medium rounded-lg"
                        >
                          Join {joinPickTables.join(' + ')} to {selectedOrder.orderNumber}
                        </button>
                      )}
                    </div>
                  )}

                {selectedOrder.orderStatus !== 'Cancelled' && selectedOrder.orderStatus !== 'Refunded' && (
                  <div className="border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 rounded-xl p-4 space-y-3">
                    <div className="text-xs font-semibold text-red-700 dark:text-red-300">Cancel or Refund Order</div>
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Cancellation reason"
                      className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-lg"
                    />
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={restockOnCancel}
                        onChange={(e) => setRestockOnCancel(e.target.checked)}
                      />
                      <span>Restock inventory quantities on cancel</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={savingAction}
                        onClick={() => handleStatusChange('Cancelled', { restockOnCancel, cancelledReason: cancelReason })}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-red-700 dark:text-red-300 border border-red-300 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-900/40 rounded-lg"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel Order</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingAction}
                        onClick={() => handleStatusChange('Refunded', { paymentStatus: 'Refunded' })}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-lg"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Mark Refunded</span>
                      </button>
                    </div>
                  </div>
                )}

                {selectedOrder.cancelledReason && (
                  <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-700 dark:text-red-300">
                    <strong>Reason:</strong> {selectedOrder.cancelledReason}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Manual Order Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Order"
        subtitle="Build a dine-in, takeout, delivery, or retail order with instant KDS routing and IRD VAT calculation."
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleCreateOrder} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Catalog Picker */}
          <div className="space-y-3">
            <div className="text-xs font-semibold">1. Select Menu or Retail Items</div>
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search items by name, SKU, or category..."
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {filteredCatalog.slice(0, 40).map((it) => (
                <button
                  key={it._id}
                  type="button"
                  onClick={() => addDraftItem(it)}
                  className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{it.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {it.sku} · {it.category}
                    </div>
                  </div>
                  <div className="text-xs font-semibold tabular-nums shrink-0">{format(it.price)}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Order Form & Summary */}
          <div className="space-y-3">
            <div className="text-xs font-semibold">2. Order Metadata & Items ({draftItems.length})</div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Branch</label>
                <select
                  value={newBranchId}
                  onChange={(e) => setNewBranchId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Channel</label>
                <select
                  value={newChannel}
                  onChange={(e) => setNewChannel(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="POS">POS</option>
                  <option value="Online Direct">Online Direct</option>
                  <option value="Table QR">Table QR</option>
                  <option value="Retail POS">Retail POS</option>
                  <option value="UberEats">UberEats</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Service Type</label>
                <select
                  value={newServiceType}
                  onChange={(e) => setNewServiceType(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Dine-In">Dine-In</option>
                  <option value="Takeout">Takeout</option>
                  <option value="Delivery">Delivery</option>
                  <option value="Retail Sale">Retail Sale</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Initial Status</label>
                <select
                  value={newInitialStatus}
                  onChange={(e) => setNewInitialStatus(e.target.value as 'Confirmed' | 'Pending' | 'Completed')}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Confirmed">Confirmed (Active)</option>
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Customer Name</label>
                <input
                  type="text"
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              {newServiceType === 'Dine-In' ? (
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Table #</label>
                  <input
                    type="text"
                    list="orders-table-options"
                    value={newTableNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewTableNumber(val);
                      const trimmed = val.trim();
                      if (trimmed) {
                        const partners = parsePartnerTables(trimmed);
                        setNewJoinedTables((prev) =>
                          Array.from(new Set([trimmed, ...partners, ...prev.filter((n) => n !== newTableNumber.trim())])),
                        );
                      }
                    }}
                    placeholder="e.g. T-05"
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <datalist id="orders-table-options">
                    {branchTables.map((t) => (
                      <option key={t._id} value={t.tableNumber}>
                        {t.tableNumber} · {t.seats} seats ({t.status})
                      </option>
                    ))}
                  </datalist>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Buyer PAN (Optional)</label>
                  <input
                    type="text"
                    value={newBuyerPan}
                    onChange={(e) => setNewBuyerPan(e.target.value)}
                    placeholder="e.g. 609812345"
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Payment Method</label>
                <select
                  value={newPaymentMethod}
                  onChange={(e) => setNewPaymentMethod(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {SUPPORTED_PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {!newSplitEnabled && newPaymentMethod === 'Cash' ? 'Cash Tendered' : 'Order Notes'}
                </label>
                {!newSplitEnabled && newPaymentMethod === 'Cash' ? (
                  <div className="space-y-1">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={newCashTendered}
                      onChange={(e) => setNewCashTendered(e.target.value)}
                      placeholder={draftTotal.toFixed(2)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                    <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                      Change Due: {format(newCashChangeDue)}
                    </div>
                  </div>
                ) : (
                  <input
                    type="text"
                    value={newOrderNotes}
                    onChange={(e) => setNewOrderNotes(e.target.value)}
                    placeholder="Allergy / prep note"
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                )}
              </div>
            </div>

            {!newSplitEnabled && (newPaymentMethod === 'Bank Transfer' || newPaymentMethod === 'Mobile Banking' || newPaymentMethod === 'QR Payment') && (
              <div className="px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-[11px] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  {newPaymentMethod === 'QR Payment' ? <QrCode className="w-3.5 h-3.5 text-emerald-600" /> : <Lock className="w-3.5 h-3.5 text-emerald-600" />}
                  <span>
                    {newPaymentMethod === 'QR Payment'
                      ? 'Opens dynamic QR checkout with locked amount & account'
                      : newPaymentMethod === 'Bank Transfer'
                        ? tenant?.bankName || 'Restro Commercial Bank'
                        : tenant?.mobileBankingProvider || 'Mobile Banking'}
                  </span>
                </span>
                {newPaymentMethod !== 'QR Payment' && (
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                    {newPaymentMethod === 'Bank Transfer'
                      ? tenant?.bankAccountNumber || '0019482710042'
                      : tenant?.mobileBankingNumber || tenant?.bankAccountNumber || '9800000001'}
                  </span>
                )}
              </div>
            )}

            {newServiceType === 'Dine-In' && branchTables.length > 0 && (
              <div className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-medium flex items-center gap-1">
                    <Link2 className="w-3 h-3" />
                    <span>Join Multiple Tables (Optional)</span>
                  </span>
                  {newJoinedTables.length > 1 && (
                    <span className="font-mono font-semibold text-accent">
                      {newJoinedTables.join(' + ')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                  {branchTables
                    .filter((t) => t.isCombinable !== false)
                    .map((t) => {
                      const active = newJoinedTables.includes(t.tableNumber);
                      return (
                        <button
                          key={t._id}
                          type="button"
                          onClick={() => handleToggleCreateJoinTable(t.tableNumber)}
                          className={`px-2 py-0.5 text-[11px] font-mono rounded border ${
                            active
                              ? 'border-accent bg-accent-soft font-semibold'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {t.tableNumber} ({t.seats})
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            <div className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2 text-xs">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <Split className="w-3.5 h-3.5 text-accent" />
                  <span>Split Bill Equally at Creation</span>
                </span>
                <input
                  type="checkbox"
                  checked={newSplitEnabled}
                  onChange={(e) => setNewSplitEnabled(e.target.checked)}
                />
              </label>
              {newSplitEnabled && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Ways</label>
                    <select
                      value={newSplitWays}
                      onChange={(e) => setNewSplitWays(Number(e.target.value))}
                      className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    >
                      {[2, 3, 4, 5, 6, 8].map((n) => (
                        <option key={n} value={n}>
                          {n} Ways ({format(draftTotal / n)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Split Payment</label>
                    <select
                      value={newSplitMethod}
                      onChange={(e) => setNewSplitMethod(e.target.value)}
                      className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded"
                    >
                      <option value="Pay Later">Settle Individually</option>
                      {SUPPORTED_PAYMENT_METHODS.filter((m) => m !== 'Pay Later').map((m) => (
                        <option key={m} value={m}>
                          All {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {newServiceType === 'Delivery' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Delivery Address</label>
                <input
                  type="text"
                  value={newDeliveryAddress}
                  onChange={(e) => setNewDeliveryAddress(e.target.value)}
                  placeholder="Street, city, landmark..."
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            )}

            <div className="max-h-36 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {draftItems.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">Click items on the left to add them to this order.</div>
              ) : (
                draftItems.map((d) => (
                  <div key={d.item._id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate flex-1 font-medium">{d.item.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateDraftQty(d.item._id, -1)}
                        className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center tabular-nums">{d.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateDraftQty(d.item._id, 1)}
                        className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDraftQty(d.item._id, -d.qty)}
                        className="p-1 text-red-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="w-20 text-right font-semibold tabular-nums">{format(d.item.price * d.qty)}</span>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="tabular-nums">{format(draftSubtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">VAT ({vatRate}%)</span>
                <span className="tabular-nums">{format(draftVat)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold pt-1 border-t border-slate-200 dark:border-slate-800">
                <span>Estimated Total</span>
                <span className="tabular-nums">{format(draftTotal)}</span>
              </div>
            </div>

            {createError && (
              <div className="p-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg">
                {createError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingOrder || draftItems.length === 0}
                className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
              >
                {creatingOrder ? 'Placing Order...' : 'Place Order & Print IRD Bill'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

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
        onPrinted={() => {
          loadData();
          if (selectedOrder && detailOpen) refreshOrderDetail(selectedOrder._id);
        }}
      />

      <BillSplitModal
        isOpen={splitModalOpen}
        onClose={() => setSplitModalOpen(false)}
        order={selectedOrder}
        onSplitSaved={() => {
          loadData();
          if (selectedOrder) refreshOrderDetail(selectedOrder._id);
        }}
      />

      {settleTarget && (
        <PaymentSettlementModal
          isOpen={Boolean(settleTarget)}
          onClose={() => {
            const openBillId = settleTarget.orderId;
            const openSplitId = settleTarget.splitId;
            setSettleTarget(null);
            if (!detailOpen) {
              setBillSplitId(openSplitId);
              setBillOrderId(openBillId);
            }
          }}
          onOpenBill={() => {
            const openBillId = settleTarget.orderId;
            const openSplitId = settleTarget.splitId;
            setSettleTarget(null);
            setBillSplitId(openSplitId);
            setBillOrderId(openBillId);
          }}
          orderId={settleTarget.orderId}
          orderNumber={settleTarget.orderNumber}
          splitId={settleTarget.splitId}
          splitLabel={settleTarget.splitLabel}
          balanceDue={settleTarget.balanceDue}
          initialMethod={settleTarget.initialMethod}
          initialQrSession={settleTarget.initialQrSession}
          tenant={tenant}
          isDineIn={settleTarget.isDineIn}
          onSettled={() => {
            loadData();
            loadTables();
            if (selectedOrder) refreshOrderDetail(selectedOrder._id);
          }}
        />
      )}
    </div>
  );
}
