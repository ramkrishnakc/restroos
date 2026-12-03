import type { SelectedModifierDTO } from '@restro/shared';
import { Minus, Plus, Printer, Receipt, Search, SlidersHorizontal, Trash2, Utensils, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { IrdBillModal, type IrdOrderData } from '../components/billing/IrdBillModal';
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
  selectActiveBranch,
  selectActiveBranchId,
  selectActiveTenant,
  selectBranches,
  selectCartItems,
  selectCartSubtotal,
  selectIsOnline,
  selectPosState,
} from '../store/selectors';
import { useCurrency } from '../utils/currency';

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
  uomCode?: string;
  taxRateOverride?: number;
  isTaxExempt?: boolean;
  modifierGroupIds?: string[];
  unavailableBranchIds?: string[];
}

interface CategoryRow {
  _id: string;
  name: string;
  isActive: boolean;
}

interface ModifierGroupRow {
  _id: string;
  name: string;
  selectionType: 'single' | 'multiple';
  required: boolean;
  minSelect: number;
  maxSelect: number;
  options: Array<{ name: string; priceDelta: number; isDefault: boolean; isAvailable: boolean }>;
}

interface PriceListRow {
  _id: string;
  name: string;
  channel: string;
  adjustmentType: 'percent_discount' | 'percent_markup' | 'fixed_override';
  adjustmentValue: number;
  itemOverrides?: Array<{ menuItemId: string; customPrice: number }>;
  isActive: boolean;
}

interface PastOrderRow {
  _id: string;
  orderNumber: string;
  irdInvoiceNumber?: string;
  customerName: string;
  totalAmount: number;
  paymentMethod: string;
  printCount?: number;
  createdAt: string;
}

export function PosTerminalPage() {
  const dispatch = useAppDispatch();
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const activeBranch = useAppSelector(selectActiveBranch);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const pos = useAppSelector(selectPosState);
  const cartItems = useAppSelector(selectCartItems);
  const subtotal = useAppSelector(selectCartSubtotal);
  const isOnline = useAppSelector(selectIsOnline);
  const { format: formatMoney } = useCurrency();

  const [catalog, setCatalog] = useState<MenuItemRow[]>([]);
  const [categoriesList, setCategoriesList] = useState<CategoryRow[]>([]);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroupRow[]>([]);
  const [priceLists, setPriceLists] = useState<PriceListRow[]>([]);
  const [selectedPriceListId, setSelectedPriceListId] = useState('');

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogTotalPages, setCatalogTotalPages] = useState(1);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogSort, setCatalogSort] = useState<'name:asc' | 'price:asc' | 'price:desc' | 'category:asc'>('name:asc');
  const [promoCode, setPromoCode] = useState('');
  const [tipPercent, setTipPercent] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Card');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [buyerPan, setBuyerPan] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [invoiceType, setInvoiceType] = useState<'TAX INVOICE' | 'ABBREVIATED TAX INVOICE'>('TAX INVOICE');
  const [submitting, setSubmitting] = useState(false);

  const [billModalOpen, setBillModalOpen] = useState(false);
  const [activeBillOrderId, setActiveBillOrderId] = useState<string | null>(null);
  const [offlineReceipt, setOfflineReceipt] = useState<IrdOrderData | null>(null);
  const [feedback, setFeedback] = useState('');

  const [modPickerItem, setModPickerItem] = useState<MenuItemRow | null>(null);
  const [selectedModsMap, setSelectedModsMap] = useState<Record<string, string[]>>({});
  const [itemNote, setItemNote] = useState('');

  const [recentBillsOpen, setRecentBillsOpen] = useState(false);
  const [recentOrders, setRecentOrders] = useState<PastOrderRow[]>([]);

  const loadMenu = () => {
    setLoading(true);
    const [sortBy, sortOrder] = catalogSort.split(':') as [string, 'asc' | 'desc'];
    apiClient
      .get('/operations/menu', {
        params: {
          page: catalogPage,
          limit: 24,
          search: search || undefined,
          category: category !== 'All' ? category : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setCatalog(res.data.items ?? []);
        setCatalogTotalPages(res.data.meta?.totalPages ?? 1);
        setCatalogTotal(res.data.meta?.total ?? (res.data.items?.length ?? 0));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMenu();
  }, [catalogPage, search, category, catalogSort, tenant?._id]);

  useEffect(() => {
    Promise.all([
      apiClient.get('/operations/menu-categories', { params: { limit: 100 } }),
      apiClient.get('/operations/modifier-groups', { params: { limit: 100 } }),
      apiClient.get('/operations/price-lists', { params: { limit: 100 } }),
    ]).then(([catRes, modRes, plRes]) => {
      setCategoriesList((catRes.data.items ?? []).filter((c: CategoryRow) => c.isActive));
      setModifierGroups(modRes.data.items ?? []);
      setPriceLists((plRes.data.items ?? []).filter((p: PriceListRow) => p.isActive));
    });
  }, [tenant?._id]);

  const activePriceList = useMemo(
    () => priceLists.find((p) => p._id === selectedPriceListId) ?? null,
    [priceLists, selectedPriceListId],
  );

  const getEffectivePrice = (item: MenuItemRow): number => {
    if (!activePriceList) return item.price;
    const override = activePriceList.itemOverrides?.find((o) => o.menuItemId === item._id);
    if (override) return Number(override.customPrice.toFixed(2));
    if (activePriceList.adjustmentType === 'percent_discount') {
      return Number((item.price * (1 - activePriceList.adjustmentValue / 100)).toFixed(2));
    }
    if (activePriceList.adjustmentType === 'percent_markup') {
      return Number((item.price * (1 + activePriceList.adjustmentValue / 100)).toFixed(2));
    }
    return item.price;
  };

  const vatRate = tenant?.vatRate ?? tenant?.taxRate ?? 13;
  const serviceChargeRate = tenant?.serviceChargeRate ?? 0;
  const serviceChargeAmount = Number(((subtotal * serviceChargeRate) / 100).toFixed(2));
  const nonTaxableAmount = Number(
    cartItems.filter((i) => i.isTaxExempt).reduce((s, i) => s + i.qty * i.unitPrice, 0).toFixed(2),
  );
  const taxableAmount = Math.max(0, Number((subtotal + serviceChargeAmount - nonTaxableAmount).toFixed(2)));
  const taxAmount = Number(((taxableAmount * vatRate) / 100).toFixed(2));
  const tipAmount = Number(((subtotal * tipPercent) / 100).toFixed(2));
  const estimatedTotal = Number((taxableAmount + nonTaxableAmount + taxAmount + tipAmount).toFixed(2));

  const categoryTabs = useMemo(() => {
    if (categoriesList.length > 0) {
      return ['All', ...categoriesList.map((c) => c.name)];
    }
    return ['All', 'Bistro Grill', 'Barista & Espresso', 'Artisan Bakery', 'Craft Cocktails', 'Retail Coffee', 'Retail Bakery', 'Retail Bar'];
  }, [categoriesList]);

  const handleCatalogItemClick = (item: MenuItemRow) => {
    const itemGroups = modifierGroups.filter((g) => item.modifierGroupIds?.includes(g._id));
    if (itemGroups.length > 0) {
      const defaults: Record<string, string[]> = {};
      for (const grp of itemGroups) {
        defaults[grp._id] = grp.options.filter((o) => o.isDefault && o.isAvailable).map((o) => o.name);
        if (grp.required && defaults[grp._id].length === 0 && grp.options[0]) {
          defaults[grp._id] = [grp.options[0].name];
        }
      }
      setSelectedModsMap(defaults);
      setItemNote('');
      setModPickerItem(item);
      return;
    }

    dispatch(
      posAddCartItemAction({
        menuItemId: item._id,
        name: item.name,
        sku: item.sku,
        qty: 1,
        unitPrice: getEffectivePrice(item),
        kitchenStation: item.kitchenStation,
        isTaxExempt: Boolean(item.isTaxExempt),
        taxRate: item.isTaxExempt ? 0 : (item.taxRateOverride ?? vatRate),
      }),
    );
  };

  const confirmModifierSelection = () => {
    if (!modPickerItem) return;
    const itemGroups = modifierGroups.filter((g) => modPickerItem.modifierGroupIds?.includes(g._id));
    const chosenModifiers: SelectedModifierDTO[] = [];
    let deltaSum = 0;

    for (const grp of itemGroups) {
      const chosenNames = selectedModsMap[grp._id] ?? [];
      for (const optName of chosenNames) {
        const opt = grp.options.find((o) => o.name === optName);
        if (opt) {
          chosenModifiers.push({ groupName: grp.name, optionName: opt.name, priceDelta: opt.priceDelta });
          deltaSum += opt.priceDelta;
        }
      }
    }

    const basePrice = getEffectivePrice(modPickerItem);
    dispatch(
      posAddCartItemAction({
        menuItemId: modPickerItem._id,
        name: modPickerItem.name,
        sku: modPickerItem.sku,
        qty: 1,
        unitPrice: Number((basePrice + deltaSum).toFixed(2)),
        kitchenStation: modPickerItem.kitchenStation,
        notes: itemNote.trim() || undefined,
        modifiers: chosenModifiers,
        isTaxExempt: Boolean(modPickerItem.isTaxExempt),
        taxRate: modPickerItem.isTaxExempt ? 0 : (modPickerItem.taxRateOverride ?? vatRate),
      }),
    );
    setModPickerItem(null);
  };

  const toggleModOption = (grp: ModifierGroupRow, optionName: string) => {
    setSelectedModsMap((prev) => {
      const current = prev[grp._id] ?? [];
      if (grp.selectionType === 'single') {
        return { ...prev, [grp._id]: [optionName] };
      }
      const exists = current.includes(optionName);
      if (exists) {
        return { ...prev, [grp._id]: current.filter((n) => n !== optionName) };
      }
      if (current.length >= grp.maxSelect) {
        return { ...prev, [grp._id]: [...current.slice(1), optionName] };
      }
      return { ...prev, [grp._id]: [...current, optionName] };
    });
  };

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
      buyerPan: buyerPan.trim() || undefined,
      buyerAddress: buyerAddress.trim() || undefined,
      invoiceType,
      promoCode: promoCode.trim() || undefined,
      vatRate,
      serviceChargeRate,
      tipAmount,
      paymentMethod,
      items: cartItems,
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
      setOfflineReceipt({
        orderNumber: `QUEUED-${clientId.slice(-5)}`,
        irdInvoiceNumber: `OFFLINE-${clientId.slice(-5)}`,
        fiscalYear: tenant?.fiscalYear || '2083/84',
        invoiceType,
        createdAt: new Date().toISOString(),
        serviceType: pos.serviceType,
        tableNumber: pos.tableNumber,
        customerName: pos.customerName,
        buyerPan,
        buyerAddress,
        paymentMethod,
        items: cartItems,
        subtotal,
        discountAmount: 0,
        serviceChargeAmount,
        taxableAmount,
        nonTaxableAmount,
        vatRate,
        taxAmount,
        tipAmount,
        totalAmount: estimatedTotal,
        offlineQueued: true,
      });
      setActiveBillOrderId(null);
      setBillModalOpen(true);
      dispatch(posClearCartAction());
      setSubmitting(false);
      return;
    }

    try {
      const res = await apiClient.post('/operations/orders', orderPayload);
      const created = res.data;
      setOfflineReceipt(null);
      setActiveBillOrderId(created._id);
      setBillModalOpen(true);
      dispatch(posClearCartAction());
      setPromoCode('');
      setBuyerPan('');
      setBuyerAddress('');
      loadMenu();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFeedback(msg || 'Failed to place order.');
    } finally {
      setSubmitting(false);
    }
  };

  const openRecentBills = async () => {
    setRecentBillsOpen(true);
    const res = await apiClient.get('/operations/orders', { params: { limit: 15, branchId: activeBranchId || undefined } });
    setRecentOrders(res.data.items ?? []);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Point of Sale Terminal"
        subtitle="Unified dine-in, takeout, delivery, and retail checkout with modifiers, price lists, KDS routing, and IRD VAT billing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!isOnline && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline Mode Active</span>
              </div>
            )}
            <button
              type="button"
              onClick={openRecentBills}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Recent IRD Bills</span>
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setCatalogPage(1); }}
                  placeholder="Search dishes, espresso drinks, pastries, cocktails, or retail SKUs..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none"
                />
              </div>
              <select
                value={catalogSort}
                onChange={(e) => { setCatalogSort(e.target.value as typeof catalogSort); setCatalogPage(1); }}
                className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Sort: Name A–Z</option>
                <option value="price:asc">Sort: Price Low–High</option>
                <option value="price:desc">Sort: Price High–Low</option>
                <option value="category:asc">Sort: Category</option>
              </select>
              {priceLists.length > 0 && (
                <select
                  value={selectedPriceListId}
                  onChange={(e) => setSelectedPriceListId(e.target.value)}
                  className="px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="">Standard Menu Pricing</option>
                  {priceLists.map((pl) => (
                    <option key={pl._id} value={pl._id}>
                      {pl.name} ({pl.channel})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {categoryTabs.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => { setCategory(cat); setCatalogPage(1); }}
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
              {catalog.map((item) => {
                const branchBlocked = effectiveBranchId && item.unavailableBranchIds?.includes(effectiveBranchId);
                const disabled = !item.isAvailable || item.stockQty <= 0 || Boolean(branchBlocked);
                const effPrice = getEffectivePrice(item);
                const hasMods = (item.modifierGroupIds?.length ?? 0) > 0;
                return (
                  <button
                    key={item._id}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleCatalogItemClick(item)}
                    className="group text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-slate-400 dark:hover:border-slate-600 transition-colors disabled:opacity-50"
                  >
                    <div className="aspect-[4/3] w-full bg-slate-100 dark:bg-slate-800 overflow-hidden relative">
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
                      {hasMods && (
                        <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-slate-900/80 text-white rounded">
                          <SlidersHorizontal className="w-2.5 h-2.5" />
                          <span>Options</span>
                        </span>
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
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono text-sm font-semibold text-accent tabular-nums">
                            {formatMoney(effPrice)}
                          </span>
                          {effPrice !== item.price && (
                            <span className="font-mono text-[11px] text-slate-400 line-through">{formatMoney(item.price)}</span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {branchBlocked ? '86\'d' : `${item.stockQty} ${item.uomCode || 'left'}`}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          {catalogTotalPages > 1 && (
            <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-500">
              <span>Page {catalogPage} of {catalogTotalPages} · {catalogTotal} items</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={catalogPage <= 1} onClick={() => setCatalogPage((p) => p - 1)} className="px-3 py-1 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40">Previous</button>
                <button type="button" disabled={catalogPage >= catalogTotalPages} onClick={() => setCatalogPage((p) => p + 1)} className="px-3 py-1 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40">Next</button>
              </div>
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

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Buyer / Guest Name</label>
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
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Buyer PAN / VAT #</label>
              <input
                type="text"
                value={buyerPan}
                onChange={(e) => setBuyerPan(e.target.value)}
                placeholder="Optional"
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">IRD Invoice Type</label>
              <select
                value={invoiceType}
                onChange={(e) => setInvoiceType(e.target.value as 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE')}
                className="w-full px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="TAX INVOICE">Tax Invoice</option>
                <option value="ABBREVIATED TAX INVOICE">Abbreviated</option>
              </select>
            </div>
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

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {cartItems.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Select menu or retail items on the left to build an order.
              </p>
            ) : (
              cartItems.map((item) => {
                const lineKey = item.cartLineKey || item.menuItemId;
                return (
                  <div key={lineKey} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.name}
                      </div>
                      {item.modifiers && item.modifiers.length > 0 && (
                        <div className="text-[11px] text-slate-500 truncate">
                          + {item.modifiers.map((m) => m.optionName).join(', ')}
                        </div>
                      )}
                      {item.notes && <div className="text-[11px] text-amber-600 truncate">{item.notes}</div>}
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {formatMoney(item.unitPrice)} each {item.isTaxExempt ? '· Exempt' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => dispatch(posUpdateCartQtyAction(lineKey, item.qty - 1))}
                        className="p-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-mono tabular-nums">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => dispatch(posUpdateCartQtyAction(lineKey, item.qty + 1))}
                        className="p-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => dispatch(posRemoveCartItemAction(lineKey))}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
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
                <span className="font-mono tabular-nums">{formatMoney(subtotal)}</span>
              </div>
              {serviceChargeAmount > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Service Charge ({serviceChargeRate}%)</span>
                  <span className="font-mono tabular-nums">{formatMoney(serviceChargeAmount)}</span>
                </div>
              )}
              {nonTaxableAmount > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Exempt Amount</span>
                  <span className="font-mono tabular-nums">{formatMoney(nonTaxableAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-500">
                <span>Taxable Amount</span>
                <span className="font-mono tabular-nums">{formatMoney(taxableAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>VAT ({vatRate}%)</span>
                <span className="font-mono tabular-nums">{formatMoney(taxAmount)}</span>
              </div>
              {tipAmount > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Tip ({tipPercent}%)</span>
                  <span className="font-mono tabular-nums">{formatMoney(tipAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-semibold text-slate-900 dark:text-slate-100 pt-1">
                <span>Total Payable</span>
                <span className="font-mono tabular-nums">{formatMoney(estimatedTotal)}</span>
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
                  ? `Queue Offline Order · ${formatMoney(estimatedTotal)}`
                  : `Charge & Generate IRD Bill · ${formatMoney(estimatedTotal)}`}
            </button>
          </div>
        </div>
      </div>

      <Modal
        isOpen={Boolean(modPickerItem)}
        onClose={() => setModPickerItem(null)}
        title={`Customize ${modPickerItem?.name ?? ''}`}
        subtitle="Select modifiers and kitchen preparation notes."
      >
        {modPickerItem && (
          <div className="space-y-4">
            {modifierGroups
              .filter((g) => modPickerItem.modifierGroupIds?.includes(g._id))
              .map((grp) => {
                const chosen = selectedModsMap[grp._id] ?? [];
                return (
                  <div key={grp._id} className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{grp.name}</span>
                      <span className="text-[11px] text-slate-500">
                        {grp.selectionType === 'single' ? 'Choose 1' : `Up to ${grp.maxSelect}`}
                        {grp.required ? ' · Required' : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {grp.options
                        .filter((o) => o.isAvailable)
                        .map((opt) => {
                          const active = chosen.includes(opt.name);
                          return (
                            <button
                              key={opt.name}
                              type="button"
                              onClick={() => toggleModOption(grp, opt.name)}
                              className={`px-3 py-2 text-left text-xs rounded-lg border flex items-center justify-between transition-colors ${
                                active
                                  ? 'border-accent bg-accent-soft text-slate-900 dark:text-slate-100 font-medium'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <span>{opt.name}</span>
                              {opt.priceDelta !== 0 && (
                                <span className="font-mono text-[11px]">
                                  {opt.priceDelta > 0 ? `+${formatMoney(opt.priceDelta)}` : `-${formatMoney(Math.abs(opt.priceDelta))}`}
                                </span>
                              )}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                );
              })}
            <div>
              <label className="block text-xs font-medium mb-1">Special Kitchen Note</label>
              <input
                type="text"
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
                placeholder="Allergies, extra sauce, temperature..."
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModPickerItem(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmModifierSelection}
                className="btn-accent px-4 py-2 text-xs font-medium rounded-lg"
              >
                Add to Ticket
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={recentBillsOpen}
        onClose={() => setRecentBillsOpen(false)}
        title="Recent IRD Invoices & Reprints"
        subtitle="Select any completed order to view or reprint its IRD Tax Invoice."
        maxWidthClass="max-w-2xl"
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
          {recentOrders.map((ord) => (
            <div key={ord._id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {ord.irdInvoiceNumber || ord.orderNumber}{' '}
                  <span className="text-slate-400 font-normal">({ord.orderNumber})</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {ord.customerName} · {ord.paymentMethod} · Printed {ord.printCount ?? 0}x
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-semibold">{formatMoney(ord.totalAmount)}</span>
                <button
                  type="button"
                  onClick={() => {
                    setRecentBillsOpen(false);
                    setOfflineReceipt(null);
                    setActiveBillOrderId(ord._id);
                    setBillModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>View / Print</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </Modal>

      <IrdBillModal
        isOpen={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        orderId={activeBillOrderId}
        initialOrder={offlineReceipt}
        sellerFallback={tenant}
        branchFallback={activeBranch}
      />
    </div>
  );
}
