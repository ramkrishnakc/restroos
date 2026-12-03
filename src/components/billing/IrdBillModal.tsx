import { resolveCurrencySymbol } from '@restro/shared';
import { CheckCircle2, FileText, Printer, Receipt } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import { apiClient } from '../../services/api';

export interface IrdOrderItem {
  menuItemId?: string;
  name: string;
  sku?: string;
  qty: number;
  unitPrice: number;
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
  customerName: string;
  buyerPan?: string;
  buyerAddress?: string;
  cashierName?: string;
  paymentMethod: string;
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

export interface IrdSellerInfo {
  name?: string;
  legalName?: string;
  panNumber?: string;
  vatNumber?: string;
  fiscalYear?: string;
  currency?: string;
  currencySymbol?: string;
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
  if (n < 20) return ONES[n];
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
  initialOrder,
  sellerFallback,
  branchFallback,
  onPrinted,
}: IrdBillModalProps) {
  const [order, setOrder] = useState<IrdOrderData | null>(initialOrder ?? null);
  const [seller, setSeller] = useState<IrdSellerInfo | null>(sellerFallback ?? null);
  const [branch, setBranch] = useState<IrdBranchInfo | null>(branchFallback ?? null);
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [paperFormat, setPaperFormat] = useState<'thermal-80mm' | 'a4-invoice'>('thermal-80mm');

  const [buyerName, setBuyerName] = useState('');
  const [buyerPan, setBuyerPan] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [invoiceType, setInvoiceType] = useState<'TAX INVOICE' | 'ABBREVIATED TAX INVOICE'>('TAX INVOICE');

  useEffect(() => {
    if (!isOpen) return;
    if (orderId) {
      setLoading(true);
      apiClient
        .get(`/operations/orders/${orderId}/bill`)
        .then((res) => {
          const o = res.data.order as IrdOrderData;
          setOrder(o);
          setSeller(res.data.seller ?? sellerFallback ?? null);
          setBranch(res.data.branch ?? branchFallback ?? null);
          setBuyerName(o.customerName || 'Walk-In Guest');
          setBuyerPan(o.buyerPan || '');
          setBuyerAddress(o.buyerAddress || '');
          setInvoiceType(o.invoiceType || 'TAX INVOICE');
        })
        .finally(() => setLoading(false));
    } else if (initialOrder) {
      setOrder(initialOrder);
      setSeller(sellerFallback ?? null);
      setBranch(branchFallback ?? null);
      setBuyerName(initialOrder.customerName || 'Walk-In Guest');
      setBuyerPan(initialOrder.buyerPan || '');
      setBuyerAddress(initialOrder.buyerAddress || '');
      setInvoiceType(initialOrder.invoiceType || 'TAX INVOICE');
    }
  }, [isOpen, orderId, initialOrder]);

  const handlePrint = async () => {
    if (!order) return;
    setPrinting(true);
    try {
      if (order._id && !order.offlineQueued) {
        const res = await apiClient.post(`/operations/orders/${order._id}/print`, {
          customerName: buyerName,
          buyerPan,
          buyerAddress,
          invoiceType,
        });
        const updated = res.data.order as IrdOrderData;
        setOrder(updated);
        if (res.data.seller) setSeller(res.data.seller);
        if (res.data.branch) setBranch(res.data.branch);
        onPrinted?.(updated);
      } else {
        setOrder((prev) => (prev ? { ...prev, printCount: (prev.printCount ?? 0) + 1 } : prev));
      }
      window.setTimeout(() => {
        window.print();
      }, 120);
    } finally {
      setPrinting(false);
    }
  };

  if (!isOpen) return null;

  const currency = seller?.currency || 'NPR';
  const rawSym = resolveCurrencySymbol(currency, seller?.currencySymbol);
  const sym = rawSym.length > 1 && !rawSym.endsWith(' ') ? `${rawSym} ` : rawSym;
  const grossAmount = order?.subtotal ?? 0;
  const discountAmount = order?.discountAmount ?? 0;
  const serviceChargeAmount = order?.serviceChargeAmount ?? 0;
  const vatRate = order?.vatRate ?? seller?.vatRate ?? 13;
  const taxAmount = order?.taxAmount ?? 0;
  const tipAmount = order?.tipAmount ?? 0;
  const nonTaxableAmount = order?.nonTaxableAmount ?? 0;
  const taxableAmount =
    order?.taxableAmount ??
    Math.max(0, Number((grossAmount - discountAmount + serviceChargeAmount - nonTaxableAmount).toFixed(2)));
  const grandTotal = order?.totalAmount ?? 0;
  const printCount = order?.printCount ?? 0;
  const isReprint = printCount > 1;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={order?.offlineQueued ? 'Offline Queued Receipt' : `IRD Billing · ${order?.irdInvoiceNumber || order?.orderNumber || 'Invoice'}`}
      subtitle="Inland Revenue Department (IRD) compliant Tax & VAT bill preview and thermal/A4 printing."
      maxWidthClass="max-w-3xl"
    >
      {loading || !order ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading IRD tax invoice...</div>
      ) : (
        <div className="space-y-4">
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

          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setPaperFormat('thermal-80mm')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                  paperFormat === 'thermal-80mm' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>80mm Thermal Roll</span>
              </button>
              <button
                type="button"
                onClick={() => setPaperFormat('a4-invoice')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                  paperFormat === 'a4-invoice' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>A4 Tax Invoice</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {order.irdSyncStatus && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>IRD CBMS {order.irdSyncStatus}</span>
                </span>
              )}
              <span className="text-[11px] font-mono text-slate-500">
                Print Count: {printCount}
              </span>
            </div>
          </div>

          <div
            className={`ird-print-root ${paperFormat} mx-auto bg-white text-slate-900 border border-slate-200 rounded-xl p-5 font-mono text-xs shadow-xs ${
              paperFormat === 'thermal-80mm' ? 'max-w-[360px]' : 'w-full'
            }`}
          >
            <div className="text-center border-b border-dashed border-slate-300 pb-3 space-y-0.5">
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
              {isReprint && (
                <div className="text-[11px] font-bold text-slate-800 uppercase">
                  COPY OF ORIGINAL (Reprint #{printCount - 1})
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1 py-2.5 border-b border-dashed border-slate-300 text-[11px]">
              <div>
                <span className="text-slate-500">Invoice No:</span>{' '}
                <span className="font-semibold">{order.irdInvoiceNumber || order.orderNumber}</span>
              </div>
              <div className="text-right">
                <span className="text-slate-500">Order #:</span> {order.orderNumber}
              </div>
              <div>
                <span className="text-slate-500">Date:</span>{' '}
                {order.createdAt ? new Date(order.createdAt).toLocaleString() : new Date().toLocaleString()}
              </div>
              <div className="text-right">
                <span className="text-slate-500">Mode:</span> {order.serviceType}
                {order.tableNumber ? ` (${order.tableNumber})` : ''}
              </div>
              <div>
                <span className="text-slate-500">Buyer:</span> {buyerName || order.customerName}
              </div>
              <div className="text-right">
                <span className="text-slate-500">Buyer PAN:</span> {buyerPan || 'N/A'}
              </div>
              {buyerAddress && (
                <div className="col-span-2">
                  <span className="text-slate-500">Address:</span> {buyerAddress}
                </div>
              )}
              <div>
                <span className="text-slate-500">Payment:</span> {order.paymentMethod}
              </div>
              <div className="text-right">
                <span className="text-slate-500">Cashier:</span> {order.cashierName || 'POS Desk'}
              </div>
            </div>

            <table className="w-full py-2 border-b border-dashed border-slate-300 text-[11px]">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-1 text-left w-6">#</th>
                  <th className="py-1 text-left">Particulars</th>
                  <th className="py-1 text-right">Qty</th>
                  <th className="py-1 text-right">Rate</th>
                  <th className="py-1 text-right">Amt</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((it, idx) => (
                  <tr key={idx} className="align-top border-b border-slate-100 last:border-none">
                    <td className="py-1">{idx + 1}</td>
                    <td className="py-1 pr-1">
                      <div className="font-medium">
                        {it.name} {it.isTaxExempt ? <span className="text-[10px] text-slate-500">(E)</span> : ''}
                      </div>
                      {it.modifiers && it.modifiers.length > 0 && (
                        <div className="text-[10px] text-slate-500">
                          + {it.modifiers.map((m) => m.optionName).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-1 text-right tabular-nums">{it.qty}</td>
                    <td className="py-1 text-right tabular-nums">{it.unitPrice.toFixed(2)}</td>
                    <td className="py-1 text-right tabular-nums font-medium">{(it.qty * it.unitPrice).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="py-2.5 space-y-1 border-b border-dashed border-slate-300 text-[11px]">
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
            </div>

            <div className="pt-2.5 space-y-1.5 text-[10px] text-slate-600">
              <div>
                <span className="font-semibold text-slate-800">In Words:</span> {amountToWords(grandTotal, currency)}
              </div>
              {order.irdVerificationCode && (
                <div className="flex justify-between">
                  <span>CBMS Verification:</span>
                  <span className="font-semibold text-slate-800">{order.irdVerificationCode}</span>
                </div>
              )}
              <div className="text-center pt-2 border-t border-dashed border-slate-300">
                E. &amp; O.E. · Thank you for dining with us! · (E) denotes Tax-Exempt item
              </div>
            </div>
          </div>

          <div className="no-print flex justify-end gap-2 pt-2">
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
              <span>{printing ? 'Preparing...' : printCount > 0 ? 'Reprint IRD Bill' : 'Print IRD Tax Bill'}</span>
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
