import { Minus, Plus, Printer, Search, Trash2, Utensils, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import {
  enqueueOfflineMutationAction,
  posAddCartItemAction,
  posClearCartAction,
  posRemoveCartItemAction,
  posSetMetaAction,
  posUpdateCartQtyAction,
} from '../store/actions';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectBranches,
  selectCartItems,
  selectCartSubtotal,
  selectIsOnline,
  selectPosState,
} from '../store/selectors';

interface MenuItemRow {
  _id: string;
  name: string;
  sku: string;
  category: string;
  itemType: 'menu' | 'retail';
  kitchenStation: string;
  price: number;
  stockQty: number;
  isAvailable: boolean;
  imageUrl?: string;
  description?: string;
}

interface ReceiptData {
  orderNumber: string;
  createdAt: string;
  serviceType: string;
  tableNumber: string;
  customerName: string;
  paymentMethod: string;
  items: Array<{ name: string; qty: number; unitPrice: number }>;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
  offlineQueued?: boolean;
}

export function PosTerminalPage() {
  const dispatch = useAppDispatch();
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const pos = useAppSelector(selectPosState);
  const cartItems = useAppSelector(selectCartItems);
  const subtotal = useAppSelector(selectCartSubtotal);
  const isOnline = useAppSelector(selectIsOnline);

  const [catalog, setCatalog] = useState<MenuItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [promoCode, setPromoCode] = useState('');
  const [tipPercent, setTipPercent] = useState(15);
  const [paymentMethod, setPaymentMethod] = useState('Card');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [feedback, setFeedback] = useState('');

  const loadMenu = () => {
    setLoading(true);
    apiClient
      .get('/operations/menu', { params: { limit: 60, search: search || undefined, category: category !== 'All' ? category : undefined } })
      .then((res) => setCatalog(res.data.items ?? []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMenu();
  }, [search, category, tenant?._id]);

  const taxRate = tenant?.taxRate ?? 8.5;
  const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
  const tipAmount = Number(((subtotal * tipPercent) / 100).toFixed(2));
  const estimatedTotal = Number((subtotal + taxAmount + tipAmount).toFixed(2));

  const categories = ['All', 'Bistro Grill', 'Barista & Espresso', 'Artisan Bakery', 'Craft Cocktails', 'Retail Coffee', 'Retail Bakery', 'Retail Bar'];

  const handleCheckout = async () => {
    if (cartItems.length === 0) return;
    if (!effectiveBranchId) {
      setFeedback('Select a branch from the header first.');
      return;
    }

    setSubmitting(true);
    setFeedback('');

    const orderPayload = {
      branchId: effectiveBranchId,
      channel: 'POS',
      serviceType: pos.serviceType,
      tableNumber: pos.serviceType === 'Dine-In' ? pos.tableNumber : '',
      customerName: pos.customerName || 'Walk-In Guest',
      deliveryAddress,
      promoCode: promoCode.trim() || undefined,
      taxRate,
      tipAmount,
      paymentMethod,
      items: cartItems,
      subtotal,
      taxAmount,
      totalAmount: estimatedTotal,
    };

    if (!isOnline) {
      const clientId = `offline-${Date.now()}`;
      dispatch(
        enqueueOfflineMutationAction({
          id: clientId,
          entity: 'pos_order',
          action: 'CREATE',
          payload: orderPayload,
          createdAt: new Date().toISOString(),
        }),
      );
      setReceipt({
        orderNumber: `QUEUED-${clientId.slice(-5)}`,
        createdAt: new Date().toISOString(),
        serviceType: pos.serviceType,
        tableNumber: pos.tableNumber,
        customerName: pos.customerName,
        paymentMethod,
        items: cartItems,
        subtotal,
        discountAmount: 0,
        taxAmount,
        tipAmount,
        totalAmount: estimatedTotal,
        offlineQueued: true,
      });
      dispatch(posClearCartAction());
      setSubmitting(false);
      return;
    }

    try {
      const res = await apiClient.post('/operations/orders', orderPayload);
      const created = res.data;
      setReceipt({
        orderNumber: created.orderNumber,
        createdAt: created.createdAt ?? new Date().toISOString(),
        serviceType: created.serviceType,
        tableNumber: created.tableNumber,
        customerName: created.customerName,
        paymentMethod: created.paymentMethod,
        items: created.items,
        subtotal: created.subtotal,
        discountAmount: created.discountAmount,
        taxAmount: created.taxAmount,
        tipAmount: created.tipAmount,
        totalAmount: created.totalAmount,
      });
      dispatch(posClearCartAction());
      setPromoCode('');
      loadMenu();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFeedback(msg || 'Failed to place order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Point of Sale Terminal"
        subtitle="Unified dine-in, takeout, delivery, and retail checkout with live kitchen & inventory sync."
        actions={
          !isOnline ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg">
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline Mode Active — Orders queue locally</span>
            </div>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dishes, espresso drinks, pastries, cocktails, or retail SKUs..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    category === cat
                      ? 'btn-accent'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {catalog.map((item) => (
                <button
                  key={item._id}
                  type="button"
                  disabled={!item.isAvailable || item.stockQty <= 0}
                  onClick={() =>
                    dispatch(
                      posAddCartItemAction({
                        menuItemId: item._id,
                        name: item.name,
                        sku: item.sku,
                        qty: 1,
                        unitPrice: item.price,
                        kitchenStation: item.kitchenStation,
                      }),
                    )
                  }
                  className="group text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-slate-400 dark:hover:border-slate-600 transition-colors disabled:opacity-50"
                >
                  <div className="aspect-[4/3] w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Utensils className="w-6 h-6" />
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.category} · {item.itemType === 'retail' ? 'Retail' : item.kitchenStation}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                      {item.name}
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-mono text-sm font-semibold text-accent tabular-nums">
                        ${item.price.toFixed(2)}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.stockQty} left
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 sticky top-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Active Ticket</h2>
            {cartItems.length > 0 && (
              <button
                type="button"
                onClick={() => dispatch(posClearCartAction())}
                className="text-xs text-slate-500 hover:text-red-600 transition-colors"
              >
                Clear All
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {['Dine-In', 'Takeout', 'Delivery'].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => dispatch(posSetMetaAction({ serviceType: mode }))}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                  pos.serviceType === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Guest Name</label>
              <input
                type="text"
                value={pos.customerName}
                onChange={(e) => dispatch(posSetMetaAction({ customerName: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            {pos.serviceType === 'Dine-In' ? (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Table</label>
                <input
                  type="text"
                  value={pos.tableNumber}
                  onChange={(e) => dispatch(posSetMetaAction({ tableNumber: e.target.value }))}
                  placeholder="T-02"
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Promo Code</label>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="WINTER15"
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg uppercase"
                />
              </div>
            )}
          </div>

          {pos.serviceType === 'Delivery' && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Delivery Address</label>
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Street, suite, and dropoff note"
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          )}

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {cartItems.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Select menu or retail items on the left to build an order.
              </p>
            ) : (
              cartItems.map((item) => (
                <div key={item.menuItemId} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{item.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      ${item.unitPrice.toFixed(2)} each
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => dispatch(posUpdateCartQtyAction(item.menuItemId, item.qty - 1))}
                      className="p-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center text-xs font-mono tabular-nums">{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => dispatch(posUpdateCartQtyAction(item.menuItemId, item.qty + 1))}
                      className="p-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => dispatch(posRemoveCartItemAction(item.menuItemId))}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Tip %</span>
              <div className="flex items-center gap-1">
                {[0, 10, 15, 20].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTipPercent(pct)}
                    className={`px-2 py-1 rounded text-xs font-mono tabular-nums ${
                      tipPercent === pct
                        ? 'btn-accent'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Payment Method</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
              >
                <option value="Card">Card</option>
                <option value="Cash">Cash</option>
                <option value="Digital Wallet">Digital Wallet</option>
                <option value="Room Charge">Room Charge</option>
              </select>
            </div>

            <div className="space-y-1 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">${subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Tax ({taxRate}%)</span>
                <span className="font-mono tabular-nums">${taxAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Tip ({tipPercent}%)</span>
                <span className="font-mono tabular-nums">${tipAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-slate-900 dark:text-slate-100 pt-1">
                <span>Total Due</span>
                <span className="font-mono tabular-nums">${estimatedTotal.toFixed(2)}</span>
              </div>
            </div>

            {feedback && (
              <div className="text-xs text-red-600 dark:text-red-400">{feedback}</div>
            )}

            <button
              type="button"
              disabled={cartItems.length === 0 || submitting}
              onClick={handleCheckout}
              className="w-full btn-accent py-2.5 px-4 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              {submitting
                ? 'Processing...'
                : !isOnline
                  ? `Queue Offline Order · $${estimatedTotal.toFixed(2)}`
                  : `Charge & Fire Ticket · $${estimatedTotal.toFixed(2)}`}
            </button>
          </div>
        </div>
      </div>

      <Modal
        isOpen={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title={receipt?.offlineQueued ? 'Order Queued Offline' : `Receipt · ${receipt?.orderNumber}`}
        subtitle={receipt?.offlineQueued ? 'Saved locally and ready for sync when connectivity resumes.' : 'Sent to Kitchen Display & Payment Ledger'}
      >
        {receipt && (
          <div className="space-y-4 text-sm">
            <div className="flex justify-between text-xs text-slate-500">
              <span>{receipt.serviceType} {receipt.tableNumber ? `· Table ${receipt.tableNumber}` : ''}</span>
              <span>{receipt.paymentMethod}</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              {receipt.items.map((it, idx) => (
                <div key={idx} className="py-2 flex justify-between text-xs">
                  <span>{it.qty} × {it.name}</span>
                  <span className="font-mono tabular-nums">${(it.qty * it.unitPrice).toFixed(2)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between"><span>Subtotal</span><span className="font-mono tabular-nums">${receipt.subtotal.toFixed(2)}</span></div>
              {receipt.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600"><span>Promo Discount</span><span className="font-mono tabular-nums">-${receipt.discountAmount.toFixed(2)}</span></div>
              )}
              <div className="flex justify-between"><span>Tax</span><span className="font-mono tabular-nums">${receipt.taxAmount.toFixed(2)}</span></div>
              <div className="flex justify-between"><span>Tip</span><span className="font-mono tabular-nums">${receipt.tipAmount.toFixed(2)}</span></div>
              <div className="flex justify-between font-semibold text-sm pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>Total Paid</span>
                <span className="font-mono tabular-nums">${receipt.totalAmount.toFixed(2)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="btn-accent px-4 py-2 text-xs font-medium rounded-lg"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
