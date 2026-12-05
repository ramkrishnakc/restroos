import {
  resolveCurrencySymbol,
  type BillSplitDTO,
  type PaymentQrSessionDTO,
} from '@restro/shared';
import {
  Check,
  CheckCircle2,
  ChefHat,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Lock,
  Printer,
  QrCode,
  Receipt,
  Split,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../services/api';
import { printReactDocument } from '../../utils/print';
import { Modal } from '../ui/Modal';
import { BillSplitModal } from './BillSplitModal';
import { PaymentSettlementModal, type TenantSettlementInfo } from './PaymentSettlementModal';

export interface IrdOrderItem {
  menuItemId?: string;
  name: string;
  sku?: string;
  qty: number;
  unitPrice: number;
  kitchenStation?: string;
  notes?: string;
  taxRate?: number;
  isTaxExempt?: boolean;
  modifiers?: Array<{ groupName: string; optionName: string; priceDelta: number }>;
}

export interface IrdOrderData {
  _id?: string;
  orderNumber: string;
  irdInvoiceNumber?: string;
  fiscalYear?: string;
  invoiceType?: 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE';
  irdSyncStatus?: string;
  irdVerificationCode?: string;
  printCount?: number;
  lastPrintedAt?: string;
  createdAt?: string;
  channel?: string;
  serviceType: string;
  tableNumber?: string;
  joinedTableNumbers?: string[];
  customerName: string;
  buyerPan?: string;
  buyerAddress?: string;
  cashierName?: string;
  paymentMethod: string;
  paymentStatus?: 'Paid' | 'Pending' | 'Refunded' | 'Partial';
  paymentReference?: string;
  paidAmount?: number;
  cashTendered?: number;
  changeDue?: number;
  isSplitBill?: boolean;
  billSplits?: BillSplitDTO[];
  orderStatus?: string;
  items: IrdOrderItem[];
  subtotal: number;
  discountAmount: number;
  serviceChargeAmount?: number;
  taxableAmount?: number;
  nonTaxableAmount?: number;
  vatRate?: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
  offlineQueued?: boolean;
}

export interface IrdSellerInfo extends TenantSettlementInfo {
  panNumber?: string;
  vatNumber?: string;
  fiscalYear?: string;
  vatRate?: number;
  serviceChargeRate?: number;
  irdCbmsEnabled?: boolean;
}

export interface IrdBranchInfo {
  name?: string;
  code?: string;
  address?: string;
  phone?: string;
}

interface IrdBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId?: string | null;
  initialSplitId?: string;
  initialOrder?: IrdOrderData | null;
  sellerFallback?: IrdSellerInfo | null;
  branchFallback?: IrdBranchInfo | null;
  onPrinted?: (updatedOrder: IrdOrderData) => void;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function chunkToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n] ?? '';
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${chunkToWords(n % 100)}` : ''}`;
}

function amountToWords(amount: number, currency = 'USD'): string {
  const safe = Math.max(0, Number(amount) || 0);
  const whole = Math.floor(safe);
  const cents = Math.round((safe - whole) * 100);

  const convertInt = (num: number): string => {
    if (num === 0) return 'Zero';
    const parts: string[] = [];
    const millions = Math.floor(num / 1000000);
    const thousands = Math.floor((num % 1000000) / 1000);
    const rest = num % 1000;
    if (millions) parts.push(`${chunkToWords(millions)} Million`);
    if (thousands) parts.push(`${chunkToWords(thousands)} Thousand`);
    if (rest) parts.push(chunkToWords(rest));
    return parts.join(' ');
  };

  const unitLabel = currency === 'NPR' ? 'Rupees' : `${currency}`;
  const subLabel = currency === 'NPR' ? 'Paisa' : 'Cents';
  if (cents > 0) {
    return `${unitLabel} ${convertInt(whole)} and ${convertInt(cents)} ${subLabel} Only`;
  }
  return `${unitLabel} ${convertInt(whole)} Only`;
}

export function IrdBillModal({
  isOpen,
  onClose,
  orderId,
  initialSplitId,
  initialOrder,
  sellerFallback,
  branchFallback,
  onPrinted,
}: IrdBillModalProps) {
  const [order, setOrder] = useState<IrdOrderData | null>(initialOrder ?? null);
  const [seller, setSeller] = useState<IrdSellerInfo | null>(sellerFallback ?? null);
  const [branch, setBranch] = useState<IrdBranchInfo | null>(branchFallback ?? null);
  const [activeQrSessions, setActiveQrSessions] = useState<PaymentQrSessionDTO[]>([]);
  const [selectedSplitId, setSelectedSplitId] = useState<string>(initialSplitId || '');
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [paperFormat, setPaperFormat] = useState<'thermal-80mm' | 'a4-invoice'>('thermal-80mm');

  const [buyerName, setBuyerName] = useState('');
  const [buyerPan, setBuyerPan] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [invoiceType, setInvoiceType] = useState<'TAX INVOICE' | 'ABBREVIATED TAX INVOICE'>('TAX INVOICE');

  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [generatingQr, setGeneratingQr] = useState(false);
  const [copiedQrLink, setCopiedQrLink] = useState(false);

  const loadBill = async (targetOrderId: string) => {
    setLoading(true);
    try {
      const res = await apiClient.get(`/operations/orders/${targetOrderId}/bill`);
      const o = res.data.order as IrdOrderData;
      setOrder(o);
      setSeller(res.data.seller ?? sellerFallback ?? null);
      setBranch(res.data.branch ?? branchFallback ?? null);
      setActiveQrSessions(res.data.qrSessions ?? []);
      const splitList = o.billSplits ?? [];
      const resolvedSplit =
        initialSplitId && splitList.some((s) => s.splitId === initialSplitId)
          ? initialSplitId
          : '';
      setSelectedSplitId(resolvedSplit);
      const sp = splitList.find((s) => s.splitId === resolvedSplit);
      setBuyerName(sp?.customerName || o.customerName || 'Walk-In Guest');
      setBuyerPan(sp?.buyerPan || o.buyerPan || '');
      setBuyerAddress(o.buyerAddress || '');
      setInvoiceType(o.invoiceType || 'TAX INVOICE');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (orderId) {
      loadBill(orderId);
    } else if (initialOrder) {
      setOrder(initialOrder);
      setSeller(sellerFallback ?? null);
      setBranch(branchFallback ?? null);
      setSelectedSplitId(initialSplitId || '');
      setBuyerName(initialOrder.customerName || 'Walk-In Guest');
      setBuyerPan(initialOrder.buyerPan || '');
      setBuyerAddress(initialOrder.buyerAddress || '');
      setInvoiceType(initialOrder.invoiceType || 'TAX INVOICE');
    }
  }, [isOpen, orderId, initialOrder, initialSplitId]);

  const activeSplit: BillSplitDTO | null =
    selectedSplitId && order?.billSplits?.length
      ? order.billSplits.find((s) => s.splitId === selectedSplitId) ?? null
      : null;

  const handleSelectSplitTab = (splitId: string) => {
    setSelectedSplitId(splitId);
    if (!order) return;
    const sp = order.billSplits?.find((s) => s.splitId === splitId);
    if (sp) {
      setBuyerName(sp.customerName || sp.label);
      setBuyerPan(sp.buyerPan || order.buyerPan || '');
    } else {
      setBuyerName(order.customerName || 'Walk-In Guest');
      setBuyerPan(order.buyerPan || '');
    }
  };

  if (!isOpen) return null;

  const currency = seller?.currency || 'NPR';
  const rawSym = resolveCurrencySymbol(currency, seller?.currencySymbol);
  const sym = rawSym.length > 1 && !rawSym.endsWith(' ') ? `${rawSym} ` : rawSym;

  const tableDisplay =
    order?.joinedTableNumbers && order.joinedTableNumbers.length > 1
      ? order.joinedTableNumbers.join(' + ')
      : order?.tableNumber || '';

  const lineItems: IrdOrderItem[] = activeSplit
    ? activeSplit.items.length > 0
      ? activeSplit.items.map((it) => ({
          menuItemId: it.menuItemId,
          name: it.name,
          qty: it.qty,
          unitPrice: it.unitPrice,
          isTaxExempt: it.isTaxExempt,
        }))
      : [
          {
            name: `${order?.orderNumber || 'Order'} — ${activeSplit.label} Share (${activeSplit.splitMode.replace('_', ' ')})`,
            qty: 1,
            unitPrice: activeSplit.subtotal,
          },
        ]
    : order?.items ?? [];

  const grossAmount = activeSplit ? activeSplit.subtotal : (order?.subtotal ?? 0);
  const discountAmount = activeSplit ? 0 : (order?.discountAmount ?? 0);
  const serviceChargeAmount = activeSplit ? activeSplit.serviceChargeAmount : (order?.serviceChargeAmount ?? 0);
  const vatRate = order?.vatRate ?? seller?.vatRate ?? 13;
  const taxAmount = activeSplit ? activeSplit.taxAmount : (order?.taxAmount ?? 0);
  const tipAmount = activeSplit ? activeSplit.tipAmount : (order?.tipAmount ?? 0);
  const nonTaxableAmount = activeSplit ? activeSplit.nonTaxableAmount : (order?.nonTaxableAmount ?? 0);
  const taxableAmount = activeSplit
    ? activeSplit.taxableAmount
    : (order?.taxableAmount ??
        Math.max(0, Number((grossAmount - discountAmount + serviceChargeAmount - nonTaxableAmount).toFixed(2))));
  const grandTotal = activeSplit ? activeSplit.amountDue : (order?.totalAmount ?? 0);
  const paidAmount = activeSplit
    ? activeSplit.paidAmount ?? (activeSplit.paymentStatus === 'Paid' ? activeSplit.amountDue : 0)
    : (order?.paidAmount ?? (order?.paymentStatus === 'Paid' ? order?.totalAmount ?? 0 : 0));
  const balanceDue = Math.max(0, Number((grandTotal - paidAmount).toFixed(2)));
  const paymentStatus = activeSplit
    ? activeSplit.paymentStatus
    : order?.paymentStatus || (balanceDue <= 0.01 ? 'Paid' : 'Pending');
  const displayMethod = activeSplit ? activeSplit.paymentMethod : (order?.paymentMethod || 'Card');
  const displayRef = activeSplit ? activeSplit.paymentReference : order?.paymentReference;

  const printCount = activeSplit ? (activeSplit.printCount ?? 0) : (order?.printCount ?? 0);
  const isReprint = printCount > 1;
  const matchingQr = activeQrSessions.find((q) => (activeSplit ? q.splitId === activeSplit.splitId : !q.splitId));

  const handleGenerateBillQr = async () => {
    if (!order?._id || order.offlineQueued) return;
    setGeneratingQr(true);
    try {
      const res = await apiClient.post(`/operations/orders/${order._id}/qr-session`, {
        splitId: activeSplit?.splitId || undefined,
      });
      const created = res.data as PaymentQrSessionDTO;
      setActiveQrSessions((prev) => {
        const filtered = prev.filter((q) => (activeSplit ? q.splitId !== activeSplit.splitId : Boolean(q.splitId)));
        return [created, ...filtered];
      });
    } finally {
      setGeneratingQr(false);
    }
  };

  const handleCopyBillQrUrl = async (qr: PaymentQrSessionDTO) => {
    const pathOrUri = qr.scanUrl || (qr.token ? `/pay-qr/${qr.token}` : qr.payloadUri || '');
    if (!pathOrUri) return;
    const absoluteUrl = pathOrUri.startsWith('http')
      ? pathOrUri
      : `${window.location.origin}${pathOrUri.startsWith('/') ? pathOrUri : `/${pathOrUri}`}`;
    try {
      await navigator.clipboard.writeText(absoluteUrl);
      setCopiedQrLink(true);
      window.setTimeout(() => setCopiedQrLink(false), 2000);
    } catch {
      setCopiedQrLink(false);
    }
  };

  const buildPrintableInvoice = (printedOrder: IrdOrderData, nextPrintCount: number) => {
    const splitForPrint = activeSplit
      ? printedOrder.billSplits?.find((s) => s.splitId === activeSplit.splitId) ?? activeSplit
      : null;
    const printReprint = nextPrintCount > 1;
    const invTitle = `${printedOrder.irdInvoiceNumber || printedOrder.orderNumber}${splitForPrint ? ` - ${splitForPrint.label}` : ''}`;

    if (paperFormat === 'a4-invoice') {
      return (
        <div className="doc">
          <div className="a4-header">
            <div>
              <div className="title upper">{seller?.legalName || seller?.name || 'RestroOS Hospitality Group'}</div>
              {branch?.name && <div className="subtitle">{branch.name}</div>}
              {branch?.address && <div className="subtitle">{branch.address}</div>}
              {branch?.phone && <div className="subtitle">Tel: {branch.phone}</div>}
              <div className="subtitle mono bold" style={{ marginTop: 4 }}>
                PAN/VAT No: {seller?.panNumber || seller?.vatNumber || '604829135'} · FY:{' '}
                {printedOrder.fiscalYear || seller?.fiscalYear || '2083/84'}
              </div>
            </div>
            <div>
              <div className="inv-badge">{invoiceType}</div>
              {splitForPrint && (
                <div className="subtitle right bold">SPLIT CHECK: {splitForPrint.label}</div>
              )}
              {printReprint && (
                <div className="right">
                  <span className="reprint">COPY OF ORIGINAL (Reprint #{nextPrintCount - 1})</span>
                </div>
              )}
            </div>
          </div>

          <div className="meta-box">
            <div>
              <div className="meta-row">
                <span className="muted">Invoice No:</span>
                <span className="mono bold">
                  {printedOrder.irdInvoiceNumber || printedOrder.orderNumber}
                  {splitForPrint ? `/${splitForPrint.splitId.toUpperCase()}` : ''}
                </span>
              </div>
              <div className="meta-row">
                <span className="muted">Order Reference:</span>
                <span className="mono">{printedOrder.orderNumber}</span>
              </div>
              <div className="meta-row">
                <span className="muted">Issued At:</span>
                <span>
                  {printedOrder.createdAt
                    ? new Date(printedOrder.createdAt).toLocaleString()
                    : new Date().toLocaleString()}
                </span>
              </div>
              <div className="meta-row">
                <span className="muted">Service Mode:</span>
                <span>
                  {printedOrder.serviceType}
                  {tableDisplay ? ` · Table ${tableDisplay}` : ''}
                </span>
              </div>
            </div>
            <div>
              <div className="meta-row">
                <span className="muted">Buyer / Guest:</span>
                <span className="bold">{buyerName || printedOrder.customerName}</span>
              </div>
              <div className="meta-row">
                <span className="muted">Buyer PAN / VAT:</span>
                <span className="mono">{buyerPan || 'N/A'}</span>
              </div>
              {buyerAddress && (
                <div className="meta-row">
                  <span className="muted">Buyer Address:</span>
                  <span>{buyerAddress}</span>
                </div>
              )}
              <div className="meta-row">
                <span className="muted">Payment / Cashier:</span>
                <span>
                  {displayMethod} ({paymentStatus}) · {printedOrder.cashierName || 'POS Desk'}
                </span>
              </div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th className="left" style={{ width: 32 }}>#</th>
                <th className="left">Particulars</th>
                <th className="right" style={{ width: 64 }}>Qty</th>
                <th className="right" style={{ width: 92 }}>Rate</th>
                <th className="right" style={{ width: 104 }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {lineItems.map((it, idx) => (
                <tr key={idx}>
                  <td className="mono">{idx + 1}</td>
                  <td>
                    <div className="semi">
                      {it.name} {it.isTaxExempt ? '(E)' : ''}
                    </div>
                    {it.modifiers && it.modifiers.length > 0 && (
                      <div className="subtitle">+ {it.modifiers.map((m) => m.optionName).join(', ')}</div>
                    )}
                  </td>
                  <td className="right mono">{it.qty}</td>
                  <td className="right mono">{it.unitPrice.toFixed(2)}</td>
                  <td className="right mono bold">{(it.qty * it.unitPrice).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="summary-wrap">
            <div className="notes-col">
              <div>
                <span className="bold">Amount in Words:</span> {amountToWords(grandTotal, currency)}
              </div>
              {printedOrder.irdVerificationCode && (
                <div style={{ marginTop: 4 }} className="mono">
                  CBMS Verification: <span className="bold">{printedOrder.irdVerificationCode}</span>
                </div>
              )}
              {matchingQr && balanceDue > 0.01 && (
                <div className="qr-box">
                  {matchingQr.qrDataUrl && <img src={matchingQr.qrDataUrl} alt="Pay QR" />}
                  <div>
                    <div className="bold">Scan to Pay Fixed Balance: {sym}{balanceDue.toFixed(2)}</div>
                    <div className="mono">A/C: {matchingQr.accountNumber} ({matchingQr.bankName})</div>
                    <div className="subtitle">Merchant QR: {matchingQr.qrMerchantCode} · Fixed &amp; Locked</div>
                  </div>
                </div>
              )}
            </div>

            <div className="totals-col mono">
              <div className="row">
                <span>Gross Amount</span>
                <span>{sym}{grossAmount.toFixed(2)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="row">
                  <span>Discount</span>
                  <span>-{sym}{discountAmount.toFixed(2)}</span>
                </div>
              )}
              {serviceChargeAmount > 0 && (
                <div className="row">
                  <span>Service Charge</span>
                  <span>{sym}{serviceChargeAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="row">
                <span>Non-Taxable (E)</span>
                <span>{sym}{nonTaxableAmount.toFixed(2)}</span>
              </div>
              <div className="row">
                <span>Taxable Amount</span>
                <span>{sym}{taxableAmount.toFixed(2)}</span>
              </div>
              <div className="row">
                <span>VAT ({vatRate}%)</span>
                <span>{sym}{taxAmount.toFixed(2)}</span>
              </div>
              {tipAmount > 0 && (
                <div className="row">
                  <span>Tip / Gratuity</span>
                  <span>{sym}{tipAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="row grand">
                <span>NET PAYABLE</span>
                <span>{sym}{grandTotal.toFixed(2)}</span>
              </div>
              <div className="divider" />
              <div className="row">
                <span>Paid ({displayMethod})</span>
                <span>{sym}{paidAmount.toFixed(2)}</span>
              </div>
              <div className="row bold">
                <span>Balance Due</span>
                <span>{sym}{balanceDue.toFixed(2)}</span>
              </div>
              {!activeSplit && (printedOrder.cashTendered ?? 0) > 0 && (
                <>
                  <div className="row">
                    <span>Cash Tendered</span>
                    <span>{sym}{(printedOrder.cashTendered ?? 0).toFixed(2)}</span>
                  </div>
                  <div className="row">
                    <span>Change Returned</span>
                    <span>{sym}{(printedOrder.changeDue ?? 0).toFixed(2)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {!splitForPrint && printedOrder.isSplitBill && printedOrder.billSplits && printedOrder.billSplits.length > 0 && (
            <table className="split-table">
              <thead>
                <tr>
                  <th className="left">Split Guest</th>
                  <th className="left">Method</th>
                  <th className="left">Status</th>
                  <th className="right">Amount Due</th>
                  <th className="right">Paid</th>
                </tr>
              </thead>
              <tbody>
                {printedOrder.billSplits.map((sp) => (
                  <tr key={sp.splitId}>
                    <td className="semi">{sp.label}</td>
                    <td>{sp.paymentMethod}</td>
                    <td>{sp.paymentStatus}</td>
                    <td className="right mono">{sym}{sp.amountDue.toFixed(2)}</td>
                    <td className="right mono">{sym}{(sp.paidAmount ?? (sp.paymentStatus === 'Paid' ? sp.amountDue : 0)).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="footer">
            <span>E. &amp; O.E. · (E) denotes Tax-Exempt item</span>
            <span>Thank you for dining with us! · {invTitle}</span>
          </div>
        </div>
      );
    }

    // 80mm thermal layout
    return (
      <div className="doc">
        <div className="center">
          <div className="title upper">{seller?.legalName || seller?.name || 'RestroOS Hospitality Group'}</div>
          {branch?.name && <div className="subtitle">{branch.name}</div>}
          {branch?.address && <div className="subtitle">{branch.address}</div>}
          {branch?.phone && <div className="subtitle">Tel: {branch.phone}</div>}
          <div className="subtitle bold" style={{ marginTop: 3 }}>
            PAN/VAT: {seller?.panNumber || seller?.vatNumber || '604829135'} · FY:{' '}
            {printedOrder.fiscalYear || seller?.fiscalYear || '2083/84'}
          </div>
          <div className="inv-badge">{invoiceType}</div>
          {splitForPrint && <div className="subtitle bold">SPLIT BILL: {splitForPrint.label}</div>}
          {printReprint && <div className="reprint">COPY OF ORIGINAL (#{nextPrintCount - 1})</div>}
        </div>

        <div className="divider" />

        <div className="meta-grid">
          <div>
            <span className="muted">Inv:</span>{' '}
            <span className="bold">
              {printedOrder.irdInvoiceNumber || printedOrder.orderNumber}
              {splitForPrint ? `/${splitForPrint.splitId}` : ''}
            </span>
          </div>
          <div className="right">
            <span className="muted">Ord:</span> {printedOrder.orderNumber}
          </div>
          <div className="span-2">
            <span className="muted">Date:</span>{' '}
            {printedOrder.createdAt
              ? new Date(printedOrder.createdAt).toLocaleString()
              : new Date().toLocaleString()}
          </div>
          <div>
            <span className="muted">Mode:</span> {printedOrder.serviceType}
          </div>
          <div className="right">
            {tableDisplay ? `Tbl: ${tableDisplay}` : ''}
          </div>
          <div>
            <span className="muted">Guest:</span> {buyerName || printedOrder.customerName}
          </div>
          <div className="right">
            <span className="muted">PAN:</span> {buyerPan || 'N/A'}
          </div>
          <div>
            <span className="muted">Pay:</span> {displayMethod}
          </div>
          <div className="right">
            <span className="muted">Staff:</span> {printedOrder.cashierName || 'POS'}
          </div>
        </div>

        <div className="divider" />

        <table>
          <thead>
            <tr>
              <th className="left">#</th>
              <th className="left">Item</th>
              <th className="right">Qty</th>
              <th className="right">Rate</th>
              <th className="right">Amt</th>
            </tr>
          </thead>
          <tbody>
            {lineItems.map((it, idx) => (
              <tr key={idx}>
                <td>{idx + 1}</td>
                <td>
                  <div className="semi">
                    {it.name} {it.isTaxExempt ? '(E)' : ''}
                  </div>
                  {it.modifiers && it.modifiers.length > 0 && (
                    <div className="subtitle">+ {it.modifiers.map((m) => m.optionName).join(', ')}</div>
                  )}
                </td>
                <td className="right">{it.qty}</td>
                <td className="right">{it.unitPrice.toFixed(2)}</td>
                <td className="right semi">{(it.qty * it.unitPrice).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="divider" />

        <div className="row">
          <span>Gross Amount</span>
          <span>{sym}{grossAmount.toFixed(2)}</span>
        </div>
        {discountAmount > 0 && (
          <div className="row">
            <span>Discount</span>
            <span>-{sym}{discountAmount.toFixed(2)}</span>
          </div>
        )}
        {serviceChargeAmount > 0 && (
          <div className="row">
            <span>Service Charge</span>
            <span>{sym}{serviceChargeAmount.toFixed(2)}</span>
          </div>
        )}
        <div className="row">
          <span>Non-Taxable (E)</span>
          <span>{sym}{nonTaxableAmount.toFixed(2)}</span>
        </div>
        <div className="row">
          <span>Taxable Amount</span>
          <span>{sym}{taxableAmount.toFixed(2)}</span>
        </div>
        <div className="row">
          <span>VAT ({vatRate}%)</span>
          <span>{sym}{taxAmount.toFixed(2)}</span>
        </div>
        {tipAmount > 0 && (
          <div className="row">
            <span>Tip</span>
            <span>{sym}{tipAmount.toFixed(2)}</span>
          </div>
        )}
        <div className="row grand">
          <span>NET PAYABLE</span>
          <span>{sym}{grandTotal.toFixed(2)}</span>
        </div>

        <div className="divider" />
        <div className="row">
          <span>Status ({displayMethod})</span>
          <span className="bold upper">{paymentStatus}</span>
        </div>
        <div className="row">
          <span>Paid Amount</span>
          <span>{sym}{paidAmount.toFixed(2)}</span>
        </div>
        <div className="row bold">
          <span>Balance Due</span>
          <span>{sym}{balanceDue.toFixed(2)}</span>
        </div>
        {!activeSplit && (printedOrder.cashTendered ?? 0) > 0 && (
          <>
            <div className="row">
              <span>Cash Tendered</span>
              <span>{sym}{(printedOrder.cashTendered ?? 0).toFixed(2)}</span>
            </div>
            <div className="row">
              <span>Change Returned</span>
              <span>{sym}{(printedOrder.changeDue ?? 0).toFixed(2)}</span>
            </div>
          </>
        )}
        {displayRef && (
          <div className="row">
            <span>Ref</span>
            <span>{displayRef}</span>
          </div>
        )}

        {!splitForPrint && printedOrder.isSplitBill && printedOrder.billSplits && printedOrder.billSplits.length > 0 && (
          <>
            <div className="divider" />
            <div className="subtitle bold upper">Split Bill Summary</div>
            <table className="split-table">
              <thead>
                <tr>
                  <th>Split</th>
                  <th>Method</th>
                  <th>Sts</th>
                  <th className="right">Due</th>
                </tr>
              </thead>
              <tbody>
                {printedOrder.billSplits.map((sp) => (
                  <tr key={sp.splitId}>
                    <td>{sp.label}</td>
                    <td>{sp.paymentMethod}</td>
                    <td>{sp.paymentStatus}</td>
                    <td className="right">{sym}{sp.amountDue.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {matchingQr && balanceDue > 0.01 && (
          <div className="qr-box">
            <div className="bold">SCAN TO PAY ({sym}{balanceDue.toFixed(2)})</div>
            {matchingQr.qrDataUrl && <img src={matchingQr.qrDataUrl} alt="Scan to pay QR" />}
            <div className="subtitle">A/C: {matchingQr.accountNumber} ({matchingQr.bankName})</div>
            <div className="subtitle">QR Code: {matchingQr.qrMerchantCode} · Amount Locked</div>
          </div>
        )}

        <div className="divider" />
        <div className="subtitle">
          <span className="bold">Words:</span> {amountToWords(grandTotal, currency)}
        </div>
        {printedOrder.irdVerificationCode && (
          <div className="subtitle">CBMS: {printedOrder.irdVerificationCode}</div>
        )}
        <div className="footer">
          E. &amp; O.E. · Thank you for dining with us!
          <br />
          (E) denotes Tax-Exempt item
        </div>
      </div>
    );
  };

  const handlePrint = async () => {
    if (!order) return;
    setPrinting(true);
    try {
      let printedOrder = order;
      let nextCount = printCount + 1;
      if (order._id && !order.offlineQueued) {
        const res = await apiClient.post(`/operations/orders/${order._id}/print`, {
          customerName: buyerName,
          buyerPan,
          buyerAddress,
          invoiceType,
          splitId: activeSplit?.splitId || undefined,
        });
        printedOrder = res.data.order as IrdOrderData;
        setOrder(printedOrder);
        if (res.data.seller) setSeller(res.data.seller);
        if (res.data.branch) setBranch(res.data.branch);
        if (Array.isArray(res.data.qrSessions)) setActiveQrSessions(res.data.qrSessions);
        nextCount = activeSplit
          ? (printedOrder.billSplits?.find((s) => s.splitId === activeSplit.splitId)?.printCount ?? nextCount)
          : (printedOrder.printCount ?? nextCount);
        onPrinted?.(printedOrder);
      } else {
        setOrder((prev) => (prev ? { ...prev, printCount: (prev.printCount ?? 0) + 1 } : prev));
      }

      printReactDocument({
        title: `${printedOrder.irdInvoiceNumber || printedOrder.orderNumber}`,
        format: paperFormat,
        element: buildPrintableInvoice(printedOrder, nextCount),
      });
    } finally {
      setPrinting(false);
    }
  };

  const handlePrintKot = () => {
    if (!order) return;
    printReactDocument({
      title: `KOT ${order.orderNumber}`,
      format: 'kot-ticket',
      element: (
        <div className="doc">
          <div className="center">
            <div className="bold upper" style={{ fontSize: 15 }}>KITCHEN ORDER TICKET</div>
            <div className="bold" style={{ fontSize: 14, marginTop: 2 }}>{order.orderNumber}</div>
            <div>
              {order.serviceType}
              {tableDisplay ? ` · TABLE ${tableDisplay}` : ''}
            </div>
            <div style={{ fontSize: 10, marginTop: 2 }}>
              {order.createdAt ? new Date(order.createdAt).toLocaleTimeString() : new Date().toLocaleTimeString()} · Guest: {order.customerName}
            </div>
          </div>
          <div className="divider" />
          {order.items.map((it, idx) => (
            <div key={idx} className="item">
              <div>
                <span className="qty">{it.qty}×</span>
                <span className="bold">{it.name}</span>
              </div>
              {it.modifiers && it.modifiers.length > 0 && (
                <div className="note">+ {it.modifiers.map((m) => m.optionName).join(', ')}</div>
              )}
              {it.notes && <div className="note">NOTE: {it.notes}</div>}
            </div>
          ))}
          <div className="divider" />
          <div className="center" style={{ fontSize: 10 }}>
            Printed by {order.cashierName || 'POS'}
          </div>
        </div>
      ),
    });
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={order?.offlineQueued ? 'Offline Queued Receipt' : `Tax Bill · ${order?.irdInvoiceNumber || order?.orderNumber || 'Invoice'}`}
        subtitle="Standardized IRD Tax Invoice, Split-Check Preview, Thermal 80mm / A4 Printing & Direct Settlement."
        maxWidthClass="max-w-3xl"
      >
        {loading || !order ? (
          <div className="py-12 text-center text-xs text-slate-500">Loading invoice details...</div>
        ) : (
          <div className="space-y-4">
            {/* Split Tabs if order has multiple bill splits */}
            {order.isSplitBill && order.billSplits && order.billSplits.length > 0 && (
              <div className="no-print flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleSelectSplitTab('')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    !selectedSplitId
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Master Bill ({sym}{order.totalAmount.toFixed(2)})
                </button>
                {order.billSplits.map((sp) => (
                  <button
                    key={sp.splitId}
                    type="button"
                    onClick={() => handleSelectSplitTab(sp.splitId)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                      selectedSplitId === sp.splitId
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span>{sp.label}</span>
                    <span className="font-mono text-[11px]">{sym}{sp.amountDue.toFixed(2)}</span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        sp.paymentStatus === 'Paid' ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Buyer Metadata Editor */}
            <div className="no-print grid grid-cols-1 md:grid-cols-4 gap-3 p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Buyer Name</label>
                <input
                  type="text"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Buyer PAN / VAT No.</label>
                <input
                  type="text"
                  value={buyerPan}
                  onChange={(e) => setBuyerPan(e.target.value)}
                  placeholder="e.g. 609812345"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Buyer Address</label>
                <input
                  type="text"
                  value={buyerAddress}
                  onChange={(e) => setBuyerAddress(e.target.value)}
                  placeholder="City / Street"
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Invoice Type</label>
                <select
                  value={invoiceType}
                  onChange={(e) => setInvoiceType(e.target.value as 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE')}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="TAX INVOICE">TAX INVOICE</option>
                  <option value="ABBREVIATED TAX INVOICE">ABBREVIATED TAX INVOICE</option>
                </select>
              </div>
            </div>

            {/* Paper Format & Sync Bar */}
            <div className="no-print flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPaperFormat('thermal-80mm')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                    paperFormat === 'thermal-80mm'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>80mm Thermal Roll</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaperFormat('a4-invoice')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                    paperFormat === 'a4-invoice'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>A4 Tax Invoice</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex px-2.5 py-1 text-[11px] font-semibold rounded-lg border ${
                    paymentStatus === 'Paid'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                  }`}
                >
                  {paymentStatus}
                </span>
                {order.irdSyncStatus && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>IRD {order.irdSyncStatus}</span>
                  </span>
                )}
                <span className="text-[11px] font-mono text-slate-500">Prints: {printCount}</span>
              </div>
            </div>

            {/* Standardized Invoice Preview Sheet */}
            <div
              className={`ird-print-root ${paperFormat} mx-auto bg-white text-slate-900 border border-slate-200 rounded-xl p-6 font-mono text-xs shadow-xs ${
                paperFormat === 'thermal-80mm' ? 'max-w-[380px]' : 'w-full font-sans'
              }`}
            >
              <div className="text-center border-b border-dashed border-slate-300 pb-3.5 space-y-0.5">
                <div className="text-sm font-bold tracking-tight uppercase">
                  {seller?.legalName || seller?.name || 'RestroOS Hospitality Group'}
                </div>
                {branch?.name && <div className="text-[11px] text-slate-600">{branch.name}</div>}
                {branch?.address && <div className="text-[11px] text-slate-600">{branch.address}</div>}
                {branch?.phone && <div className="text-[11px] text-slate-600">Tel: {branch.phone}</div>}
                <div className="pt-1 flex flex-wrap items-center justify-center gap-x-3 text-[11px] font-semibold">
                  <span>PAN/VAT No: {seller?.panNumber || seller?.vatNumber || '604829135'}</span>
                  <span>FY: {order.fiscalYear || seller?.fiscalYear || '2083/84'}</span>
                </div>
                <div className="pt-1.5 text-xs font-bold tracking-wider underline">{invoiceType}</div>
                {activeSplit && (
                  <div className="text-[11px] font-bold text-slate-800 uppercase">
                    SPLIT CHECK: {activeSplit.label} ({activeSplit.splitMode.replace('_', ' ')})
                  </div>
                )}
                {isReprint && (
                  <div className="text-[11px] font-bold text-slate-800 uppercase">
                    COPY OF ORIGINAL (Reprint #{printCount - 1})
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-1 py-3 border-b border-dashed border-slate-300 text-[11px]">
                <div>
                  <span className="text-slate-500">Invoice No:</span>{' '}
                  <span className="font-semibold font-mono">
                    {order.irdInvoiceNumber || order.orderNumber}
                    {activeSplit ? `/${activeSplit.splitId.toUpperCase()}` : ''}
                  </span>
                </div>
                <div className="text-right font-mono">
                  <span className="text-slate-500">Order #:</span> {order.orderNumber}
                </div>
                <div>
                  <span className="text-slate-500">Date:</span>{' '}
                  {order.createdAt ? new Date(order.createdAt).toLocaleString() : new Date().toLocaleString()}
                </div>
                <div className="text-right">
                  <span className="text-slate-500">Mode:</span> {order.serviceType}
                  {tableDisplay ? ` (${tableDisplay})` : ''}
                </div>
                <div>
                  <span className="text-slate-500">Buyer:</span> {buyerName || order.customerName}
                </div>
                <div className="text-right font-mono">
                  <span className="text-slate-500">Buyer PAN:</span> {buyerPan || 'N/A'}
                </div>
                {buyerAddress && (
                  <div className="col-span-2">
                    <span className="text-slate-500">Address:</span> {buyerAddress}
                  </div>
                )}
                <div>
                  <span className="text-slate-500">Payment:</span> {displayMethod} ({paymentStatus})
                </div>
                <div className="text-right">
                  <span className="text-slate-500">Cashier:</span> {order.cashierName || 'POS Desk'}
                </div>
              </div>

              <table className="w-full py-2 border-b border-dashed border-slate-300 text-[11px]">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-1.5 text-left w-6">#</th>
                    <th className="py-1.5 text-left">Particulars</th>
                    <th className="py-1.5 text-right">Qty</th>
                    <th className="py-1.5 text-right">Rate</th>
                    <th className="py-1.5 text-right">Amt</th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((it, idx) => (
                    <tr key={idx} className="align-top border-b border-slate-100 last:border-none">
                      <td className="py-1.5 font-mono">{idx + 1}</td>
                      <td className="py-1.5 pr-1">
                        <div className="font-medium">
                          {it.name} {it.isTaxExempt ? <span className="text-[10px] text-slate-500">(E)</span> : ''}
                        </div>
                        {it.modifiers && it.modifiers.length > 0 && (
                          <div className="text-[10px] text-slate-500">
                            + {it.modifiers.map((m) => m.optionName).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{it.qty}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{it.unitPrice.toFixed(2)}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums font-semibold">
                        {(it.qty * it.unitPrice).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="py-3 space-y-1 border-b border-dashed border-slate-300 text-[11px] font-mono">
                <div className="flex justify-between">
                  <span>Gross Amount</span>
                  <span className="tabular-nums">{sym}{grossAmount.toFixed(2)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span className="tabular-nums">-{sym}{discountAmount.toFixed(2)}</span>
                  </div>
                )}
                {serviceChargeAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Service Charge</span>
                    <span className="tabular-nums">{sym}{serviceChargeAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Non-Taxable / Exempt</span>
                  <span className="tabular-nums">{sym}{nonTaxableAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Taxable Amount</span>
                  <span className="tabular-nums">{sym}{taxableAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>VAT ({vatRate}%)</span>
                  <span className="tabular-nums">{sym}{taxAmount.toFixed(2)}</span>
                </div>
                {tipAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Gratuity / Tip</span>
                    <span className="tabular-nums">{sym}{tipAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold pt-1.5 border-t border-slate-300">
                  <span>NET PAYABLE</span>
                  <span className="tabular-nums">{sym}{grandTotal.toFixed(2)}</span>
                </div>

                {/* Settlement Breakdown */}
                <div className="pt-2 mt-1.5 border-t border-dashed border-slate-300 space-y-0.5 text-[11px]">
                  <div className="flex justify-between">
                    <span>Paid Amount ({displayMethod})</span>
                    <span className="tabular-nums font-semibold">{sym}{paidAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>Balance Due</span>
                    <span className="tabular-nums">{sym}{balanceDue.toFixed(2)}</span>
                  </div>
                  {!activeSplit && (order.cashTendered ?? 0) > 0 && (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>Cash Tendered</span>
                        <span className="tabular-nums">{sym}{(order.cashTendered ?? 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Change Due</span>
                        <span className="tabular-nums">{sym}{(order.changeDue ?? 0).toFixed(2)}</span>
                      </div>
                    </>
                  )}
                  {displayRef && (
                    <div className="flex justify-between text-slate-600">
                      <span>Payment Reference</span>
                      <span>{displayRef}</span>
                    </div>
                  )}
                </div>
              </div>

              {!activeSplit && order.isSplitBill && order.billSplits && order.billSplits.length > 0 && (
                <div className="py-2.5 border-b border-dashed border-slate-300 space-y-1.5 text-[11px]">
                  <div className="font-semibold uppercase tracking-wide text-slate-700">
                    Split Bill Summary ({order.billSplits.length} Checks)
                  </div>
                  <div className="space-y-1">
                    {order.billSplits.map((sp) => (
                      <div key={sp.splitId} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate">
                          <strong>{sp.label}</strong> · {sp.paymentMethod} ({sp.paymentStatus})
                        </span>
                        <span className="font-mono tabular-nums font-semibold shrink-0">
                          {sym}{sp.amountDue.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {matchingQr && balanceDue > 0.01 ? (
                <div className="mt-3 p-3 border border-dashed border-slate-300 rounded-lg bg-slate-50/70 text-center space-y-2">
                  <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-900">
                    <Lock className="w-3 h-3 text-emerald-600" />
                    <span>SCAN TO PAY FIXED BALANCE: {sym}{balanceDue.toFixed(2)}</span>
                  </div>
                  {matchingQr.qrDataUrl && (
                    <img
                      src={matchingQr.qrDataUrl}
                      alt="Scan to pay QR"
                      className="w-32 h-32 mx-auto bg-white p-1.5 rounded border border-slate-200"
                    />
                  )}
                  <div className="text-[10px] font-mono text-slate-600">
                    A/C: <strong>{matchingQr.accountNumber}</strong> · {matchingQr.bankName} · {matchingQr.qrMerchantCode}
                  </div>
                  <div className="no-print flex items-center justify-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleCopyBillQrUrl(matchingQr)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-sans font-medium border border-slate-300 rounded bg-white hover:bg-slate-100 text-slate-700"
                    >
                      {copiedQrLink ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedQrLink ? 'Copied' : 'Copy QR Link'}</span>
                    </button>
                    {matchingQr.token && (
                      <Link
                        to={`/pay-qr/${matchingQr.token}`}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-sans font-medium border border-slate-300 rounded bg-white hover:bg-slate-100 text-slate-800"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open Scan Screen</span>
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                balanceDue > 0.01 &&
                !order.offlineQueued &&
                order._id &&
                order.orderStatus !== 'Cancelled' &&
                order.orderStatus !== 'Refunded' && (
                  <div className="no-print mt-3 text-center">
                    <button
                      type="button"
                      disabled={generatingQr}
                      onClick={handleGenerateBillQr}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-sans font-medium border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 disabled:opacity-50"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>{generatingQr ? 'Generating Payment QR...' : 'Embed Scan-to-Pay QR on Bill'}</span>
                    </button>
                  </div>
                )
              )}

              <div className="pt-2.5 space-y-1.5 text-[10px] text-slate-600">
                <div>
                  <span className="font-semibold text-slate-800">In Words:</span> {amountToWords(grandTotal, currency)}
                </div>
                {order.irdVerificationCode && (
                  <div className="flex justify-between font-mono">
                    <span>CBMS Verification:</span>
                    <span className="font-semibold text-slate-800">{order.irdVerificationCode}</span>
                  </div>
                )}
                <div className="text-center pt-2 border-t border-dashed border-slate-300">
                  E. &amp; O.E. · Thank you for dining with us! · (E) denotes Tax-Exempt item
                </div>
              </div>
            </div>

            {/* Footer Action Bar */}
            <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                {order._id &&
                  !order.offlineQueued &&
                  order.orderStatus !== 'Cancelled' &&
                  order.orderStatus !== 'Refunded' &&
                  (order.paidAmount ?? 0) === 0 && (
                    <button
                      type="button"
                      onClick={() => setSplitModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Split className="w-3.5 h-3.5" />
                      <span>{order.isSplitBill ? 'Edit Splits' : 'Split Bill'}</span>
                    </button>
                  )}

                {order._id &&
                  !order.offlineQueued &&
                  balanceDue > 0.01 &&
                  order.orderStatus !== 'Cancelled' &&
                  order.orderStatus !== 'Refunded' && (
                    <button
                      type="button"
                      onClick={() => setSettleModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>
                        {activeSplit ? `Pay ${activeSplit.label} / QR` : 'Pay / Show QR'}
                      </span>
                    </button>
                  )}

                <button
                  type="button"
                  onClick={handlePrintKot}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChefHat className="w-3.5 h-3.5" />
                  <span>Print KOT</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={printing}
                  onClick={handlePrint}
                  className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-60"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    {printing
                      ? 'Preparing...'
                      : printCount > 0
                        ? 'Reprint Bill'
                        : 'Print Tax Bill'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {order?._id && (
        <BillSplitModal
          isOpen={splitModalOpen}
          onClose={() => setSplitModalOpen(false)}
          order={{
            _id: order._id,
            orderNumber: order.orderNumber,
            subtotal: order.subtotal,
            discountAmount: order.discountAmount,
            serviceChargeAmount: order.serviceChargeAmount,
            taxAmount: order.taxAmount,
            tipAmount: order.tipAmount,
            totalAmount: order.totalAmount,
            paidAmount: order.paidAmount,
            isSplitBill: order.isSplitBill,
            billSplits: order.billSplits,
            items: order.items,
          }}
          onSplitSaved={() => {
            if (order._id) loadBill(order._id);
            onPrinted?.(order);
          }}
        />
      )}

      {order?._id && settleModalOpen && (
        <PaymentSettlementModal
          isOpen={settleModalOpen}
          onClose={() => setSettleModalOpen(false)}
          orderId={order._id}
          orderNumber={order.orderNumber}
          splitId={activeSplit?.splitId}
          splitLabel={activeSplit?.label}
          balanceDue={balanceDue}
          initialMethod={displayMethod}
          initialQrSession={matchingQr}
          tenant={seller}
          isDineIn={order.serviceType === 'Dine-In'}
          onSettled={() => {
            if (order._id) loadBill(order._id);
            onPrinted?.(order);
          }}
        />
      )}
    </>
  );
}
