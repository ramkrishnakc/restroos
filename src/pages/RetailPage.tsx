import type { PaginationMeta } from '@restro/shared';
import {
  Barcode,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FolderTree,
  Layers,
  LayoutGrid,
  Minus,
  PackageCheck,
  Plus,
  Printer,
  RotateCcw,
  Search,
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
import { IrdBillModal, type IrdOrderData } from '../components/billing/IrdBillModal';
import {
  EMPTY_PURCHASE_COMPANY,
  PurchaseCompanyFields,
  type PurchaseCompanyValues,
} from '../components/billing/PurchaseCompanyFields';
import { RetailOperationsTabs } from '../components/retail/RetailOperationsTabs';
import { DataTable } from '../components/ui/DataTable';
import { ImageUploadField } from '../components/ui/ImageUploadField';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { isFeatureHidden } from '../config/hiddenFeatures';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { posAddCartItemAction } from '../store/actions';
import {
  selectActiveBranch,
  selectActiveBranchId,
  selectActiveTenant,
  selectBranches,
} from '../store/selectors';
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
  categoryBreakdown: Array<{
    category: string;
    count: number;
    stockUnits: number;
    retailValue: number;
  }>;
  lowStockProducts: RetailItem[];
  recentReturns: Array<{
    _id: string;
    returnNumber: string;
    customerName: string;
    refundAmount: number;
    status: string;
  }>;
  recentServices: Array<{
    _id: string;
    ticketNumber: string;
    itemName: string;
    serviceType: string;
    status: string;
  }>;
}

const TABS: Array<{ id: RetailTab; label: string; icon: ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
  { id: 'products', label: 'Products', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
  { id: 'pos-sale', label: 'Sale via POS', icon: <ShoppingCart className="w-3.5 h-3.5" /> },
  { id: 'brands', label: 'Brands', icon: <Tag className="w-3.5 h-3.5" /> },
  { id: 'bundles', label: 'Bundles', icon: <Boxes className="w-3.5 h-3.5" /> },
  { id: 'categories', label: 'Categories', icon: <FolderTree className="w-3.5 h-3.5" /> },
  {
    id: 'inventory',
    label: 'Inventory & Adj',
    icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
  },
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
  const [availableSerials, setAvailableSerials] = useState<
    Array<{ _id: string; menuItemId?: string; serialNumber: string }>
  >([]);
  const [reloadTick, setReloadTick] = useState(0);

  // Tab 2: Products server-side search/filter/sort/pagination
  const [pagedProducts, setPagedProducts] = useState<RetailItem[]>([]);
  const [productsMeta, setProductsMeta] = useState<PaginationMeta>();
  const [productsLoading, setProductsLoading] = useState(false);
  const [prodPage, setProdPage] = useState(1);
  const [prodSearch, setProdSearch] = useState('');
  const [prodCatFilter, setProdCatFilter] = useState('All');
  const [prodSort, setProdSort] = useState('createdAt:desc');

  // Tab 3: Sale via POS client-side search/filter/sort/pagination
  const [posSearch, setPosSearch] = useState('');
  const [posCatFilter, setPosCatFilter] = useState('All');
  const [posSort, setPosSort] = useState('name:asc');
  const [posPage, setPosPage] = useState(1);

  // Tab 4: Brands server-side search/filter/sort/pagination
  const [pagedBrands, setPagedBrands] = useState<RetailBrandRow[]>([]);
  const [brandsMeta, setBrandsMeta] = useState<PaginationMeta>();
  const [brandsLoading, setBrandsLoading] = useState(false);
  const [brandsPage, setBrandsPage] = useState(1);
  const [brandsSearch, setBrandsSearch] = useState('');
  const [brandsStatusFilter, setBrandsStatusFilter] = useState('All');
  const [brandsSort, setBrandsSort] = useState('name:asc');

  // Tab 5: Bundles server-side search/filter/sort/pagination
  const [pagedBundles, setPagedBundles] = useState<RetailBundleRow[]>([]);
  const [bundlesMeta, setBundlesMeta] = useState<PaginationMeta>();
  const [bundlesLoading, setBundlesLoading] = useState(false);
  const [bundlesPage, setBundlesPage] = useState(1);
  const [bundlesSearch, setBundlesSearch] = useState('');
  const [bundlesStatusFilter, setBundlesStatusFilter] = useState('All');
  const [bundlesSort, setBundlesSort] = useState('createdAt:desc');

  // Tab 6: Categories client-side search/filter/sort/pagination
  const [catSearch, setCatSearch] = useState('');
  const [catStatusFilter, setCatStatusFilter] = useState('All');
  const [catSort, setCatSort] = useState('name:asc');
  const [catPage, setCatPage] = useState(1);

  // Tab 7: Inventory server-side DataTable search/filter/sort/pagination
  const [invItems, setInvItems] = useState<RetailItem[]>([]);
  const [invMeta, setInvMeta] = useState<PaginationMeta>();
  const [invLoading, setInvLoading] = useState(false);
  const [invPage, setInvPage] = useState(1);
  const [invSearch, setInvSearch] = useState('');
  const [invAvailFilter, setInvAvailFilter] = useState('All');
  const [invSortBy, setInvSortBy] = useState('name');
  const [invSortOrder, setInvSortOrder] = useState<'asc' | 'desc'>('asc');

  // Tab 8: Layout zones server-side search/filter/sort/pagination
  const [pagedZones, setPagedZones] = useState<LayoutZoneRow[]>([]);
  const [zonesMeta, setZonesMeta] = useState<PaginationMeta>();
  const [zonesLoading, setZonesLoading] = useState(false);
  const [zonesPage, setZonesPage] = useState(1);
  const [zonesSearch, setZonesSearch] = useState('');
  const [zonesTypeFilter, setZonesTypeFilter] = useState('All');
  const [zonesSort, setZonesSort] = useState('zoneCode:asc');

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
  const [brandForm, setBrandForm] = useState({
    name: '',
    code: '',
    country: 'Nepal',
    supportContact: '',
    description: '',
  });

  // Bundle modal
  const [bundleModalOpen, setBundleModalOpen] = useState(false);
  const [bundleForm, setBundleForm] = useState({
    name: '',
    sku: '',
    bundlePrice: 60,
    compareAtPrice: 75,
    description: '',
    imageUrl: '',
  });
  const [bundleSelectedItems, setBundleSelectedItems] = useState<
    Array<{ menuItemId: string; itemName: string; sku: string; qty: number }>
  >([]);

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
  const [retailCart, setRetailCart] = useState<
    Array<{
      key: string;
      menuItemId: string;
      name: string;
      sku: string;
      unitPrice: number;
      qty: number;
      serialNumber?: string;
    }>
  >([]);
  const [posCustomer, setPosCustomer] = useState('Walk-In Retail Guest');
  const [posPaymentMethod, setPosPaymentMethod] = useState('Card');
  const [posBuyerPan, setPosBuyerPan] = useState('');
  const [posBuyerAddress, setPosBuyerAddress] = useState('');
  const [posInvoiceType, setPosInvoiceType] = useState<'TAX INVOICE' | 'ABBREVIATED TAX INVOICE'>('TAX INVOICE');
  const [posCompanyDetails, setPosCompanyDetails] = useState<PurchaseCompanyValues>({
    ...EMPTY_PURCHASE_COMPANY,
  });
  const [posSubmitting, setPosSubmitting] = useState(false);
  const [billOrderId, setBillOrderId] = useState<string | null>(null);
  const [retailEstimateOrder, setRetailEstimateOrder] = useState<IrdOrderData | null>(null);
  const [toast, setToast] = useState('');

  const loadAll = () => {
    Promise.all([
      apiClient.get('/retail/dashboard'),
      apiClient.get('/operations/menu', { params: { itemType: 'retail', limit: 120 } }),
      apiClient.get('/retail/brands', { params: { limit: 100 } }),
      apiClient.get('/retail/bundles', { params: { limit: 100 } }),
      apiClient.get('/operations/menu-categories', { params: { limit: 100 } }),
      apiClient.get('/retail/serials', { params: { status: 'In Stock', limit: 100 } }),
    ]).then(([dashRes, menuRes, brRes, bndRes, catRes, snRes]) => {
      setDashboard(dashRes.data);
      setItems(menuRes.data.items ?? []);
      setBrands(brRes.data.items ?? []);
      setBundles(bndRes.data.items ?? []);
      const allCats = (catRes.data.items ?? []) as CategoryRow[];
      setCategories(
        allCats.filter(
          c =>
            c.catalogScope === 'retail' ||
            c.catalogScope === 'both' ||
            c.name.toLowerCase().includes('retail')
        )
      );
      setAvailableSerials(snRes.data.items ?? []);
      setReloadTick(t => t + 1);
    });
  };

  useEffect(() => {
    loadAll();
  }, [tenant?._id]);

  // Paginated Products tab
  useEffect(() => {
    if (tab !== 'products') return;
    setProductsLoading(true);
    const [sortBy, sortOrder] = prodSort.split(':');
    apiClient
      .get('/operations/menu', {
        params: {
          itemType: 'retail',
          page: prodPage,
          limit: 9,
          search: prodSearch || undefined,
          category: prodCatFilter !== 'All' ? prodCatFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then(res => {
        setPagedProducts(res.data.items ?? []);
        setProductsMeta(res.data.meta);
      })
      .finally(() => setProductsLoading(false));
  }, [tab, tenant?._id, reloadTick, prodPage, prodSearch, prodCatFilter, prodSort]);

  // Paginated Brands tab
  useEffect(() => {
    if (tab !== 'brands') return;
    setBrandsLoading(true);
    const [sortBy, sortOrder] = brandsSort.split(':');
    apiClient
      .get('/retail/brands', {
        params: {
          page: brandsPage,
          limit: 9,
          search: brandsSearch || undefined,
          status: brandsStatusFilter !== 'All' ? brandsStatusFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then(res => {
        setPagedBrands(res.data.items ?? []);
        setBrandsMeta(res.data.meta);
      })
      .finally(() => setBrandsLoading(false));
  }, [tab, tenant?._id, reloadTick, brandsPage, brandsSearch, brandsStatusFilter, brandsSort]);

  // Paginated Bundles tab
  useEffect(() => {
    if (tab !== 'bundles') return;
    setBundlesLoading(true);
    const [sortBy, sortOrder] = bundlesSort.split(':');
    apiClient
      .get('/retail/bundles', {
        params: {
          page: bundlesPage,
          limit: 9,
          search: bundlesSearch || undefined,
          status: bundlesStatusFilter !== 'All' ? bundlesStatusFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then(res => {
        setPagedBundles(res.data.items ?? []);
        setBundlesMeta(res.data.meta);
      })
      .finally(() => setBundlesLoading(false));
  }, [tab, tenant?._id, reloadTick, bundlesPage, bundlesSearch, bundlesStatusFilter, bundlesSort]);

  // Paginated Inventory tab
  useEffect(() => {
    if (tab !== 'inventory') return;
    setInvLoading(true);
    apiClient
      .get('/operations/menu', {
        params: {
          itemType: 'retail',
          page: invPage,
          limit: 10,
          search: invSearch || undefined,
          availability:
            invAvailFilter === 'Available'
              ? 'available'
              : invAvailFilter === 'Unavailable'
                ? 'unavailable'
                : undefined,
          sortBy: invSortBy,
          sortOrder: invSortOrder,
        },
      })
      .then(res => {
        setInvItems(res.data.items ?? []);
        setInvMeta(res.data.meta);
      })
      .finally(() => setInvLoading(false));
  }, [tab, tenant?._id, reloadTick, invPage, invSearch, invAvailFilter, invSortBy, invSortOrder]);

  // Paginated Layout Zones tab
  useEffect(() => {
    if (tab !== 'layout') return;
    setZonesLoading(true);
    const [sortBy, sortOrder] = zonesSort.split(':');
    apiClient
      .get('/retail/layout-zones', {
        params: {
          page: zonesPage,
          limit: 9,
          search: zonesSearch || undefined,
          category: zonesTypeFilter !== 'All' ? zonesTypeFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then(res => {
        setPagedZones(res.data.items ?? []);
        setZonesMeta(res.data.meta);
      })
      .finally(() => setZonesLoading(false));
  }, [tab, tenant?._id, reloadTick, zonesPage, zonesSearch, zonesTypeFilter, zonesSort]);

  const handleInvSort = (field: string) => {
    if (invSortBy === field) {
      setInvSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setInvSortBy(field);
      setInvSortOrder('asc');
    }
    setInvPage(1);
  };

  // Client-side filtered/sorted/paginated Sale via POS products & bundles
  const POS_PAGE_SIZE = 8;
  const filteredPosItems = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    const list = items.filter(it => {
      if (posCatFilter !== 'All' && it.category !== posCatFilter) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q) ||
        (it.brandName ?? '').toLowerCase().includes(q) ||
        (it.barcode ?? '').toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
      );
    });
    const [field, dir] = posSort.split(':');
    const mult = dir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (field === 'price') return (a.price - b.price) * mult;
      if (field === 'stockQty') return (a.stockQty - b.stockQty) * mult;
      return a.name.localeCompare(b.name) * mult;
    });
  }, [items, posSearch, posCatFilter, posSort]);

  const posTotalPages = Math.max(1, Math.ceil(filteredPosItems.length / POS_PAGE_SIZE));
  const pagedPosItems = filteredPosItems.slice(
    (posPage - 1) * POS_PAGE_SIZE,
    posPage * POS_PAGE_SIZE
  );

  const filteredPosBundles = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    if (!q) return bundles;
    return bundles.filter(
      b =>
        b.name.toLowerCase().includes(q) ||
        b.sku.toLowerCase().includes(q) ||
        b.items.some(x => x.itemName.toLowerCase().includes(q))
    );
  }, [bundles, posSearch]);

  // Client-side filtered/sorted/paginated Categories
  const CAT_PAGE_SIZE = 9;
  const filteredCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    const list = categories.filter(c => {
      if (catStatusFilter === 'Active' && !c.isActive) return false;
      if (catStatusFilter === 'Inactive' && c.isActive) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.description ?? '').toLowerCase().includes(q)
      );
    });
    const [field, dir] = catSort.split(':');
    const mult = dir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (field === 'code') return a.code.localeCompare(b.code) * mult;
      return a.name.localeCompare(b.name) * mult;
    });
  }, [categories, catSearch, catStatusFilter, catSort]);

  const catTotalPages = Math.max(1, Math.ceil(filteredCategories.length / CAT_PAGE_SIZE));
  const pagedCategories = filteredCategories.slice(
    (catPage - 1) * CAT_PAGE_SIZE,
    catPage * CAT_PAGE_SIZE
  );

  const retailCategoryOptions = useMemo(() => {
    const set = new Set<string>(categories.map(c => c.name));
    items.forEach(it => {
      if (it.category) set.add(it.category);
    });
    return ['All', ...Array.from(set).sort()];
  }, [categories, items]);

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
      })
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
      })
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
    setBundleForm({
      name: '',
      sku: '',
      bundlePrice: 60,
      compareAtPrice: 75,
      description: '',
      imageUrl: '',
    });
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
      assignedCategories: zoneForm.assignedCategories
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
    });
    setZoneModalOpen(false);
    loadAll();
  };

  const addToRetailCart = (item: RetailItem, serialNumber?: string) => {
    const key = serialNumber ? `${item._id}:${serialNumber}` : item._id;
    setRetailCart(prev => {
      const idx = prev.findIndex(c => c.key === key);
      if (idx >= 0) {
        if (serialNumber) return prev; // serialized item is qty 1 per SN
        return prev.map((c, i) => (i === idx ? { ...c, qty: c.qty + 1 } : c));
      }
      return [
        ...prev,
        {
          key,
          menuItemId: item._id,
          name: item.name,
          sku: item.sku,
          unitPrice: item.price,
          qty: 1,
          serialNumber,
        },
      ];
    });
  };

  const addBundleToRetailCart = (bundle: RetailBundleRow) => {
    const key = `bnd:${bundle._id}`;
    setRetailCart(prev => {
      const idx = prev.findIndex(c => c.key === key);
      if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, qty: c.qty + 1 } : c));
      return [
        ...prev,
        {
          key,
          menuItemId: bundle._id,
          name: `${bundle.name} (Bundle)`,
          sku: bundle.sku,
          unitPrice: bundle.bundlePrice,
          qty: 1,
        },
      ];
    });
  };

  const retailCartSubtotal = useMemo(
    () => retailCart.reduce((s, c) => s + c.unitPrice * c.qty, 0),
    [retailCart]
  );
  const vatRate = tenant?.vatRate ?? tenant?.taxRate ?? 13;
  const retailCartVat = Number(((retailCartSubtotal * vatRate) / 100).toFixed(2));
  const retailCartTotal = Number((retailCartSubtotal + retailCartVat).toFixed(2));

  const openRetailEstimatedBill = () => {
    if (retailCart.length === 0) return;
    setBillOrderId(null);
    setRetailEstimateOrder({
      orderNumber: `EST-${Date.now().toString().slice(-5)}`,
      fiscalYear: tenant?.fiscalYear || '2083/84',
      invoiceType: posInvoiceType,
      createdAt: new Date().toISOString(),
      channel: 'Retail POS',
      serviceType: 'Retail Sale',
      customerName: posCustomer || 'Walk-In Retail Guest',
      buyerPan: posBuyerPan.trim() || posCompanyDetails.companyPanVat.trim() || undefined,
      buyerAddress: posBuyerAddress.trim() || posCompanyDetails.companyAddress.trim() || undefined,
      companyName: posCompanyDetails.companyName.trim() || undefined,
      companyNumber: posCompanyDetails.companyNumber.trim() || undefined,
      companyAddress: posCompanyDetails.companyAddress.trim() || undefined,
      companyDetailAddress: posCompanyDetails.companyDetailAddress.trim() || undefined,
      companyPanVat: posCompanyDetails.companyPanVat.trim() || undefined,
      companyContactPerson: posCompanyDetails.companyContactPerson.trim() || undefined,
      companyContactPhone: posCompanyDetails.companyContactPhone.trim() || undefined,
      paymentMethod: posPaymentMethod,
      paymentStatus: 'Pending',
      items: retailCart.map(c => ({
        menuItemId: c.menuItemId,
        name: c.serialNumber ? `${c.name} [SN:${c.serialNumber}]` : c.name,
        sku: c.sku,
        qty: c.qty,
        unitPrice: c.unitPrice,
        kitchenStation: 'Retail Counter',
      })),
      subtotal: retailCartSubtotal,
      discountAmount: 0,
      serviceChargeAmount: 0,
      taxableAmount: retailCartSubtotal,
      nonTaxableAmount: 0,
      vatRate,
      taxAmount: retailCartVat,
      tipAmount: 0,
      totalAmount: retailCartTotal,
      isEstimatePreview: true,
    });
  };

  const submitRetailPosSale = async (e: FormEvent) => {
    e.preventDefault();
    if (retailCart.length === 0 || !effectiveBranchId) return;
    setPosSubmitting(true);
    try {
      const serialNumbers = retailCart.map(c => c.serialNumber).filter(Boolean);
      const res = await apiClient.post('/operations/orders', {
        branchId: effectiveBranchId,
        channel: 'Retail POS',
        serviceType: 'Retail Sale',
        customerName: posCustomer || 'Walk-In Retail Guest',
        paymentMethod: posPaymentMethod,
        invoiceType: posInvoiceType,
        buyerPan: posBuyerPan.trim() || posCompanyDetails.companyPanVat.trim() || undefined,
        buyerAddress: posBuyerAddress.trim() || posCompanyDetails.companyAddress.trim() || undefined,
        companyName: posCompanyDetails.companyName.trim() || undefined,
        companyNumber: posCompanyDetails.companyNumber.trim() || undefined,
        companyAddress: posCompanyDetails.companyAddress.trim() || undefined,
        companyDetailAddress: posCompanyDetails.companyDetailAddress.trim() || undefined,
        companyPanVat: posCompanyDetails.companyPanVat.trim() || undefined,
        companyContactPerson: posCompanyDetails.companyContactPerson.trim() || undefined,
        companyContactPhone: posCompanyDetails.companyContactPhone.trim() || undefined,
        serialNumbers,
        items: retailCart.map(c => ({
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
      setPosBuyerAddress('');
      setPosCompanyDetails({ ...EMPTY_PURCHASE_COMPANY });
      setRetailEstimateOrder(null);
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
        {TABS.map(t => (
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
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {dashboard.summary.totalProducts}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Units on Hand</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {dashboard.summary.totalUnitsInStock}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Inventory Cost Value</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {format(dashboard.summary.totalValuation)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Potential Retail Value</div>
              <div className="mt-1 text-xl font-semibold text-emerald-600 tabular-nums">
                {format(dashboard.summary.potentialRetailValue)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-500">Serials In Stock / Sold</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">
                {dashboard.summary.serialsInStock}{' '}
                <span className="text-sm text-slate-400">/ {dashboard.summary.serialsSold}</span>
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
              {dashboard.categoryBreakdown.map(c => (
                <div
                  key={c.category}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-none"
                >
                  <div>
                    <div className="font-medium">{c.category}</div>
                    <div className="text-[11px] text-slate-500">
                      {c.count} SKUs · {c.stockUnits} units
                    </div>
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
                dashboard.lowStockProducts.map(p => (
                  <div
                    key={p._id}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-none"
                  >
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
              {dashboard.recentServices.map(srv => (
                <div
                  key={srv._id}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800"
                >
                  <div>
                    <div className="font-medium">{srv.itemName}</div>
                    <div className="text-[11px] text-slate-500">
                      {srv.ticketNumber} · {srv.serviceType}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded">
                    {srv.status}
                  </span>
                </div>
              ))}
              {dashboard.recentReturns.map(ret => (
                <div
                  key={ret._id}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-none"
                >
                  <div>
                    <div className="font-medium">{ret.customerName} (RMA)</div>
                    <div className="text-[11px] text-slate-500">
                      {ret.returnNumber} · {format(ret.refundAmount)}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded">
                    {ret.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. PRODUCTS MANAGEMENT */}
      {tab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={prodSearch}
                  onChange={e => {
                    setProdSearch(e.target.value);
                    setProdPage(1);
                  }}
                  placeholder="Search product, SKU, brand, barcode..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <select
                value={prodCatFilter}
                onChange={e => {
                  setProdCatFilter(e.target.value);
                  setProdPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {retailCategoryOptions.map(cat => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? 'All Categories' : cat}
                  </option>
                ))}
              </select>
              <select
                value={prodSort}
                onChange={e => {
                  setProdSort(e.target.value);
                  setProdPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="createdAt:desc">Sort: Newest</option>
                <option value="name:asc">Sort: Name (A–Z)</option>
                <option value="name:desc">Sort: Name (Z–A)</option>
                <option value="price:asc">Sort: Price (Low–High)</option>
                <option value="price:desc">Sort: Price (High–Low)</option>
                <option value="stockQty:asc">Sort: Low Stock First</option>
              </select>
            </div>
            <button
              type="button"
              onClick={openCreateProduct}
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Retail Product</span>
            </button>
          </div>

          {productsLoading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              Loading retail products...
            </div>
          ) : pagedProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No retail products match your filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pagedProducts.map(item => (
                <div
                  key={item._id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="h-40 bg-slate-100 dark:bg-slate-800 relative">
                      <img
                        src={
                          item.imageUrl ||
                          '/src/assets/images/restro_artisan_espresso_1796012070568.jpg'
                        }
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
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {item.name}
                          </h3>
                          <div className="text-[11px] font-mono text-slate-500">
                            {item.sku} {item.brandName ? `· ${item.brandName}` : ''}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold tabular-nums">{format(item.price)}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            Cost {format(item.cost || 0)}
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 line-clamp-2">
                        {item.description || 'Packaged retail merchandise.'}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="text-xs text-slate-500 tabular-nums">
                      Stock:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {item.stockQty}
                      </strong>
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
                      {!isFeatureHidden('/pos') && (
                        <button
                          type="button"
                          onClick={() => pushItemToMainPos(item)}
                          className="btn-accent inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md"
                        >
                          <ShoppingCart className="w-3 h-3" />
                          <span>POS</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {productsMeta && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page{' '}
                <strong className="text-slate-900 dark:text-slate-100">{productsMeta.page}</strong>{' '}
                of{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {productsMeta.totalPages}
                </strong>{' '}
                ·{' '}
                <strong className="text-slate-900 dark:text-slate-100">{productsMeta.total}</strong>{' '}
                total products
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={productsMeta.page <= 1}
                  onClick={() => setProdPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={productsMeta.page >= productsMeta.totalPages}
                  onClick={() => setProdPage(p => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. SALE THROUGH POS */}
      {tab === 'pos-sale' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold">Retail Products & Serialized Units</div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-48">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={posSearch}
                      onChange={e => {
                        setPosSearch(e.target.value);
                        setPosPage(1);
                      }}
                      placeholder="Search product or SKU..."
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                  <select
                    value={posCatFilter}
                    onChange={e => {
                      setPosCatFilter(e.target.value);
                      setPosPage(1);
                    }}
                    className="px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {retailCategoryOptions.map(cat => (
                      <option key={cat} value={cat}>
                        {cat === 'All' ? 'All Categories' : cat}
                      </option>
                    ))}
                  </select>
                  <select
                    value={posSort}
                    onChange={e => {
                      setPosSort(e.target.value);
                      setPosPage(1);
                    }}
                    className="px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="name:asc">Sort: Name (A–Z)</option>
                    <option value="name:desc">Sort: Name (Z–A)</option>
                    <option value="price:asc">Sort: Price (Low–High)</option>
                    <option value="price:desc">Sort: Price (High–Low)</option>
                    <option value="stockQty:desc">Sort: Highest Stock</option>
                  </select>
                </div>
              </div>
              {pagedPosItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No retail products match your search.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {pagedPosItems.map(it => {
                    const itemSerials = availableSerials.filter(s => s.menuItemId === it._id);
                    return (
                      <div
                        key={it._id}
                        className="p-3 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center gap-3"
                      >
                        <img
                          src={
                            it.imageUrl ||
                            '/src/assets/images/restro_artisan_espresso_1796012070568.jpg'
                          }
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
                              onChange={e => {
                                if (e.target.value) {
                                  addToRetailCart(it, e.target.value);
                                  e.target.value = '';
                                }
                              }}
                              className="mt-1.5 w-full px-2 py-1 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                            >
                              <option value="">
                                + Pick Serial # to Add ({itemSerials.length})
                              </option>
                              {itemSerials.map(sn => (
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
              )}

              {filteredPosItems.length > POS_PAGE_SIZE && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                  <span className="tabular-nums">
                    Page <strong className="text-slate-900 dark:text-slate-100">{posPage}</strong>{' '}
                    of{' '}
                    <strong className="text-slate-900 dark:text-slate-100">{posTotalPages}</strong>{' '}
                    ·{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {filteredPosItems.length}
                    </strong>{' '}
                    items
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={posPage <= 1}
                      onClick={() => setPosPage(p => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      disabled={posPage >= posTotalPages}
                      onClick={() => setPosPage(p => Math.min(posTotalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {filteredPosBundles.length > 0 && (
                <>
                  <div className="text-sm font-semibold pt-2">Retail Bundles</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {filteredPosBundles.map(bnd => (
                      <button
                        key={bnd._id}
                        type="button"
                        onClick={() => addBundleToRetailCart(bnd)}
                        className="p-3 text-left border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-xl flex items-center justify-between"
                      >
                        <div>
                          <div className="text-xs font-semibold">{bnd.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {bnd.items.map(x => `${x.qty}× ${x.itemName}`).join(', ')}
                          </div>
                        </div>
                        <div className="text-xs font-bold tabular-nums">
                          {format(bnd.bundlePrice)}
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <form
            onSubmit={submitRetailPosSale}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Retail POS Checkout</h3>
              <span className="text-xs text-slate-500">{retailCart.length} item(s)</span>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {retailCart.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  Select retail products or bundles to check out.
                </div>
              ) : (
                retailCart.map(c => (
                  <div
                    key={c.key}
                    className="p-2.5 bg-slate-50 dark:bg-slate-950 rounded-lg text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{c.name}</div>
                      {c.serialNumber && (
                        <div className="text-[11px] font-mono text-sky-600">
                          SN: {c.serialNumber}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {!c.serialNumber && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setRetailCart(prev =>
                                prev
                                  .map(x => (x.key === c.key ? { ...x, qty: x.qty - 1 } : x))
                                  .filter(x => x.qty > 0)
                              )
                            }
                            className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center tabular-nums">{c.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRetailCart(prev =>
                                prev.map(x => (x.key === c.key ? { ...x, qty: x.qty + 1 } : x))
                              )
                            }
                            className="p-1 border border-slate-200 dark:border-slate-700 rounded"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setRetailCart(prev => prev.filter(x => x.key !== c.key))}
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
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={posCustomer}
                  onChange={e => setPosCustomer(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Payment
                  </label>
                  <select
                    value={posPaymentMethod}
                    onChange={e => setPosPaymentMethod(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="Card">Card</option>
                    <option value="Cash">Cash</option>
                    <option value="QR / Wallet">QR / Wallet</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Buyer PAN
                  </label>
                  <input
                    type="text"
                    value={posBuyerPan}
                    onChange={e => setPosBuyerPan(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Buyer Address
                  </label>
                  <input
                    type="text"
                    value={posBuyerAddress}
                    onChange={e => setPosBuyerAddress(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Invoice Type
                  </label>
                  <select
                    value={posInvoiceType}
                    onChange={e =>
                      setPosInvoiceType(e.target.value as 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE')
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="TAX INVOICE">Tax Invoice</option>
                    <option value="ABBREVIATED TAX INVOICE">Abbreviated</option>
                  </select>
                </div>
              </div>

              <PurchaseCompanyFields
                value={posCompanyDetails}
                onChange={setPosCompanyDetails}
                compact
              />
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="tabular-nums">{format(retailCartSubtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">VAT ({vatRate}%)</span>
                <span className="tabular-nums">{format(retailCartVat)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold pt-1 border-t border-slate-200 dark:border-slate-800">
                <span>Total</span>
                <span className="tabular-nums">{format(retailCartTotal)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={posSubmitting || retailCart.length === 0}
                onClick={openRetailEstimatedBill}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Estimated Bill (58mm / 80mm / A4)</span>
              </button>
              <button
                type="submit"
                disabled={posSubmitting || retailCart.length === 0}
                className="btn-accent w-full py-2.5 text-xs font-medium rounded-lg disabled:opacity-50"
              >
                {posSubmitting ? 'Processing Sale...' : 'Complete Retail POS Sale & Print Bill'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 4. BRANDS */}
      {tab === 'brands' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={brandsSearch}
                  onChange={e => {
                    setBrandsSearch(e.target.value);
                    setBrandsPage(1);
                  }}
                  placeholder="Search brand name, code, country..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Active', 'Inactive'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setBrandsStatusFilter(st);
                      setBrandsPage(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      brandsStatusFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={brandsSort}
                onChange={e => {
                  setBrandsSort(e.target.value);
                  setBrandsPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Sort: Name (A–Z)</option>
                <option value="name:desc">Sort: Name (Z–A)</option>
                <option value="country:asc">Sort: Country</option>
                <option value="createdAt:desc">Sort: Newest</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setBrandModalOpen(true)}
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Brand</span>
            </button>
          </div>
          {brandsLoading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              Loading brands...
            </div>
          ) : pagedBrands.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No partner brands match your filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {pagedBrands.map(br => (
                <div
                  key={br._id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-sm font-semibold">{br.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {br.code} · {br.country || 'Global'}
                      </div>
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
                  <p className="text-xs text-slate-500">
                    {br.description || 'Authorized retail supplier.'}
                  </p>
                  {br.supportContact && (
                    <div className="text-[11px] text-slate-500">Support: {br.supportContact}</div>
                  )}
                </div>
              ))}
            </div>
          )}
          {brandsMeta && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page{' '}
                <strong className="text-slate-900 dark:text-slate-100">{brandsMeta.page}</strong> of{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {brandsMeta.totalPages}
                </strong>{' '}
                · <strong className="text-slate-900 dark:text-slate-100">{brandsMeta.total}</strong>{' '}
                total brands
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={brandsMeta.page <= 1}
                  onClick={() => setBrandsPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={brandsMeta.page >= brandsMeta.totalPages}
                  onClick={() => setBrandsPage(p => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <Modal
            isOpen={brandModalOpen}
            onClose={() => setBrandModalOpen(false)}
            title="Add Retail Brand"
          >
            <form onSubmit={handleCreateBrand} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Brand Name</label>
                  <input
                    type="text"
                    required
                    value={brandForm.name}
                    onChange={e => setBrandForm({ ...brandForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Code</label>
                  <input
                    type="text"
                    value={brandForm.code}
                    onChange={e => setBrandForm({ ...brandForm, code: e.target.value })}
                    placeholder="e.g. BRV"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Origin Country</label>
                  <input
                    type="text"
                    value={brandForm.country}
                    onChange={e => setBrandForm({ ...brandForm, country: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Support Contact</label>
                  <input
                    type="text"
                    value={brandForm.supportContact}
                    onChange={e => setBrandForm({ ...brandForm, supportContact: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Description</label>
                <input
                  type="text"
                  value={brandForm.description}
                  onChange={e => setBrandForm({ ...brandForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBrandModalOpen(false)}
                  className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-accent px-4 py-2 text-xs font-medium rounded-lg"
                >
                  Save Brand
                </button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* 5. BUNDLES */}
      {tab === 'bundles' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={bundlesSearch}
                  onChange={e => {
                    setBundlesSearch(e.target.value);
                    setBundlesPage(1);
                  }}
                  placeholder="Search bundle name or SKU..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Active', 'Inactive'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setBundlesStatusFilter(st);
                      setBundlesPage(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      bundlesStatusFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={bundlesSort}
                onChange={e => {
                  setBundlesSort(e.target.value);
                  setBundlesPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="createdAt:desc">Sort: Newest</option>
                <option value="name:asc">Sort: Name (A–Z)</option>
                <option value="bundlePrice:asc">Sort: Price (Low–High)</option>
                <option value="bundlePrice:desc">Sort: Price (High–Low)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setBundleModalOpen(true)}
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Bundle</span>
            </button>
          </div>
          {bundlesLoading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              Loading bundles...
            </div>
          ) : pagedBundles.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No retail bundles match your filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pagedBundles.map(bnd => (
                <div
                  key={bnd._id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-sm font-semibold">{bnd.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{bnd.sku}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold tabular-nums">
                        {format(bnd.bundlePrice)}
                      </div>
                      <div className="text-[11px] text-slate-400 line-through tabular-nums">
                        {format(bnd.compareAtPrice)}
                      </div>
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
                    {!isFeatureHidden('/pos') && (
                      <button
                        type="button"
                        onClick={() => pushBundleToMainPos(bnd)}
                        className="btn-accent inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md"
                      >
                        <ShoppingCart className="w-3 h-3" />
                        <span>Sell Bundle in POS</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {bundlesMeta && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page{' '}
                <strong className="text-slate-900 dark:text-slate-100">{bundlesMeta.page}</strong>{' '}
                of{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {bundlesMeta.totalPages}
                </strong>{' '}
                ·{' '}
                <strong className="text-slate-900 dark:text-slate-100">{bundlesMeta.total}</strong>{' '}
                total bundles
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={bundlesMeta.page <= 1}
                  onClick={() => setBundlesPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={bundlesMeta.page >= bundlesMeta.totalPages}
                  onClick={() => setBundlesPage(p => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <Modal
            isOpen={bundleModalOpen}
            onClose={() => setBundleModalOpen(false)}
            title="Create Retail Bundle"
          >
            <form onSubmit={handleCreateBundle} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Bundle Name</label>
                  <input
                    type="text"
                    required
                    value={bundleForm.name}
                    onChange={e => setBundleForm({ ...bundleForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">SKU</label>
                  <input
                    type="text"
                    value={bundleForm.sku}
                    onChange={e => setBundleForm({ ...bundleForm, sku: e.target.value })}
                    placeholder="BND-..."
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Bundle Price</label>
                  <input
                    type="number"
                    step="0.01"
                    value={bundleForm.bundlePrice}
                    onChange={e =>
                      setBundleForm({ ...bundleForm, bundlePrice: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Compare-At Price</label>
                  <input
                    type="number"
                    step="0.01"
                    value={bundleForm.compareAtPrice}
                    onChange={e =>
                      setBundleForm({ ...bundleForm, compareAtPrice: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Add Component Products</label>
                <select
                  defaultValue=""
                  onChange={e => {
                    const p = items.find(x => x._id === e.target.value);
                    if (p) {
                      setBundleSelectedItems(prev =>
                        prev.some(x => x.menuItemId === p._id)
                          ? prev.map(x => (x.menuItemId === p._id ? { ...x, qty: x.qty + 1 } : x))
                          : [...prev, { menuItemId: p._id, itemName: p.name, sku: p.sku, qty: 1 }]
                      );
                    }
                    e.target.value = '';
                  }}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="">Select retail product to include...</option>
                  {items.map(p => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({format(p.price)})
                    </option>
                  ))}
                </select>
                <div className="mt-2 space-y-1">
                  {bundleSelectedItems.map(it => (
                    <div
                      key={it.menuItemId}
                      className="flex justify-between text-xs px-2.5 py-1 bg-slate-50 dark:bg-slate-950 rounded"
                    >
                      <span>
                        {it.qty}× {it.itemName}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBundleSelectedItems(prev =>
                            prev.filter(x => x.menuItemId !== it.menuItemId)
                          )
                        }
                        className="text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBundleModalOpen(false)}
                  className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bundleSelectedItems.length === 0}
                  className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
                >
                  Save Bundle
                </button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* 6. CATEGORIES */}
      {tab === 'categories' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={catSearch}
                  onChange={e => {
                    setCatSearch(e.target.value);
                    setCatPage(1);
                  }}
                  placeholder="Search retail categories..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['All', 'Active', 'Inactive'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setCatStatusFilter(st);
                      setCatPage(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      catStatusFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <select
                value={catSort}
                onChange={e => {
                  setCatSort(e.target.value);
                  setCatPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Sort: Name (A–Z)</option>
                <option value="name:desc">Sort: Name (Z–A)</option>
                <option value="code:asc">Sort: Code</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Retail Category</span>
            </button>
          </div>
          {pagedCategories.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No retail categories match your filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {pagedCategories.map(c => (
                <div
                  key={c._id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex justify-between items-start"
                >
                  <div>
                    <div className="text-sm font-semibold">{c.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{c.code}</div>
                    <div className="text-xs text-slate-500 mt-1">
                      {c.description || 'Retail merchandise group'}
                    </div>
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
          )}
          {filteredCategories.length > CAT_PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page{' '}
                <strong className="text-slate-900 dark:text-slate-100">{catPage}</strong> of{' '}
                <strong className="text-slate-900 dark:text-slate-100">{catTotalPages}</strong> ·{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {filteredCategories.length}
                </strong>{' '}
                categories
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={catPage <= 1}
                  onClick={() => setCatPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={catPage >= catTotalPages}
                  onClick={() => setCatPage(p => Math.min(catTotalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <Modal
            isOpen={catModalOpen}
            onClose={() => setCatModalOpen(false)}
            title="Add Retail Category"
          >
            <form onSubmit={handleCreateCategory} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Category Name</label>
                <input
                  type="text"
                  required
                  value={catForm.name}
                  onChange={e => setCatForm({ ...catForm, name: e.target.value })}
                  placeholder="e.g. Retail Brewing Gear"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Code</label>
                <input
                  type="text"
                  value={catForm.code}
                  onChange={e => setCatForm({ ...catForm, code: e.target.value })}
                  placeholder="RTL-GR"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Description</label>
                <input
                  type="text"
                  value={catForm.description}
                  onChange={e => setCatForm({ ...catForm, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-accent px-4 py-2 text-xs font-medium rounded-lg"
                >
                  Save Category
                </button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* 7. INVENTORY & STOCK ADJUSTMENT */}
      {tab === 'inventory' && (
        <DataTable
          rows={invItems}
          rowKey={r => r._id}
          loading={invLoading}
          search={invSearch}
          onSearchChange={v => {
            setInvSearch(v);
            setInvPage(1);
          }}
          searchPlaceholder="Search product, SKU, barcode, or brand..."
          filterOptions={['All', 'Available', 'Unavailable']}
          activeFilter={invAvailFilter}
          onFilterChange={v => {
            setInvAvailFilter(v);
            setInvPage(1);
          }}
          sortBy={invSortBy}
          sortOrder={invSortOrder}
          onSortChange={handleInvSort}
          meta={invMeta}
          onPageChange={setInvPage}
          toolbarExtra={
            <button
              type="button"
              onClick={() => {
                setAdjItemId(invItems[0]?._id ?? items[0]?._id ?? '');
                setAdjDelta(5);
                setAdjModalOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Stock Adjustment</span>
            </button>
          }
          columns={[
            {
              key: 'name',
              label: 'Product',
              sortable: true,
              render: it => (
                <div className="flex items-center gap-2.5">
                  <img
                    src={
                      it.imageUrl || '/src/assets/images/restro_artisan_espresso_1796012070568.jpg'
                    }
                    alt={it.name}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded object-cover"
                  />
                  <span className="text-xs font-medium">{it.name}</span>
                </div>
              ),
            },
            {
              key: 'sku',
              label: 'SKU / Barcode',
              sortable: true,
              render: it => (
                <div className="font-mono text-xs">
                  <div>{it.sku}</div>
                  <div className="text-[11px] text-slate-500">{it.barcode || '-'}</div>
                </div>
              ),
            },
            {
              key: 'brandName',
              label: 'Brand / Category',
              sortable: true,
              render: it => (
                <div className="text-xs">
                  <div>{it.brandName || 'House Brand'}</div>
                  <div className="text-[11px] text-slate-500">{it.category}</div>
                </div>
              ),
            },
            {
              key: 'stockQty',
              label: 'Stock Qty',
              sortable: true,
              align: 'right',
              render: it => (
                <span className="text-xs font-semibold tabular-nums">{it.stockQty}</span>
              ),
            },
            {
              key: 'cost',
              label: 'Unit Cost',
              sortable: true,
              align: 'right',
              render: it => <span className="text-xs tabular-nums">{format(it.cost || 0)}</span>,
            },
            {
              key: 'price',
              label: 'Retail Price / Valuation',
              sortable: true,
              align: 'right',
              render: it => (
                <div className="text-xs tabular-nums">
                  <div className="font-semibold">{format((it.stockQty || 0) * it.price)}</div>
                  <div className="text-[11px] text-slate-500">{format(it.price)} ea</div>
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Adjust',
              align: 'right',
              render: it => (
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
              ),
            },
          ]}
        />
      )}

      {/* 8. STORE LAYOUT / PLANOGRAM */}
      {tab === 'layout' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={zonesSearch}
                  onChange={e => {
                    setZonesSearch(e.target.value);
                    setZonesPage(1);
                  }}
                  placeholder="Search zone name, code, aisle..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <select
                value={zonesTypeFilter}
                onChange={e => {
                  setZonesTypeFilter(e.target.value);
                  setZonesPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Zone Types</option>
                {[
                  'Wall Bay',
                  'Island Gondola',
                  'Checkout Counter',
                  'Chiller Display',
                  'Service Desk',
                ].map(t => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={zonesSort}
                onChange={e => {
                  setZonesSort(e.target.value);
                  setZonesPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="zoneCode:asc">Sort: Zone Code</option>
                <option value="zoneName:asc">Sort: Zone Name</option>
                <option value="capacityUnits:desc">Sort: Capacity</option>
                <option value="shelvesCount:desc">Sort: Shelves</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setZoneModalOpen(true)}
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Layout Zone</span>
            </button>
          </div>
          {zonesLoading ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              Loading layout zones...
            </div>
          ) : pagedZones.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
              No layout zones match your filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pagedZones.map(zn => (
                <div
                  key={zn._id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-sm font-semibold">{zn.zoneName}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {zn.zoneCode} · {zn.zoneType}
                      </div>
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
                    <div>
                      <div className="text-[10px] text-slate-500">Aisle</div>
                      <div className="font-medium">{zn.aisle}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Shelves</div>
                      <div className="font-medium tabular-nums">{zn.shelvesCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Capacity</div>
                      <div className="font-medium tabular-nums">{zn.capacityUnits} u</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {zn.assignedCategories.map(c => (
                      <span
                        key={c}
                        className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                  {zn.notes && <div className="text-xs text-slate-500">{zn.notes}</div>}
                </div>
              ))}
            </div>
          )}
          {zonesMeta && (
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
              <span className="tabular-nums">
                Showing page{' '}
                <strong className="text-slate-900 dark:text-slate-100">{zonesMeta.page}</strong> of{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {zonesMeta.totalPages}
                </strong>{' '}
                · <strong className="text-slate-900 dark:text-slate-100">{zonesMeta.total}</strong>{' '}
                total zones
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={zonesMeta.page <= 1}
                  onClick={() => setZonesPage(p => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={zonesMeta.page >= zonesMeta.totalPages}
                  onClick={() => setZonesPage(p => p + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <Modal
            isOpen={zoneModalOpen}
            onClose={() => setZoneModalOpen(false)}
            title="Create Store Layout Zone"
          >
            <form onSubmit={handleCreateZone} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Zone Name</label>
                  <input
                    type="text"
                    required
                    value={zoneForm.zoneName}
                    onChange={e => setZoneForm({ ...zoneForm, zoneName: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Zone Type</label>
                  <select
                    value={zoneForm.zoneType}
                    onChange={e => setZoneForm({ ...zoneForm, zoneType: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {[
                      'Wall Bay',
                      'Island Gondola',
                      'Checkout Counter',
                      'Chiller Display',
                      'Service Desk',
                    ].map(t => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Aisle</label>
                  <input
                    type="text"
                    value={zoneForm.aisle}
                    onChange={e => setZoneForm({ ...zoneForm, aisle: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Capacity (Units)</label>
                  <input
                    type="number"
                    min={1}
                    value={zoneForm.capacityUnits}
                    onChange={e =>
                      setZoneForm({ ...zoneForm, capacityUnits: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Assigned Categories (comma-separated)
                </label>
                <input
                  type="text"
                  value={zoneForm.assignedCategories}
                  onChange={e => setZoneForm({ ...zoneForm, assignedCategories: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Planogram Notes</label>
                <input
                  type="text"
                  value={zoneForm.notes}
                  onChange={e => setZoneForm({ ...zoneForm, notes: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setZoneModalOpen(false)}
                  className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-accent px-4 py-2 text-xs font-medium rounded-lg"
                >
                  Save Zone
                </button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* 9-13. SERIALS, RETURNS, SERVICES, WARRANTIES, SETTINGS */}
      {(tab === 'serials' ||
        tab === 'returns' ||
        tab === 'services' ||
        tab === 'warranties' ||
        tab === 'settings') && (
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
            endpoint={
              editingProductId
                ? `/operations/upload-image/${editingProductId}`
                : '/operations/upload-image'
            }
            label="Retail Product Picture"
            value={prodForm.imageUrl}
            onChange={url => setProdForm(prev => ({ ...prev, imageUrl: url }))}
            fallbackImage="/src/assets/images/restro_artisan_espresso_1796012070568.jpg"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Product Name</label>
              <input
                type="text"
                required
                value={prodForm.name}
                onChange={e => setProdForm({ ...prodForm, name: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">SKU</label>
              <input
                type="text"
                required
                value={prodForm.sku}
                onChange={e => setProdForm({ ...prodForm, sku: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                type="text"
                value={prodForm.category}
                onChange={e => setProdForm({ ...prodForm, category: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Brand</label>
              <select
                value={prodForm.brandName}
                onChange={e => setProdForm({ ...prodForm, brandName: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">House Brand</option>
                {brands.map(b => (
                  <option key={b._id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Selling Price</label>
              <input
                type="number"
                step="0.01"
                required
                value={prodForm.price}
                onChange={e => setProdForm({ ...prodForm, price: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit Cost</label>
              <input
                type="number"
                step="0.01"
                value={prodForm.cost}
                onChange={e => setProdForm({ ...prodForm, cost: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Opening Stock</label>
              <input
                type="number"
                value={prodForm.stockQty}
                onChange={e => setProdForm({ ...prodForm, stockQty: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Barcode</label>
              <input
                type="text"
                value={prodForm.barcode}
                onChange={e => setProdForm({ ...prodForm, barcode: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={prodForm.trackSerials}
                onChange={e => setProdForm({ ...prodForm, trackSerials: e.target.checked })}
              />
              <span>Track Serial Numbers</span>
            </label>
            <div>
              <label className="block text-xs font-medium mb-1">Warranty (Months)</label>
              <input
                type="number"
                min={0}
                value={prodForm.warrantyMonths}
                onChange={e => setProdForm({ ...prodForm, warrantyMonths: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              rows={2}
              value={prodForm.description}
              onChange={e => setProdForm({ ...prodForm, description: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingProductId ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        isOpen={adjModalOpen}
        onClose={() => setAdjModalOpen(false)}
        title="Retail Stock Adjustment"
      >
        <form onSubmit={handleStockAdjustment} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Retail Product</label>
            <select
              value={adjItemId}
              onChange={e => setAdjItemId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {items.map(it => (
                <option key={it._id} value={it._id}>
                  {it.name} (Current: {it.stockQty})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Qty Delta (+ / -)</label>
              <input
                type="number"
                required
                value={adjDelta}
                onChange={e => setAdjDelta(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reason</label>
              <input
                type="text"
                value={adjReason}
                onChange={e => setAdjReason(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjModalOpen(false)}
              className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>Apply Adjustment</span>
            </button>
          </div>
        </form>
      </Modal>

      <IrdBillModal
        isOpen={Boolean(billOrderId || retailEstimateOrder)}
        onClose={() => {
          setBillOrderId(null);
          setRetailEstimateOrder(null);
        }}
        orderId={billOrderId}
        initialOrder={retailEstimateOrder}
        sellerFallback={tenant}
        branchFallback={activeBranch}
      />
    </div>
  );
}
