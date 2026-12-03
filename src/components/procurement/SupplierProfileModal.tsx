import { Building2, Mail, MapPin, Phone, Plus, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiClient } from '../../services/api';
import { useCurrency } from '../../utils/currency';
import { Modal } from '../ui/Modal';
import { StatusIndicator } from './StatusIndicator';
import type {
  GoodsReceiptRow,
  PurchaseOrderRow,
  PurchaseReturnRow,
  SupplierCatalogRow,
  SupplierInvoiceRow,
  SupplierRow,
} from './types';

interface SupplierProfileResponse {
  supplier: SupplierRow;
  metrics: {
    catalogCount: number;
    poCount: number;
    grnCount: number;
    invoiceCount: number;
    returnCount: number;
    totalPoSpend: number;
    openApBalance: number;
    creditedReturns: number;
  };
  catalogItems: SupplierCatalogRow[];
  purchaseOrders: PurchaseOrderRow[];
  receipts: GoodsReceiptRow[];
  invoices: SupplierInvoiceRow[];
  returns: PurchaseReturnRow[];
}

interface Props {
  supplierId: string | null;
  canWrite: boolean;
  onClose: () => void;
  onEditSupplier: (supplier: SupplierRow) => void;
  onNewPoForSupplier: (supplier: SupplierRow) => void;
}

export function SupplierProfileModal({ supplierId, canWrite, onClose, onEditSupplier, onNewPoForSupplier }: Props) {
  const { format: formatMoney } = useCurrency();
  const [data, setData] = useState<SupplierProfileResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [section, setSection] = useState<'catalog' | 'pos' | 'grns' | 'invoices' | 'returns'>('catalog');

  useEffect(() => {
    if (!supplierId) {
      setData(null);
      return;
    }
    setLoading(true);
    setSection('catalog');
    apiClient
      .get(`/supply/procurement/suppliers/${supplierId}/profile`)
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [supplierId]);

  return (
    <Modal
      isOpen={Boolean(supplierId)}
      onClose={onClose}
      title={data?.supplier ? `${data.supplier.name} · Supplier Profile` : 'Supplier Profile'}
      subtitle={data?.supplier ? `${data.supplier.supplierCode} · ${data.supplier.category} · ${data.supplier.paymentTerms}` : undefined}
      maxWidthClass="max-w-5xl"
    >
      {loading || !data ? (
        <div className="space-y-3 py-6">
          <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
          <div className="h-48 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex flex-wrap items-center gap-3">
                <StatusIndicator status={data.supplier.status} />
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200">
                  <Star className="w-3.5 h-3.5 text-amber-500" />
                  {Number(data.supplier.rating || 4.8).toFixed(1)} rating
                </span>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="font-mono tabular-nums">{data.supplier.onTimeDeliveryRate ?? 96}% on-time</span>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <span className="font-mono tabular-nums">{data.supplier.leadTimeDays ?? 2}d lead time</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                {data.supplier.contactPerson && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    {data.supplier.contactPerson}
                  </span>
                )}
                {data.supplier.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {data.supplier.email}
                  </span>
                )}
                {data.supplier.phone && (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {data.supplier.phone}
                  </span>
                )}
              </div>
              {(data.supplier.address || data.supplier.city || data.supplier.taxId) && (
                <div className="flex flex-wrap items-center gap-4 text-slate-500 dark:text-slate-400">
                  {(data.supplier.address || data.supplier.city) && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      {[data.supplier.address, data.supplier.city, data.supplier.country].filter(Boolean).join(', ')}
                    </span>
                  )}
                  {data.supplier.taxId && <span className="font-mono">Tax ID: {data.supplier.taxId}</span>}
                </div>
              )}
              {data.supplier.notes && <p className="text-slate-500 dark:text-slate-400 pt-1">{data.supplier.notes}</p>}
            </div>

            {canWrite && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditSupplier(data.supplier);
                  }}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Edit Vendor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNewPoForSupplier(data.supplier);
                  }}
                  className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Issue PO</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total PO Spend</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(data.metrics.totalPoSpend)}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Open AP Balance</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(data.metrics.openApBalance)}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Credit Limit</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(data.supplier.creditLimit || 0)}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">RTV Credits</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(data.metrics.creditedReturns)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
            {[
              { key: 'catalog', label: `Catalog (${data.catalogItems.length})` },
              { key: 'pos', label: `Purchase Orders (${data.purchaseOrders.length})` },
              { key: 'grns', label: `Goods Receipts (${data.receipts.length})` },
              { key: 'invoices', label: `Invoices (${data.invoices.length})` },
              { key: 'returns', label: `Returns (${data.returns.length})` },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSection(t.key as typeof section)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  section === t.key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
            {section === 'catalog' && (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500">
                    <th className="py-2.5 px-3 font-medium">Vendor SKU</th>
                    <th className="py-2.5 px-3 font-medium">Item</th>
                    <th className="py-2.5 px-3 font-medium">Category</th>
                    <th className="py-2.5 px-3 font-medium text-right">MOQ</th>
                    <th className="py-2.5 px-3 font-medium text-right">Unit Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.catalogItems.length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-slate-500">No catalog SKUs mapped to this supplier yet.</td></tr>
                  ) : (
                    data.catalogItems.map((c) => (
                      <tr key={c._id}>
                        <td className="py-2.5 px-3 font-mono">{c.vendorSku}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{c.itemName}</td>
                        <td className="py-2.5 px-3 text-slate-500">{c.category}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.moq} {c.unit}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">{formatMoney(c.unitPrice)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {section === 'pos' && (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500">
                    <th className="py-2.5 px-3 font-medium">PO Number</th>
                    <th className="py-2.5 px-3 font-medium">Items</th>
                    <th className="py-2.5 px-3 font-medium">Expected</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.purchaseOrders.length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-slate-500">No purchase orders recorded.</td></tr>
                  ) : (
                    data.purchaseOrders.map((po) => (
                      <tr key={po._id}>
                        <td className="py-2.5 px-3 font-mono font-semibold">{po.poNumber}</td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{po.lines.map((l) => `${l.qty} × ${l.itemName}`).join(', ')}</td>
                        <td className="py-2.5 px-3 font-mono">{po.expectedDate}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatMoney(po.totalAmount)}</td>
                        <td className="py-2.5 px-3"><StatusIndicator status={po.status} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {section === 'grns' && (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500">
                    <th className="py-2.5 px-3 font-medium">GRN #</th>
                    <th className="py-2.5 px-3 font-medium">PO #</th>
                    <th className="py-2.5 px-3 font-medium">Received Date</th>
                    <th className="py-2.5 px-3 font-medium text-right">Value</th>
                    <th className="py-2.5 px-3 font-medium">QC Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.receipts.length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-slate-500">No goods receipts recorded.</td></tr>
                  ) : (
                    data.receipts.map((g) => (
                      <tr key={g._id}>
                        <td className="py-2.5 px-3 font-mono font-semibold">{g.receiptNumber}</td>
                        <td className="py-2.5 px-3 font-mono">{g.poNumber || 'Direct'}</td>
                        <td className="py-2.5 px-3 font-mono">{g.receivedDate}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatMoney(g.totalValue)}</td>
                        <td className="py-2.5 px-3"><StatusIndicator status={g.qcStatus || g.status} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {section === 'invoices' && (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500">
                    <th className="py-2.5 px-3 font-medium">Invoice #</th>
                    <th className="py-2.5 px-3 font-medium">Due Date</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                    <th className="py-2.5 px-3 font-medium text-right">Balance Due</th>
                    <th className="py-2.5 px-3 font-medium">Match / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.invoices.length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-slate-500">No vendor invoices recorded.</td></tr>
                  ) : (
                    data.invoices.map((inv) => (
                      <tr key={inv._id}>
                        <td className="py-2.5 px-3 font-mono font-semibold">{inv.invoiceNumber}</td>
                        <td className="py-2.5 px-3 font-mono">{inv.dueDate}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatMoney(inv.totalAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatMoney(inv.balanceDue)}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <StatusIndicator status={inv.matchStatus} />
                            <span className="text-slate-300">·</span>
                            <StatusIndicator status={inv.status} />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {section === 'returns' && (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-500">
                    <th className="py-2.5 px-3 font-medium">Return #</th>
                    <th className="py-2.5 px-3 font-medium">Reason</th>
                    <th className="py-2.5 px-3 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.returns.length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-slate-500">No purchase returns recorded.</td></tr>
                  ) : (
                    data.returns.map((ret) => (
                      <tr key={ret._id}>
                        <td className="py-2.5 px-3 font-mono font-semibold">{ret.returnNumber}</td>
                        <td className="py-2.5 px-3">{ret.reason}</td>
                        <td className="py-2.5 px-3 font-mono">{ret.returnDate}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatMoney(ret.totalAmount)}</td>
                        <td className="py-2.5 px-3"><StatusIndicator status={ret.status} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
