import type { PaginationMeta } from '@restro/shared';
import { ArrowRightLeft, ClipboardList, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { apiClient } from '../../services/api';
import { useCurrency } from '../../utils/currency';

export interface InventoryItemRef {
  _id: string;
  name: string;
  sku: string;
  unit: string;
  currentStock: number;
  reservedQty?: number;
  unitCost: number;
  warehouseId?: string;
  warehouseName?: string;
  supplierName?: string;
}

export interface WarehouseRef {
  _id: string;
  code: string;
  name: string;
  warehouseType: string;
  temperatureRange: string;
  managerName: string;
  capacityUnits: number;
  isDefault: boolean;
  isActive: boolean;
}

interface Props {
  activeSubTab: 'ledger' | 'adjustments' | 'counts' | 'issues' | 'receipts' | 'reservations' | 'transfers' | 'warehouses';
  inventoryItems: InventoryItemRef[];
  warehouses: WarehouseRef[];
  onInventoryMutated: () => void;
}

export function InventoryOperationsTabs({ activeSubTab, inventoryItems, warehouses, onInventoryMutated }: Props) {
  const { format: formatMoney, symbol: currencySymbol } = useCurrency();
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Adjustment Modal
  const [adjModal, setAdjModal] = useState(false);
  const [adjItemId, setAdjItemId] = useState('');
  const [adjType, setAdjType] = useState('Damage');
  const [adjQty, setAdjQty] = useState(-2);
  const [adjReason, setAdjReason] = useState('');

  // Stock Count Modal
  const [countModal, setCountModal] = useState(false);
  const [countWhId, setCountWhId] = useState('');
  const [countType, setCountType] = useState<'Cycle Count' | 'Full Physical' | 'Spot Check'>('Cycle Count');
  const [countQtys, setCountQtys] = useState<Record<string, number>>({});
  const [postCountNow, setPostCountNow] = useState(false);

  // Stock Issue Modal
  const [issueModal, setIssueModal] = useState(false);
  const [issDept, setIssDept] = useState('Culinary & Hot Line');
  const [issPerson, setIssPerson] = useState('');
  const [issItemId, setIssItemId] = useState('');
  const [issQty, setIssQty] = useState(2);

  // Stock Receipt Modal
  const [receiptModal, setReceiptModal] = useState(false);
  const [recSupplier, setRecSupplier] = useState('');
  const [recPo, setRecPo] = useState('');
  const [recWhId, setRecWhId] = useState('');
  const [recItemId, setRecItemId] = useState('');
  const [recQty, setRecQty] = useState(10);
  const [recCost, setRecCost] = useState(12);
  const [recBatchNo, setRecBatchNo] = useState('');
  const [recExpiry, setRecExpiry] = useState('');

  // Stock Reservation Modal
  const [resModal, setResModal] = useState(false);
  const [resItemId, setResItemId] = useState('');
  const [resQty, setResQty] = useState(3);
  const [resPurpose, setResPurpose] = useState('Catering Event');
  const [resLabel, setResLabel] = useState('');
  const [resDate, setResDate] = useState('2026-12-10');

  // Stock Transfer Modal
  const [trfModal, setTrfModal] = useState(false);
  const [trfFromId, setTrfFromId] = useState('');
  const [trfToId, setTrfToId] = useState('');
  const [trfItemId, setTrfItemId] = useState('');
  const [trfQty, setTrfQty] = useState(4);
  const [trfNotes, setTrfNotes] = useState('');

  // Warehouse Modal
  const [whModal, setWhModal] = useState(false);
  const [whName, setWhName] = useState('');
  const [whCode, setWhCode] = useState('');
  const [whType, setWhType] = useState('Cold Storage');
  const [whTemp, setWhTemp] = useState('2°C – 4°C');
  const [whManager, setWhManager] = useState('');
  const [whCapacity, setWhCapacity] = useState(2500);

  const loadTab = () => {
    setLoading(true);
    apiClient
      .get(`/supply/${activeSubTab}`, {
        params: {
          page,
          limit: activeSubTab === 'warehouses' ? 9 : 12,
          search: search || undefined,
          ...(activeSubTab === 'warehouses'
            ? { category: statusFilter !== 'All' ? statusFilter : undefined }
            : { status: statusFilter !== 'All' ? statusFilter : undefined }),
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setPage(1);
    setStatusFilter('All');
    setSearch('');
    if (activeSubTab === 'warehouses') {
      setSortBy('name');
      setSortOrder('asc');
    } else {
      setSortBy('createdAt');
      setSortOrder('desc');
    }
  }, [activeSubTab]);

  useEffect(() => {
    loadTab();
  }, [activeSubTab, page, search, statusFilter, sortBy, sortOrder]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'createdAt' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  useEffect(() => {
    if (!adjItemId && inventoryItems[0]) setAdjItemId(inventoryItems[0]._id);
    if (!issItemId && inventoryItems[0]) setIssItemId(inventoryItems[0]._id);
    if (!recItemId && inventoryItems[0]) {
      setRecItemId(inventoryItems[0]._id);
      setRecCost(inventoryItems[0].unitCost);
      setRecSupplier(inventoryItems[0].supplierName || 'Sysco Culinary');
    }
    if (!resItemId && inventoryItems[0]) setResItemId(inventoryItems[0]._id);
    if (!trfItemId && inventoryItems[0]) setTrfItemId(inventoryItems[0]._id);
    if (!countWhId && warehouses[0]) setCountWhId(warehouses[0]._id);
    if (!recWhId && warehouses[0]) setRecWhId(warehouses[0]._id);
    if (!trfFromId && warehouses[0]) setTrfFromId(warehouses[0]._id);
    if (!trfToId && warehouses[1]) setTrfToId(warehouses[1]._id);
  }, [inventoryItems, warehouses]);

  const submitAdjustment = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/adjustments', {
      inventoryItemId: adjItemId,
      adjustmentType: adjType,
      qtyChange: adjQty,
      reason: adjReason || adjType,
    });
    setAdjModal(false);
    setAdjReason('');
    loadTab();
    onInventoryMutated();
  };

  const openCountModal = () => {
    const initial: Record<string, number> = {};
    for (const item of inventoryItems.slice(0, 6)) {
      initial[item._id] = item.currentStock;
    }
    setCountQtys(initial);
    setCountModal(true);
  };

  const submitCount = async (e: FormEvent) => {
    e.preventDefault();
    const lines = Object.entries(countQtys).map(([inventoryItemId, countedQty]) => ({
      inventoryItemId,
      countedQty,
    }));
    await apiClient.post('/supply/counts', {
      warehouseId: countWhId || undefined,
      countType,
      status: postCountNow ? 'Posted' : 'Draft',
      items: lines,
    });
    setCountModal(false);
    loadTab();
    if (postCountNow) onInventoryMutated();
  };

  const submitIssue = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/issues', {
      issuedToDepartment: issDept,
      issuedToPerson: issPerson || 'Line Lead',
      items: [{ inventoryItemId: issItemId, qty: issQty }],
    });
    setIssueModal(false);
    loadTab();
    onInventoryMutated();
  };

  const submitReceipt = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/receipts', {
      supplierName: recSupplier,
      poNumber: recPo,
      warehouseId: recWhId || undefined,
      items: [
        {
          inventoryItemId: recItemId,
          qty: recQty,
          unitCost: recCost,
          batchNumber: recBatchNo || undefined,
          expiryDate: recExpiry || undefined,
        },
      ],
    });
    setReceiptModal(false);
    setRecPo('');
    setRecBatchNo('');
    setRecExpiry('');
    loadTab();
    onInventoryMutated();
  };

  const submitReservation = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/reservations', {
      inventoryItemId: resItemId,
      reservedQty: resQty,
      purpose: resPurpose,
      referenceLabel: resLabel || 'Scheduled Event',
      neededByDate: resDate,
    });
    setResModal(false);
    setResLabel('');
    loadTab();
    onInventoryMutated();
  };

  const submitTransfer = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/transfers', {
      fromWarehouseId: trfFromId,
      toWarehouseId: trfToId,
      items: [{ inventoryItemId: trfItemId, qty: trfQty }],
      notes: trfNotes,
    });
    setTrfModal(false);
    setTrfNotes('');
    loadTab();
  };

  const submitWarehouse = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/warehouses', {
      name: whName,
      code: whCode,
      warehouseType: whType,
      temperatureRange: whTemp,
      managerName: whManager,
      capacityUnits: whCapacity,
    });
    setWhModal(false);
    setWhName('');
    setWhCode('');
    loadTab();
    onInventoryMutated();
  };

  return (
    <div className="space-y-4">
      {activeSubTab === 'ledger' && (
        <DataTable
          rows={rows}
          rowKey={(r) => String(r._id)}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search item, SKU, ref #, or warehouse..."
          filterOptions={['All', 'Receipt', 'Issue', 'Adjustment', 'Count Variance', 'Transfer In', 'Transfer Out', 'Batch Waste']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={meta}
          onPageChange={setPage}
          columns={[
            { key: 'referenceNo', label: 'Ref #', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{String(r.referenceNo)}</span> },
            { key: 'movementType', label: 'Type', sortable: true, render: (r) => <span className="text-xs font-medium">{String(r.movementType)}</span> },
            { key: 'itemName', label: 'Item / Warehouse', sortable: true, render: (r) => <div><div className="font-medium">{String(r.itemName)}</div><div className="text-[11px] text-slate-500">{String(r.warehouseName)} · {String(r.reason)}</div></div> },
            { key: 'qtyChange', label: 'Qty Delta', sortable: true, align: 'right', render: (r) => <span className={`font-mono font-semibold ${Number(r.qtyChange) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{Number(r.qtyChange) >= 0 ? '+' : ''}{Number(r.qtyChange)} {String(r.unit)}</span> },
            { key: 'balanceAfter', label: 'Balance', sortable: true, align: 'right', render: (r) => <span className="font-mono text-xs">{Number(r.balanceAfter)} {String(r.unit)}</span> },
            { key: 'performedBy', label: 'Actor', sortable: true, render: (r) => <span className="text-xs text-slate-500">{String(r.performedBy)}</span> },
          ]}
        />
      )}

      {activeSubTab === 'adjustments' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setAdjModal(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" /><span>Record Stock Adjustment</span>
            </button>
          </div>
          <DataTable
            rows={rows}
            rowKey={(r) => String(r._id)}
            loading={loading}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPage(1); }}
            searchPlaceholder="Search adj #, item, SKU, or reason..."
            filterOptions={['All', 'Damage', 'Spoilage', 'Shrinkage', 'Correction', 'Found Stock']}
            activeFilter={statusFilter}
            onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            columns={[
              { key: 'adjustmentNumber', label: 'Adj #', sortable: true, render: (r) => <span className="font-mono font-semibold">{String(r.adjustmentNumber)}</span> },
              { key: 'itemName', label: 'Item', sortable: true, render: (r) => <div><div className="font-medium">{String(r.itemName)}</div><div className="text-[11px] text-slate-500">{String(r.warehouseName)}</div></div> },
              { key: 'adjustmentType', label: 'Type', sortable: true, render: (r) => <span className="text-xs font-medium">{String(r.adjustmentType)}</span> },
              { key: 'qtyChange', label: 'Qty Change', sortable: true, align: 'right', render: (r) => <span className={`font-mono font-semibold ${Number(r.qtyChange) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{Number(r.qtyChange) >= 0 ? '+' : ''}{Number(r.qtyChange)} {String(r.unit)}</span> },
              { key: 'reason', label: 'Reason', render: (r) => <span className="text-xs text-slate-600 dark:text-slate-400">{String(r.reason)}</span> },
            ]}
          />
        </div>
      )}

      {activeSubTab === 'counts' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={openCountModal} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <ClipboardList className="w-4 h-4" /><span>New Physical Stock Count</span>
            </button>
          </div>
          <DataTable
            rows={rows}
            rowKey={(r) => String(r._id)}
            loading={loading}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPage(1); }}
            searchPlaceholder="Search count #, warehouse, or counter..."
            filterOptions={['All', 'Draft', 'Posted']}
            activeFilter={statusFilter}
            onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            columns={[
              { key: 'countNumber', label: 'Count #', sortable: true, render: (r) => <span className="font-mono font-semibold">{String(r.countNumber)}</span> },
              { key: 'warehouseName', label: 'Warehouse / Type', sortable: true, render: (r) => <div><div className="font-medium">{String(r.warehouseName)}</div><div className="text-[11px] text-slate-500">{String(r.countType)} · {String(r.countDate)}</div></div> },
              { key: 'items', label: 'Items Counted', render: (r) => <span className="font-mono text-xs">{Array.isArray(r.items) ? r.items.length : 0} SKUs</span> },
              { key: 'totalVarianceValue', label: 'Variance Value', sortable: true, align: 'right', render: (r) => <span className={`font-mono font-semibold ${Number(r.totalVarianceValue) < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatMoney(Number(r.totalVarianceValue))}</span> },
              { key: 'status', label: 'Status', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.status === 'Posted' ? 'text-emerald-600' : 'text-amber-600'}`}>{String(r.status)}</span> },
              {
                key: 'actions',
                label: 'Action',
                align: 'right',
                render: (r) =>
                  r.status === 'Draft' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.patch(`/supply/counts/${String(r._id)}/post`);
                        loadTab();
                        onInventoryMutated();
                      }}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      Post Variance
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Reconciled</span>
                  ),
              },
            ]}
          />
        </div>
      )}

      {activeSubTab === 'issues' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setIssueModal(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" /><span>Issue Stock to Kitchen / Dept</span>
            </button>
          </div>
          <DataTable
            rows={rows}
            rowKey={(r) => String(r._id)}
            loading={loading}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPage(1); }}
            searchPlaceholder="Search issue #, department, or recipient..."
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            columns={[
              { key: 'issueNumber', label: 'Issue #', sortable: true, render: (r) => <span className="font-mono font-semibold">{String(r.issueNumber)}</span> },
              { key: 'issuedToDepartment', label: 'Department', sortable: true, render: (r) => <div><div className="font-medium">{String(r.issuedToDepartment)}</div><div className="text-[11px] text-slate-500">To: {String(r.issuedToPerson)}</div></div> },
              { key: 'items', label: 'Items Issued', render: (r) => <span className="text-xs">{Array.isArray(r.items) ? (r.items as Array<{ qty: number; unit: string; itemName: string }>).map((i) => `${i.qty} ${i.unit} ${i.itemName}`).join(', ') : ''}</span> },
              { key: 'totalValue', label: 'Value', sortable: true, align: 'right', render: (r) => <span className="font-mono font-semibold">{formatMoney(Number(r.totalValue))}</span> },
            ]}
          />
        </div>
      )}

      {activeSubTab === 'receipts' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setReceiptModal(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" /><span>Receive Stock (GRN)</span>
            </button>
          </div>
          <DataTable
            rows={rows}
            rowKey={(r) => String(r._id)}
            loading={loading}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPage(1); }}
            searchPlaceholder="Search GRN #, PO #, or supplier..."
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            columns={[
              { key: 'receiptNumber', label: 'GRN #', sortable: true, render: (r) => <span className="font-mono font-semibold">{String(r.receiptNumber)}</span> },
              { key: 'supplierName', label: 'Supplier / PO', sortable: true, render: (r) => <div><div className="font-medium">{String(r.supplierName)}</div><div className="text-[11px] text-slate-500">{r.poNumber ? `PO: ${String(r.poNumber)} · ` : ''}{String(r.warehouseName)}</div></div> },
              { key: 'items', label: 'Lines Received', render: (r) => <span className="text-xs">{Array.isArray(r.items) ? (r.items as Array<{ qty: number; unit: string; itemName: string }>).map((i) => `${i.qty} ${i.unit} ${i.itemName}`).join(', ') : ''}</span> },
              { key: 'totalValue', label: 'Total Value', sortable: true, align: 'right', render: (r) => <span className="font-mono font-semibold">{formatMoney(Number(r.totalValue))}</span> },
            ]}
          />
        </div>
      )}

      {activeSubTab === 'reservations' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setResModal(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" /><span>Reserve Stock</span>
            </button>
          </div>
          <DataTable
            rows={rows}
            rowKey={(r) => String(r._id)}
            loading={loading}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPage(1); }}
            searchPlaceholder="Search res #, item, purpose, or event..."
            filterOptions={['All', 'Active', 'Fulfilled', 'Released']}
            activeFilter={statusFilter}
            onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            columns={[
              { key: 'reservationNumber', label: 'Res #', sortable: true, render: (r) => <span className="font-mono font-semibold">{String(r.reservationNumber)}</span> },
              { key: 'itemName', label: 'Item', sortable: true, render: (r) => <div><div className="font-medium">{String(r.itemName)}</div><div className="text-[11px] text-slate-500">{String(r.purpose)} · {String(r.referenceLabel)}</div></div> },
              { key: 'reservedQty', label: 'Reserved Qty', sortable: true, align: 'right', render: (r) => <span className="font-mono font-semibold">{Number(r.reservedQty)} {String(r.unit)}</span> },
              { key: 'neededByDate', label: 'Needed By', sortable: true, render: (r) => <span className="font-mono text-xs">{String(r.neededByDate)}</span> },
              { key: 'status', label: 'Status', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.status === 'Active' ? 'text-amber-600' : 'text-emerald-600'}`}>{String(r.status)}</span> },
              {
                key: 'actions',
                label: 'Action',
                align: 'right',
                render: (r) =>
                  r.status === 'Active' ? (
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.patch(`/supply/reservations/${String(r._id)}`, { status: 'Fulfilled' });
                          loadTab();
                          onInventoryMutated();
                        }}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        Fulfill
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.patch(`/supply/reservations/${String(r._id)}`, { status: 'Released' });
                          loadTab();
                          onInventoryMutated();
                        }}
                        className="text-xs text-slate-500 hover:underline"
                      >
                        Release
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">Closed</span>
                  ),
              },
            ]}
          />
        </div>
      )}

      {activeSubTab === 'transfers' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => setTrfModal(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <ArrowRightLeft className="w-4 h-4" /><span>New Warehouse Transfer</span>
            </button>
          </div>
          <DataTable
            rows={rows}
            rowKey={(r) => String(r._id)}
            loading={loading}
            search={search}
            onSearchChange={(v) => { setSearch(v); setPage(1); }}
            searchPlaceholder="Search transfer # or warehouse..."
            filterOptions={['All', 'Requested', 'In Transit', 'Completed']}
            activeFilter={statusFilter}
            onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSortChange={handleSort}
            meta={meta}
            onPageChange={setPage}
            columns={[
              { key: 'transferNumber', label: 'Transfer #', sortable: true, render: (r) => <span className="font-mono font-semibold">{String(r.transferNumber)}</span> },
              { key: 'fromWarehouseName', label: 'Route', sortable: true, render: (r) => <div className="text-xs"><span className="font-medium">{String(r.fromWarehouseName)}</span> → <span className="font-semibold text-accent">{String(r.toWarehouseName)}</span></div> },
              { key: 'items', label: 'Items', render: (r) => <span className="text-xs">{Array.isArray(r.items) ? (r.items as Array<{ qty: number; unit: string; itemName: string }>).map((i) => `${i.qty} ${i.unit} ${i.itemName}`).join(', ') : ''}</span> },
              { key: 'status', label: 'Status', sortable: true, render: (r) => <span className={`text-xs font-medium ${r.status === 'Completed' ? 'text-emerald-600' : 'text-amber-600'}`}>{String(r.status)}</span> },
              {
                key: 'actions',
                label: 'Workflow',
                align: 'right',
                render: (r) =>
                  r.status === 'Requested' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.patch(`/supply/transfers/${String(r._id)}`, { status: 'In Transit' });
                        loadTab();
                      }}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      Dispatch
                    </button>
                  ) : r.status === 'In Transit' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.patch(`/supply/transfers/${String(r._id)}`, { status: 'Completed' });
                        loadTab();
                        onInventoryMutated();
                      }}
                      className="text-xs font-medium text-emerald-600 hover:underline"
                    >
                      Complete Receipt
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Done</span>
                  ),
              },
            ]}
          />
        </div>
      )}

      {activeSubTab === 'warehouses' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search warehouse, code, or manager..."
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg w-56"
              />
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Storage Types</option>
                <option value="Cold Storage">Cold Storage</option>
                <option value="Dry Store">Dry Store</option>
                <option value="Freezer">Freezer</option>
                <option value="Bar Cellar">Bar Cellar</option>
                <option value="Commissary">Commissary</option>
                <option value="Branch Store">Branch Store</option>
              </select>
              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(e) => {
                  const [sb, so] = e.target.value.split(':') as [string, 'asc' | 'desc'];
                  setSortBy(sb);
                  setSortOrder(so);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="name:asc">Sort: Name A–Z</option>
                <option value="name:desc">Sort: Name Z–A</option>
                <option value="code:asc">Sort: Code</option>
                <option value="warehouseType:asc">Sort: Type</option>
                <option value="capacityUnits:desc">Sort: Capacity High–Low</option>
              </select>
            </div>
            <button type="button" onClick={() => setWhModal(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <Plus className="w-4 h-4" /><span>Add Warehouse / Store</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {rows.map((row) => {
              const wh = row as unknown as WarehouseRef;
              return (
                <div key={wh._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-accent">{wh.code}</span>
                    <span className="text-xs text-slate-500">{wh.warehouseType}{wh.isDefault ? ' · Default' : ''}</span>
                  </div>
                  <h3 className="text-base font-semibold">{wh.name}</h3>
                  <div className="text-xs text-slate-500">
                    Temp: {wh.temperatureRange} · Manager: {wh.managerName}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <span className="font-mono text-slate-600 dark:text-slate-400">Capacity: {wh.capacityUnits} units</span>
                    {!wh.isDefault && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.delete(`/supply/warehouses/${wh._id}`);
                          loadTab();
                          onInventoryMutated();
                        }}
                        className="text-red-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /><span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {meta && (
            <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-500">
              <span>Page {meta.page} of {meta.totalPages} · {meta.total} warehouses</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={meta.page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40">Previous</button>
                <button type="button" disabled={meta.page >= meta.totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODALS */}
      <Modal isOpen={adjModal} onClose={() => setAdjModal(false)} title="Record Stock Adjustment">
        <form onSubmit={submitAdjustment} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Inventory Item</label>
            <select value={adjItemId} onChange={(e) => setAdjItemId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {inventoryItems.map((i) => <option key={i._id} value={i._id}>{i.name} ({i.currentStock} {i.unit})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Adjustment Type</label>
              <select value={adjType} onChange={(e) => setAdjType(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Damage">Damage</option>
                <option value="Spoilage">Spoilage</option>
                <option value="Shrinkage">Shrinkage</option>
                <option value="Correction">Correction</option>
                <option value="Found Stock">Found Stock</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Qty Delta (+/-)</label>
              <input type="number" step="0.5" value={adjQty} onChange={(e) => setAdjQty(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Reason / Notes</label><input type="text" required value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="Explain variance" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setAdjModal(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Adjustment</button></div>
        </form>
      </Modal>

      <Modal isOpen={countModal} onClose={() => setCountModal(false)} title="Physical Stock Count & Variance" maxWidthClass="max-w-2xl">
        <form onSubmit={submitCount} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Warehouse</label>
              <select value={countWhId} onChange={(e) => setCountWhId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Count Type</label>
              <select value={countType} onChange={(e) => setCountType(e.target.value as 'Cycle Count' | 'Full Physical' | 'Spot Check')} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Cycle Count">Cycle Count</option>
                <option value="Full Physical">Full Physical</option>
                <option value="Spot Check">Spot Check</option>
              </select>
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg px-3">
            {inventoryItems.slice(0, 6).map((it) => {
              const counted = countQtys[it._id] ?? it.currentStock;
              const diff = Number((counted - it.currentStock).toFixed(2));
              return (
                <div key={it._id} className="py-2 grid grid-cols-12 gap-2 items-center text-xs">
                  <div className="col-span-6 font-medium truncate">{it.name} <span className="text-slate-400">(Sys: {it.currentStock} {it.unit})</span></div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      value={counted}
                      onChange={(e) => setCountQtys((p) => ({ ...p, [it._id]: Number(e.target.value) }))}
                      className="w-full px-2 py-1 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                    />
                  </div>
                  <div className={`col-span-3 text-right font-mono ${diff < 0 ? 'text-red-600' : diff > 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {diff >= 0 ? `+${diff}` : diff} {it.unit}
                  </div>
                </div>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={postCountNow} onChange={(e) => setPostCountNow(e.target.checked)} className="rounded" />
            <span>Post variances immediately and update inventory ledger</span>
          </label>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCountModal(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Save Stock Count</button></div>
        </form>
      </Modal>

      <Modal isOpen={issueModal} onClose={() => setIssueModal(false)} title="Issue Stock to Department">
        <form onSubmit={submitIssue} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <select value={issDept} onChange={(e) => setIssDept(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Culinary & Hot Line">Culinary &amp; Hot Line</option>
                <option value="Bakery & Pastry Lab">Bakery &amp; Pastry Lab</option>
                <option value="Barista & Craft Bar">Barista &amp; Craft Bar</option>
                <option value="Banquet & Catering">Banquet &amp; Catering</option>
              </select>
            </div>
            <div><label className="block text-xs font-medium mb-1">Requested By</label><input type="text" value={issPerson} onChange={(e) => setIssPerson(e.target.value)} placeholder="Chef Matteo" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium mb-1">Item</label>
              <select value={issItemId} onChange={(e) => setIssItemId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {inventoryItems.map((i) => <option key={i._id} value={i._id}>{i.name} ({i.currentStock} {i.unit})</option>)}
              </select>
            </div>
            <div><label className="block text-xs font-medium mb-1">Qty</label><input type="number" step="0.5" min={0.1} value={issQty} onChange={(e) => setIssQty(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setIssueModal(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Confirm Issue</button></div>
        </form>
      </Modal>

      <Modal isOpen={receiptModal} onClose={() => setReceiptModal(false)} title="Record Stock Receipt (GRN)">
        <form onSubmit={submitReceipt} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Supplier</label><input type="text" required value={recSupplier} onChange={(e) => setRecSupplier(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">PO # (Optional)</label><input type="text" value={recPo} onChange={(e) => setRecPo(e.target.value)} placeholder="PO-2026-001" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Receiving Warehouse</label>
              <select value={recWhId} onChange={(e) => setRecWhId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Item</label>
              <select value={recItemId} onChange={(e) => setRecItemId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {inventoryItems.map((i) => <option key={i._id} value={i._id}>{i.name} ({i.unit})</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Qty Received</label><input type="number" step="0.5" min={0.1} value={recQty} onChange={(e) => setRecQty(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Unit Cost ({currencySymbol})</label><input type="number" step="0.01" min={0} value={recCost} onChange={(e) => setRecCost(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Lot / Batch # (Optional)</label><input type="text" value={recBatchNo} onChange={(e) => setRecBatchNo(e.target.value)} placeholder="LOT-2026-99" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Expiry Date (Optional)</label><input type="date" value={recExpiry} onChange={(e) => setRecExpiry(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setReceiptModal(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Post Receipt</button></div>
        </form>
      </Modal>

      <Modal isOpen={resModal} onClose={() => setResModal(false)} title="Reserve Inventory Stock">
        <form onSubmit={submitReservation} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium mb-1">Item</label>
              <select value={resItemId} onChange={(e) => setResItemId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {inventoryItems.map((i) => <option key={i._id} value={i._id}>{i.name} (Avail: {(i.currentStock - (i.reservedQty || 0)).toFixed(1)} {i.unit})</option>)}
              </select>
            </div>
            <div><label className="block text-xs font-medium mb-1">Reserve Qty</label><input type="number" step="0.5" min={0.1} value={resQty} onChange={(e) => setResQty(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Purpose</label>
              <select value={resPurpose} onChange={(e) => setResPurpose(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Catering Event">Catering Event</option>
                <option value="Production Batch">Production Batch</option>
                <option value="VIP Banquet">VIP Banquet</option>
                <option value="Order Hold">Order Hold</option>
              </select>
            </div>
            <div><label className="block text-xs font-medium mb-1">Needed By</label><input type="date" value={resDate} onChange={(e) => setResDate(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Event / Batch Reference</label><input type="text" required value={resLabel} onChange={(e) => setResLabel(e.target.value)} placeholder="Apex Gala Banquet" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setResModal(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Reservation</button></div>
        </form>
      </Modal>

      <Modal isOpen={trfModal} onClose={() => setTrfModal(false)} title="Create Stock Transfer">
        <form onSubmit={submitTransfer} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">From Warehouse</label>
              <select value={trfFromId} onChange={(e) => setTrfFromId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">To Warehouse</label>
              <select value={trfToId} onChange={(e) => setTrfToId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {warehouses.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium mb-1">Item</label>
              <select value={trfItemId} onChange={(e) => setTrfItemId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {inventoryItems.map((i) => <option key={i._id} value={i._id}>{i.name} ({i.currentStock} {i.unit})</option>)}
              </select>
            </div>
            <div><label className="block text-xs font-medium mb-1">Qty</label><input type="number" step="0.5" min={0.1} value={trfQty} onChange={(e) => setTrfQty(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Transfer Notes</label><input type="text" value={trfNotes} onChange={(e) => setTrfNotes(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setTrfModal(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Request Transfer</button></div>
        </form>
      </Modal>

      <Modal isOpen={whModal} onClose={() => setWhModal(false)} title="Create Warehouse / Storage Location">
        <form onSubmit={submitWarehouse} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Warehouse Name</label><input type="text" required value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="Downtown Prep Cooler" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Code</label><input type="text" value={whCode} onChange={(e) => setWhCode(e.target.value)} placeholder="WH-CLR" className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Storage Type</label>
              <select value={whType} onChange={(e) => setWhType(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Cold Storage">Cold Storage</option>
                <option value="Dry Store">Dry Store</option>
                <option value="Freezer">Freezer</option>
                <option value="Bar Cellar">Bar Cellar</option>
                <option value="Commissary">Commissary</option>
                <option value="Branch Store">Branch Store</option>
              </select>
            </div>
            <div><label className="block text-xs font-medium mb-1">Temperature Range</label><input type="text" value={whTemp} onChange={(e) => setWhTemp(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Manager</label><input type="text" value={whManager} onChange={(e) => setWhManager(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Capacity (units)</label><input type="number" min={100} value={whCapacity} onChange={(e) => setWhCapacity(Number(e.target.value))} className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setWhModal(false)} className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button><button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Create Warehouse</button></div>
        </form>
      </Modal>
    </div>
  );
}
