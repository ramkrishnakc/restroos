import { CheckCircle2, Plus, RotateCcw, ShieldCheck, Wrench } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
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
  const [serialSearch, setSerialSearch] = useState('');
  const [serialStatusFilter, setSerialStatusFilter] = useState('All');
  const [serialModalOpen, setSerialModalOpen] = useState(false);
  const [snProductId, setSnProductId] = useState('');
  const [snPrefix, setSnPrefix] = useState('');
  const [snBulkCount, setSnBulkCount] = useState(1);
  const [snBatch, setSnBatch] = useState('LOT-2026');
  const [snWarehouse, setSnWarehouse] = useState('Main Retail Floor');

  // Returns state
  const [returns, setReturns] = useState<RetailReturnRow[]>([]);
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

  const loadSerials = () =>
    apiClient
      .get('/retail/serials', {
        params: {
          limit: 60,
          search: serialSearch || undefined,
          status: serialStatusFilter !== 'All' ? serialStatusFilter : undefined,
        },
      })
      .then((res) => setSerials(res.data.items ?? []));

  const loadReturns = () => apiClient.get('/retail/returns', { params: { limit: 60 } }).then((res) => setReturns(res.data.items ?? []));
  const loadServices = () => apiClient.get('/retail/services', { params: { limit: 60 } }).then((res) => setServices(res.data.items ?? []));
  const loadWarranties = () => apiClient.get('/retail/warranties', { params: { limit: 60 } }).then((res) => setWarranties(res.data.items ?? []));
  const loadSettings = () => apiClient.get('/retail/settings').then((res) => setSettings(res.data));

  useEffect(() => {
    if (activeTab === 'serials') loadSerials();
    if (activeTab === 'returns') loadReturns();
    if (activeTab === 'services') loadServices();
    if (activeTab === 'warranties') loadWarranties();
    if (activeTab === 'settings') loadSettings();
  }, [activeTab, serialSearch, serialStatusFilter]);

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
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={serialSearch}
              onChange={(e) => setSerialSearch(e.target.value)}
              placeholder="Search serial #, SKU, customer, order..."
              className="w-64 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <select
              value={serialStatusFilter}
              onChange={(e) => setSerialStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {['All', 'In Stock', 'Reserved', 'Sold', 'Returned', 'In Service', 'Defective'].map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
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
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-3 px-4">Serial Number</th>
                <th className="py-3 px-4">Product & SKU</th>
                <th className="py-3 px-4">Warehouse / Batch</th>
                <th className="py-3 px-4">Customer / Order</th>
                <th className="py-3 px-4">Warranty</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {serials.map((sn) => (
                <tr key={sn._id}>
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">{sn.serialNumber}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium">{sn.itemName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{sn.sku}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div>{sn.warehouseName || 'Main Retail Floor'}</div>
                    <div className="text-[11px] text-slate-500">{sn.batchNumber || '-'}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div>{sn.customerName || 'Unassigned'}</div>
                    <div className="text-[11px] font-mono text-slate-500">{sn.orderNumber || '-'}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div>{sn.warrantyMonths} mo</div>
                    {sn.warrantyExpiresAt && <div className="text-[11px] text-slate-500">Exp {sn.warrantyExpiresAt}</div>}
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 dark:bg-slate-800">{sn.status}</span>
                  </td>
                  <td className="py-3 px-4 text-right">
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
                  </td>
                </tr>
              ))}
              {serials.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No serial numbers found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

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
        <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Manage customer returns (RMA), refunds, exchanges, and automatic inventory restocking.</div>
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
        <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Track equipment calibration, custom grinding, engraving, repairs, and gift wrapping services.</div>
          <button
            type="button"
            onClick={() => setServiceModalOpen(true)}
            className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>New Service Ticket</span>
          </button>
        </div>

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
        <div className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Track hardware & merchandise warranties, expiration dates, and warranty service claims.</div>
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
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-3 px-4">Warranty #</th>
                <th className="py-3 px-4">Product & Serial</th>
                <th className="py-3 px-4">Customer / Order</th>
                <th className="py-3 px-4">Coverage Window</th>
                <th className="py-3 px-4">Claims</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {warranties.map((w) => (
                <tr key={w._id}>
                  <td className="py-3 px-4 font-mono font-semibold">{w.warrantyNumber}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium">{w.itemName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{w.serialNumber || 'Non-serialized'}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div>{w.customerName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{w.orderNumber || '-'}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div>{w.coverageMonths} months</div>
                    <div className="text-[11px] text-slate-500">{w.startDate} → {w.endDate}</div>
                  </td>
                  <td className="py-3 px-4 tabular-nums">{w.claimCount}</td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 rounded font-medium">{w.status}</span>
                  </td>
                  <td className="py-3 px-4 text-right">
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
                  </td>
                </tr>
              ))}
              {warranties.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">No warranties registered.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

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
