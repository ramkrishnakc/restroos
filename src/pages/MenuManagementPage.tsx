import type { PaginationMeta } from '@restro/shared';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Percent,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { ImageUploadField } from '../components/ui/ImageUploadField';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant, selectBranches } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface MenuItemRow {
  _id: string;
  name: string;
  sku: string;
  category: string;
  itemType: 'menu' | 'retail';
  kitchenStation: string;
  price: number;
  cost: number;
  stockQty: number;
  isAvailable: boolean;
  imageUrl?: string;
  description?: string;
  uomCode?: string;
  taxCategoryId?: string;
  taxCategoryName?: string;
  taxRateOverride?: number;
  isTaxExempt?: boolean;
  modifierGroupIds?: string[];
  prepTimeMinutes?: number;
  allergens?: string[];
  dietaryTags?: string[];
  calories?: number;
  availableDays?: string[];
  availableFrom?: string;
  availableTo?: string;
  unavailableBranchIds?: string[];
}

interface MenuCategoryRow {
  _id: string;
  name: string;
  code: string;
  description?: string;
  displayOrder: number;
  kitchenStationDefault: string;
  catalogScope: 'menu' | 'retail' | 'both';
  isActive: boolean;
}

interface MenuSection {
  title: string;
  categoryName: string;
  itemIds: string[];
  displayOrder: number;
}

interface MenuDefRow {
  _id: string;
  name: string;
  code: string;
  description?: string;
  channel: string;
  priceListId?: string;
  activeFrom: string;
  activeTo: string;
  daysOfWeek: string[];
  isActive: boolean;
  sections: MenuSection[];
}

interface ModifierOption {
  name: string;
  priceDelta: number;
  isDefault: boolean;
  isAvailable: boolean;
}

interface ModifierGroupRow {
  _id: string;
  name: string;
  selectionType: 'single' | 'multiple';
  required: boolean;
  minSelect: number;
  maxSelect: number;
  options: ModifierOption[];
  isActive: boolean;
}

interface PriceListRow {
  _id: string;
  name: string;
  code: string;
  channel: string;
  currency: string;
  adjustmentType: 'percent_discount' | 'percent_markup' | 'fixed_override';
  adjustmentValue: number;
  itemOverrides: Array<{ menuItemId: string; itemName: string; customPrice: number }>;
  validFrom?: string;
  validTo?: string;
  isActive: boolean;
}

interface TaxCategoryRow {
  _id: string;
  name: string;
  code: string;
  rate: number;
  taxType: 'VAT' | 'Sales Tax' | 'Service Charge' | 'Excise' | 'Exempt';
  isInclusive: boolean;
  isDefault: boolean;
  irdTaxCode: string;
  isActive: boolean;
}

interface UomRow {
  _id: string;
  name: string;
  symbol: string;
  category: 'Weight' | 'Volume' | 'Count' | 'Serving';
  baseUnitSymbol: string;
  conversionFactor: number;
  isActive: boolean;
}

type MenuTab =
  | 'catalog'
  | 'availability'
  | 'builder'
  | 'categories'
  | 'modifiers'
  | 'pricelists'
  | 'taxes'
  | 'uoms';

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function MenuManagementPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const { format, formatSigned, symbol } = useCurrency();

  const [tab, setTab] = useState<MenuTab>('catalog');
  const [loading, setLoading] = useState(true);

  // Full lookup lists (for modals, overrides, builder items)
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [menus, setMenus] = useState<MenuDefRow[]>([]);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroupRow[]>([]);
  const [priceLists, setPriceLists] = useState<PriceListRow[]>([]);
  const [taxCategories, setTaxCategories] = useState<TaxCategoryRow[]>([]);
  const [uoms, setUoms] = useState<UomRow[]>([]);
  const [stations, setStations] = useState<Array<{ _id: string; name: string }>>([]);

  // Catalog tab server pagination / search / sort
  const [catalogRows, setCatalogRows] = useState<MenuItemRow[]>([]);
  const [catalogMeta, setCatalogMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogSortBy, setCatalogSortBy] = useState('createdAt');
  const [catalogSortOrder, setCatalogSortOrder] = useState<'asc' | 'desc'>('desc');

  // Availability tab server pagination / search / sort
  const [availRows, setAvailRows] = useState<MenuItemRow[]>([]);
  const [availMeta, setAvailMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [availSearch, setAvailSearch] = useState('');
  const [availStatusFilter, setAvailStatusFilter] = useState<'All' | 'available' | 'unavailable'>(
    'All'
  );
  const [availPage, setAvailPage] = useState(1);
  const [availSortBy, setAvailSortBy] = useState('name');
  const [availSortOrder, setAvailSortOrder] = useState<'asc' | 'desc'>('asc');

  // Builder menus list server pagination / search / sort
  const [pagedMenus, setPagedMenus] = useState<MenuDefRow[]>([]);
  const [menusMeta, setMenusMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 8,
    total: 0,
    totalPages: 1,
  });
  const [menuSearch, setMenuSearch] = useState('');
  const [menuPage, setMenuPage] = useState(1);
  const [menuSortBy, setMenuSortBy] = useState('createdAt');
  const [menuSortOrder, setMenuSortOrder] = useState<'asc' | 'desc'>('desc');
  const [builderItemSearch, setBuilderItemSearch] = useState('');

  // Categories tab
  const [pagedCategories, setPagedCategories] = useState<MenuCategoryRow[]>([]);
  const [categMeta, setCategMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 9,
    total: 0,
    totalPages: 1,
  });
  const [categSearch, setCategSearch] = useState('');
  const [categScopeFilter, setCategScopeFilter] = useState('All');
  const [categPage, setCategPage] = useState(1);
  const [categSortBy, setCategSortBy] = useState('displayOrder');
  const [categSortOrder, setCategSortOrder] = useState<'asc' | 'desc'>('asc');

  // Modifiers tab
  const [pagedMods, setPagedMods] = useState<ModifierGroupRow[]>([]);
  const [modMeta, setModMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 8,
    total: 0,
    totalPages: 1,
  });
  const [modSearch, setModSearch] = useState('');
  const [modStatusFilter, setModStatusFilter] = useState('All');
  const [modPage, setModPage] = useState(1);
  const [modSortBy, setModSortBy] = useState('name');
  const [modSortOrder, setModSortOrder] = useState<'asc' | 'desc'>('asc');

  // Price Lists tab
  const [pagedPriceLists, setPagedPriceLists] = useState<PriceListRow[]>([]);
  const [plMeta, setPlMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 8,
    total: 0,
    totalPages: 1,
  });
  const [plSearch, setPlSearch] = useState('');
  const [plStatusFilter, setPlStatusFilter] = useState('All');
  const [plPage, setPlPage] = useState(1);
  const [plSortBy, setPlSortBy] = useState('createdAt');
  const [plSortOrder, setPlSortOrder] = useState<'asc' | 'desc'>('desc');

  // Tax Categories tab
  const [pagedTaxes, setPagedTaxes] = useState<TaxCategoryRow[]>([]);
  const [taxMeta, setTaxMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 9,
    total: 0,
    totalPages: 1,
  });
  const [taxSearch, setTaxSearch] = useState('');
  const [taxStatusFilter, setTaxStatusFilter] = useState('All');
  const [taxPage, setTaxPage] = useState(1);
  const [taxSortBy, setTaxSortBy] = useState('rate');
  const [taxSortOrder, setTaxSortOrder] = useState<'asc' | 'desc'>('desc');

  // UOMs tab
  const [pagedUoms, setPagedUoms] = useState<UomRow[]>([]);
  const [uomMeta, setUomMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [uomSearch, setUomSearch] = useState('');
  const [uomCatFilter, setUomCatFilter] = useState('All');
  const [uomPage, setUomPage] = useState(1);
  const [uomSortBy, setUomSortBy] = useState('name');
  const [uomSortOrder, setUomSortOrder] = useState<'asc' | 'desc'>('asc');

  // Product modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItemRow | null>(null);
  const [pName, setPName] = useState('');
  const [pSku, setPSku] = useState('');
  const [pCategory, setPCategory] = useState('');
  const [pType, setPType] = useState<'menu' | 'retail'>('menu');
  const [pStation, setPStation] = useState('Hot Line');
  const [pUom, setPUom] = useState('portion');
  const [pTaxId, setPTaxId] = useState('');
  const [pTaxExempt, setPTaxExempt] = useState(false);
  const [pPrice, setPPrice] = useState(14);
  const [pCost, setPCost] = useState(4.5);
  const [pStock, setPStock] = useState(40);
  const [pPrepMin, setPPrepMin] = useState(12);
  const [pCalories, setPCalories] = useState(420);
  const [pAllergens, setPAllergens] = useState('');
  const [pTags, setPTags] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pImageUrl, setPImageUrl] = useState('');
  const [pModIds, setPModIds] = useState<string[]>([]);

  // Availability editor modal
  const [availItem, setAvailItem] = useState<MenuItemRow | null>(null);
  const [availFrom, setAvailFrom] = useState('06:00');
  const [availTo, setAvailTo] = useState('23:30');
  const [availDays, setAvailDays] = useState<string[]>(DAYS_OF_WEEK);
  const [availBlockedBranches, setAvailBlockedBranches] = useState<string[]>([]);

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [cName, setCName] = useState('');
  const [cCode, setCCode] = useState('');
  const [cOrder, setCOrder] = useState(1);
  const [cStation, setCStation] = useState('Hot Line');
  const [cScope, setCScope] = useState<'menu' | 'retail' | 'both'>('menu');
  const [cDesc, setCDesc] = useState('');

  // Menu & Menu Builder state
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [mName, setMName] = useState('');
  const [mChannel, setMChannel] = useState('Dine-In & POS');
  const [mPriceListId, setMPriceListId] = useState('');
  const [mFrom, setMFrom] = useState('07:00');
  const [mTo, setMTo] = useState('22:30');
  const [mDays, setMDays] = useState<string[]>(DAYS_OF_WEEK);
  const [selectedMenuId, setSelectedMenuId] = useState('');
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionCat, setNewSectionCat] = useState('');

  // Modifier Group modal
  const [modModalOpen, setModModalOpen] = useState(false);
  const [editingMod, setEditingMod] = useState<ModifierGroupRow | null>(null);
  const [mgName, setMgName] = useState('');
  const [mgType, setMgType] = useState<'single' | 'multiple'>('single');
  const [mgRequired, setMgRequired] = useState(false);
  const [mgMax, setMgMax] = useState(3);
  const [mgOptions, setMgOptions] = useState<ModifierOption[]>([
    { name: 'Standard', priceDelta: 0, isDefault: true, isAvailable: true },
  ]);

  // Price List modal & overrides
  const [plModalOpen, setPlModalOpen] = useState(false);
  const [plName, setPlName] = useState('');
  const [plChannel, setPlChannel] = useState('POS');
  const [plAdjType, setPlAdjType] = useState<
    'percent_discount' | 'percent_markup' | 'fixed_override'
  >('percent_discount');
  const [plAdjVal, setPlAdjVal] = useState(10);
  const [plValidFrom, setPlValidFrom] = useState('');
  const [plValidTo, setPlValidTo] = useState('');
  const [overridePl, setOverridePl] = useState<PriceListRow | null>(null);
  const [overrideItemId, setOverrideItemId] = useState('');
  const [overrideCustomPrice, setOverrideCustomPrice] = useState(0);

  // Tax Category modal
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [txName, setTxName] = useState('');
  const [txCode, setTxCode] = useState('');
  const [txRate, setTxRate] = useState(13);
  const [txType, setTxType] = useState<TaxCategoryRow['taxType']>('VAT');
  const [txIrdCode, setTxIrdCode] = useState('VAT13');
  const [txInclusive, setTxInclusive] = useState(false);
  const [txDefault, setTxDefault] = useState(false);

  // UOM modal
  const [uomModalOpen, setUomModalOpen] = useState(false);
  const [uName, setUName] = useState('');
  const [uSymbol, setUSymbol] = useState('');
  const [uCat, setUCat] = useState<UomRow['category']>('Serving');
  const [uBase, setUBase] = useState('unit');
  const [uFactor, setUFactor] = useState(1);

  const loadLookups = async () => {
    const [itemRes, catRes, menuRes, modRes, plRes, taxRes, uomRes, stRes] = await Promise.all([
      apiClient.get('/operations/menu', { params: { limit: 100 } }),
      apiClient.get('/operations/menu-categories', { params: { limit: 100 } }),
      apiClient.get('/operations/menus', { params: { limit: 100 } }),
      apiClient.get('/operations/modifier-groups', { params: { limit: 100 } }),
      apiClient.get('/operations/price-lists', { params: { limit: 100 } }),
      apiClient.get('/operations/tax-categories', { params: { limit: 100 } }),
      apiClient.get('/operations/uoms', { params: { limit: 100 } }),
      apiClient.get('/operations/kitchen-stations', { params: { limit: 100 } }),
    ]);
    setItems(itemRes.data.items ?? []);
    setCategories(catRes.data.items ?? []);
    const fetchedMenus: MenuDefRow[] = menuRes.data.items ?? [];
    setMenus(fetchedMenus);
    if (!selectedMenuId && fetchedMenus[0]) setSelectedMenuId(fetchedMenus[0]._id);
    setModifierGroups(modRes.data.items ?? []);
    setPriceLists(plRes.data.items ?? []);
    setTaxCategories(taxRes.data.items ?? []);
    setUoms(uomRes.data.items ?? []);
    setStations(stRes.data.items ?? []);
  };

  const fetchActiveTab = async () => {
    setLoading(true);
    try {
      if (tab === 'catalog') {
        const res = await apiClient.get('/operations/menu', {
          params: {
            page: catalogPage,
            limit: 12,
            search: search || undefined,
            category: catFilter !== 'All' ? catFilter : undefined,
            sortBy: catalogSortBy,
            sortOrder: catalogSortOrder,
          },
        });
        setCatalogRows(res.data.items ?? []);
        if (res.data.meta) setCatalogMeta(res.data.meta);
      } else if (tab === 'availability') {
        const res = await apiClient.get('/operations/menu', {
          params: {
            page: availPage,
            limit: 10,
            search: availSearch || undefined,
            availability: availStatusFilter !== 'All' ? availStatusFilter : undefined,
            sortBy: availSortBy,
            sortOrder: availSortOrder,
          },
        });
        setAvailRows(res.data.items ?? []);
        if (res.data.meta) setAvailMeta(res.data.meta);
      } else if (tab === 'builder') {
        const res = await apiClient.get('/operations/menus', {
          params: {
            page: menuPage,
            limit: 8,
            search: menuSearch || undefined,
            sortBy: menuSortBy,
            sortOrder: menuSortOrder,
          },
        });
        setPagedMenus(res.data.items ?? []);
        if (res.data.meta) setMenusMeta(res.data.meta);
      } else if (tab === 'categories') {
        const res = await apiClient.get('/operations/menu-categories', {
          params: {
            page: categPage,
            limit: 9,
            search: categSearch || undefined,
            category: categScopeFilter !== 'All' ? categScopeFilter : undefined,
            sortBy: categSortBy,
            sortOrder: categSortOrder,
          },
        });
        setPagedCategories(res.data.items ?? []);
        if (res.data.meta) setCategMeta(res.data.meta);
      } else if (tab === 'modifiers') {
        const res = await apiClient.get('/operations/modifier-groups', {
          params: {
            page: modPage,
            limit: 8,
            search: modSearch || undefined,
            status: modStatusFilter !== 'All' ? modStatusFilter : undefined,
            sortBy: modSortBy,
            sortOrder: modSortOrder,
          },
        });
        setPagedMods(res.data.items ?? []);
        if (res.data.meta) setModMeta(res.data.meta);
      } else if (tab === 'pricelists') {
        const res = await apiClient.get('/operations/price-lists', {
          params: {
            page: plPage,
            limit: 8,
            search: plSearch || undefined,
            status: plStatusFilter !== 'All' ? plStatusFilter : undefined,
            sortBy: plSortBy,
            sortOrder: plSortOrder,
          },
        });
        setPagedPriceLists(res.data.items ?? []);
        if (res.data.meta) setPlMeta(res.data.meta);
      } else if (tab === 'taxes') {
        const res = await apiClient.get('/operations/tax-categories', {
          params: {
            page: taxPage,
            limit: 9,
            search: taxSearch || undefined,
            status: taxStatusFilter !== 'All' ? taxStatusFilter : undefined,
            sortBy: taxSortBy,
            sortOrder: taxSortOrder,
          },
        });
        setPagedTaxes(res.data.items ?? []);
        if (res.data.meta) setTaxMeta(res.data.meta);
      } else if (tab === 'uoms') {
        const res = await apiClient.get('/operations/uoms', {
          params: {
            page: uomPage,
            limit: 10,
            search: uomSearch || undefined,
            category: uomCatFilter !== 'All' ? uomCatFilter : undefined,
            sortBy: uomSortBy,
            sortOrder: uomSortOrder,
          },
        });
        setPagedUoms(res.data.items ?? []);
        if (res.data.meta) setUomMeta(res.data.meta);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadAll = async () => {
    await Promise.all([loadLookups(), fetchActiveTab()]);
  };

  useEffect(() => {
    loadLookups();
  }, [tenant?._id]);

  useEffect(() => {
    fetchActiveTab();
  }, [
    tab,
    tenant?._id,
    catalogPage,
    search,
    catFilter,
    catalogSortBy,
    catalogSortOrder,
    availPage,
    availSearch,
    availStatusFilter,
    availSortBy,
    availSortOrder,
    menuPage,
    menuSearch,
    menuSortBy,
    menuSortOrder,
    categPage,
    categSearch,
    categScopeFilter,
    categSortBy,
    categSortOrder,
    modPage,
    modSearch,
    modStatusFilter,
    modSortBy,
    modSortOrder,
    plPage,
    plSearch,
    plStatusFilter,
    plSortBy,
    plSortOrder,
    taxPage,
    taxSearch,
    taxStatusFilter,
    taxSortBy,
    taxSortOrder,
    uomPage,
    uomSearch,
    uomCatFilter,
    uomSortBy,
    uomSortOrder,
  ]);

  const activeMenu = useMemo(
    () => menus.find(m => m._id === selectedMenuId) ?? menus[0] ?? null,
    [menus, selectedMenuId]
  );

  const builderFilteredItems = useMemo(() => {
    if (!builderItemSearch.trim()) return items;
    const q = builderItemSearch.toLowerCase();
    return items.filter(
      i =>
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
    );
  }, [items, builderItemSearch]);

  const openCreateProduct = () => {
    setEditingItem(null);
    setPName('');
    setPSku('');
    setPCategory(categories[0]?.name || 'Bistro Grill');
    setPType('menu');
    setPStation(stations[0]?.name || 'Hot Line');
    setPUom(uoms[0]?.symbol || 'portion');
    const defTax = taxCategories.find(t => t.isDefault) ?? taxCategories[0];
    setPTaxId(defTax?._id || '');
    setPTaxExempt(false);
    setPPrice(14);
    setPCost(4.5);
    setPStock(40);
    setPPrepMin(12);
    setPCalories(450);
    setPAllergens('');
    setPTags('');
    setPDesc('');
    setPImageUrl('');
    setPModIds([]);
    setProductModalOpen(true);
  };

  const openEditProduct = (item: MenuItemRow) => {
    setEditingItem(item);
    setPName(item.name);
    setPSku(item.sku);
    setPCategory(item.category);
    setPType(item.itemType);
    setPStation(item.kitchenStation);
    setPUom(item.uomCode || 'portion');
    setPTaxId(item.taxCategoryId || '');
    setPTaxExempt(Boolean(item.isTaxExempt));
    setPPrice(item.price);
    setPCost(item.cost);
    setPStock(item.stockQty);
    setPPrepMin(item.prepTimeMinutes ?? 12);
    setPCalories(item.calories ?? 0);
    setPAllergens((item.allergens ?? []).join(', '));
    setPTags((item.dietaryTags ?? []).join(', '));
    setPDesc(item.description || '');
    setPImageUrl(item.imageUrl || '');
    setPModIds(item.modifierGroupIds ?? []);
    setProductModalOpen(true);
  };

  const saveProduct = async (e: FormEvent) => {
    e.preventDefault();
    const chosenTax = taxCategories.find(t => t._id === pTaxId);
    const payload = {
      name: pName,
      sku: pSku,
      category: pCategory,
      itemType: pType,
      kitchenStation: pStation,
      uomCode: pUom,
      taxCategoryId: pTaxId,
      taxCategoryName: chosenTax?.name || (pTaxExempt ? 'Tax Exempt' : 'Standard VAT (13%)'),
      taxRateOverride: pTaxExempt ? 0 : (chosenTax?.rate ?? 13),
      isTaxExempt: pTaxExempt || chosenTax?.taxType === 'Exempt',
      modifierGroupIds: pModIds,
      price: pPrice,
      cost: pCost,
      stockQty: pStock,
      prepTimeMinutes: pPrepMin,
      calories: pCalories,
      allergens: pAllergens
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
      dietaryTags: pTags
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
      description: pDesc,
      imageUrl: pImageUrl,
    };
    if (editingItem) {
      await apiClient.patch(`/operations/menu/${editingItem._id}`, payload);
    } else {
      await apiClient.post('/operations/menu', payload);
    }
    setProductModalOpen(false);
    loadAll();
  };

  const deleteProduct = async (id: string) => {
    await apiClient.delete(`/operations/menu/${id}`);
    loadAll();
  };

  const toggleAvailability = async (item: MenuItemRow) => {
    await apiClient.patch(`/operations/menu/${item._id}`, { isAvailable: !item.isAvailable });
    loadAll();
  };

  const openAvailSchedule = (item: MenuItemRow) => {
    setAvailItem(item);
    setAvailFrom(item.availableFrom || '06:00');
    setAvailTo(item.availableTo || '23:30');
    setAvailDays(item.availableDays?.length ? item.availableDays : DAYS_OF_WEEK);
    setAvailBlockedBranches(item.unavailableBranchIds ?? []);
  };

  const saveAvailSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!availItem) return;
    await apiClient.patch(`/operations/menu/${availItem._id}`, {
      availableFrom: availFrom,
      availableTo: availTo,
      availableDays: availDays,
      unavailableBranchIds: availBlockedBranches,
    });
    setAvailItem(null);
    loadAll();
  };

  // Menu Builder Helpers
  const addSectionToActiveMenu = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeMenu || !newSectionTitle.trim()) return;
    const nextSections: MenuSection[] = [
      ...(activeMenu.sections ?? []),
      {
        title: newSectionTitle.trim(),
        categoryName: newSectionCat || categories[0]?.name || 'General',
        itemIds: [],
        displayOrder: (activeMenu.sections?.length ?? 0) + 1,
      },
    ];
    await apiClient.patch(`/operations/menus/${activeMenu._id}`, { sections: nextSections });
    setNewSectionTitle('');
    loadAll();
  };

  const toggleItemInSection = async (sectionIdx: number, itemId: string) => {
    if (!activeMenu) return;
    const nextSections = activeMenu.sections.map((sec, idx) => {
      if (idx !== sectionIdx) return sec;
      const has = sec.itemIds.includes(itemId);
      return {
        ...sec,
        itemIds: has ? sec.itemIds.filter(id => id !== itemId) : [...sec.itemIds, itemId],
      };
    });
    await apiClient.patch(`/operations/menus/${activeMenu._id}`, { sections: nextSections });
    loadAll();
  };

  const removeSection = async (sectionIdx: number) => {
    if (!activeMenu) return;
    const nextSections = activeMenu.sections.filter((_, idx) => idx !== sectionIdx);
    await apiClient.patch(`/operations/menus/${activeMenu._id}`, { sections: nextSections });
    loadAll();
  };

  const saveMenuDef = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiClient.post('/operations/menus', {
      name: mName,
      channel: mChannel,
      priceListId: mPriceListId || undefined,
      activeFrom: mFrom,
      activeTo: mTo,
      daysOfWeek: mDays,
      sections: [],
    });
    setMenuModalOpen(false);
    setMName('');
    setSelectedMenuId(res.data._id);
    loadAll();
  };

  const saveCategory = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/menu-categories', {
      name: cName,
      code: cCode,
      displayOrder: cOrder,
      kitchenStationDefault: cStation,
      catalogScope: cScope,
      description: cDesc,
    });
    setCatModalOpen(false);
    setCName('');
    setCCode('');
    setCDesc('');
    loadAll();
  };

  const openModModal = (grp?: ModifierGroupRow) => {
    if (grp) {
      setEditingMod(grp);
      setMgName(grp.name);
      setMgType(grp.selectionType);
      setMgRequired(grp.required);
      setMgMax(grp.maxSelect);
      setMgOptions(
        grp.options.length
          ? grp.options
          : [{ name: 'Option 1', priceDelta: 0, isDefault: false, isAvailable: true }]
      );
    } else {
      setEditingMod(null);
      setMgName('');
      setMgType('single');
      setMgRequired(false);
      setMgMax(3);
      setMgOptions([{ name: 'Regular', priceDelta: 0, isDefault: true, isAvailable: true }]);
    }
    setModModalOpen(true);
  };

  const saveModifierGroup = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      name: mgName,
      selectionType: mgType,
      required: mgRequired,
      minSelect: mgRequired ? 1 : 0,
      maxSelect: mgType === 'single' ? 1 : mgMax,
      options: mgOptions,
    };
    if (editingMod) {
      await apiClient.patch(`/operations/modifier-groups/${editingMod._id}`, payload);
    } else {
      await apiClient.post('/operations/modifier-groups', payload);
    }
    setModModalOpen(false);
    loadAll();
  };

  const savePriceList = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/price-lists', {
      name: plName,
      channel: plChannel,
      adjustmentType: plAdjType,
      adjustmentValue: plAdjVal,
      validFrom: plValidFrom,
      validTo: plValidTo,
    });
    setPlModalOpen(false);
    setPlName('');
    loadAll();
  };

  const addOverrideToPriceList = async (e: FormEvent) => {
    e.preventDefault();
    if (!overridePl || !overrideItemId) return;
    const targetItem = items.find(i => i._id === overrideItemId);
    if (!targetItem) return;
    const filtered = (overridePl.itemOverrides ?? []).filter(o => o.menuItemId !== overrideItemId);
    const nextOverrides = [
      ...filtered,
      { menuItemId: targetItem._id, itemName: targetItem.name, customPrice: overrideCustomPrice },
    ];
    const res = await apiClient.patch(`/operations/price-lists/${overridePl._id}`, {
      itemOverrides: nextOverrides,
    });
    setOverridePl(res.data);
    loadAll();
  };

  const saveTaxCategory = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/tax-categories', {
      name: txName,
      code: txCode,
      rate: txRate,
      taxType: txType,
      irdTaxCode: txIrdCode,
      isInclusive: txInclusive,
      isDefault: txDefault,
    });
    setTaxModalOpen(false);
    setTxName('');
    setTxCode('');
    loadAll();
  };

  const saveUom = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/operations/uoms', {
      name: uName,
      symbol: uSymbol,
      category: uCat,
      baseUnitSymbol: uBase,
      conversionFactor: uFactor,
    });
    setUomModalOpen(false);
    setUName('');
    setUSymbol('');
    loadAll();
  };

  const TABS: Array<{ id: MenuTab; label: string; icon: typeof Utensils }> = [
    { id: 'catalog', label: 'Catalog & Products', icon: Utensils },
    { id: 'availability', label: 'Availability & 86', icon: CalendarClock },
    { id: 'builder', label: 'Menus & Builder', icon: BookOpen },
    { id: 'categories', label: 'Categories', icon: Layers },
    { id: 'modifiers', label: 'Modifier Groups', icon: SlidersHorizontal },
    { id: 'pricelists', label: 'Price Lists', icon: Tag },
    { id: 'taxes', label: 'Tax Categories', icon: Percent },
    { id: 'uoms', label: 'Units (UOM)', icon: Scale },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menu & Product Management"
        subtitle="Manage catalog SKUs, branch availability, multi-channel menu builder, modifier groups, price lists, IRD tax categories, and UOMs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'catalog' && (
              <button
                type="button"
                onClick={openCreateProduct}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
            )}
            {tab === 'builder' && (
              <button
                type="button"
                onClick={() => setMenuModalOpen(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>New Menu</span>
              </button>
            )}
            {tab === 'categories' && (
              <button
                type="button"
                onClick={() => setCatModalOpen(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>New Category</span>
              </button>
            )}
            {tab === 'modifiers' && (
              <button
                type="button"
                onClick={() => openModModal()}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>New Modifier Group</span>
              </button>
            )}
            {tab === 'pricelists' && (
              <button
                type="button"
                onClick={() => setPlModalOpen(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>New Price List</span>
              </button>
            )}
            {tab === 'taxes' && (
              <button
                type="button"
                onClick={() => setTaxModalOpen(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Add Tax Category</span>
              </button>
            )}
            {tab === 'uoms' && (
              <button
                type="button"
                onClick={() => setUomModalOpen(true)}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Add UOM</span>
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit">
        {TABS.map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CATALOG & PRODUCT MANAGEMENT */}
      {tab === 'catalog' && (
        <DataTable
          rows={catalogRows}
          rowKey={r => r._id}
          loading={loading}
          search={search}
          onSearchChange={val => {
            setCatalogPage(1);
            setSearch(val);
          }}
          searchPlaceholder="Search product name, SKU, or category..."
          filterOptions={[
            'All',
            ...Array.from(new Set([...categories.map(c => c.name), ...items.map(i => i.category)])),
          ]}
          activeFilter={catFilter}
          onFilterChange={val => {
            setCatalogPage(1);
            setCatFilter(val);
          }}
          sortBy={catalogSortBy}
          sortOrder={catalogSortOrder}
          onSortChange={field => {
            setCatalogPage(1);
            if (catalogSortBy === field) setCatalogSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
            else {
              setCatalogSortBy(field);
              setCatalogSortOrder('asc');
            }
          }}
          meta={catalogMeta}
          onPageChange={setCatalogPage}
          columns={[
            {
              key: 'sku',
              label: 'SKU',
              sortable: true,
              render: r => <span className="font-mono text-xs">{r.sku}</span>,
            },
            {
              key: 'name',
              label: 'Product',
              sortable: true,
              render: r => (
                <div className="flex items-center gap-3">
                  <img
                    src={
                      r.imageUrl || '/src/assets/images/restro_woodfired_bistro_1796012070925.jpg'
                    }
                    alt={r.name}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {r.category} · {r.kitchenStation} · {r.uomCode || 'portion'}
                      {(r.modifierGroupIds?.length ?? 0) > 0 &&
                        ` · ${r.modifierGroupIds?.length} mod group(s)`}
                    </div>
                  </div>
                </div>
              ),
            },
            {
              key: 'tax',
              label: 'Tax / VAT',
              render: r => (
                <span
                  className={`text-xs font-medium ${r.isTaxExempt ? 'text-amber-600' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  {r.isTaxExempt
                    ? 'Exempt (0%)'
                    : r.taxCategoryName || `VAT ${r.taxRateOverride ?? 13}%`}
                </span>
              ),
            },
            {
              key: 'price',
              label: 'Price / Cost',
              sortable: true,
              align: 'right',
              render: r => {
                const margin = r.price > 0 ? Math.round(((r.price - r.cost) / r.price) * 100) : 0;
                return (
                  <div className="font-mono text-xs">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {format(r.price)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {format(r.cost)} ({margin}%)
                    </div>
                  </div>
                );
              },
            },
            {
              key: 'stockQty',
              label: 'Stock',
              sortable: true,
              align: 'right',
              render: r => <span className="font-mono text-xs">{r.stockQty}</span>,
            },
            {
              key: 'actions',
              label: 'Manage',
              align: 'right',
              render: r => (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditProduct(r)}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProduct(r._id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Delete product"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* TAB 2: AVAILABILITY & 86 CONTROLS */}
      {tab === 'availability' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-sm font-semibold">
                Live 86 Status, Service Windows &amp; Branch Availability
              </h3>
              <p className="text-xs text-slate-500">
                Toggle items out-of-stock (86) across all outlets or schedule daypart windows &amp;
                branch overrides.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={availSearch}
                  onChange={e => {
                    setAvailPage(1);
                    setAvailSearch(e.target.value);
                  }}
                  placeholder="Search item or SKU..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                {[
                  { id: 'All', label: 'All' },
                  { id: 'available', label: 'Available' },
                  { id: 'unavailable', label: "86'd" },
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setAvailPage(1);
                      setAvailStatusFilter(opt.id as 'All' | 'available' | 'unavailable');
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium ${availStatusFilter === opt.id ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <select
                value={availSortBy}
                onChange={e => {
                  setAvailPage(1);
                  setAvailSortBy(e.target.value);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name">Sort: Name</option>
                <option value="sku">Sort: SKU</option>
                <option value="isAvailable">Sort: Status</option>
                <option value="category">Sort: Category</option>
                <option value="stockQty">Sort: Stock Qty</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setAvailPage(1);
                  setAvailSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
                }}
                className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                title="Toggle sort direction"
              >
                {availSortOrder === 'asc' ? (
                  <ArrowUp className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {availRows.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No items match the current availability filter.
              </div>
            ) : (
              availRows.map(item => (
                <div
                  key={item._id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{item.name}</span>
                      <span className="font-mono text-[11px] text-slate-500">{item.sku}</span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-medium rounded ${item.isAvailable ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'}`}
                      >
                        {item.isAvailable ? 'Available' : "86'd / Off Menu"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Window: {item.availableFrom || '06:00'}–{item.availableTo || '23:30'} · Days:{' '}
                      {(item.availableDays ?? DAYS_OF_WEEK).join(', ')}
                      {(item.unavailableBranchIds?.length ?? 0) > 0 &&
                        ` · Blocked in ${item.unavailableBranchIds?.length} branch(es)`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openAvailSchedule(item)}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Schedule &amp; Branches
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAvailability(item)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                        item.isAvailable
                          ? 'border border-red-200 dark:border-red-800 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'
                          : 'btn-accent'
                      }`}
                    >
                      {item.isAvailable ? 'Mark 86 (Unavailable)' : 'Restore Available'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            <span className="tabular-nums">
              Page {availMeta.page} of {availMeta.totalPages} · {availMeta.total} items
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={availMeta.page <= 1}
                onClick={() => setAvailPage(p => p - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={availMeta.page >= availMeta.totalPages}
                onClick={() => setAvailPage(p => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MENUS & MENU BUILDER */}
      {tab === 'builder' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Configured Menus</h3>
              <div className="flex items-center gap-1">
                <select
                  value={menuSortBy}
                  onChange={e => {
                    setMenuPage(1);
                    setMenuSortBy(e.target.value);
                  }}
                  className="px-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
                >
                  <option value="createdAt">Newest</option>
                  <option value="name">Name</option>
                  <option value="channel">Channel</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setMenuPage(1);
                    setMenuSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
                  }}
                  className="p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md"
                >
                  {menuSortOrder === 'asc' ? (
                    <ArrowUp className="w-3 h-3" />
                  ) : (
                    <ArrowDown className="w-3 h-3" />
                  )}
                </button>
              </div>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={menuSearch}
                onChange={e => {
                  setMenuPage(1);
                  setMenuSearch(e.target.value);
                }}
                placeholder="Search menus..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            {pagedMenus.map(m => {
              const selected = activeMenu?._id === m._id;
              return (
                <button
                  key={m._id}
                  type="button"
                  onClick={() => setSelectedMenuId(m._id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors ${
                    selected
                      ? 'border-accent bg-accent-soft'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {m.name}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{m.code}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {m.channel} · {m.activeFrom}–{m.activeTo} · {m.sections?.length ?? 0} sections
                  </div>
                </button>
              );
            })}
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>
                {menusMeta.page}/{menusMeta.totalPages} ({menusMeta.total})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={menusMeta.page <= 1}
                  onClick={() => setMenuPage(p => p - 1)}
                  className="px-2 py-1 border border-slate-200 dark:border-slate-800 rounded disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={menusMeta.page >= menusMeta.totalPages}
                  onClick={() => setMenuPage(p => p + 1)}
                  className="px-2 py-1 border border-slate-200 dark:border-slate-800 rounded disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            {activeMenu ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="text-base font-semibold">{activeMenu.name} — Menu Builder</h3>
                    <p className="text-xs text-slate-500">
                      Channel: {activeMenu.channel} · Days:{' '}
                      {(activeMenu.daysOfWeek ?? []).join(', ')}
                    </p>
                  </div>
                  <div className="relative w-52">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={builderItemSearch}
                      onChange={e => setBuilderItemSearch(e.target.value)}
                      placeholder="Filter items in sections..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                </div>

                <form onSubmit={addSectionToActiveMenu} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    value={newSectionTitle}
                    onChange={e => setNewSectionTitle(e.target.value)}
                    placeholder="New section title (e.g. Brunch Specials)"
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <select
                    value={newSectionCat}
                    onChange={e => setNewSectionCat(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {categories.map(c => (
                      <option key={c._id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="btn-accent px-3.5 py-1.5 text-xs font-medium rounded-lg"
                  >
                    Add Section
                  </button>
                </form>

                <div className="space-y-4">
                  {(activeMenu.sections ?? []).map((sec, sIdx) => (
                    <div
                      key={sIdx}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-sm font-semibold">{sec.title}</div>
                          <div className="text-[11px] text-slate-500">
                            Category: {sec.categoryName} · {sec.itemIds.length} assigned items
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeSection(sIdx)}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Remove Section
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto">
                        {builderFilteredItems.map(prod => {
                          const assigned = sec.itemIds.includes(prod._id);
                          return (
                            <button
                              key={prod._id}
                              type="button"
                              onClick={() => toggleItemInSection(sIdx, prod._id)}
                              className={`px-3 py-2 text-left text-xs rounded-lg border flex items-center justify-between transition-colors ${
                                assigned
                                  ? 'border-accent bg-accent-soft font-medium'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <span className="truncate pr-2">
                                {prod.name} ({format(prod.price)})
                              </span>
                              {assigned && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="py-10 text-center text-xs text-slate-500">
                Create a menu to start organizing sections and items.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CATEGORIES */}
      {tab === 'categories' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={categSearch}
                  onChange={e => {
                    setCategPage(1);
                    setCategSearch(e.target.value);
                  }}
                  placeholder="Search category, code, station..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                {['All', 'menu', 'retail', 'both'].map(sc => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => {
                      setCategPage(1);
                      setCategScopeFilter(sc);
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium capitalize ${categScopeFilter === sc ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'}`}
                  >
                    {sc}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={categSortBy}
                onChange={e => {
                  setCategPage(1);
                  setCategSortBy(e.target.value);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="displayOrder">Sort: Display Order</option>
                <option value="name">Sort: Name</option>
                <option value="code">Sort: Code</option>
                <option value="catalogScope">Sort: Scope</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setCategPage(1);
                  setCategSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
                }}
                className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {categSortOrder === 'asc' ? (
                  <ArrowUp className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pagedCategories.map(cat => (
              <div
                key={cat._id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-accent">{cat.code}</span>
                  <span className="text-xs text-slate-500">
                    Order #{cat.displayOrder} · {cat.catalogScope}
                  </span>
                </div>
                <h3 className="text-base font-semibold">{cat.name}</h3>
                <p className="text-xs text-slate-500">
                  {cat.description || 'Active catalog classification'}
                </p>
                <div className="pt-2 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="text-slate-500">
                    Default Station:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {cat.kitchenStationDefault}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/operations/menu-categories/${cat._id}`);
                      loadAll();
                    }}
                    className="text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Page {categMeta.page} of {categMeta.totalPages} · {categMeta.total} categories
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={categMeta.page <= 1}
                onClick={() => setCategPage(p => p - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={categMeta.page >= categMeta.totalPages}
                onClick={() => setCategPage(p => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: MODIFIER GROUPS */}
      {tab === 'modifiers' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={modSearch}
                  onChange={e => {
                    setModPage(1);
                    setModSearch(e.target.value);
                  }}
                  placeholder="Search modifier group or option..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                {['All', 'Active', 'Inactive'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setModPage(1);
                      setModStatusFilter(st);
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium ${modStatusFilter === st ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'}`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={modSortBy}
                onChange={e => {
                  setModPage(1);
                  setModSortBy(e.target.value);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name">Sort: Name</option>
                <option value="selectionType">Sort: Selection Type</option>
                <option value="required">Sort: Required</option>
                <option value="maxSelect">Sort: Max Choices</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setModPage(1);
                  setModSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
                }}
                className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {modSortOrder === 'asc' ? (
                  <ArrowUp className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pagedMods.map(mg => (
              <div
                key={mg._id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-semibold">{mg.name}</h3>
                    <div className="text-xs text-slate-500">
                      {mg.selectionType === 'single'
                        ? 'Single Choice'
                        : `Multi-select (Max ${mg.maxSelect})`}{' '}
                      · {mg.required ? 'Required' : 'Optional'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openModModal(mg)}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.delete(`/operations/modifier-groups/${mg._id}`);
                        loadAll();
                      }}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                  {mg.options.map((opt, i) => (
                    <div key={i} className="py-1.5 flex items-center justify-between text-xs">
                      <span>
                        {opt.name}{' '}
                        {opt.isDefault && (
                          <span className="text-[10px] text-accent">(Default)</span>
                        )}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-400">
                        {formatSigned(opt.priceDelta)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Page {modMeta.page} of {modMeta.totalPages} · {modMeta.total} modifier groups
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={modMeta.page <= 1}
                onClick={() => setModPage(p => p - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={modMeta.page >= modMeta.totalPages}
                onClick={() => setModPage(p => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PRICE LISTS */}
      {tab === 'pricelists' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={plSearch}
                  onChange={e => {
                    setPlPage(1);
                    setPlSearch(e.target.value);
                  }}
                  placeholder="Search price list, code, channel..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                {['All', 'Active', 'Inactive'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setPlPage(1);
                      setPlStatusFilter(st);
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium ${plStatusFilter === st ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'}`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={plSortBy}
                onChange={e => {
                  setPlPage(1);
                  setPlSortBy(e.target.value);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="createdAt">Sort: Created</option>
                <option value="name">Sort: Name</option>
                <option value="channel">Sort: Channel</option>
                <option value="adjustmentValue">Sort: Adjustment</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setPlPage(1);
                  setPlSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
                }}
                className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {plSortOrder === 'asc' ? (
                  <ArrowUp className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pagedPriceLists.map(pl => (
              <div
                key={pl._id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-mono text-xs text-accent">
                      {pl.code} · {pl.channel}
                    </span>
                    <h3 className="text-base font-semibold mt-0.5">{pl.name}</h3>
                  </div>
                  <span className="text-xs font-mono font-semibold px-2.5 py-1 bg-slate-100 dark:bg-slate-800 rounded">
                    {pl.adjustmentType === 'percent_discount'
                      ? `-${pl.adjustmentValue}%`
                      : pl.adjustmentType === 'percent_markup'
                        ? `+${pl.adjustmentValue}%`
                        : 'Custom Overrides'}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  {pl.validFrom || 'Always'} → {pl.validTo || 'No Expiry'} ·{' '}
                  {pl.itemOverrides?.length ?? 0} SKU overrides
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setOverridePl(pl);
                      setOverrideItemId(items[0]?._id || '');
                      setOverrideCustomPrice(items[0]?.price || 10);
                    }}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Manage SKU Price Overrides
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/operations/price-lists/${pl._id}`);
                      loadAll();
                    }}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Page {plMeta.page} of {plMeta.totalPages} · {plMeta.total} price lists
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={plMeta.page <= 1}
                onClick={() => setPlPage(p => p - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={plMeta.page >= plMeta.totalPages}
                onClick={() => setPlPage(p => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: TAX CATEGORIES */}
      {tab === 'taxes' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={taxSearch}
                  onChange={e => {
                    setTaxPage(1);
                    setTaxSearch(e.target.value);
                  }}
                  placeholder="Search tax name, code, IRD code..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                {['All', 'Active', 'Inactive'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setTaxPage(1);
                      setTaxStatusFilter(st);
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium ${taxStatusFilter === st ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'}`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={taxSortBy}
                onChange={e => {
                  setTaxPage(1);
                  setTaxSortBy(e.target.value);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="rate">Sort: Rate %</option>
                <option value="name">Sort: Name</option>
                <option value="code">Sort: Code</option>
                <option value="taxType">Sort: Tax Type</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setTaxPage(1);
                  setTaxSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
                }}
                className="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {taxSortOrder === 'asc' ? (
                  <ArrowUp className="w-3.5 h-3.5" />
                ) : (
                  <ArrowDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {pagedTaxes.map(tx => (
              <div
                key={tx._id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-accent">{tx.code}</span>
                  <span className="text-xs text-slate-500">
                    {tx.taxType} · IRD {tx.irdTaxCode}
                  </span>
                </div>
                <h3 className="text-base font-semibold">{tx.name}</h3>
                <div className="text-2xl font-mono font-semibold">{tx.rate}%</div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="text-slate-500">
                    {tx.isInclusive ? 'Tax Inclusive' : 'Tax Exclusive'}
                    {tx.isDefault ? ' · Default' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.delete(`/operations/tax-categories/${tx._id}`);
                      loadAll();
                    }}
                    className="text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between text-xs text-slate-500">
            <span className="tabular-nums">
              Page {taxMeta.page} of {taxMeta.totalPages} · {taxMeta.total} tax categories
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={taxMeta.page <= 1}
                onClick={() => setTaxPage(p => p - 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={taxMeta.page >= taxMeta.totalPages}
                onClick={() => setTaxPage(p => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: UNITS OF MEASUREMENT */}
      {tab === 'uoms' && (
        <DataTable
          rows={pagedUoms}
          rowKey={r => r._id}
          loading={loading}
          search={uomSearch}
          onSearchChange={val => {
            setUomPage(1);
            setUomSearch(val);
          }}
          searchPlaceholder="Search unit name, symbol, or dimension..."
          filterOptions={['All', 'Weight', 'Volume', 'Count', 'Serving']}
          activeFilter={uomCatFilter}
          onFilterChange={val => {
            setUomPage(1);
            setUomCatFilter(val);
          }}
          sortBy={uomSortBy}
          sortOrder={uomSortOrder}
          onSortChange={field => {
            setUomPage(1);
            if (uomSortBy === field) setUomSortOrder(o => (o === 'asc' ? 'desc' : 'asc'));
            else {
              setUomSortBy(field);
              setUomSortOrder('asc');
            }
          }}
          meta={uomMeta}
          onPageChange={setUomPage}
          columns={[
            {
              key: 'name',
              label: 'Unit Name',
              sortable: true,
              render: r => <span className="font-medium">{r.name}</span>,
            },
            {
              key: 'symbol',
              label: 'Symbol',
              sortable: true,
              render: r => <span className="font-mono font-semibold text-accent">{r.symbol}</span>,
            },
            {
              key: 'category',
              label: 'Dimension',
              sortable: true,
              render: r => <span className="text-xs">{r.category}</span>,
            },
            {
              key: 'conversionFactor',
              label: 'Base Conversion',
              sortable: true,
              render: r => (
                <span className="font-mono text-xs">
                  1 {r.symbol} = {r.conversionFactor} {r.baseUnitSymbol}
                </span>
              ),
            },
            {
              key: 'actions',
              label: 'Action',
              align: 'right',
              render: r => (
                <button
                  type="button"
                  onClick={async () => {
                    await apiClient.delete(`/operations/uoms/${r._id}`);
                    loadAll();
                  }}
                  className="text-xs text-red-600 hover:underline"
                >
                  Delete
                </button>
              ),
            },
          ]}
        />
      )}

      {/* PRODUCT CREATE / EDIT MODAL */}
      <Modal
        isOpen={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingItem ? `Edit ${editingItem.name}` : 'Add Menu / Retail Product'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={saveProduct} className="space-y-4">
          <ImageUploadField
            endpoint={
              editingItem?._id
                ? `/operations/upload-image/${editingItem?._id}`
                : '/operations/upload-image'
            }
            label="Product Picture"
            value={pImageUrl}
            onChange={setPImageUrl}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Product Name</label>
              <input
                type="text"
                required
                value={pName}
                onChange={e => setPName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">SKU</label>
              <input
                type="text"
                value={pSku}
                onChange={e => setPSku(e.target.value)}
                placeholder="Auto"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={pCategory}
                onChange={e => setPCategory(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {categories.map(c => (
                  <option key={c._id} value={c.name}>
                    {c.name}
                  </option>
                ))}
                {categories.length === 0 && <option value="Bistro Grill">Bistro Grill</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Catalog Type</label>
              <select
                value={pType}
                onChange={e => setPType(e.target.value as 'menu' | 'retail')}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="menu">Menu Dish / Drink</option>
                <option value="retail">Retail Item</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Kitchen Station</label>
              <select
                value={pStation}
                onChange={e => setPStation(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {stations.map(s => (
                  <option key={s._id} value={s.name}>
                    {s.name}
                  </option>
                ))}
                <option value="Hot Line">Hot Line</option>
                <option value="Grill">Grill</option>
                <option value="Barista">Barista</option>
                <option value="Bakery">Bakery</option>
                <option value="Bar">Bar</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit (UOM)</label>
              <select
                value={pUom}
                onChange={e => setPUom(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {uoms.map(u => (
                  <option key={u._id} value={u.symbol}>
                    {u.name} ({u.symbol})
                  </option>
                ))}
                {uoms.length === 0 && <option value="portion">portion</option>}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Selling Price ({symbol})</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={pPrice}
                onChange={e => setPPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Recipe Cost ({symbol})</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={pCost}
                onChange={e => setPCost(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Stock Qty</label>
              <input
                type="number"
                min={0}
                value={pStock}
                onChange={e => setPStock(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Prep SLA (min)</label>
              <input
                type="number"
                min={1}
                value={pPrepMin}
                onChange={e => setPPrepMin(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Tax Category</label>
              <select
                value={pTaxId}
                onChange={e => setPTaxId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Default Tenant VAT</option>
                {taxCategories.map(t => (
                  <option key={t._id} value={t._id}>
                    {t.name} ({t.rate}%)
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={pTaxExempt}
                  onChange={e => setPTaxExempt(e.target.checked)}
                  className="rounded"
                />
                <span>Mark item as Tax / VAT Exempt (0%) on IRD bills</span>
              </label>
            </div>
          </div>

          {modifierGroups.length > 0 && (
            <div>
              <label className="block text-xs font-medium mb-1.5">Attached Modifier Groups</label>
              <div className="flex flex-wrap gap-2">
                {modifierGroups.map(mg => {
                  const active = pModIds.includes(mg._id);
                  return (
                    <button
                      key={mg._id}
                      type="button"
                      onClick={() =>
                        setPModIds(prev =>
                          active ? prev.filter(id => id !== mg._id) : [...prev, mg._id]
                        )
                      }
                      className={`px-2.5 py-1 text-xs rounded-lg border ${active ? 'border-accent bg-accent-soft font-medium' : 'border-slate-200 dark:border-slate-700'}`}
                    >
                      {mg.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Calories (kcal)</label>
              <input
                type="number"
                min={0}
                value={pCalories}
                onChange={e => setPCalories(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Allergens (comma-sep)</label>
              <input
                type="text"
                value={pAllergens}
                onChange={e => setPAllergens(e.target.value)}
                placeholder="Dairy, Gluten"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Dietary Tags</label>
              <input
                type="text"
                value={pTags}
                onChange={e => setPTags(e.target.value)}
                placeholder="Vegetarian, Signature"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input
              type="text"
              value={pDesc}
              onChange={e => setPDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Product
            </button>
          </div>
        </form>
      </Modal>

      {/* AVAILABILITY SCHEDULE MODAL */}
      <Modal
        isOpen={Boolean(availItem)}
        onClose={() => setAvailItem(null)}
        title={`Availability · ${availItem?.name ?? ''}`}
      >
        <form onSubmit={saveAvailSchedule} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Available From</label>
              <input
                type="time"
                value={availFrom}
                onChange={e => setAvailFrom(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Available To</label>
              <input
                type="time"
                value={availTo}
                onChange={e => setAvailTo(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Active Days</label>
            <div className="flex flex-wrap gap-1.5">
              {DAYS_OF_WEEK.map(d => {
                const active = availDays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      setAvailDays(prev => (active ? prev.filter(x => x !== d) : [...prev, d]))
                    }
                    className={`px-2.5 py-1 text-xs rounded ${active ? 'btn-accent' : 'bg-slate-100 dark:bg-slate-800'}`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
          {branches.length > 0 && (
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Block (86) on Specific Branches
              </label>
              <div className="space-y-1.5">
                {branches.map(b => {
                  const blocked = availBlockedBranches.includes(b._id);
                  return (
                    <label key={b._id} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={blocked}
                        onChange={() =>
                          setAvailBlockedBranches(prev =>
                            blocked ? prev.filter(id => id !== b._id) : [...prev, b._id]
                          )
                        }
                        className="rounded"
                      />
                      <span>
                        {b.name} ({b.code})
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAvailItem(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Availability
            </button>
          </div>
        </form>
      </Modal>

      {/* MENU CREATE MODAL */}
      <Modal
        isOpen={menuModalOpen}
        onClose={() => setMenuModalOpen(false)}
        title="Create Menu Definition"
      >
        <form onSubmit={saveMenuDef} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Menu Name</label>
            <input
              type="text"
              required
              value={mName}
              onChange={e => setMName(e.target.value)}
              placeholder="Weekend Brunch Menu"
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Channel</label>
              <input
                type="text"
                value={mChannel}
                onChange={e => setMChannel(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Linked Price List</label>
              <select
                value={mPriceListId}
                onChange={e => setMPriceListId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Standard Menu Prices</option>
                {priceLists.map(pl => (
                  <option key={pl._id} value={pl._id}>
                    {pl.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Active From</label>
              <input
                type="time"
                value={mFrom}
                onChange={e => setMFrom(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Active To</label>
              <input
                type="time"
                value={mTo}
                onChange={e => setMTo(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DAYS_OF_WEEK.map(d => {
              const active = mDays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() =>
                    setMDays(prev => (active ? prev.filter(x => x !== d) : [...prev, d]))
                  }
                  className={`px-2.5 py-1 text-xs rounded ${active ? 'btn-accent' : 'bg-slate-100 dark:bg-slate-800'}`}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMenuModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Menu
            </button>
          </div>
        </form>
      </Modal>

      {/* CATEGORY MODAL */}
      <Modal
        isOpen={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Create Menu Category"
      >
        <form onSubmit={saveCategory} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category Name</label>
              <input
                type="text"
                required
                value={cName}
                onChange={e => setCName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Code</label>
              <input
                type="text"
                value={cCode}
                onChange={e => setCCode(e.target.value)}
                placeholder="BRG"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Display Order</label>
              <input
                type="number"
                min={1}
                value={cOrder}
                onChange={e => setCOrder(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Default Station</label>
              <select
                value={cStation}
                onChange={e => setCStation(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {stations.map(s => (
                  <option key={s._id} value={s.name}>
                    {s.name}
                  </option>
                ))}
                <option value="Hot Line">Hot Line</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Scope</label>
              <select
                value={cScope}
                onChange={e => setCScope(e.target.value as 'menu' | 'retail' | 'both')}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="menu">Menu</option>
                <option value="retail">Retail</option>
                <option value="both">Both</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input
              type="text"
              value={cDesc}
              onChange={e => setCDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Category
            </button>
          </div>
        </form>
      </Modal>

      {/* MODIFIER GROUP MODAL */}
      <Modal
        isOpen={modModalOpen}
        onClose={() => setModModalOpen(false)}
        title={editingMod ? `Edit ${editingMod.name}` : 'Create Modifier Group'}
      >
        <form onSubmit={saveModifierGroup} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Group Name</label>
            <input
              type="text"
              required
              value={mgName}
              onChange={e => setMgName(e.target.value)}
              placeholder="Milk Choice"
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-3 gap-3 items-center">
            <div>
              <label className="block text-xs font-medium mb-1">Selection Type</label>
              <select
                value={mgType}
                onChange={e => setMgType(e.target.value as 'single' | 'multiple')}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="single">Single Select</option>
                <option value="multiple">Multiple Select</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Max Options</label>
              <input
                type="number"
                min={1}
                disabled={mgType === 'single'}
                value={mgType === 'single' ? 1 : mgMax}
                onChange={e => setMgMax(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-xs pt-5">
              <input
                type="checkbox"
                checked={mgRequired}
                onChange={e => setMgRequired(e.target.checked)}
                className="rounded"
              />
              <span>Required</span>
            </label>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Modifier Options</span>
              <button
                type="button"
                onClick={() =>
                  setMgOptions(prev => [
                    ...prev,
                    { name: '', priceDelta: 0, isDefault: false, isAvailable: true },
                  ])
                }
                className="text-xs text-accent hover:underline"
              >
                + Add Option
              </button>
            </div>
            {mgOptions.map((opt, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  required
                  placeholder="Option name"
                  value={opt.name}
                  onChange={e =>
                    setMgOptions(prev =>
                      prev.map((o, i) => (i === idx ? { ...o, name: e.target.value } : o))
                    )
                  }
                  className="col-span-6 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="number"
                  step="0.25"
                  placeholder={`+${symbol}`}
                  value={opt.priceDelta}
                  onChange={e =>
                    setMgOptions(prev =>
                      prev.map((o, i) =>
                        i === idx ? { ...o, priceDelta: Number(e.target.value) } : o
                      )
                    )
                  }
                  className="col-span-3 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <label className="col-span-2 flex items-center gap-1 text-[11px]">
                  <input
                    type="checkbox"
                    checked={opt.isDefault}
                    onChange={e =>
                      setMgOptions(prev =>
                        prev.map((o, i) => (i === idx ? { ...o, isDefault: e.target.checked } : o))
                      )
                    }
                  />
                  <span>Def</span>
                </label>
                <button
                  type="button"
                  onClick={() => setMgOptions(prev => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Modifier Group
            </button>
          </div>
        </form>
      </Modal>

      {/* PRICE LIST MODAL */}
      <Modal isOpen={plModalOpen} onClose={() => setPlModalOpen(false)} title="Create Price List">
        <form onSubmit={savePriceList} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Price List Name</label>
              <input
                type="text"
                required
                value={plName}
                onChange={e => setPlName(e.target.value)}
                placeholder="Happy Hour 4–7 PM"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Channel</label>
              <input
                type="text"
                value={plChannel}
                onChange={e => setPlChannel(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Adjustment Type</label>
              <select
                value={plAdjType}
                onChange={e => setPlAdjType(e.target.value as PriceListRow['adjustmentType'])}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="percent_discount">Percentage Discount (-%)</option>
                <option value="percent_markup">Percentage Markup (+%)</option>
                <option value="fixed_override">Fixed Item Overrides</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Adjustment %</label>
              <input
                type="number"
                step="0.5"
                min={0}
                value={plAdjVal}
                onChange={e => setPlAdjVal(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Valid From</label>
              <input
                type="date"
                value={plValidFrom}
                onChange={e => setPlValidFrom(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Valid To</label>
              <input
                type="date"
                value={plValidTo}
                onChange={e => setPlValidTo(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPlModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create Price List
            </button>
          </div>
        </form>
      </Modal>

      {/* PRICE LIST SKU OVERRIDES MODAL */}
      <Modal
        isOpen={Boolean(overridePl)}
        onClose={() => setOverridePl(null)}
        title={`Price Overrides · ${overridePl?.name ?? ''}`}
      >
        {overridePl && (
          <div className="space-y-4">
            <form onSubmit={addOverrideToPriceList} className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-7">
                <label className="block text-xs font-medium mb-1">Product</label>
                <select
                  value={overrideItemId}
                  onChange={e => setOverrideItemId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {items.map(it => (
                    <option key={it._id} value={it._id}>
                      {it.name} ({format(it.price)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-3">
                <label className="block text-xs font-medium mb-1">Override ({symbol})</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={overrideCustomPrice}
                  onChange={e => setOverrideCustomPrice(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="col-span-2 btn-accent py-2 text-xs font-medium rounded-lg"
              >
                Set
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
              {(overridePl.itemOverrides ?? []).map((ov, i) => (
                <div key={i} className="py-2 flex items-center justify-between text-xs">
                  <span>{ov.itemName}</span>
                  <span className="font-mono font-semibold">{format(ov.customPrice)}</span>
                </div>
              ))}
              {(overridePl.itemOverrides?.length ?? 0) === 0 && (
                <div className="py-6 text-center text-xs text-slate-500">
                  No SKU-specific price overrides yet.
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* TAX CATEGORY MODAL */}
      <Modal
        isOpen={taxModalOpen}
        onClose={() => setTaxModalOpen(false)}
        title="Create Tax / VAT Category"
      >
        <form onSubmit={saveTaxCategory} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Tax Name</label>
              <input
                type="text"
                required
                value={txName}
                onChange={e => setTxName(e.target.value)}
                placeholder="Standard VAT (13%)"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Code</label>
              <input
                type="text"
                required
                value={txCode}
                onChange={e => setTxCode(e.target.value)}
                placeholder="VAT-13"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Rate (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={txRate}
                onChange={e => setTxRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tax Type</label>
              <select
                value={txType}
                onChange={e => setTxType(e.target.value as TaxCategoryRow['taxType'])}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="VAT">VAT</option>
                <option value="Sales Tax">Sales Tax</option>
                <option value="Service Charge">Service Charge</option>
                <option value="Excise">Excise</option>
                <option value="Exempt">Exempt</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">IRD Tax Code</label>
              <input
                type="text"
                value={txIrdCode}
                onChange={e => setTxIrdCode(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex gap-4 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={txInclusive}
                onChange={e => setTxInclusive(e.target.checked)}
              />{' '}
              Tax Inclusive
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={txDefault}
                onChange={e => setTxDefault(e.target.checked)}
              />{' '}
              Default Category
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTaxModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Tax Category
            </button>
          </div>
        </form>
      </Modal>

      {/* UOM MODAL */}
      <Modal
        isOpen={uomModalOpen}
        onClose={() => setUomModalOpen(false)}
        title="Create Unit of Measurement (UOM)"
      >
        <form onSubmit={saveUom} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Unit Name</label>
              <input
                type="text"
                required
                value={uName}
                onChange={e => setUName(e.target.value)}
                placeholder="Kilogram"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Symbol</label>
              <input
                type="text"
                required
                value={uSymbol}
                onChange={e => setUSymbol(e.target.value)}
                placeholder="kg"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Dimension</label>
              <select
                value={uCat}
                onChange={e => setUCat(e.target.value as UomRow['category'])}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Serving">Serving</option>
                <option value="Weight">Weight</option>
                <option value="Volume">Volume</option>
                <option value="Count">Count</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Base Symbol</label>
              <input
                type="text"
                value={uBase}
                onChange={e => setUBase(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Factor</label>
              <input
                type="number"
                step="0.01"
                min={0.001}
                value={uFactor}
                onChange={e => setUFactor(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setUomModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Create UOM
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
