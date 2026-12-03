import {
  Barcode,
  Boxes,
  CheckCircle2,
  Edit3,
  FolderTree,
  Layers,
  LayoutGrid,
  Minus,
  PackageCheck,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { IrdBillModal } from '../components/billing/IrdBillModal';
import { RetailOperationsTabs } from '../components/retail/RetailOperationsTabs';
import { ImageUploadField } from '../components/ui/ImageUploadField';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { posAddCartItemAction } from '../store/actions';
import { selectActiveBranch, selectActiveBranchId, selectActiveTenant, selectBranches } from '../store/selectors';
import { useCurrency } from '../utils/currency';

type RetailTab =
  | 'dashboard'
  | 'products'
  | 'pos-sale'
  | 'brands'
  | 'bundles'
  | 'categories'
  | 'inventory'
  | 'layout'
  | 'serials'
  | 'returns'
  | 'services'
  | 'warranties'
  | 'settings';

interface RetailItem {
  _id: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  cost: number;
  stockQty: number;
  isAvailable: boolean;
  imageUrl?: string;
  description?: string;
  brandName?: string;
  barcode?: string;
  trackSerials?: boolean;
  warrantyMonths?: number;
}

interface RetailBrandRow {
  _id: string;
  name: string;
  code: string;
  country?: string;
  website?: string;
  supportContact?: string;
  description?: string;
  isActive: boolean;
}

interface RetailBundleRow {
  _id: string;
  name: string;
  sku: string;
  bundlePrice: number;
  compareAtPrice: number;
  description?: string;
  imageUrl?: string;
  isActive: boolean;
  items: Array<{ menuItemId: string; itemName: string; sku: string; qty: number }>;
}

interface CategoryRow {
  _id: string;
  name: string;
  code: string;
  description?: string;
  catalogScope?: 'menu' | 'retail' | 'both';
  isActive: boolean;
}

interface LayoutZoneRow {
  _id: string;
  zoneName: string;
  zoneCode: string;
  zoneType: string;
  aisle: string;
  shelvesCount: number;
  capacityUnits: number;
  assignedCategories: string[];
  assignedSkus: string[];
  notes?: string;
}

interface RetailDashboardData {
  summary: {
    totalProducts: number;
    totalUnitsInStock: number;
    totalValuation: number;
    potentialRetailValue: number;
    lowStockCount: number;
    activeBrands: number;
    activeBundles: number;
    layoutZonesCount: number;
    serialsInStock: number;
    serialsSold: number;
    openReturns: number;
    openServices: number;
    activeWarranties: number;
    openWarrantyClaims: number;
  };
  categoryBreakdown: Array<{ category: string; count: number; stockUnits: number; retailValue: number }>;
  lowStockProducts: RetailItem[];
  recentReturns: Array<{ _id: string; returnNumber: string; customerName: string; refundAmount: number; status: string }>;
  recentServices: Array<{ _id: string; ticketNumber: string; itemName: string; serviceType: string; status: string }>;
}

const TABS: Array<{ id: RetailTab; label: string; icon: ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
  { id: 'products', label: 'Products', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
  { id: 'pos-sale', label: 'Sale via POS', icon: <ShoppingCart className="w-3.5 h-3.5" /> },
  { id: 'brands', label: 'Brands', icon: <Tag className="w-3.5 h-3.5" /> },
  { id: 'bundles', label: 'Bundles', icon: <Boxes className="w-3.5 h-3.5" /> },
  { id: 'categories', label: 'Categories', icon: <FolderTree className="w-3.5 h-3.5" /> },
  { id: 'inventory', label: 'Inventory & Adj', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
  { id: 'layout', label: 'Store Layout', icon: <Layers className="w-3.5 h-3.5" /> },
  { id: 'serials', label: 'Serial Numbers', icon: <Barcode className="w-3.5 h-3.5" /> },
  { id: 'returns', label: 'Retail Returns', icon: <RotateCcw className="w-3.5 h-3.5" /> },
  { id: 'services', label: 'Retail Services', icon: <Wrench className="w-3.5 h-3.5" /> },
  { id: 'warranties', label: 'Warranties', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'settings', label: 'Retail Settings', icon: <Settings className="w-3.5 h-3.5" /> },
];

export function RetailPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const activeBranch = useAppSelector(selectActiveBranch);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const { format } = useCurrency();

  const [tab, setTab] = useState<RetailTab>('dashboard');
  const [dashboard, setDashboard] = useState<RetailDashboardData | null>(null);
  const [items, setItems] = useState<RetailItem[]>([]);
  const [brands, setBrands] = useState<RetailBrandRow[]>([]);
  const [bundles, setBundles] = useState<RetailBundleRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [layoutZones, setLayoutZones] = useState<LayoutZoneRow[]>([]);
  const [availableSerials, setAvailableSerials] = useState<Array<{ _id: string; menuItemId?: string; serialNumber: string }>>([]);

  // Product modal (Create / Edit + ImageUploadField)
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    sku: '',
    category: 'Retail Coffee',
    brandName: '',
    barcode: '',
    price: 25,
    cost: 10,
    stockQty: 20,
    trackSerials: false,
    warrantyMonths: 0,
    description: '',
    imageUrl: '',
    isAvailable: true,
  });

  // Brand modal
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [brandForm, setBrandForm] = useState({ name: '', code: '', country: 'Nepal', supportContact: '', description: '' });

  // Bundle modal
  const [bundleModalOpen, setBundleModalOpen] = useState(false);
  const [bundleForm, setBundleForm] = useState({ name: '', sku: '', bundlePrice: 60, compareAtPrice: 75, description: '', imageUrl: '' });
  const [bundleSelectedItems, setBundleSelectedItems] = useState<Array<{ menuItemId: string; itemName: string; sku: string; qty: number }>>([]);

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catForm, setCatForm] = useState({ name: '', code: '', description: '' });

  // Stock adjustment modal
  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [adjItemId, setAdjItemId] = useState('');
  const [adjDelta, setAdjDelta] = useState(5);
  const [adjReason, setAdjReason] = useState('Physical shelf count');

  // Layout zone modal
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [zoneForm, setZoneForm] = useState({
    zoneName: '',
    zoneCode: '',
    zoneType: 'Wall Bay',
    aisle: 'Aisle 1',
    shelvesCount: 4,
    capacityUnits: 80,
    assignedCategories: 'Retail Coffee',
    notes: '',
  });

  // Quick Retail POS Checkout tab
  const [retailCart, setRetailCart] = useState<Array<{ key: string; menuItemId: string; name: string; sku: string; unitPrice: number; qty: number; serialNumber?: string }>>([]);
  const [posCustomer, setPosCustomer] = useState('Walk-In Retail Guest');
  const [posPaymentMethod, setPosPaymentMethod] = useState('Card');
  const [posBuyerPan, setPosBuyerPan] = useState('');
  const [posSubmitting, setPosSubmitting] = useState(false);
  const [billOrderId, setBillOrderId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const loadAll = () => {
    Promise.all([
      apiClient.get('/retail/dashboard'),
      apiClient.get('/operations/menu', { params: { itemType: 'retail', limit: 120 } }),
      apiClient.get('/retail/brands', { params: { limit: 100 } }),
      apiClient.get('/retail/bundles'),
      apiClient.get('/operations/menu-categories'),
      apiClient.get('/retail/layout-zones'),
      apiClient.get('/retail/serials', { params: { status: 'In Stock', limit: 100 } }),
    ]).then(([dashRes, menuRes, brRes, bndRes, catRes, znRes, snRes]) => {
      setDashboard(dashRes.data);
      setItems(menuRes.data.items ?? []);
      setBrands(brRes.data.items ?? []);
      setBundles(bndRes.data.items ?? []);
      const allCats = (catRes.data.items ?? []) as CategoryRow[];
      setCategories(allCats.filter((c) => c.catalogScope === 'retail' || c.catalogScope === 'both' || c.name.toLowerCase().includes('retail')));
      setLayoutZones(znRes.data.items ?? []);
      setAvailableSerials(snRes.data.items ?? []);
    });
  };

  useEffect(() => {
    loadAll();
  }, [tenant?._id]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3000);
  };

  const openCreateProduct = () => {
    setEditingProductId(null);
    setProdForm({
      name: '',
      sku: `RTL-${Date.now().toString().slice(-4)}`,
      category: categories[0]?.name || 'Retail Coffee',
      brandName: brands[0]?.name || '',
      barcode: '',
      price: 25,
      cost: 10,
      stockQty: 25,
      trackSerials: false,
      warrantyMonths: 0,
      description: '',
      imageUrl: '',
      isAvailable: true,
    });
    setProductModalOpen(true);
  };

  const openEditProduct = (item: RetailItem) => {
    setEditingProductId(item._id);
    setProdForm({
      name: item.name,
      sku: item.sku,
      category: item.category,
      brandName: item.brandName || '',
      barcode: item.barcode || '',
      price: item.price,
      cost: item.cost || 0,
      stockQty: item.stockQty,
      trackSerials: Boolean(item.trackSerials),
      warrantyMonths: item.warrantyMonths || 0,
      description: item.description || '',
      imageUrl: item.imageUrl || '',
      isAvailable: item.isAvailable,
    });
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    const payload = { ...prodForm, itemType: 'retail', kitchenStation: 'Retail Counter' };
    if (editingProductId) {
      await apiClient.patch(`/operations/menu/${editingProductId}`, payload);
      showToast('Retail product updated.');
    } else {
      await apiClient.post('/operations/menu', payload);
      showToast('Retail product added.');
    }
    setProductModalOpen(false);
    loadAll();
  };

  const handleDeleteProduct = async (id: string) => {
    await apiClient.delete(`/operations/menu/${id}`);
    showToast('Retail product removed.');
    loadAll();
  };

  const pushItemToMainPos = (item: RetailItem) => {
    dispatch(
      posAddCartItemAction({
        menuItemId: item._id,
        name: item.name,
        sku: item.sku,
        qty: 1,
        unitPrice: item.price,
        kitchenStation: 'Retail Counter',
      }),
    );
    navigate('/pos');
  };

  const pushBundleToMainPos = (bundle: RetailBundleRow) => {
    dispatch(
      posAddCartItemAction({
        menuItemId: bundle._id,
        name: `${bundle.name} (Bundle)`,
        sku: bundle.sku,
        qty: 1,
        unitPrice: bundle.bundlePrice,
        kitchenStation: 'Retail Counter',
      }),
    );
    navigate('/pos');
  };

  const handleCreateBrand = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/retail/brands', brandForm);
    setBrandModalOpen(false);
    setBrandForm({ name: '', code: '', country: 'Nepal', supportContact: '', description: '' });
    loadAll();
  };

  const handleCreateBundle = async (e: FormEvent) => {
    e.preventDefault();
    if (bundleSelectedItems.length === 0) return;
    await apiClient.post('/retail/bundles', { ...bundleForm, items: bundleSelectedItems });
    setBundleModalOpen(false);
    setBundleForm({ name: '', sku: '', bundlePrice: 60, compareAtPrice: 75, description: '', imageUrl: '' });
    setBundleSelectedItems([]);
    loadAll();
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/menu-categories', {
      ...catForm,
      catalogScope: 'retail',
      kitchenStationDefault: 'Retail Counter',
    });
    setCatModalOpen(false);
    setCatForm({ name: '', code: '', description: '' });
    loadAll();
  };

  const handleStockAdjustment = async (e: FormEvent) => {
    e.preventDefault();
    const id = adjItemId || items[0]?._id;
    if (!id || adjDelta === 0) return;
    await apiClient.post('/retail/stock-adjustment', {
      menuItemId: id,
      qtyChange: adjDelta,
      reason: adjReason,
    });
    setAdjModalOpen(false);
    showToast('Retail stock level adjusted.');
    loadAll();
  };

  const handleCreateZone = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/retail/layout-zones', {
      ...zoneForm,
      assignedCategories: zoneForm.assignedCategories.split(',').map((s) => s.trim()).filter(Boolean),
    });
    setZoneModalOpen(false);
    loadAll();
  };

  const addToRetailCart = (item: RetailItem, serialNumber?: string) => {
    const key = serialNumber ? `${item._id}:${serialNumber}` : item._id;
    setRetailCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) {
        if (serialNumber) return prev; // serialized item is qty 1 per SN
        return prev.map((c, i) => (i === idx ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { key, menuItemId: item._id, name: item.name, sku: item.sku, unitPrice: item.price, qty: 1, serialNumber }];
    });
  };

  const addBundleToRetailCart = (bundle: RetailBundleRow) => {
    const key = `bnd:${bundle._id}`;
    setRetailCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, qty: c.qty + 1 } : c));
      return [...prev, { key, menuItemId: bundle._id, name: `${bundle.name} (Bundle)`, sku: bundle.sku, unitPrice: bundle.bundlePrice, qty: 1 }];
    });
  };

  const retailCartSubtotal = useMemo(() => retailCart.reduce((s, c) => s + c.unitPrice * c.qty, 0), [retailCart]);
  const vatRate = tenant?.vatRate ?? tenant?.taxRate ?? 13;
  const retailCartVat = Number(((retailCartSubtotal * vatRate) / 100).toFixed(2));
  const retailCartTotal = Number((retailCartSubtotal + retailCartVat).toFixed(2));

  const submitRetailPosSale = async (e: FormEvent) => {
    e.preventDefault();
    if (retailCart.length === 0 || !effectiveBranchId) return;
    setPosSubmitting(true);
    try {
      const serialNumbers = retailCart.map((c) => c.serialNumber).filter(Boolean);
      const res = await apiClient.post('/operations/orders', {
        branchId: effectiveBranchId,
        channel: 'Retail POS',
        serviceType: 'Retail Sale',
        customerName: posCustomer || 'Walk-In Retail Guest',
        paymentMethod: posPaymentMethod,
        buyerPan: posBuyerPan || undefined,
        serialNumbers,
        items: retailCart.map((c) => ({
          menuItemId: c.menuItemId,
          name: c.serialNumber ? `${c.name} [SN:${c.serialNumber}]` : c.name,
          sku: c.sku,
          qty: c.qty,
          unitPrice: c.unitPrice,
          kitchenStation: 'Retail Counter',
        })),
      });
      setRetailCart([]);
      setPosBuyerPan('');
      showToast(`Retail sale ${res.data.orderNumber} completed.`);
      loadAll();
      if (res.data?._id) setBillOrderId(res.data._id);
    } finally {
      setPosSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Retail Management"
        subtitle="End-to-end store operations: products, brands, bundles, categories, floor layout, POS sales, serial numbers, RMAs, services, and warranties."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAdjItemId(items[0]?._id ?? '');
                setAdjModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Stock Adjustment</span>
            </button>
            <button
              type="button"
              onClick={openCreateProduct}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Add Retail Product</span>
            </button>
          </div>
        }
      />

      {toast && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              tab === t.id
                ? 'bg-accent text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* 1. DASHBOARD */}
      {tab === 'dashboard' && dashboard && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Retail SKUs</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{dashboard.summary.totalProducts}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Units on Hand</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{dashboard.summary.totalUnitsInStock}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Inventory Cost Value</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">{format(dashboard.summary.totalValuation)}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Potential Retail Value</div>
              <div className="mt-1 text-xl font-semibold text-emerald-600 tabular-nums">{format(dashboard.summary.potentialRetailValue)}</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Serials In Stock / Sold</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {dashboard.summary.serialsInStock} <span className="text-sm text-slate-400">/ {dashboard.summary.serialsSold}</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Open RMAs & Services</div>
              <div className="mt-1 text-2xl font-semibold text-amber-600 tabular-nums">
                {dashboard.summary.openReturns + dashboard.summary.openServices}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="text-sm font-semibold">Category Valuation</div>
              {dashboard.categoryBreakdown.map((c) => (
                <div key={c.category} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-none">
                  <div>
                    <div className="font-medium">{c.category}</div>
                    <div className="text-[11px] text-slate-500">{c.count} SKUs · {c.stockUnits} units</div>
                  </div>
                  <div className="font-semibold tabular-nums">{format(c.retailValue)}</div>
                </div>
              ))}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="text-sm font-semibold">Low Stock Alerts (&le; 10 units)</div>
              {dashboard.lowStockProducts.length === 0 ? (
                <div className="text-xs text-slate-500">All retail SKUs are well stocked.</div>
              ) : (
                dashboard.lowStockProducts.map((p) => (
                  <div key={p._id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-none">
                    <div>
                      <div className="font-medium">{p.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{p.sku}</div>
                    </div>
                    <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 rounded">
                      {p.stockQty} left
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="text-sm font-semibold">Recent Service & RMA Queue</div>
              {dashboard.recentServices.map((srv) => (
                <div key={srv._id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="font-medium">{srv.itemName}</div>
                    <div className="text-[11px] text-slate-500">{srv.ticketNumber} · {srv.serviceType}</div>
                  </div>
                  <span className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded">{srv.status}</span>
                </div>
              ))}
              {dashboard.recentReturns.map((ret) => (
                <div key={ret._id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-none">
                  <div>
                    <div className="font-medium">{ret.customerName} (RMA)</div>
                    <div className="text-[11px] text-slate-500">{ret.returnNumber} · {format(ret.refundAmount)}</div>
                  </div>
                  <span className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded">{ret.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. PRODUCTS MANAGEMENT */}
      {tab === 'products' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <div
              key={item._id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="h-40 bg-slate-100 dark:bg-slate-800 relative">
                  <img
                    src={item.imageUrl || '/src/assets/images/restro_artisan_espresso_1796012070568.jpg'}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 text-[11px] font-medium bg-white/90 dark:bg-slate-900/90 rounded-md">
                    {item.category}
                  </span>
                  {item.trackSerials && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 text-[11px] font-medium bg-sky-600 text-white rounded-md">
                      Serialized
                    </span>
                  )}
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.name}</h3>
                      <div className="text-[11px] font-mono text-slate-500">
                        {item.sku} {item.brandName ? `· ${item.brandName}` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold tabular-nums">{format(item.price)}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">Cost {format(item.cost || 0)}</div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-2">{item.description || 'Packaged retail merchandise.'}</p>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="text-xs text-slate-500 tabular-nums">
                  Stock: <strong className="text-slate-900 dark:text-slate-100">{item.stockQty}</strong>
                  {item.warrantyMonths ? ` · ${item.warrantyMonths}m wrn` : ''}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditProduct(item)}
                    className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                    title="Edit Product & Picture"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProduct(item._id)}
                    className="p-1.5 border border-slate-200 dark:border-slate-700 text-red-600 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30"
                    title="Delete Product"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => pushItemToMainPos(item)}
                    className="btn-accent inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md"
                  >
                    <ShoppingCart className="w-3 h-3" />
                    <span>POS</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3. SALE THROUGH POS */}
      {tab === 'pos-sale' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="text-sm font-semibold">Retail Products & Serialized Units</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {items.map((it) => {
                  const itemSerials = availableSerials.filter((s) => s.menuItemId === it._id);
                  return (
                    <div key={it._id} className="p-3 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center gap-3">
                      <img
                        src={it.imageUrl || '/src/assets/images/restro_artisan_espresso_1796012070568.jpg'}
                        alt={it.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold truncate">{it.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {format(it.price)} · Stock: {it.stockQty}
                        </div>
                        {it.trackSerials && itemSerials.length > 0 ? (
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                addToRetailCart(it, e.target.value);
                                e.target.value = '';
                              }
                            }}
                            className="mt-1.5 w-full px-2 py-1 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                          >
                            <option value="">+ Pick Serial # to Add ({itemSerials.length})</option>
                            {itemSerials.map((sn) => (
                              <option key={sn._id} value={sn.serialNumber}>
                                {sn.serialNumber}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToRetailCart(it)}
                            className="mt-1.5 px-2.5 py-1 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded"
                          >
                            + Add to Retail Sale
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {bundles.length > 0 && (
                <>
                  <div className="text-sm font-semibold pt-2">Retail Bundles</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {bundles.map((bnd) => (
                      <button
                        key={bnd._id}
                        type="button"
                        onClick={() => addBundleToRetailCart(bnd)}
                        className="p-3 text-left border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-xl flex items-center justify-between"
                      >
                        <div>
                          <div className="text-xs font-semibold">{bnd.name}</div>
                          <div className="text-[11px] text-slate-500">{bnd.items.map((x) => `${x.qty}× ${x.itemName}`).join(', ')}</div>
                        </div>
                        <div className="text-xs font-bold tabular-nums">{format(bnd.bundlePrice)}</div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <form onSubmit={submitRetailPosSale} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Retail POS Checkout</h3>
              <span className="text-xs text-slate-500">{retailCart.length} item(s)</span>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {retailCart.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">Select retail products or bundles to check out.</div>
              ) : (
                retailCart.map((c) => (
                  <div key={c.key} className="p-2.5 bg-slate-50 dark:bg-slate-950 rounded-lg text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{c.name}</div>
                      {c.serialNumber && <div className="text-[11px] font-mono text-sky-600">SN: {c.serialNumber}</div>}
                    </div>
                    <div className="flex items-center gap-1">
                      {!c.serialNumber && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setRetailCart((prev) =>
                                prev.map((x) => (x.key === c.key ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0),
                              )
                            }
                            className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center tabular-nums">{c.qty}</span>
                          <button
                            type="button"
                            onClick={() => setRetailCart((prev) => prev.map((x) => (x.key === c.key ? { ...x, qty: x.qty + 1 } : x)))}
                            className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setRetailCart((prev) => prev.filter((x) => x.key !== c.key))}
                        className="p-1 text-red-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="font-semibold tabular-nums">{format(c.unitPrice * c.qty)}</div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Customer Name</label>
                <input type="text" value={posCustomer} onChange={(e) => setPosCustomer(e.target.value)} className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Payment</label>
                  <select value={posPaymentMethod} onChange={(e) => setPosPaymentMethod(e.target.value)} className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                    <option value="Card">Card</option>
                    <option value="Cash">Cash</option>
                    <option value="QR / Wallet">QR / Wallet</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Buyer PAN</label>
                  <input type="text" value={posBuyerPan} onChange={(e) => setPosBuyerPan(e.target.value)} placeholder="Optional" className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl text-xs space-y-1">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span className="tabular-nums">{format(retailCartSubtotal)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">VAT ({vatRate}%)</span><span className="tabular-nums">{format(retailCartVat)}</span></div>
              <div className="flex justify-between text-sm font-bold pt-1 border-t border-slate-200 dark:border-slate-800"><span>Total</span><span className="tabular-nums">{format(retailCartTotal)}</span></div>
            </div>

            <button
              type="submit"
              disabled={posSubmitting || retailCart.length === 0}
              className="btn-accent w-full py-2.5 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {posSubmitting ? 'Processing Sale...' : 'Complete Retail POS Sale & Print IRD Bill'}
            </button>
          </form>
        </div>
      )}

      {/* 4. BRANDS */}
      {tab === 'brands' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Manage partner brands, roasteries, and hardware manufacturers carried in retail stores.</div>
            <button type="button" onClick={() => setBrandModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-3.5 h-3.5" /><span>Add Brand</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {brands.map((br) => (
              <div key={br._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-sm font-semibold">{br.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{br.code} · {br.country || 'Global'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/retail/brands/${br._id}`);
                      loadAll();
                    }}
                    className="p-1 text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-slate-500">{br.description || 'Authorized retail supplier.'}</p>
                {br.supportContact && <div className="text-[11px] text-slate-500">Support: {br.supportContact}</div>}
              </div>
            ))}
          </div>
          <Modal isOpen={brandModalOpen} onClose={() => setBrandModalOpen(false)} title="Add Retail Brand">
            <form onSubmit={handleCreateBrand} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Brand Name</label>
                  <input type="text" required value={brandForm.name} onChange={(e) => setBrandForm({ ...brandForm, name: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Code</label>
                  <input type="text" value={brandForm.code} onChange={(e) => setBrandForm({ ...brandForm, code: e.target.value })} placeholder="e.g. BRV" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Origin Country</label>
                  <input type="text" value={brandForm.country} onChange={(e) => setBrandForm({ ...brandForm, country: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Support Contact</label>
                  <input type="text" value={brandForm.supportContact} onChange={(e) => setBrandForm({ ...brandForm, supportContact: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Description</label>
                <input type="text" value={brandForm.description} onChange={(e) => setBrandForm({ ...brandForm, description: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBrandModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
                <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Brand</button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* 5. BUNDLES */}
      {tab === 'bundles' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Create promotional gift boxes and multi-item retail combos with instant POS checkout.</div>
            <button type="button" onClick={() => setBundleModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-3.5 h-3.5" /><span>Create Bundle</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {bundles.map((bnd) => (
              <div key={bnd._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-sm font-semibold">{bnd.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{bnd.sku}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold tabular-nums">{format(bnd.bundlePrice)}</div>
                    <div className="text-[11px] text-slate-400 line-through tabular-nums">{format(bnd.compareAtPrice)}</div>
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 dark:bg-slate-950 rounded-lg text-xs space-y-1">
                  {bnd.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>{it.itemName}</span>
                      <span className="font-mono">×{it.qty}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between items-center pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/retail/bundles/${bnd._id}`);
                      loadAll();
                    }}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                  <button type="button" onClick={() => pushBundleToMainPos(bnd)} className="btn-accent inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md">
                    <ShoppingCart className="w-3 h-3" /><span>Sell Bundle in POS</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
          <Modal isOpen={bundleModalOpen} onClose={() => setBundleModalOpen(false)} title="Create Retail Bundle">
            <form onSubmit={handleCreateBundle} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Bundle Name</label>
                  <input type="text" required value={bundleForm.name} onChange={(e) => setBundleForm({ ...bundleForm, name: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">SKU</label>
                  <input type="text" value={bundleForm.sku} onChange={(e) => setBundleForm({ ...bundleForm, sku: e.target.value })} placeholder="BND-..." className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Bundle Price</label>
                  <input type="number" step="0.01" value={bundleForm.bundlePrice} onChange={(e) => setBundleForm({ ...bundleForm, bundlePrice: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Compare-At Price</label>
                  <input type="number" step="0.01" value={bundleForm.compareAtPrice} onChange={(e) => setBundleForm({ ...bundleForm, compareAtPrice: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Add Component Products</label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const p = items.find((x) => x._id === e.target.value);
                    if (p) {
                      setBundleSelectedItems((prev) =>
                        prev.some((x) => x.menuItemId === p._id)
                          ? prev.map((x) => (x.menuItemId === p._id ? { ...x, qty: x.qty + 1 } : x))
                          : [...prev, { menuItemId: p._id, itemName: p.name, sku: p.sku, qty: 1 }],
                      );
                    }
                    e.target.value = '';
                  }}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="">Select retail product to include...</option>
                  {items.map((p) => (
                    <option key={p._id} value={p._id}>{p.name} ({format(p.price)})</option>
                  ))}
                </select>
                <div className="mt-2 space-y-1">
                  {bundleSelectedItems.map((it) => (
                    <div key={it.menuItemId} className="flex justify-between text-xs px-2.5 py-1 bg-slate-50 dark:bg-slate-950 rounded">
                      <span>{it.qty}× {it.itemName}</span>
                      <button type="button" onClick={() => setBundleSelectedItems((prev) => prev.filter((x) => x.menuItemId !== it.menuItemId))} className="text-red-600">Remove</button>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBundleModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
                <button type="submit" disabled={bundleSelectedItems.length === 0} className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50">Save Bundle</button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* 6. CATEGORIES */}
      {tab === 'categories' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Organize retail aisles and merchandise groups across storefront and POS.</div>
            <button type="button" onClick={() => setCatModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-3.5 h-3.5" /><span>Add Retail Category</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {categories.map((c) => (
              <div key={c._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex justify-between items-start">
                <div>
                  <div className="text-sm font-semibold">{c.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">{c.code}</div>
                  <div className="text-xs text-slate-500 mt-1">{c.description || 'Retail merchandise group'}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiClient.delete(`/operations/menu-categories/${c._id}`);
                    loadAll();
                  }}
                  className="p-1 text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <Modal isOpen={catModalOpen} onClose={() => setCatModalOpen(false)} title="Add Retail Category">
            <form onSubmit={handleCreateCategory} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Category Name</label>
                <input type="text" required value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} placeholder="e.g. Retail Brewing Gear" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Code</label>
                <input type="text" value={catForm.code} onChange={(e) => setCatForm({ ...catForm, code: e.target.value })} placeholder="RTL-GR" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Description</label>
                <input type="text" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCatModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
                <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Category</button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* 7. INVENTORY & STOCK ADJUSTMENT */}
      {tab === 'inventory' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">SKU / Barcode</th>
                <th className="py-3 px-4">Brand / Category</th>
                <th className="py-3 px-4 text-right">Stock Qty</th>
                <th className="py-3 px-4 text-right">Unit Cost</th>
                <th className="py-3 px-4 text-right">Retail Valuation</th>
                <th className="py-3 px-4 text-right">Adjust</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((it) => (
                <tr key={it._id}>
                  <td className="py-3 px-4 font-medium flex items-center gap-2.5">
                    <img
                      src={it.imageUrl || '/src/assets/images/restro_artisan_espresso_1796012070568.jpg'}
                      alt={it.name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded object-cover"
                    />
                    <span>{it.name}</span>
                  </td>
                  <td className="py-3 px-4 font-mono">
                    <div>{it.sku}</div>
                    <div className="text-[11px] text-slate-500">{it.barcode || '-'}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div>{it.brandName || 'House Brand'}</div>
                    <div className="text-[11px] text-slate-500">{it.category}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums">{it.stockQty}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{format(it.cost || 0)}</td>
                  <td className="py-3 px-4 text-right font-semibold tabular-nums">{format((it.stockQty || 0) * it.price)}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjItemId(it._id);
                        setAdjDelta(5);
                        setAdjModalOpen(true);
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 rounded"
                    >
                      Adjust Stock
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 8. STORE LAYOUT / PLANOGRAM */}
      {tab === 'layout' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">Define store display zones, aisles, shelf counts, and merchandising capacity.</div>
            <button type="button" onClick={() => setZoneModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-3.5 h-3.5" /><span>Add Layout Zone</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {layoutZones.map((zn) => (
              <div key={zn._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-sm font-semibold">{zn.zoneName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{zn.zoneCode} · {zn.zoneType}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/retail/layout-zones/${zn._id}`);
                      loadAll();
                    }}
                    className="p-1 text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg">
                  <div><div className="text-[10px] text-slate-500">Aisle</div><div className="font-medium">{zn.aisle}</div></div>
                  <div><div className="text-[10px] text-slate-500">Shelves</div><div className="font-medium tabular-nums">{zn.shelvesCount}</div></div>
                  <div><div className="text-[10px] text-slate-500">Capacity</div><div className="font-medium tabular-nums">{zn.capacityUnits} u</div></div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {zn.assignedCategories.map((c) => (
                    <span key={c} className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded">{c}</span>
                  ))}
                </div>
                {zn.notes && <div className="text-xs text-slate-500">{zn.notes}</div>}
              </div>
            ))}
          </div>
          <Modal isOpen={zoneModalOpen} onClose={() => setZoneModalOpen(false)} title="Create Store Layout Zone">
            <form onSubmit={handleCreateZone} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Zone Name</label>
                  <input type="text" required value={zoneForm.zoneName} onChange={(e) => setZoneForm({ ...zoneForm, zoneName: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Zone Type</label>
                  <select value={zoneForm.zoneType} onChange={(e) => setZoneForm({ ...zoneForm, zoneType: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {['Wall Bay', 'Island Gondola', 'Checkout Counter', 'Chiller Display', 'Service Desk'].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Aisle</label>
                  <input type="text" value={zoneForm.aisle} onChange={(e) => setZoneForm({ ...zoneForm, aisle: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Capacity (Units)</label>
                  <input type="number" min={1} value={zoneForm.capacityUnits} onChange={(e) => setZoneForm({ ...zoneForm, capacityUnits: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Assigned Categories (comma-separated)</label>
                <input type="text" value={zoneForm.assignedCategories} onChange={(e) => setZoneForm({ ...zoneForm, assignedCategories: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Planogram Notes</label>
                <input type="text" value={zoneForm.notes} onChange={(e) => setZoneForm({ ...zoneForm, notes: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setZoneModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
                <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Zone</button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* 9-13. SERIALS, RETURNS, SERVICES, WARRANTIES, SETTINGS */}
      {(tab === 'serials' || tab === 'returns' || tab === 'services' || tab === 'warranties' || tab === 'settings') && (
        <RetailOperationsTabs activeTab={tab} products={items} onMutated={loadAll} />
      )}

      {/* Product Create / Edit Modal with Image Upload */}
      <Modal
        isOpen={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProductId ? 'Edit Retail Product' : 'Add Retail Product'}
        subtitle="Upload product picture, assign brand, barcode, serial tracking, and warranty coverage."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-3.5">
          <ImageUploadField
            label="Retail Product Picture"
            value={prodForm.imageUrl}
            onChange={(url) => setProdForm((prev) => ({ ...prev, imageUrl: url }))}
            fallbackImage="/src/assets/images/restro_artisan_espresso_1796012070568.jpg"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Product Name</label>
              <input type="text" required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">SKU</label>
              <input type="text" required value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input type="text" value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Brand</label>
              <select value={prodForm.brandName} onChange={(e) => setProdForm({ ...prodForm, brandName: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="">House Brand</option>
                {brands.map((b) => (
                  <option key={b._id} value={b.name}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Selling Price</label>
              <input type="number" step="0.01" required value={prodForm.price} onChange={(e) => setProdForm({ ...prodForm, price: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit Cost</label>
              <input type="number" step="0.01" value={prodForm.cost} onChange={(e) => setProdForm({ ...prodForm, cost: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Opening Stock</label>
              <input type="number" value={prodForm.stockQty} onChange={(e) => setProdForm({ ...prodForm, stockQty: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Barcode</label>
              <input type="text" value={prodForm.barcode} onChange={(e) => setProdForm({ ...prodForm, barcode: e.target.value })} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={prodForm.trackSerials} onChange={(e) => setProdForm({ ...prodForm, trackSerials: e.target.checked })} />
              <span>Track Serial Numbers</span>
            </label>
            <div>
              <label className="block text-xs font-medium mb-1">Warranty (Months)</label>
              <input type="number" min={0} value={prodForm.warrantyMonths} onChange={(e) => setProdForm({ ...prodForm, warrantyMonths: Number(e.target.value) })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea rows={2} value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setProductModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingProductId ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal isOpen={adjModalOpen} onClose={() => setAdjModalOpen(false)} title="Retail Stock Adjustment">
        <form onSubmit={handleStockAdjustment} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Retail Product</label>
            <select value={adjItemId} onChange={(e) => setAdjItemId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {items.map((it) => (
                <option key={it._id} value={it._id}>{it.name} (Current: {it.stockQty})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Qty Delta (+ / -)</label>
              <input type="number" required value={adjDelta} onChange={(e) => setAdjDelta(Number(e.target.value))} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reason</label>
              <input type="text" value={adjReason} onChange={(e) => setAdjReason(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <PackageCheck className="w-3.5 h-3.5" /><span>Apply Adjustment</span>
            </button>
          </div>
        </form>
      </Modal>

      <IrdBillModal
        isOpen={Boolean(billOrderId)}
        onClose={() => setBillOrderId(null)}
        orderId={billOrderId}
        sellerFallback={tenant}
        branchFallback={activeBranch}
      />
    </div>
  );
}
