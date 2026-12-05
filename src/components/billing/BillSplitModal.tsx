import {
  SUPPORTED_PAYMENT_METHODS,
  type BillSplitDTO,
  type BillSplitMode,
} from '@restro/shared';
import { Minus, Plus, Split, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/api';
import { useCurrency } from '../../utils/currency';
import { Modal } from '../ui/Modal';

export interface SplittableOrderShape {
  _id: string;
  orderNumber: string;
  subtotal: number;
  discountAmount: number;
  serviceChargeAmount?: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
  paidAmount?: number;
  isSplitBill?: boolean;
  billSplits?: BillSplitDTO[];
  items: Array<{
    menuItemId?: string;
    name: string;
    qty: number;
    unitPrice: number;
    isTaxExempt?: boolean;
  }>;
}

interface BillSplitModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: SplittableOrderShape | null;
  onSplitSaved: (updatedOrder: unknown) => void;
}

interface DraftSplitRow {
  label: string;
  customerName: string;
  buyerPan: string;
  paymentMethod: string;
  customAmount: string;
}

export function BillSplitModal({
  isOpen,
  onClose,
  order,
  onSplitSaved,
}: BillSplitModalProps) {
  const { format } = useCurrency();
  const [mode, setMode] = useState<BillSplitMode>('equal');
  const [splitCount, setSplitCount] = useState(2);
  const [rows, setRows] = useState<DraftSplitRow[]>([]);
  // Map of splitIndex -> { [itemIndex]: qty }
  const [itemAlloc, setItemAlloc] = useState<Record<number, Record<number, number>>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen || !order) return;
    setErrorMsg('');
    const existing = order.billSplits ?? [];
    if (existing.length >= 2) {
      const m = existing[0]!.splitMode || 'equal';
      setMode(m);
      setSplitCount(existing.length);
      setRows(
        existing.map((sp, idx) => ({
          label: sp.label || `Guest ${idx + 1}`,
          customerName: sp.customerName || `Guest ${idx + 1}`,
          buyerPan: sp.buyerPan || '',
          paymentMethod: sp.paymentMethod || 'Pay Later',
          customAmount: sp.amountDue.toFixed(2),
        })),
      );
      if (m === 'by_items') {
        const nextAlloc: Record<number, Record<number, number>> = {};
        existing.forEach((sp, sIdx) => {
          nextAlloc[sIdx] = {};
          sp.items.forEach((si) => {
            const matchIdx = order.items.findIndex((oi) => oi.name === si.name);
            if (matchIdx >= 0) {
              nextAlloc[sIdx]![matchIdx] = (nextAlloc[sIdx]![matchIdx] ?? 0) + si.qty;
            }
          });
        });
        setItemAlloc(nextAlloc);
      } else {
        setItemAlloc({});
      }
      return;
    }

    setMode('equal');
    setSplitCount(2);
    const half = Number((order.totalAmount / 2).toFixed(2));
    const second = Number((order.totalAmount - half).toFixed(2));
    setRows([
      { label: 'Guest 1', customerName: 'Guest 1', buyerPan: '', paymentMethod: 'Pay Later', customAmount: half.toFixed(2) },
      { label: 'Guest 2', customerName: 'Guest 2', buyerPan: '', paymentMethod: 'Pay Later', customAmount: second.toFixed(2) },
    ]);
    setItemAlloc({ 0: {}, 1: {} });
  }, [isOpen, order]);

  const resizeRows = (nextCount: number) => {
    const safe = Math.max(2, Math.min(10, nextCount));
    setSplitCount(safe);
    setRows((prev) => {
      const total = order?.totalAmount ?? 0;
      const even = Number((total / safe).toFixed(2));
      const next: DraftSplitRow[] = [];
      let running = 0;
      for (let i = 0; i < safe; i++) {
        const amt = i === safe - 1 ? Number((total - running).toFixed(2)) : even;
        running = Number((running + amt).toFixed(2));
        next.push(
          prev[i]
            ? { ...prev[i]!, customAmount: mode === 'custom_amount' ? prev[i]!.customAmount : amt.toFixed(2) }
            : {
                label: `Guest ${i + 1}`,
                customerName: `Guest ${i + 1}`,
                buyerPan: '',
                paymentMethod: 'Pay Later',
                customAmount: amt.toFixed(2),
              },
        );
      }
      return next;
    });
  };

  const remainingQtyForItem = (itemIdx: number): number => {
    if (!order) return 0;
    const totalQty = order.items[itemIdx]?.qty ?? 0;
    let assigned = 0;
    for (let s = 0; s < splitCount; s++) {
      assigned += itemAlloc[s]?.[itemIdx] ?? 0;
    }
    return Math.max(0, totalQty - assigned);
  };

  const adjustItemAlloc = (splitIdx: number, itemIdx: number, delta: number) => {
    if (!order) return;
    setItemAlloc((prev) => {
      const current = prev[splitIdx]?.[itemIdx] ?? 0;
      if (delta > 0 && remainingQtyForItem(itemIdx) <= 0) return prev;
      const nextQty = Math.max(0, current + delta);
      return {
        ...prev,
        [splitIdx]: {
          ...(prev[splitIdx] ?? {}),
          [itemIdx]: nextQty,
        },
      };
    });
  };

  const allItemsAssigned = useMemo(() => {
    if (!order) return true;
    return order.items.every((_, idx) => remainingQtyForItem(idx) === 0);
  }, [order, itemAlloc, splitCount]);

  const customSum = useMemo(
    () => Number(rows.reduce((s, r) => s + (Number(r.customAmount) || 0), 0).toFixed(2)),
    [rows],
  );
  const customMismatch = order ? Math.abs(customSum - order.totalAmount) > 0.02 : false;

  const splitPreviews = useMemo(() => {
    if (!order) return [];
    const total = order.totalAmount;
    if (mode === 'equal') {
      const base = Number((total / splitCount).toFixed(2));
      return rows.map((_, i) =>
        i === splitCount - 1 ? Number((total - base * (splitCount - 1)).toFixed(2)) : base,
      );
    }
    if (mode === 'custom_amount') {
      return rows.map((r) => Number((Number(r.customAmount) || 0).toFixed(2)));
    }
    const subtotalSum = order.subtotal || 1;
    const rawAmounts = rows.map((_, sIdx) => {
      let spSub = 0;
      order.items.forEach((it, itemIdx) => {
        const qty = itemAlloc[sIdx]?.[itemIdx] ?? 0;
        spSub += qty * it.unitPrice;
      });
      return Number(((spSub / subtotalSum) * total).toFixed(2));
    });
    return rawAmounts;
  }, [order, mode, splitCount, rows, itemAlloc]);

  const handleDistributeRemainder = () => {
    if (!order || rows.length === 0) return;
    const even = Number((order.totalAmount / rows.length).toFixed(2));
    let running = 0;
    setRows((prev) =>
      prev.map((r, idx) => {
        const amt = idx === prev.length - 1 ? Number((order.totalAmount - running).toFixed(2)) : even;
        running = Number((running + amt).toFixed(2));
        return { ...r, customAmount: amt.toFixed(2) };
      }),
    );
  };

  const handleSaveSplit = async () => {
    if (!order) return;
    setErrorMsg('');
    if (mode === 'by_items' && !allItemsAssigned) {
      setErrorMsg('Assign every item quantity to a guest split before saving.');
      return;
    }
    if (mode === 'custom_amount' && customMismatch) {
      setErrorMsg(`Custom split amounts (${format(customSum)}) must equal ${format(order.totalAmount)}.`);
      return;
    }

    setSaving(true);
    try {
      const splitsPayload = rows.map((r, sIdx) => {
        const base = {
          label: r.label.trim() || `Guest ${sIdx + 1}`,
          customerName: r.customerName.trim() || r.label.trim() || `Guest ${sIdx + 1}`,
          buyerPan: r.buyerPan.trim() || undefined,
          paymentMethod: r.paymentMethod || 'Pay Later',
        };
        if (mode === 'custom_amount') {
          return { ...base, amountDue: Number(r.customAmount) || 0 };
        }
        if (mode === 'by_items') {
          const itemsForSplit = order.items
            .map((it, itemIdx) => {
              const qty = itemAlloc[sIdx]?.[itemIdx] ?? 0;
              if (qty <= 0) return null;
              return {
                menuItemId: it.menuItemId,
                name: it.name,
                qty,
                unitPrice: it.unitPrice,
                isTaxExempt: Boolean(it.isTaxExempt),
              };
            })
            .filter(Boolean);
          return { ...base, items: itemsForSplit };
        }
        return base;
      });

      const res = await apiClient.post(`/operations/orders/${order._id}/split-bill`, {
        splitMode: mode,
        count: splitCount,
        splits: splitsPayload,
      });
      onSplitSaved(res.data);
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to split order bill.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnsplit = async () => {
    if (!order) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await apiClient.post(`/operations/orders/${order._id}/unsplit-bill`);
      onSplitSaved(res.data);
      onClose();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to remove bill split.');
    } finally {
      setSaving(false);
    }
  };

  if (!order) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Split Bill · ${order.orderNumber}`}
      subtitle={`Divide ${format(order.totalAmount)} equally, by menu items, or by custom amounts with individual settlement tracking.`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Mode Tabs & Guest Count */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'equal', label: 'Split Equally' },
                { id: 'by_items', label: 'Split By Items' },
                { id: 'custom_amount', label: 'Custom Amounts' },
              ] as Array<{ id: BillSplitMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setMode(opt.id);
                  setErrorMsg('');
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Splits:</span>
            <button
              type="button"
              onClick={() => resizeRows(splitCount - 1)}
              className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-6 text-center font-mono font-semibold">{splitCount}</span>
            <button
              type="button"
              onClick={() => resizeRows(splitCount + 1)}
              className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* BY-ITEMS ALLOCATOR */}
        {mode === 'by_items' && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold">Assign Item Quantities to Splits</span>
              <span className={allItemsAssigned ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}>
                {allItemsAssigned ? 'All items assigned' : 'Unassigned items remaining'}
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {order.items.map((it, itemIdx) => {
                const rem = remainingQtyForItem(itemIdx);
                return (
                  <div key={itemIdx} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-[160px] flex-1">
                      <div className="font-medium">
                        {it.qty}× {it.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {format(it.unitPrice)} each · Remaining: <strong className={rem > 0 ? 'text-amber-600' : 'text-emerald-600'}>{rem}</strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {rows.map((r, sIdx) => {
                        const assigned = itemAlloc[sIdx]?.[itemIdx] ?? 0;
                        return (
                          <div
                            key={sIdx}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                          >
                            <span className="text-[11px] text-slate-500 max-w-[60px] truncate">{r.label}:</span>
                            <button
                              type="button"
                              onClick={() => adjustItemAlloc(sIdx, itemIdx, -1)}
                              className="p-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 rounded"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-4 text-center font-mono font-semibold">{assigned}</span>
                            <button
                              type="button"
                              disabled={rem <= 0}
                              onClick={() => adjustItemAlloc(sIdx, itemIdx, 1)}
                              className="p-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 rounded disabled:opacity-30"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SPLIT RECIPIENTS TABLE */}
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {rows.map((r, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
            >
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-slate-500 mb-0.5">Split Label</label>
                <input
                  type="text"
                  value={r.label}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, label: e.target.value, customerName: e.target.value } : row)),
                    )
                  }
                  className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-slate-500 mb-0.5">Buyer PAN (Optional)</label>
                <input
                  type="text"
                  value={r.buyerPan}
                  onChange={(e) =>
                    setRows((prev) => prev.map((row, i) => (i === idx ? { ...row, buyerPan: e.target.value } : row)))
                  }
                  placeholder="Optional"
                  className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-slate-500 mb-0.5">Payment Method</label>
                <select
                  value={r.paymentMethod}
                  onChange={(e) =>
                    setRows((prev) => prev.map((row, i) => (i === idx ? { ...row, paymentMethod: e.target.value } : row)))
                  }
                  className="w-full px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  <option value="Pay Later">Pay Later (Settle Individually)</option>
                  {SUPPORTED_PAYMENT_METHODS.filter((m) => m !== 'Pay Later').map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-slate-500 mb-0.5">Estimated Share</label>
                {mode === 'custom_amount' ? (
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    value={r.customAmount}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, customAmount: e.target.value } : row)),
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                ) : (
                  <div className="px-2.5 py-1.5 font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-right">
                    {format(splitPreviews[idx] ?? 0)}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* TOTAL RECONCILIATION BAR */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          <div>
            <span className="text-slate-500">Order Grand Total:</span>{' '}
            <strong className="font-mono">{format(order.totalAmount)}</strong>
          </div>
          {mode === 'custom_amount' && (
            <div className="flex items-center gap-3">
              <span className={customMismatch ? 'text-red-600 font-semibold font-mono' : 'text-emerald-600 font-semibold font-mono'}>
                Allocated: {format(customSum)}
              </span>
              <button
                type="button"
                onClick={handleDistributeRemainder}
                className="text-accent hover:underline font-medium"
              >
                Equalize
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-2.5 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            {order.isSplitBill && (order.paidAmount ?? 0) === 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={handleUnsplit}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Combine Back to Single Bill</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || (mode === 'by_items' && !allItemsAssigned) || (mode === 'custom_amount' && customMismatch)}
              onClick={handleSaveSplit}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              <Split className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving Splits...' : `Confirm ${splitCount}-Way Split`}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
