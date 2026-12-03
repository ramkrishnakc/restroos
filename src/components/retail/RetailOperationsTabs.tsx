import type { PaginationMeta } from '@restro/shared';
import { CheckCircle2, ChevronLeft, ChevronRight, Plus, RotateCcw, Search, ShieldCheck, Wrench } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { apiClient } from '../../services/api';
import { useCurrency } from '../../utils/currency';

export interface RetailProductOption {
  _id: string;
  name: string;
  sku: string;
  price: number;
  warrantyMonths?: number;
}

interface RetailSerialRow {
  _id: string;
  menuItemId?: string;
  itemName: string;
  sku: string;
  serialNumber: string;
  batchNumber?: string;
  warehouseName?: string;
  status: 'In Stock' | 'Reserved' | 'Sold' | 'Returned' | 'In Service' | 'Defective';
  customerName?: string;
  orderNumber?: string;
  soldAt?: string;
  warrantyMonths: number;
  warrantyExpiresAt?: string;
  notes?: string;
}

interface RetailReturnRow {
  _id: string;
  returnNumber: string;
  orderNumber?: string;
  customerName: string;
  items: Array<{ menuItemId?: string; itemName: string; sku?: string; serialNumber?: string; qty: number; unitPrice: number }>;
  returnReason: string;
  condition: 'Unopened' | 'Opened' | 'Defective';
  resolution: 'Refund' | 'Exchange' | 'Store Credit';
  refundAmount: number;
  restocked: boolean;
  status: 'Requested' | 'Approved' | 'Completed' | 'Rejected';
  createdAt: string;
}

interface RetailServiceRow {
  _id: string;
  ticketNumber: string;
  customerName: string;
  customerPhone?: string;
  itemName: string;
  serialNumber?: string;
  serviceType: string;
  fee: number;
  assignedTechnician?: string;
  promisedDate?: string;
  notes?: string;
  status: 'Queued' | 'In Progress' | 'Ready' | 'Completed';
}

interface RetailWarrantyRow {
  _id: string;
  warrantyNumber: string;
  itemName: string;
  serialNumber?: string;
  orderNumber?: string;
  customerName: string;
  coverageMonths: number;
  startDate: string;
  endDate: string;
  coverageTerms?: string;
  claimCount: number;
  lastClaimNotes?: string;
  status: 'Active' | 'Claim Open' | 'Replaced' | 'Expired';
}

interface RetailSettingsData {
  storeDisplayName: string;
  defaultWarrantyMonths: number;
  returnWindowDays: number;
  autoGenerateSerials: boolean;
  requireSerialOnHighValue: boolean;
  highValueThreshold: number;
  barcodeFormat: string;
  receiptFooterNote: string;
  allowNegativeRetailStock: boolean;
  defaultTaxCategoryCode: string;
  enableStoreLayoutZones: boolean;
}

type OperationsTabType = 'serials' | 'returns' | 'services' | 'warranties' | 'settings';

export function RetailOperationsTabs({
  activeTab,
  products,
  onMutated,
}: {
  activeTab: OperationsTabType;
  products: RetailProductOption[];
  onMutated: () => void;
}) {
  const { format } = useCurrency();

  // Serials state
  const [serials, setSerials] = useState<RetailSerialRow[]>([]);
  const [serialsMeta, setSerialsMeta] = useState<PaginationMeta>();
  const [serialsLoading, setSerialsLoading] = useState(false);
  const [serialPage, setSerialPage] = useState(1);
  const [serialSearch, setSerialSearch] = useState('');
  const [serialStatusFilter, setSerialStatusFilter] = useState('All');
  const [serialSortBy, setSerialSortBy] = useState('createdAt');
  const [serialSortOrder, setSerialSortOrder] = useState<'asc' | 'desc'>('desc');
  const [serialModalOpen, setSerialModalOpen] = useState(false);
  const [snProductId, setSnProductId] = useState('');
  const [snPrefix, setSnPrefix] = useState('');
  const [snBulkCount, setSnBulkCount] = useState(1);
  const [snBatch, setSnBatch] = useState('LOT-2026');
  const [snWarehouse, setSnWarehouse] = useState('Main Retail Floor');

  // Returns state
  const [returns, setReturns] = useState<RetailReturnRow[]>([]);
  const [returnsMeta, setReturnsMeta] = useState<PaginationMeta>();
  const [returnsLoading, setReturnsLoading] = useState(false);
  const [returnsPage, setReturnsPage] = useState(1);
  const [returnsSearch, setReturnsSearch] = useState('');
  const [returnsStatusFilter, setReturnsStatusFilter] = useState('All');
  const [returnsSort, setReturnsSort] = useState('createdAt:desc');
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [retOrderNumber, setRetOrderNumber] = useState('');
  const [retCustomerName, setRetCustomerName] = useState('');
  const [retProductId, setRetProductId] = useState('');
  const [retSerialNumber, setRetSerialNumber] = useState('');
  const [retQty, setRetQty] = useState(1);
  const [retCondition, setRetCondition] = useState<'Unopened' | 'Opened' | 'Defective'>('Opened');
  const [retResolution, setRetResolution] = useState<'Refund' | 'Exchange' | 'Store Credit'>('Refund');
  const [retReason, setRetReason] = useState('');

  // Services state
  const [services, setServices] = useState<RetailServiceRow[]>([]);
  const [servicesMeta, setServicesMeta] = useState<PaginationMeta>();
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesPage, setServicesPage] = useState(1);
  const [servicesSearch, setServicesSearch] = useState('');
  const [servicesStatusFilter, setServicesStatusFilter] = useState('All');
  const [servicesSort, setServicesSort] = useState('createdAt:desc');
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [srvCustomer, setSrvCustomer] = useState('');
  const [srvPhone, setSrvPhone] = useState('');
  const [srvItem, setSrvItem] = useState('');
  const [srvSerial, setSrvSerial] = useState('');
  const [srvType, setSrvType] = useState('Calibration & Setup');
  const [srvFee, setSrvFee] = useState(25);
  const [srvNotes, setSrvNotes] = useState('');

  // Warranties state
  const [warranties, setWarranties] = useState<RetailWarrantyRow[]>([]);
  const [warrantiesMeta, setWarrantiesMeta] = useState<PaginationMeta>();
  const [warrantiesLoading, setWarrantiesLoading] = useState(false);
  const [warrantiesPage, setWarrantiesPage] = useState(1);
  const [warrantiesSearch, setWarrantiesSearch] = useState('');
  const [warrantiesStatusFilter, setWarrantiesStatusFilter] = useState('All');
  const [warrantiesSortBy, setWarrantiesSortBy] = useState('createdAt');
  const [warrantiesSortOrder, setWarrantiesSortOrder] = useState<'asc' | 'desc'>('desc');
  const [warrantyModalOpen, setWarrantyModalOpen] = useState(false);
  const [wrnProductId, setWrnProductId] = useState('');
  const [wrnSerial, setWrnSerial] = useState('');
  const [wrnOrder, setWrnOrder] = useState('');
  const [wrnCustomer, setWrnCustomer] = useState('');
  const [wrnMonths, setWrnMonths] = useState(12);
  const [wrnTerms, setWrnTerms] = useState('');

  // Settings state
  const [settings, setSettings] = useState<RetailSettingsData>({
    storeDisplayName: 'RestroOS Artisan Retail Boutique',
    defaultWarrantyMonths: 12,
    returnWindowDays: 14,
    autoGenerateSerials: true,
    requireSerialOnHighValue: true,
    highValueThreshold: 100,
    barcodeFormat: 'EAN-13',
    receiptFooterNote: 'Exchangeable within 14 days with original receipt.',
    allowNegativeRetailStock: false,
    defaultTaxCategoryCode: 'VAT13',
    enableStoreLayoutZones: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  const loadSerials = () => {
    setSerialsLoading(true);
    return apiClient
      .get('/retail/serials', {
        params: {
          page: serialPage,
          limit: 12,
          search: serialSearch || undefined,
          status: serialStatusFilter !== 'All' ? serialStatusFilter : undefined,
          sortBy: serialSortBy,
          sortOrder: serialSortOrder,
        },
      })
      .then((res) => {
        setSerials(res.data.items ?? []);
        setSerialsMeta(res.data.meta);
      })
      .finally(() => setSerialsLoading(false));
  };

  const loadReturns = () => {
    setReturnsLoading(true);
    const [sortBy, sortOrder] = returnsSort.split(':');
    return apiClient
      .get('/retail/returns', {
        params: {
          page: returnsPage,
          limit: 8,
          search: returnsSearch || undefined,
          status: returnsStatusFilter !== 'All' ? returnsStatusFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setReturns(res.data.items ?? []);
        setReturnsMeta(res.data.meta);
      })
      .finally(() => setReturnsLoading(false));
  };

  const loadServices = () => {
    setServicesLoading(true);
    const [sortBy, sortOrder] = servicesSort.split(':');
    return apiClient
      .get('/retail/services', {
        params: {
          page: servicesPage,
          limit: 9,
          search: servicesSearch || undefined,
          status: servicesStatusFilter !== 'All' ? servicesStatusFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setServices(res.data.items ?? []);
        setServicesMeta(res.data.meta);
      })
      .finally(() => setServicesLoading(false));
  };

  const loadWarranties = () => {
    setWarrantiesLoading(true);
    return apiClient
      .get('/retail/warranties', {
        params: {
          page: warrantiesPage,
          limit: 12,
          search: warrantiesSearch || undefined,
          status: warrantiesStatusFilter !== 'All' ? warrantiesStatusFilter : undefined,
          sortBy: warrantiesSortBy,
          sortOrder: warrantiesSortOrder,
        },
      })
      .then((res) => {
        setWarranties(res.data.items ?? []);
        setWarrantiesMeta(res.data.meta);
      })
      .finally(() => setWarrantiesLoading(false));
  };

  const loadSettings = () => apiClient.get('/retail/settings').then((res) => setSettings(res.data));

  useEffect(() => {
    if (activeTab === 'serials') loadSerials();
  }, [activeTab, serialPage, serialSearch, serialStatusFilter, serialSortBy, serialSortOrder]);

  useEffect(() => {
    if (activeTab === 'returns') loadReturns();
  }, [activeTab, returnsPage, returnsSearch, returnsStatusFilter, returnsSort]);

  useEffect(() => {
    if (activeTab === 'services') loadServices();
  }, [activeTab, servicesPage, servicesSearch, servicesStatusFilter, servicesSort]);

  useEffect(() => {
    if (activeTab === 'warranties') loadWarranties();
  }, [activeTab, warrantiesPage, warrantiesSearch, warrantiesStatusFilter, warrantiesSortBy, warrantiesSortOrder]);

  useEffect(() => {
    if (activeTab === 'settings') loadSettings();
  }, [activeTab]);

  const handleSerialSort = (field: string) => {
    if (serialSortBy === field) {
      setSerialSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSerialSortBy(field);
      setSerialSortOrder('asc');
    }
    setSerialPage(1);
  };

  const handleWarrantiesSort = (field: string) => {
    if (warrantiesSortBy === field) {
      setWarrantiesSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setWarrantiesSortBy(field);
      setWarrantiesSortOrder('asc');
    }
    setWarrantiesPage(1);
  };

  const handleCreateSerial = async (e: FormEvent) => {
    e.preventDefault();
    const pid = snProductId || products[0]?._id;
    if (!pid) return;
    await apiClient.post('/retail/serials', {
      menuItemId: pid,
      serialNumber: snPrefix || undefined,
      bulkCount: snBulkCount,
      batchNumber: snBatch,
      warehouseName: snWarehouse,
    });
    setSerialModalOpen(false);
    setSnPrefix('');
    setSnBulkCount(1);
    await loadSerials();
    onMutated();
  };

  const handleSerialStatus = async (id: string, status: RetailSerialRow['status']) => {
    await apiClient.patch(`/retail/serials/${id}`, { status });
    await loadSerials();
    onMutated();
  };

  const handleCreateReturn = async (e: FormEvent) => {
    e.preventDefault();
    const chosen = products.find((p) => p._id === (retProductId || products[0]?._id));
    if (!retCustomerName.trim() || !chosen) return;
    await apiClient.post('/retail/returns', {
      orderNumber: retOrderNumber,
      customerName: retCustomerName,
      condition: retCondition,
      resolution: retResolution,
      returnReason: retReason || 'Customer Return',
      items: [
        {
          menuItemId: chosen._id,
          itemName: chosen.name,
          sku: chosen.sku,
          serialNumber: retSerialNumber || undefined,
          qty: retQty,
          unitPrice: chosen.price,
        },
      ],
    });
    setReturnModalOpen(false);
    setRetOrderNumber('');
    setRetCustomerName('');
    setRetSerialNumber('');
    setRetReason('');
    await loadReturns();
    onMutated();
  };

  const handleReturnAction = async (id: string, status: RetailReturnRow['status'], restockItems = false) => {
    await apiClient.patch(`/retail/returns/${id}`, { status, restockItems });
    await loadReturns();
    onMutated();
  };

  const handleCreateService = async (e: FormEvent) => {
    e.preventDefault();
    if (!srvCustomer.trim() || !srvItem.trim()) return;
    await apiClient.post('/retail/services', {
      customerName: srvCustomer,
      customerPhone: srvPhone,
      itemName: srvItem,
      serialNumber: srvSerial,
      serviceType: srvType,
      fee: srvFee,
      notes: srvNotes,
    });
    setServiceModalOpen(false);
    setSrvCustomer('');
    setSrvPhone('');
    setSrvItem('');
    setSrvSerial('');
    setSrvNotes('');
    await loadServices();
    onMutated();
  };

  const handleServiceStatus = async (id: string, status: RetailServiceRow['status']) => {
    await apiClient.patch(`/retail/services/${id}`, { status });
    await loadServices();
    onMutated();
  };

  const handleCreateWarranty = async (e: FormEvent) => {
    e.preventDefault();
    const chosen = products.find((p) => p._id === (wrnProductId || products[0]?._id));
    if (!chosen || !wrnCustomer.trim()) return;
    await apiClient.post('/retail/warranties', {
      menuItemId: chosen._id,
      itemName: chosen.name,
      serialNumber: wrnSerial,
      orderNumber: wrnOrder,
      customerName: wrnCustomer,
      coverageMonths: wrnMonths,
      coverageTerms: wrnTerms || undefined,
    });
    setWarrantyModalOpen(false);
    setWrnSerial('');
    setWrnOrder('');
    setWrnCustomer('');
    setWrnTerms('');
    await loadWarranties();
    onMutated();
  };

  const handleWarrantyClaim = async (id: string, status: RetailWarrantyRow['status']) => {
    await apiClient.patch(`/retail/warranties/${id}`, {
      status,
      claimNotes: status === 'Claim Open' ? 'Warranty inspection ticket initiated' : undefined,
    });
    await loadWarranties();
    onMutated();
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg('');
    try {
      const res = await apiClient.patch('/retail/settings', settings);
      setSettings(res.data);
      setSettingsSavedMsg('Retail store preferences saved.');
      onMutated();
    } finally {
      setSavingSettings(false);
    }
  };

  if (activeTab === 'serials') {
    return (
      <div className="space-y-4">
        <DataTable
          rows={serials}
          rowKey={(r) => r._id}
          loading={serialsLoading}
          search={serialSearch}
          onSearchChange={(v) => { setSerialSearch(v); setSerialPage(1); }}
          searchPlaceholder="Search serial #, SKU, product, customer, order..."
          filterOptions={['All', 'In Stock', 'Reserved', 'Sold', 'Returned', 'In Service', 'Defective']}
          activeFilter={serialStatusFilter}
          onFilterChange={(v) => { setSerialStatusFilter(v); setSerialPage(1); }}
          sortBy={serialSortBy}
          sortOrder={serialSortOrder}
          onSortChange={handleSerialSort}
          meta={serialsMeta}
          onPageChange={setSerialPage}
          toolbarExtra={
            <button
              type="button"
              onClick={() => {
                setSnProductId(products[0]?._id ?? '');
                setSerialModalOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register Serial Batch</span>
            </button>
          }
          columns={[
            {
              key: 'serialNumber',
              label: 'Serial Number',
              sortable: true,
              render: (sn) => <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{sn.serialNumber}</span>,
            },
            {
              key: 'itemName',
              label: 'Product & SKU',
              sortable: true,
              render: (sn) => (
                <div className="text-xs">
                  <div className="font-medium">{sn.itemName}</div>
                  <div className="text-[11px] font-mono text-slate-500">{sn.sku}</div>
                </div>
              ),
            },
            {
              key: 'warehouseName',
              label: 'Warehouse / Batch',
              sortable: true,
              render: (sn) => (
                <div className="text-xs">
                  <div>{sn.warehouseName || 'Main Retail Floor'}</div>
                  <div className="text-[11px] text-slate-500">{sn.batchNumber || '-'}</div>
                </div>
              ),
            },
            {
              key: 'customerName',
              label: 'Customer / Order',
              sortable: true,
              render: (sn) => (
                <div className="text-xs">
                  <div>{sn.customerName || 'Unassigned'}</div>
                  <div className="text-[11px] font-mono text-slate-500">{sn.orderNumber || '-'}</div>
                </div>
              ),
            },
            {
              key: 'warrantyExpiresAt',
              label: 'Warranty',
              sortable: true,
              render: (sn) => (
                <div className="text-xs">
                  <div>{sn.warrantyMonths} mo</div>
                  {sn.warrantyExpiresAt && <div className="text-[11px] text-slate-500">Exp {sn.warrantyExpiresAt}</div>}
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (sn) => <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 dark:bg-slate-800">{sn.status}</span>,
            },
            {
              key: 'actions',
              label: 'Update',
              align: 'right',
              render: (sn) => (
                <select
                  value={sn.status}
                  onChange={(e) => handleSerialStatus(sn._id, e.target.value as RetailSerialRow['status'])}
                  className="px-2 py-1 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                >
                  {['In Stock', 'Reserved', 'Sold', 'Returned', 'In Service', 'Defective'].map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              ),
            },
          ]}
        />

        <Modal isOpen={serialModalOpen} onClose={() => setSerialModalOpen(false)} title="Register Serial Numbers">
          <form onSubmit={handleCreateSerial} className="space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1">Retail Product</label>
              <select
                value={snProductId}
                onChange={(e) => setSnProductId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Serial # / Prefix</label>
                <input
                  type="text"
                  value={snPrefix}
                  onChange={(e) => setSnPrefix(e.target.value)}
                  placeholder="Auto-generate if empty"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Quantity (1–25)</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={snBulkCount}
                  onChange={(e) => setSnBulkCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Batch / Lot #</label>
                <input
                  type="text"
                  value={snBatch}
                  onChange={(e) => setSnBatch(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Store Location</label>
                <input
                  type="text"
                  value={snWarehouse}
                  onChange={(e) => setSnWarehouse(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSerialModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
                Generate Serials
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  if (activeTab === 'returns') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={returnsSearch}
                onChange={(e) => { setReturnsSearch(e.target.value); setReturnsPage(1); }}
                placeholder="Search RMA #, order #, customer, reason..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {['All', 'Requested', 'Approved', 'Completed', 'Rejected'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => { setReturnsStatusFilter(st); setReturnsPage(1); }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    returnsStatusFilter === st
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <select
              value={returnsSort}
              onChange={(e) => { setReturnsSort(e.target.value); setReturnsPage(1); }}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="createdAt:desc">Sort: Newest</option>
              <option value="returnNumber:asc">Sort: RMA #</option>
              <option value="customerName:asc">Sort: Customer (A–Z)</option>
              <option value="refundAmount:desc">Sort: Highest Refund</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setRetProductId(products[0]?._id ?? '');
              setReturnModalOpen(true);
            }}
            className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Retail Return</span>
          </button>
        </div>

        {returnsLoading ? (
          <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">Loading retail returns...</div>
        ) : returns.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">No retail returns match your filters.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {returns.map((ret) => (
              <div key={ret._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-semibold">{ret.returnNumber} · {ret.orderNumber || 'Walk-in'}</div>
                    <div className="text-sm font-semibold mt-0.5">{ret.customerName}</div>
                    <div className="text-xs text-slate-500">{ret.returnReason} · {ret.condition} · {ret.resolution}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold tabular-nums">{format(ret.refundAmount)}</div>
                    <span className="inline-block mt-1 px-2 py-0.5 text-[11px] rounded bg-slate-100 dark:bg-slate-800 font-medium">
                      {ret.status}
                    </span>
                  </div>
                </div>
                <div className="text-xs bg-slate-50 dark:bg-slate-950 rounded-lg p-2.5 space-y-1">
                  {ret.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>
                        {it.qty}× {it.itemName} {it.serialNumber ? `(SN: ${it.serialNumber})` : ''}
                      </span>
                      <span className="tabular-nums">{format(it.unitPrice * it.qty)}</span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500">
                    {ret.restocked ? 'Inventory Restocked' : 'Pending Restock'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ret.status === 'Requested' && (
                      <button
                        type="button"
                        onClick={() => handleReturnAction(ret._id, 'Approved')}
                        className="px-2.5 py-1.5 text-xs bg-slate-100 dark:bg-slate-800 rounded-md"
                      >
                        Approve RMA
                      </button>
                    )}
                    {ret.status !== 'Completed' && ret.status !== 'Rejected' && (
                      <button
                        type="button"
                        onClick={() => handleReturnAction(ret._id, 'Completed', true)}
                        className="btn-accent px-2.5 py-1.5 text-xs rounded-md"
                      >
                        Complete & Restock
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {returnsMeta && (
          <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
            <span className="tabular-nums">
              Showing page <strong className="text-slate-900 dark:text-slate-100">{returnsMeta.page}</strong> of{' '}
              <strong className="text-slate-900 dark:text-slate-100">{returnsMeta.totalPages}</strong> ·{' '}
              <strong className="text-slate-900 dark:text-slate-100">{returnsMeta.total}</strong> total returns
            </span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={returnsMeta.page <= 1} onClick={() => setReturnsPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800">
                <ChevronLeft className="w-3.5 h-3.5" /><span>Previous</span>
              </button>
              <button type="button" disabled={returnsMeta.page >= returnsMeta.totalPages} onClick={() => setReturnsPage((p) => p + 1)} className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800">
                <span>Next</span><ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <Modal isOpen={returnModalOpen} onClose={() => setReturnModalOpen(false)} title="Create Retail Return (RMA)">
          <form onSubmit={handleCreateReturn} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Customer Name</label>
                <input type="text" required value={retCustomerName} onChange={(e) => setRetCustomerName(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Original Order #</label>
                <input type="text" value={retOrderNumber} onChange={(e) => setRetOrderNumber(e.target.value)} placeholder="ORD-..." className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Product Returned</label>
              <select value={retProductId} onChange={(e) => setRetProductId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({format(p.price)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Qty</label>
                <input type="number" min={1} value={retQty} onChange={(e) => setRetQty(Number(e.target.value))} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Condition</label>
                <select value={retCondition} onChange={(e) => setRetCondition(e.target.value as 'Unopened' | 'Opened' | 'Defective')} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <option value="Unopened">Unopened</option>
                  <option value="Opened">Opened</option>
                  <option value="Defective">Defective</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Resolution</label>
                <select value={retResolution} onChange={(e) => setRetResolution(e.target.value as 'Refund' | 'Exchange' | 'Store Credit')} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <option value="Refund">Refund</option>
                  <option value="Exchange">Exchange</option>
                  <option value="Store Credit">Store Credit</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Serial # (Optional)</label>
                <input type="text" value={retSerialNumber} onChange={(e) => setRetSerialNumber(e.target.value)} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Reason</label>
                <input type="text" value={retReason} onChange={(e) => setRetReason(e.target.value)} placeholder="e.g. Damaged packaging" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReturnModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Submit Return</button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  if (activeTab === 'services') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={servicesSearch}
                onChange={(e) => { setServicesSearch(e.target.value); setServicesPage(1); }}
                placeholder="Search ticket #, item, customer, SN..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {['All', 'Queued', 'In Progress', 'Ready', 'Completed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => { setServicesStatusFilter(st); setServicesPage(1); }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    servicesStatusFilter === st
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <select
              value={servicesSort}
              onChange={(e) => { setServicesSort(e.target.value); setServicesPage(1); }}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="createdAt:desc">Sort: Newest</option>
              <option value="ticketNumber:asc">Sort: Ticket #</option>
              <option value="customerName:asc">Sort: Customer (A–Z)</option>
              <option value="promisedDate:asc">Sort: Due Date</option>
              <option value="fee:desc">Sort: Highest Fee</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => setServiceModalOpen(true)}
            className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>New Service Ticket</span>
          </button>
        </div>

        {servicesLoading ? (
          <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">Loading service tickets...</div>
        ) : services.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">No service tickets match your filters.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {services.map((srv) => (
              <div key={srv._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="font-mono text-xs font-semibold">{srv.ticketNumber}</div>
                    <div className="text-sm font-semibold mt-0.5">{srv.itemName}</div>
                    <div className="text-xs text-slate-500">{srv.serviceType} · {srv.customerName}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-semibold tabular-nums">{format(srv.fee)}</div>
                    <span className="inline-block mt-1 px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded">{srv.status}</span>
                  </div>
                </div>
                {srv.serialNumber && <div className="text-[11px] font-mono text-slate-500">Serial: {srv.serialNumber}</div>}
                {srv.notes && <div className="text-xs text-slate-600 dark:text-slate-400">{srv.notes}</div>}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                  <span className="text-slate-500">Due: {srv.promisedDate || 'TBD'}</span>
                  <select
                    value={srv.status}
                    onChange={(e) => handleServiceStatus(srv._id, e.target.value as RetailServiceRow['status'])}
                    className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                  >
                    {['Queued', 'In Progress', 'Ready', 'Completed'].map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}

        {servicesMeta && (
          <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-500">
            <span className="tabular-nums">
              Showing page <strong className="text-slate-900 dark:text-slate-100">{servicesMeta.page}</strong> of{' '}
              <strong className="text-slate-900 dark:text-slate-100">{servicesMeta.totalPages}</strong> ·{' '}
              <strong className="text-slate-900 dark:text-slate-100">{servicesMeta.total}</strong> total tickets
            </span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={servicesMeta.page <= 1} onClick={() => setServicesPage((p) => Math.max(1, p - 1))} className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800">
                <ChevronLeft className="w-3.5 h-3.5" /><span>Previous</span>
              </button>
              <button type="button" disabled={servicesMeta.page >= servicesMeta.totalPages} onClick={() => setServicesPage((p) => p + 1)} className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800">
                <span>Next</span><ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <Modal isOpen={serviceModalOpen} onClose={() => setServiceModalOpen(false)} title="Create Retail Service Ticket">
          <form onSubmit={handleCreateService} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Customer Name</label>
                <input type="text" required value={srvCustomer} onChange={(e) => setSrvCustomer(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Phone</label>
                <input type="text" value={srvPhone} onChange={(e) => setSrvPhone(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Equipment / Item</label>
                <input type="text" required value={srvItem} onChange={(e) => setSrvItem(e.target.value)} placeholder="e.g. Precision Grinder" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Serial # (Optional)</label>
                <input type="text" value={srvSerial} onChange={(e) => setSrvSerial(e.target.value)} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Service Type</label>
                <select value={srvType} onChange={(e) => setSrvType(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {['Calibration & Setup', 'Repair', 'Gift Wrapping', 'Custom Grinding', 'Engraving', 'Warranty Inspection'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Service Fee</label>
                <input type="number" step="0.01" value={srvFee} onChange={(e) => setSrvFee(Number(e.target.value))} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Technician Notes</label>
              <textarea rows={2} value={srvNotes} onChange={(e) => setSrvNotes(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setServiceModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Ticket</button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  if (activeTab === 'warranties') {
    return (
      <div className="space-y-4">
        <DataTable
          rows={warranties}
          rowKey={(r) => r._id}
          loading={warrantiesLoading}
          search={warrantiesSearch}
          onSearchChange={(v) => { setWarrantiesSearch(v); setWarrantiesPage(1); }}
          searchPlaceholder="Search warranty #, serial #, customer, product..."
          filterOptions={['All', 'Active', 'Claim Open', 'Replaced', 'Expired']}
          activeFilter={warrantiesStatusFilter}
          onFilterChange={(v) => { setWarrantiesStatusFilter(v); setWarrantiesPage(1); }}
          sortBy={warrantiesSortBy}
          sortOrder={warrantiesSortOrder}
          onSortChange={handleWarrantiesSort}
          meta={warrantiesMeta}
          onPageChange={setWarrantiesPage}
          toolbarExtra={
            <button
              type="button"
              onClick={() => {
                setWrnProductId(products[0]?._id ?? '');
                setWarrantyModalOpen(true);
              }}
              className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Register Warranty</span>
            </button>
          }
          columns={[
            {
              key: 'warrantyNumber',
              label: 'Warranty #',
              sortable: true,
              render: (w) => <span className="font-mono text-xs font-semibold">{w.warrantyNumber}</span>,
            },
            {
              key: 'itemName',
              label: 'Product & Serial',
              sortable: true,
              render: (w) => (
                <div className="text-xs">
                  <div className="font-medium">{w.itemName}</div>
                  <div className="text-[11px] font-mono text-slate-500">{w.serialNumber || 'Non-serialized'}</div>
                </div>
              ),
            },
            {
              key: 'customerName',
              label: 'Customer / Order',
              sortable: true,
              render: (w) => (
                <div className="text-xs">
                  <div>{w.customerName}</div>
                  <div className="text-[11px] font-mono text-slate-500">{w.orderNumber || '-'}</div>
                </div>
              ),
            },
            {
              key: 'endDate',
              label: 'Coverage Window',
              sortable: true,
              render: (w) => (
                <div className="text-xs">
                  <div>{w.coverageMonths} months</div>
                  <div className="text-[11px] text-slate-500">{w.startDate} → {w.endDate}</div>
                </div>
              ),
            },
            {
              key: 'claimCount',
              label: 'Claims',
              sortable: true,
              render: (w) => <span className="text-xs tabular-nums">{w.claimCount}</span>,
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (w) => <span className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded font-medium">{w.status}</span>,
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (w) => (
                <div className="inline-flex gap-1.5">
                  {w.status === 'Active' && (
                    <button
                      type="button"
                      onClick={() => handleWarrantyClaim(w._id, 'Claim Open')}
                      className="px-2.5 py-1 text-[11px] border border-amber-300 text-amber-700 dark:text-amber-300 rounded"
                    >
                      Open Claim
                    </button>
                  )}
                  {w.status === 'Claim Open' && (
                    <button
                      type="button"
                      onClick={() => handleWarrantyClaim(w._id, 'Replaced')}
                      className="px-2.5 py-1 text-[11px] bg-emerald-600 text-white rounded"
                    >
                      Mark Replaced
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />

        <Modal isOpen={warrantyModalOpen} onClose={() => setWarrantyModalOpen(false)} title="Register Product Warranty">
          <form onSubmit={handleCreateWarranty} className="space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1">Retail Product</label>
              <select value={wrnProductId} onChange={(e) => setWrnProductId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {products.map((p) => (
                  <option key={p._id} value={p._id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Customer Name</label>
                <input type="text" required value={wrnCustomer} onChange={(e) => setWrnCustomer(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Coverage (Months)</label>
                <input type="number" min={1} value={wrnMonths} onChange={(e) => setWrnMonths(Number(e.target.value))} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Serial Number</label>
                <input type="text" value={wrnSerial} onChange={(e) => setWrnSerial(e.target.value)} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Order Reference</label>
                <input type="text" value={wrnOrder} onChange={(e) => setWrnOrder(e.target.value)} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Coverage Terms</label>
              <input type="text" value={wrnTerms} onChange={(e) => setWrnTerms(e.target.value)} placeholder="Parts & labor store coverage" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setWarrantyModalOpen(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Register Warranty</button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // Retail Settings tab
  return (
    <form onSubmit={handleSaveSettings} className="max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
      <div>
        <h3 className="text-base font-semibold">Retail Storefront & Policy Settings</h3>
        <p className="text-xs text-slate-500 mt-0.5">Configure default warranty terms, return windows, barcode standards, and POS retail rules.</p>
      </div>

      {settingsSavedMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{settingsSavedMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium mb-1">Retail Storefront Name</label>
          <input
            type="text"
            value={settings.storeDisplayName}
            onChange={(e) => setSettings({ ...settings, storeDisplayName: e.target.value })}
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Barcode Format</label>
          <select
            value={settings.barcodeFormat}
            onChange={(e) => setSettings({ ...settings, barcodeFormat: e.target.value })}
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <option value="EAN-13">EAN-13</option>
            <option value="UPC-A">UPC-A</option>
            <option value="CODE-128">CODE-128</option>
            <option value="QR">QR Code</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Default Warranty (Months)</label>
          <input
            type="number"
            min={0}
            value={settings.defaultWarrantyMonths}
            onChange={(e) => setSettings({ ...settings, defaultWarrantyMonths: Number(e.target.value) })}
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Return Window (Days)</label>
          <input
            type="number"
            min={0}
            value={settings.returnWindowDays}
            onChange={(e) => setSettings({ ...settings, returnWindowDays: Number(e.target.value) })}
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">High-Value Serial Threshold</label>
          <input
            type="number"
            min={0}
            value={settings.highValueThreshold}
            onChange={(e) => setSettings({ ...settings, highValueThreshold: Number(e.target.value) })}
            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Default Tax Category Code</label>
          <input
            type="text"
            value={settings.defaultTaxCategoryCode}
            onChange={(e) => setSettings({ ...settings, defaultTaxCategoryCode: e.target.value })}
            className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">Retail Receipt Footer Note</label>
        <input
          type="text"
          value={settings.receiptFooterNote}
          onChange={(e) => setSettings({ ...settings, receiptFooterNote: e.target.value })}
          className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={settings.autoGenerateSerials}
            onChange={(e) => setSettings({ ...settings, autoGenerateSerials: e.target.checked })}
          />
          <span>Auto-generate serial numbers on stock receipt</span>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={settings.requireSerialOnHighValue}
            onChange={(e) => setSettings({ ...settings, requireSerialOnHighValue: e.target.checked })}
          />
          <span>Require serial scan above threshold</span>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={settings.enableStoreLayoutZones}
            onChange={(e) => setSettings({ ...settings, enableStoreLayoutZones: e.target.checked })}
          />
          <span>Enable store floor layout & planograms</span>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={settings.allowNegativeRetailStock}
            onChange={(e) => setSettings({ ...settings, allowNegativeRetailStock: e.target.checked })}
          />
          <span>Allow negative retail stock on POS sale</span>
        </label>
      </div>

      <div className="flex justify-end pt-2">
        <button type="submit" disabled={savingSettings} className="btn-accent px-5 py-2 text-xs font-medium rounded-lg disabled:opacity-50">
          {savingSettings ? 'Saving...' : 'Save Retail Settings'}
        </button>
      </div>
    </form>
  );
}
