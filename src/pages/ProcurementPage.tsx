import type { PaginationMeta } from '@restro/shared';
import {
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Eye,
  FileText,
  GitBranch,
  LayoutDashboard,
  PackageCheck,
  Plus,
  RotateCcw,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ProcurementDashboardTab, ProcurementWorkflowTab } from '../components/procurement/ProcurementOverviewTab';
import { SupplierProfileModal } from '../components/procurement/SupplierProfileModal';
import { StatusIndicator } from '../components/procurement/StatusIndicator';
import type {
  GoodsReceiptRow,
  InventoryRef,
  ProcurementDashboardData,
  ProcurementTabKey,
  ProcurementWorkflowData,
  PurchaseOrderRow,
  PurchaseRequisitionRow,
  PurchaseReturnRow,
  SupplierCatalogRow,
  SupplierInvoiceRow,
  SupplierRow,
  WarehouseRef,
} from '../components/procurement/types';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectHasPermission } from '../store/selectors';
import { useCurrency } from '../utils/currency';

const TABS: Array<{ key: ProcurementTabKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'workflow', label: 'Workflow', icon: GitBranch },
  { key: 'requisitions', label: 'Requisitions', icon: ClipboardCheck },
  { key: 'pos', label: 'Purchase Orders', icon: FileText },
  { key: 'receipts', label: 'Goods Receipt', icon: PackageCheck },
  { key: 'returns', label: 'Purchase Returns', icon: RotateCcw },
  { key: 'catalog', label: 'Suppliers Catalog', icon: ShoppingBag },
  { key: 'invoices', label: 'Suppliers Invoices', icon: CreditCard },
  { key: 'suppliers', label: 'Suppliers', icon: Users },
];

export function ProcurementPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branchId = useAppSelector(selectActiveBranchId);
  const canWrite = useAppSelector((s) => selectHasPermission(s, 'procurement:write'));
  const { format: formatMoney, symbol: currencySymbol } = useCurrency();

  const [tab, setTab] = useState<ProcurementTabKey>('dashboard');
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState('');

  // Shared table pagination/sort/search state
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [secondaryFilter, setSecondaryFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Reference datasets for selectors
  const [invOptions, setInvOptions] = useState<InventoryRef[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRef[]>([]);
  const [allSuppliers, setAllSuppliers] = useState<SupplierRow[]>([]);
  const [openPosRef, setOpenPosRef] = useState<PurchaseOrderRow[]>([]);
  const [grnsRef, setGrnsRef] = useState<GoodsReceiptRow[]>([]);

  // Tab datasets
  const [dashboardData, setDashboardData] = useState<ProcurementDashboardData | null>(null);
  const [workflowData, setWorkflowData] = useState<ProcurementWorkflowData | null>(null);
  const [reqRows, setReqRows] = useState<PurchaseRequisitionRow[]>([]);
  const [reqMeta, setReqMeta] = useState<PaginationMeta>();
  const [poRows, setPoRows] = useState<PurchaseOrderRow[]>([]);
  const [poMeta, setPoMeta] = useState<PaginationMeta>();
  const [grnRows, setGrnRows] = useState<GoodsReceiptRow[]>([]);
  const [grnMeta, setGrnMeta] = useState<PaginationMeta>();
  const [retRows, setRetRows] = useState<PurchaseReturnRow[]>([]);
  const [retMeta, setRetMeta] = useState<PaginationMeta>();
  const [catRows, setCatRows] = useState<SupplierCatalogRow[]>([]);
  const [catMeta, setCatMeta] = useState<PaginationMeta>();
  const [invRows, setInvRows] = useState<SupplierInvoiceRow[]>([]);
  const [invMeta, setInvMeta] = useState<PaginationMeta>();
  const [supRows, setSupRows] = useState<SupplierRow[]>([]);
  const [supMeta, setSupMeta] = useState<PaginationMeta>();

  // Supplier profile modal
  const [profileSupplierId, setProfileSupplierId] = useState<string | null>(null);

  // Requisition modals
  const [prModalOpen, setPrModalOpen] = useState(false);
  const [prDept, setPrDept] = useState('Culinary & Hot Line');
  const [prPriority, setPrPriority] = useState<'Low' | 'Normal' | 'High' | 'Urgent'>('Normal');
  const [prNeededDate, setPrNeededDate] = useState(() => new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10));
  const [prPurpose, setPrPurpose] = useState('');
  const [prLines, setPrLines] = useState<Array<{ inventoryItemId: string; qty: number; estimatedUnitCost: number }>>([]);
  const [convertPrId, setConvertPrId] = useState<string | null>(null);
  const [convertSupplierId, setConvertSupplierId] = useState('');
  const [convertExpectedDate, setConvertExpectedDate] = useState(() => new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10));

  // PO modals
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poWarehouseId, setPoWarehouseId] = useState('');
  const [poExpectedDate, setPoExpectedDate] = useState(() => new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10));
  const [poPaymentTerms, setPoPaymentTerms] = useState('Net 15');
  const [poTaxAmount, setPoTaxAmount] = useState(0);
  const [poShippingFee, setPoShippingFee] = useState(0);
  const [poStatusMode, setPoStatusMode] = useState<'Ordered' | 'Draft'>('Ordered');
  const [poNotes, setPoNotes] = useState('');
  const [poLines, setPoLines] = useState<Array<{ inventoryItemId: string; itemName: string; qty: number; unitCost: number }>>([]);
  const [poDetail, setPoDetail] = useState<PurchaseOrderRow | null>(null);

  // GRN modal & inspection
  const [grnModalOpen, setGrnModalOpen] = useState(false);
  const [grnPoId, setGrnPoId] = useState('');
  const [grnSupplierId, setGrnSupplierId] = useState('');
  const [grnWarehouseId, setGrnWarehouseId] = useState('');
  const [grnDate, setGrnDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [grnNotes, setGrnNotes] = useState('');
  const [grnLines, setGrnLines] = useState<
    Array<{
      inventoryItemId: string;
      itemName: string;
      qty: number;
      rejectedQty: number;
      unitCost: number;
      batchNumber: string;
      expiryDate: string;
      qcNote: string;
    }>
  >([]);
  const [grnDetail, setGrnDetail] = useState<GoodsReceiptRow | null>(null);

  // Purchase Return modal
  const [retModalOpen, setRetModalOpen] = useState(false);
  const [retSupplierId, setRetSupplierId] = useState('');
  const [retPoNumber, setRetPoNumber] = useState('');
  const [retGrnNumber, setRetGrnNumber] = useState('');
  const [retReason, setRetReason] = useState('Damaged / Defective');
  const [retDeductStock, setRetDeductStock] = useState(true);
  const [retInvId, setRetInvId] = useState('');
  const [retQty, setRetQty] = useState(2);
  const [retCost, setRetCost] = useState(15);

  // Catalog modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catSupplierId, setCatSupplierId] = useState('');
  const [catInvId, setCatInvId] = useState('');
  const [catVendorSku, setCatVendorSku] = useState('');
  const [catItemName, setCatItemName] = useState('');
  const [catCategory, setCatCategory] = useState('Proteins');
  const [catUnit, setCatUnit] = useState('kg');
  const [catUnitPrice, setCatUnitPrice] = useState(12);
  const [catMoq, setCatMoq] = useState(5);
  const [catLeadDays, setCatLeadDays] = useState(2);
  const [catPreferred, setCatPreferred] = useState(true);

  // Invoice modals
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [invVendorRef, setInvVendorRef] = useState('');
  const [invPoId, setInvPoId] = useState('');
  const [invGrnId, setInvGrnId] = useState('');
  const [invSupplierId, setInvSupplierId] = useState('');
  const [invDate, setInvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [invDueDate, setInvDueDate] = useState(() => new Date(Date.now() + 86400000 * 15).toISOString().slice(0, 10));
  const [invSubtotal, setInvSubtotal] = useState(0);
  const [invTax, setInvTax] = useState(0);
  const [invNotes, setInvNotes] = useState('');

  const [payModal, setPayModal] = useState<{ invoiceId: string; invoiceNumber: string; balanceDue: number } | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('ACH / Bank Transfer');

  // Supplier CRUD modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supCategory, setSupCategory] = useState('Proteins');
  const [supTerms, setSupTerms] = useState('Net 15');
  const [supCity, setSupCity] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supTaxId, setSupTaxId] = useState('');
  const [supLeadDays, setSupLeadDays] = useState(2);
  const [supCreditLimit, setSupCreditLimit] = useState(25000);
  const [supStatus, setSupStatus] = useState('Active');
  const [supNotes, setSupNotes] = useState('');

  const loadRefs = async () => {
    try {
      const [invRes, whRes, supRes, poRes, grnRes] = await Promise.all([
        apiClient.get('/supply/inventory', { params: { limit: 100 } }),
        apiClient.get('/supply/warehouses', { params: { limit: 50 } }),
        apiClient.get('/supply/procurement/suppliers', { params: { limit: 100, sortBy: 'name', sortOrder: 'asc' } }),
        apiClient.get('/supply/procurement/purchase-orders', { params: { limit: 100 } }),
        apiClient.get('/supply/procurement/receipts', { params: { limit: 100 } }),
      ]);
      const invs: InventoryRef[] = invRes.data.items ?? [];
      const whs: WarehouseRef[] = whRes.data.items ?? [];
      const sups: SupplierRow[] = supRes.data.items ?? [];
      setInvOptions(invs);
      setWarehouses(whs);
      setAllSuppliers(sups);
      setOpenPosRef(poRes.data.items ?? []);
      setGrnsRef(grnRes.data.items ?? []);
      if (sups[0]) {
        setConvertSupplierId((prev) => prev || sups[0]!._id);
        setPoSupplierId((prev) => prev || sups[0]!._id);
        setGrnSupplierId((prev) => prev || sups[0]!._id);
        setRetSupplierId((prev) => prev || sups[0]!._id);
        setCatSupplierId((prev) => prev || sups[0]!._id);
        setInvSupplierId((prev) => prev || sups[0]!._id);
      }
      if (whs[0]) {
        const defWh = whs.find((w) => w.isDefault) ?? whs[0]!;
        setPoWarehouseId((prev) => prev || defWh._id);
        setGrnWarehouseId((prev) => prev || defWh._id);
      }
      if (invs[0]) {
        setRetInvId((prev) => prev || invs[0]!._id);
        setRetCost(invs[0]!.unitCost);
      }
    } catch {
      // handled silently on init
    }
  };

  const loadActiveTab = async () => {
    setLoading(true);
    setErrorBanner('');
    try {
      if (tab === 'dashboard') {
        const res = await apiClient.get('/supply/procurement/dashboard', { params: { branchId: branchId || undefined } });
        setDashboardData(res.data);
      } else if (tab === 'workflow') {
        const res = await apiClient.get('/supply/procurement/workflow');
        setWorkflowData(res.data);
      } else if (tab === 'requisitions') {
        const res = await apiClient.get('/supply/procurement/requisitions', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        });
        setReqRows(res.data.items ?? []);
        setReqMeta(res.data.meta);
      } else if (tab === 'pos') {
        const res = await apiClient.get('/supply/procurement/purchase-orders', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        });
        setPoRows(res.data.items ?? []);
        setPoMeta(res.data.meta);
      } else if (tab === 'receipts') {
        const res = await apiClient.get('/supply/procurement/receipts', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            qcStatus: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        });
        setGrnRows(res.data.items ?? []);
        setGrnMeta(res.data.meta);
      } else if (tab === 'returns') {
        const res = await apiClient.get('/supply/procurement/returns', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        });
        setRetRows(res.data.items ?? []);
        setRetMeta(res.data.meta);
      } else if (tab === 'catalog') {
        const res = await apiClient.get('/supply/procurement/catalog', {
          params: {
            page,
            limit: 12,
            search: search || undefined,
            supplierId: secondaryFilter !== 'All' ? secondaryFilter : undefined,
            preferredOnly: statusFilter === 'Preferred' ? 'true' : undefined,
            sortBy,
            sortOrder,
          },
        });
        setCatRows(res.data.items ?? []);
        setCatMeta(res.data.meta);
      } else if (tab === 'invoices') {
        const res = await apiClient.get('/supply/procurement/invoices', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            matchStatus: secondaryFilter !== 'All' ? secondaryFilter : undefined,
            sortBy,
            sortOrder,
          },
        });
        setInvRows(res.data.items ?? []);
        setInvMeta(res.data.meta);
      } else if (tab === 'suppliers') {
        const res = await apiClient.get('/supply/procurement/suppliers', {
          params: {
            page,
            limit: 10,
            search: search || undefined,
            status: statusFilter !== 'All' ? statusFilter : undefined,
            sortBy,
            sortOrder,
          },
        });
        setSupRows(res.data.items ?? []);
        setSupMeta(res.data.meta);
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Unable to load procurement data.';
      setErrorBanner(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRefs();
  }, [tenant?._id]);

  useEffect(() => {
    loadActiveTab();
  }, [tab, page, search, statusFilter, secondaryFilter, sortBy, sortOrder, tenant?._id, branchId]);

  const switchTab = (next: ProcurementTabKey) => {
    setTab(next);
    setPage(1);
    setSearch('');
    setStatusFilter('All');
    setSecondaryFilter('All');
    if (next === 'suppliers' || next === 'catalog') {
      setSortBy(next === 'suppliers' ? 'name' : 'itemName');
      setSortOrder('asc');
    } else {
      setSortBy('createdAt');
      setSortOrder('desc');
    }
  };

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'createdAt' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const refreshAll = async () => {
    await Promise.all([loadActiveTab(), loadRefs()]);
  };

  // --- Requisition handlers ---
  const openNewPrModal = () => {
    const first = invOptions[0];
    setPrLines(first ? [{ inventoryItemId: first._id, qty: 10, estimatedUnitCost: first.unitCost }] : []);
    setPrPurpose('');
    setPrPriority('Normal');
    setPrModalOpen(true);
  };

  const submitNewPr = async (e: FormEvent, submitStatus: 'Draft' | 'Submitted') => {
    e.preventDefault();
    try {
      await apiClient.post('/supply/procurement/requisitions', {
        branchId: branchId || undefined,
        departmentName: prDept,
        neededByDate: prNeededDate,
        priority: prPriority,
        purpose: prPurpose,
        status: submitStatus,
        lines: prLines,
      });
      setPrModalOpen(false);
      await refreshAll();
    } catch (err: unknown) {
      setErrorBanner((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to create requisition.');
    }
  };

  const updatePrStatus = async (id: string, status: 'Submitted' | 'Approved' | 'Rejected') => {
    await apiClient.patch(`/supply/procurement/requisitions/${id}`, { status });
    await refreshAll();
  };

  const handleConvertPr = async (e: FormEvent) => {
    e.preventDefault();
    if (!convertPrId) return;
    await apiClient.post(`/supply/procurement/requisitions/${convertPrId}/convert`, {
      supplierId: convertSupplierId,
      expectedDate: convertExpectedDate,
    });
    setConvertPrId(null);
    await refreshAll();
  };

  // --- Purchase Order handlers ---
  const openNewPoModal = (prefill?: { supplierId?: string; item?: { inventoryItemId: string; itemName: string; qty: number; unitCost: number } }) => {
    const defaultSup = prefill?.supplierId
      ? allSuppliers.find((s) => s._id === prefill.supplierId) ?? allSuppliers[0]
      : allSuppliers[0];
    if (defaultSup) {
      setPoSupplierId(defaultSup._id);
      setPoPaymentTerms(defaultSup.paymentTerms || 'Net 15');
    }
    if (prefill?.item) {
      setPoLines([prefill.item]);
    } else if (invOptions[0]) {
      setPoLines([{ inventoryItemId: invOptions[0]._id, itemName: invOptions[0].name, qty: 20, unitCost: invOptions[0].unitCost }]);
    } else {
      setPoLines([]);
    }
    setPoTaxAmount(0);
    setPoShippingFee(0);
    setPoNotes('');
    setPoStatusMode('Ordered');
    setPoModalOpen(true);
  };

  const poSubtotal = useMemo(() => Number(poLines.reduce((s, l) => s + l.qty * l.unitCost, 0).toFixed(2)), [poLines]);

  const submitNewPo = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/supply/procurement/purchase-orders', {
        branchId: branchId || undefined,
        supplierId: poSupplierId,
        warehouseId: poWarehouseId || undefined,
        expectedDate: poExpectedDate,
        paymentTerms: poPaymentTerms,
        taxAmount: poTaxAmount,
        shippingFee: poShippingFee,
        notes: poNotes,
        status: poStatusMode,
        lines: poLines,
      });
      setPoModalOpen(false);
      await refreshAll();
    } catch (err: unknown) {
      setErrorBanner((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to create purchase order.');
    }
  };

  const updatePoStatus = async (id: string, status: 'Ordered' | 'Cancelled') => {
    await apiClient.patch(`/supply/procurement/purchase-orders/${id}`, { status });
    await refreshAll();
  };

  // --- Goods Receipt (GRN) handlers ---
  const openGrnModalForPo = (po?: PurchaseOrderRow) => {
    if (po) {
      setGrnPoId(po._id);
      setGrnSupplierId(po.supplierId || '');
      if (po.warehouseId) setGrnWarehouseId(po.warehouseId);
      setGrnLines(
        po.lines.map((l) => {
          const remaining = Math.max(0, l.qty - (l.receivedQty ?? 0));
          return {
            inventoryItemId: l.inventoryItemId || '',
            itemName: l.itemName,
            qty: remaining > 0 ? remaining : l.qty,
            rejectedQty: 0,
            unitCost: l.unitCost,
            batchNumber: `LOT-${new Date().toISOString().slice(5, 10).replace('-', '')}`,
            expiryDate: new Date(Date.now() + 86400000 * 30).toISOString().slice(0, 10),
            qcNote: '',
          };
        }),
      );
    } else {
      setGrnPoId('');
      const firstInv = invOptions[0];
      setGrnLines(
        firstInv
          ? [
              {
                inventoryItemId: firstInv._id,
                itemName: firstInv.name,
                qty: 10,
                rejectedQty: 0,
                unitCost: firstInv.unitCost,
                batchNumber: `LOT-${new Date().toISOString().slice(5, 10).replace('-', '')}`,
                expiryDate: new Date(Date.now() + 86400000 * 30).toISOString().slice(0, 10),
                qcNote: '',
              },
            ]
          : [],
      );
    }
    setGrnNotes('');
    setGrnModalOpen(true);
  };

  const submitGrn = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/supply/procurement/receipts', {
        poId: grnPoId || undefined,
        supplierId: grnSupplierId || undefined,
        warehouseId: grnWarehouseId || undefined,
        receivedDate: grnDate,
        notes: grnNotes,
        items: grnLines,
      });
      setGrnModalOpen(false);
      await refreshAll();
    } catch (err: unknown) {
      setErrorBanner((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to record goods receipt.');
    }
  };

  // --- Purchase Return handlers ---
  const submitReturn = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/procurement/returns', {
      branchId: branchId || undefined,
      supplierId: retSupplierId,
      poNumber: retPoNumber,
      grnNumber: retGrnNumber,
      reason: retReason,
      deductedFromStock: retDeductStock,
      lines: [{ inventoryItemId: retInvId, qty: retQty, unitCost: retCost }],
    });
    setRetModalOpen(false);
    await refreshAll();
  };

  const advanceReturnStatus = async (id: string, status: 'Shipped' | 'Credited') => {
    await apiClient.patch(`/supply/procurement/returns/${id}`, { status });
    await refreshAll();
  };

  // --- Catalog handlers ---
  const openCatalogModal = (item?: SupplierCatalogRow) => {
    if (item) {
      setEditingCatId(item._id);
      setCatSupplierId(item.supplierId);
      setCatInvId(item.inventoryItemId);
      setCatVendorSku(item.vendorSku);
      setCatItemName(item.itemName);
      setCatCategory(item.category);
      setCatUnit(item.unit);
      setCatUnitPrice(item.unitPrice);
      setCatMoq(item.moq);
      setCatLeadDays(item.leadTimeDays);
      setCatPreferred(item.isPreferred);
    } else {
      setEditingCatId(null);
      setCatSupplierId(allSuppliers[0]?._id || '');
      const firstInv = invOptions[0];
      setCatInvId(firstInv?._id || '');
      setCatVendorSku('');
      setCatItemName(firstInv?.name || '');
      setCatCategory(firstInv?.category || 'Proteins');
      setCatUnit(firstInv?.unit || 'kg');
      setCatUnitPrice(firstInv?.unitCost || 12);
      setCatMoq(5);
      setCatLeadDays(2);
      setCatPreferred(true);
    }
    setCatModalOpen(true);
  };

  const submitCatalog = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      supplierId: catSupplierId,
      inventoryItemId: catInvId || undefined,
      vendorSku: catVendorSku,
      itemName: catItemName,
      category: catCategory,
      unit: catUnit,
      unitPrice: catUnitPrice,
      moq: catMoq,
      leadTimeDays: catLeadDays,
      isPreferred: catPreferred,
    };
    if (editingCatId) {
      await apiClient.patch(`/supply/procurement/catalog/${editingCatId}`, payload);
    } else {
      await apiClient.post('/supply/procurement/catalog', payload);
    }
    setCatModalOpen(false);
    await refreshAll();
  };

  // --- Invoice handlers ---
  const openInvoiceModal = (po?: PurchaseOrderRow) => {
    if (po) {
      setInvPoId(po._id);
      setInvSupplierId(po.supplierId);
      setInvSubtotal(po.subtotal || po.totalAmount);
      setInvTax(po.taxAmount || 0);
      const linkedGrn = grnsRef.find((g) => g.poId === po._id || g.poNumber === po.poNumber);
      setInvGrnId(linkedGrn?._id || '');
    } else {
      setInvPoId('');
      setInvGrnId('');
      setInvSubtotal(450);
      setInvTax(0);
    }
    setInvVendorRef('');
    setInvNotes('');
    setInvModalOpen(true);
  };

  const submitInvoice = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/supply/procurement/invoices', {
      vendorInvoiceRef: invVendorRef,
      poId: invPoId || undefined,
      grnId: invGrnId || undefined,
      supplierId: invSupplierId || undefined,
      invoiceDate: invDate,
      dueDate: invDueDate,
      subtotal: invSubtotal,
      taxAmount: invTax,
      notes: invNotes,
    });
    setInvModalOpen(false);
    await refreshAll();
  };

  const submitInvoicePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    await apiClient.post(`/supply/procurement/invoices/${payModal.invoiceId}/pay`, {
      amount: payAmount,
      paymentMethod: payMethod,
    });
    setPayModal(null);
    await refreshAll();
  };

  // --- Supplier handlers ---
  const openSupplierModal = (sup?: SupplierRow) => {
    if (sup) {
      setEditingSupplierId(sup._id);
      setSupCode(sup.supplierCode || '');
      setSupName(sup.name);
      setSupContact(sup.contactPerson);
      setSupEmail(sup.email);
      setSupPhone(sup.phone);
      setSupCategory(sup.category);
      setSupTerms(sup.paymentTerms);
      setSupCity(sup.city || '');
      setSupAddress(sup.address || '');
      setSupTaxId(sup.taxId || '');
      setSupLeadDays(sup.leadTimeDays || 2);
      setSupCreditLimit(sup.creditLimit || 25000);
      setSupStatus(sup.status || 'Active');
      setSupNotes(sup.notes || '');
    } else {
      setEditingSupplierId(null);
      setSupCode('');
      setSupName('');
      setSupContact('');
      setSupEmail('');
      setSupPhone('');
      setSupCategory('Proteins');
      setSupTerms('Net 15');
      setSupCity('');
      setSupAddress('');
      setSupTaxId('');
      setSupLeadDays(2);
      setSupCreditLimit(25000);
      setSupStatus('Active');
      setSupNotes('');
    }
    setSupModalOpen(true);
  };

  const submitSupplier = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      supplierCode: supCode,
      name: supName,
      contactPerson: supContact,
      email: supEmail,
      phone: supPhone,
      category: supCategory,
      paymentTerms: supTerms,
      city: supCity,
      address: supAddress,
      taxId: supTaxId,
      leadTimeDays: supLeadDays,
      creditLimit: supCreditLimit,
      status: supStatus,
      notes: supNotes,
    };
    if (editingSupplierId) {
      await apiClient.patch(`/supply/procurement/suppliers/${editingSupplierId}`, payload);
    } else {
      await apiClient.post('/supply/procurement/suppliers', payload);
    }
    setSupModalOpen(false);
    await refreshAll();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Procurement & Vendor Supply"
        subtitle="Manage requisitions, purchase orders, dock goods receipts, vendor catalogs, AP invoices, and purchase returns."
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openNewPrModal}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                New Requisition
              </button>
              <button
                type="button"
                onClick={() => openGrnModalForPo()}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Receive GRN
              </button>
              <button
                type="button"
                onClick={() => openNewPoModal()}
                className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>New Purchase Order</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {errorBanner && (
        <div className="px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg flex items-center justify-between">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner('')} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => switchTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'dashboard' && (
        <ProcurementDashboardTab
          data={dashboardData}
          loading={loading}
          onNavigateTab={switchTab}
          onOpenSupplierProfile={(id) => setProfileSupplierId(id)}
        />
      )}

      {tab === 'workflow' && (
        <ProcurementWorkflowTab
          workflow={workflowData}
          warehouses={warehouses}
          canWrite={canWrite}
          loading={loading}
          onRefresh={refreshAll}
          onNavigateTab={switchTab}
          onApprovePr={async (id) => updatePrStatus(id, 'Approved')}
          onConvertPr={(prId) => setConvertPrId(prId)}
          onApprovePo={async (id) => updatePoStatus(id, 'Ordered')}
          onReceivePo={(poId) => {
            const found = openPosRef.find((p) => p._id === poId);
            openGrnModalForPo(found);
          }}
          onPayInvoice={(id, balanceDue, invoiceNumber) => {
            setPayModal({ invoiceId: id, balanceDue, invoiceNumber });
            setPayAmount(balanceDue);
          }}
        />
      )}

      {tab === 'requisitions' && (
        <DataTable
          rows={reqRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search PR #, department, requester..."
          filterOptions={['All', 'Draft', 'Submitted', 'Approved', 'Converted', 'Rejected']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={reqMeta}
          onPageChange={setPage}
          toolbarExtra={
            canWrite ? (
              <button type="button" onClick={openNewPrModal} className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                <Plus className="w-3.5 h-3.5" />
                <span>Create PR</span>
              </button>
            ) : undefined
          }
          columns={[
            { key: 'prNumber', label: 'PR #', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.prNumber}</span> },
            {
              key: 'departmentName',
              label: 'Department & Lines',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.departmentName}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {r.requestedBy} · {r.lines.map((l) => `${l.qty} ${l.unit || ''} ${l.itemName}`).join(', ')}
                  </div>
                </div>
              ),
            },
            { key: 'priority', label: 'Priority', sortable: true, render: (r) => <StatusIndicator status={r.priority} /> },
            { key: 'neededByDate', label: 'Needed By', sortable: true, render: (r) => <span className="font-mono text-xs">{r.neededByDate}</span> },
            { key: 'estimatedTotal', label: 'Est. Total', align: 'right', sortable: true, render: (r) => <span className="font-mono font-medium">{formatMoney(r.estimatedTotal)}</span> },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div>
                  <StatusIndicator status={r.status} />
                  {r.convertedPoNumber && <div className="font-mono text-[11px] text-slate-500 mt-0.5">→ {r.convertedPoNumber}</div>}
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 justify-end">
                    {r.status === 'Draft' && (
                      <button type="button" onClick={() => updatePrStatus(r._id, 'Submitted')} className="text-xs font-medium text-accent hover:underline whitespace-nowrap">
                        Submit
                      </button>
                    )}
                    {r.status === 'Submitted' && (
                      <>
                        <button type="button" onClick={() => updatePrStatus(r._id, 'Approved')} className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap">
                          Approve
                        </button>
                        <button type="button" onClick={() => updatePrStatus(r._id, 'Rejected')} className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap">
                          Reject
                        </button>
                      </>
                    )}
                    {r.status === 'Approved' && (
                      <button type="button" onClick={() => setConvertPrId(r._id)} className="text-xs font-medium text-accent hover:underline whitespace-nowrap">
                        Convert to PO
                      </button>
                    )}
                    {r.status !== 'Converted' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.delete(`/supply/procurement/requisitions/${r._id}`);
                          await refreshAll();
                        }}
                        aria-label="Delete requisition"
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">Read-only</span>
                ),
            },
          ]}
        />
      )}

      {tab === 'pos' && (
        <DataTable
          rows={poRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search PO #, vendor, PR #..."
          filterOptions={['All', 'Draft', 'Pending Approval', 'Ordered', 'Partially Received', 'Received', 'Cancelled']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={poMeta}
          onPageChange={setPage}
          toolbarExtra={
            canWrite ? (
              <button type="button" onClick={() => openNewPoModal()} className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                <Plus className="w-3.5 h-3.5" />
                <span>New PO</span>
              </button>
            ) : undefined
          }
          columns={[
            { key: 'poNumber', label: 'PO #', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.poNumber}</span> },
            {
              key: 'supplierName',
              label: 'Vendor & Order Lines',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.supplierName}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {r.warehouseName} · {r.lines.map((l) => `${l.receivedQty ?? 0}/${l.qty} × ${l.itemName}`).join(', ')}
                  </div>
                </div>
              ),
            },
            { key: 'expectedDate', label: 'Expected', sortable: true, render: (r) => <span className="font-mono text-xs">{r.expectedDate}</span> },
            { key: 'totalAmount', label: 'Total', align: 'right', sortable: true, render: (r) => <span className="font-mono font-medium">{formatMoney(r.totalAmount)}</span> },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <StatusIndicator status={r.status} /> },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2 justify-end">
                  <button type="button" onClick={() => setPoDetail(r)} aria-label="View PO details" className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  {canWrite && (r.status === 'Draft' || r.status === 'Pending Approval') && (
                    <button type="button" onClick={() => updatePoStatus(r._id, 'Ordered')} className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap">
                      Approve &amp; Issue
                    </button>
                  )}
                  {canWrite && (r.status === 'Ordered' || r.status === 'Partially Received') && (
                    <button type="button" onClick={() => openGrnModalForPo(r)} className="text-xs font-medium text-accent hover:underline whitespace-nowrap">
                      Receive GRN
                    </button>
                  )}
                  {canWrite && (r.status === 'Partially Received' || r.status === 'Received') && (
                    <button type="button" onClick={() => openInvoiceModal(r)} className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:underline whitespace-nowrap">
                      Log Bill
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {tab === 'receipts' && (
        <DataTable
          rows={grnRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search GRN #, PO #, supplier..."
          filterOptions={['All', 'Passed', 'Partial Hold', 'Failed']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={grnMeta}
          onPageChange={setPage}
          toolbarExtra={
            canWrite ? (
              <button type="button" onClick={() => openGrnModalForPo()} className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                <Plus className="w-3.5 h-3.5" />
                <span>Log Goods Receipt</span>
              </button>
            ) : undefined
          }
          columns={[
            { key: 'receiptNumber', label: 'GRN #', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.receiptNumber}</span> },
            { key: 'poNumber', label: 'Linked PO', sortable: true, render: (r) => <span className="font-mono text-xs">{r.poNumber || 'Direct Receipt'}</span> },
            {
              key: 'supplierName',
              label: 'Supplier & Warehouse',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.supplierName}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {r.warehouseName} · {r.items.length} line(s) · By {r.receivedBy || 'Receiver'}
                  </div>
                </div>
              ),
            },
            { key: 'receivedDate', label: 'Received Date', sortable: true, render: (r) => <span className="font-mono text-xs">{r.receivedDate}</span> },
            { key: 'totalValue', label: 'Value', align: 'right', sortable: true, render: (r) => <span className="font-mono font-medium">{formatMoney(r.totalValue)}</span> },
            { key: 'qcStatus', label: 'QC Inspection', sortable: true, render: (r) => <StatusIndicator status={r.qcStatus || 'Passed'} /> },
            {
              key: 'actions',
              label: 'Inspect',
              align: 'right',
              render: (r) => (
                <button type="button" onClick={() => setGrnDetail(r)} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline whitespace-nowrap">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Lines</span>
                </button>
              ),
            },
          ]}
        />
      )}

      {tab === 'returns' && (
        <DataTable
          rows={retRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search RTV #, supplier, PO #, reason..."
          filterOptions={['All', 'Draft', 'Issued', 'Shipped', 'Credited', 'Cancelled']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={retMeta}
          onPageChange={setPage}
          toolbarExtra={
            canWrite ? (
              <button type="button" onClick={() => setRetModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                <Plus className="w-3.5 h-3.5" />
                <span>Create Return (RTV)</span>
              </button>
            ) : undefined
          }
          columns={[
            { key: 'returnNumber', label: 'RTV #', sortable: true, render: (r) => <span className="font-mono font-semibold">{r.returnNumber}</span> },
            {
              key: 'supplierName',
              label: 'Supplier & Reason',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.supplierName}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {r.reason} {r.poNumber ? `· ${r.poNumber}` : ''}
                  </div>
                </div>
              ),
            },
            { key: 'returnDate', label: 'Return Date', sortable: true, render: (r) => <span className="font-mono text-xs">{r.returnDate}</span> },
            { key: 'totalAmount', label: 'Debit Value', align: 'right', sortable: true, render: (r) => <span className="font-mono font-medium">{formatMoney(r.totalAmount)}</span> },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (r) => (
                <div>
                  <StatusIndicator status={r.status} />
                  {r.creditNoteRef && <div className="font-mono text-[11px] text-slate-500 mt-0.5">CN: {r.creditNoteRef}</div>}
                </div>
              ),
            },
            {
              key: 'actions',
              label: 'Workflow',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 justify-end">
                    {(r.status === 'Draft' || r.status === 'Issued') && (
                      <button type="button" onClick={() => advanceReturnStatus(r._id, 'Shipped')} className="text-xs font-medium text-accent hover:underline whitespace-nowrap">
                        Mark Shipped
                      </button>
                    )}
                    {r.status !== 'Credited' && r.status !== 'Cancelled' && (
                      <button type="button" onClick={() => advanceReturnStatus(r._id, 'Credited')} className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap">
                        Apply Credit
                      </button>
                    )}
                  </div>
                ) : null,
            },
          ]}
        />
      )}

      {tab === 'catalog' && (
        <DataTable
          rows={catRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search item, vendor SKU, supplier..."
          filterOptions={['All', 'Preferred']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={catMeta}
          onPageChange={setPage}
          toolbarExtra={
            <div className="flex items-center gap-2">
              <select
                value={secondaryFilter}
                onChange={(e) => { setSecondaryFilter(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Suppliers</option>
                {allSuppliers.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {canWrite && (
                <button type="button" onClick={() => openCatalogModal()} className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Catalog SKU</span>
                </button>
              )}
            </div>
          }
          columns={[
            { key: 'vendorSku', label: 'Vendor SKU', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.vendorSku}</span> },
            {
              key: 'itemName',
              label: 'Catalog Item',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.itemName}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {r.category} {r.isPreferred ? '· Preferred SKU' : ''}
                  </div>
                </div>
              ),
            },
            {
              key: 'supplierName',
              label: 'Supplier',
              sortable: true,
              render: (r) => (
                <button type="button" onClick={() => setProfileSupplierId(r.supplierId)} className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-accent hover:underline">
                  {r.supplierName}
                </button>
              ),
            },
            { key: 'moq', label: 'MOQ / Lead', sortable: true, render: (r) => <span className="font-mono text-xs">{r.moq} {r.unit} · {r.leadTimeDays}d</span> },
            { key: 'unitPrice', label: 'Contract Price', align: 'right', sortable: true, render: (r) => <span className="font-mono font-medium">{formatMoney(r.unitPrice)} / {r.unit}</span> },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        openNewPoModal({
                          supplierId: r.supplierId,
                          item: {
                            inventoryItemId: r.inventoryItemId,
                            itemName: r.itemName,
                            qty: Math.max(1, r.moq),
                            unitCost: r.unitPrice,
                          },
                        })
                      }
                      className="text-xs font-medium text-accent hover:underline whitespace-nowrap"
                    >
                      Order Now
                    </button>
                    <button type="button" onClick={() => openCatalogModal(r)} className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                      Edit
                    </button>
                  </div>
                ) : null,
            },
          ]}
        />
      )}

      {tab === 'invoices' && (
        <DataTable
          rows={invRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search invoice #, vendor bill, PO #, GRN #..."
          filterOptions={['All', 'Pending Approval', 'Approved', 'Partially Paid', 'Paid', 'Overdue', 'Disputed']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={invMeta}
          onPageChange={setPage}
          toolbarExtra={
            <div className="flex items-center gap-2">
              <select
                value={secondaryFilter}
                onChange={(e) => { setSecondaryFilter(e.target.value); setPage(1); }}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="All">All Match States</option>
                <option value="Matched">3-Way Matched</option>
                <option value="Variance">Variance</option>
                <option value="Unmatched">Unmatched</option>
              </select>
              {canWrite && (
                <button type="button" onClick={() => openInvoiceModal()} className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Supplier Invoice</span>
                </button>
              )}
            </div>
          }
          columns={[
            {
              key: 'invoiceNumber',
              label: 'Invoice #',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-mono font-semibold">{r.invoiceNumber}</div>
                  {r.vendorInvoiceRef && <div className="font-mono text-[11px] text-slate-500">Ref: {r.vendorInvoiceRef}</div>}
                </div>
              ),
            },
            {
              key: 'supplierName',
              label: 'Vendor & Links',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{r.supplierName}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {r.poNumber || 'No PO'} {r.grnNumber ? `· ${r.grnNumber}` : ''}
                  </div>
                </div>
              ),
            },
            { key: 'dueDate', label: 'Due Date', sortable: true, render: (r) => <span className="font-mono text-xs">{r.dueDate}</span> },
            { key: 'matchStatus', label: '3-Way Match', sortable: true, render: (r) => <StatusIndicator status={r.matchStatus} /> },
            {
              key: 'balanceDue',
              label: 'Balance / Total',
              align: 'right',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="font-mono font-semibold">{formatMoney(r.balanceDue)}</div>
                  <div className="font-mono text-[11px] text-slate-500">of {formatMoney(r.totalAmount)}</div>
                </div>
              ),
            },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <StatusIndicator status={r.status} /> },
            {
              key: 'actions',
              label: 'Settlement',
              align: 'right',
              render: (r) =>
                canWrite ? (
                  <div className="inline-flex items-center gap-2 justify-end">
                    {r.status === 'Pending Approval' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiClient.patch(`/supply/procurement/invoices/${r._id}`, { status: 'Approved' });
                          await refreshAll();
                        }}
                        className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
                      >
                        Approve
                      </button>
                    )}
                    {r.status !== 'Paid' && r.balanceDue > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayModal({ invoiceId: r._id, invoiceNumber: r.invoiceNumber, balanceDue: r.balanceDue });
                          setPayAmount(r.balanceDue);
                        }}
                        className="text-xs font-medium text-accent hover:underline whitespace-nowrap"
                      >
                        Record Payment
                      </button>
                    )}
                  </div>
                ) : null,
            },
          ]}
        />
      )}

      {tab === 'suppliers' && (
        <DataTable
          rows={supRows}
          rowKey={(r) => r._id}
          loading={loading}
          search={search}
          onSearchChange={(v) => { setSearch(v); setPage(1); }}
          searchPlaceholder="Search vendor name, code, city, category..."
          filterOptions={['All', 'Active', 'On Hold', 'Inactive']}
          activeFilter={statusFilter}
          onFilterChange={(v) => { setStatusFilter(v); setPage(1); }}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={handleSort}
          meta={supMeta}
          onPageChange={setPage}
          toolbarExtra={
            canWrite ? (
              <button type="button" onClick={() => openSupplierModal()} className="btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0">
                <Plus className="w-3.5 h-3.5" />
                <span>Add Supplier</span>
              </button>
            ) : undefined
          }
          columns={[
            { key: 'supplierCode', label: 'Code', sortable: true, render: (r) => <span className="font-mono text-xs font-semibold">{r.supplierCode || 'SUP'}</span> },
            {
              key: 'name',
              label: 'Supplier Profile',
              sortable: true,
              render: (r) => (
                <div>
                  <button
                    type="button"
                    onClick={() => setProfileSupplierId(r._id)}
                    className="font-medium text-slate-900 dark:text-slate-100 hover:text-accent hover:underline text-left"
                  >
                    {r.name}
                  </button>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {r.category} {r.city ? `· ${r.city}` : ''}
                  </div>
                </div>
              ),
            },
            {
              key: 'contactPerson',
              label: 'Primary Contact',
              sortable: true,
              render: (r) => (
                <div>
                  <div className="text-xs font-medium">{r.contactPerson}</div>
                  <div className="text-xs text-slate-500">{r.email || r.phone}</div>
                </div>
              ),
            },
            { key: 'paymentTerms', label: 'Terms / Lead', sortable: true, render: (r) => <span className="font-mono text-xs">{r.paymentTerms} · {r.leadTimeDays ?? 2}d</span> },
            { key: 'rating', label: 'Performance', sortable: true, render: (r) => <span className="font-mono text-xs">★ {(r.rating ?? 4.8).toFixed(1)} · {r.onTimeDeliveryRate ?? 96}%</span> },
            { key: 'status', label: 'Status', sortable: true, render: (r) => <StatusIndicator status={r.status} /> },
            {
              key: 'actions',
              label: 'Actions',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-2 justify-end">
                  <button type="button" onClick={() => setProfileSupplierId(r._id)} className="text-xs font-medium text-accent hover:underline whitespace-nowrap">
                    Open Profile
                  </button>
                  {canWrite && (
                    <button type="button" onClick={() => openSupplierModal(r)} className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                      Edit
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {/* Supplier Profile Workspace */}
      <SupplierProfileModal
        supplierId={profileSupplierId}
        canWrite={canWrite}
        onClose={() => setProfileSupplierId(null)}
        onEditSupplier={(sup) => openSupplierModal(sup)}
        onNewPoForSupplier={(sup) => openNewPoModal({ supplierId: sup._id })}
      />

      {/* New Purchase Requisition Modal */}
      <Modal isOpen={prModalOpen} onClose={() => setPrModalOpen(false)} title="New Purchase Requisition" maxWidthClass="max-w-2xl">
        <form onSubmit={(e) => submitNewPr(e, 'Submitted')} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input type="text" required value={prDept} onChange={(e) => setPrDept(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select value={prPriority} onChange={(e) => setPrPriority(e.target.value as typeof prPriority)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Low">Low</option>
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Needed By</label>
              <input type="date" required value={prNeededDate} onChange={(e) => setPrNeededDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Purpose / Operational Justification</label>
            <input type="text" value={prPurpose} onChange={(e) => setPrPurpose(e.target.value)} placeholder="e.g., Weekend dinner service par replenishment" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Requested Items</span>
              <button
                type="button"
                onClick={() => {
                  const first = invOptions[0];
                  if (first) setPrLines([...prLines, { inventoryItemId: first._id, qty: 10, estimatedUnitCost: first.unitCost }]);
                }}
                className="text-xs font-medium text-accent hover:underline"
              >
                + Add Line
              </button>
            </div>
            {prLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={line.inventoryItemId}
                  onChange={(e) => {
                    const inv = invOptions.find((i) => i._id === e.target.value);
                    const next = [...prLines];
                    next[idx] = { inventoryItemId: e.target.value, qty: line.qty, estimatedUnitCost: inv?.unitCost ?? line.estimatedUnitCost };
                    setPrLines(next);
                  }}
                  className="col-span-6 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {invOptions.map((opt) => (
                    <option key={opt._id} value={opt._id}>
                      {opt.name} ({opt.unit})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={line.qty}
                  onChange={(e) => {
                    const next = [...prLines];
                    next[idx] = { ...line, qty: Number(e.target.value) };
                    setPrLines(next);
                  }}
                  className="col-span-2 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={line.estimatedUnitCost}
                  onChange={(e) => {
                    const next = [...prLines];
                    next[idx] = { ...line, estimatedUnitCost: Number(e.target.value) };
                    setPrLines(next);
                  }}
                  className="col-span-3 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
                />
                <button type="button" onClick={() => setPrLines(prLines.filter((_, i) => i !== idx))} className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPrModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="button" onClick={(e) => submitNewPr(e, 'Draft')} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Save Draft
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Submit for Approval
            </button>
          </div>
        </form>
      </Modal>

      {/* Convert PR to PO Modal */}
      <Modal isOpen={Boolean(convertPrId)} onClose={() => setConvertPrId(null)} title="Convert Requisition to Purchase Order">
        <form onSubmit={handleConvertPr} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Award Supplier</label>
            <select required value={convertSupplierId} onChange={(e) => setConvertSupplierId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {allSuppliers.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name} ({s.paymentTerms})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Expected Delivery Date</label>
            <input type="date" required value={convertExpectedDate} onChange={(e) => setConvertExpectedDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setConvertPrId(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Generate Purchase Order
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Multi-Line Purchase Order Modal */}
      <Modal isOpen={poModalOpen} onClose={() => setPoModalOpen(false)} title="Create Purchase Order" maxWidthClass="max-w-3xl">
        <form onSubmit={submitNewPo} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Vendor / Supplier</label>
              <select
                required
                value={poSupplierId}
                onChange={(e) => {
                  const sup = allSuppliers.find((s) => s._id === e.target.value);
                  setPoSupplierId(e.target.value);
                  if (sup?.paymentTerms) setPoPaymentTerms(sup.paymentTerms);
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {allSuppliers.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Receiving Warehouse</label>
              <select value={poWarehouseId} onChange={(e) => setPoWarehouseId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {warehouses.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Expected Delivery</label>
              <input type="date" required value={poExpectedDate} onChange={(e) => setPoExpectedDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Order Line Items</span>
              <button
                type="button"
                onClick={() => {
                  const first = invOptions[0];
                  setPoLines([...poLines, { inventoryItemId: first?._id || '', itemName: first?.name || 'Supply Goods', qty: 10, unitCost: first?.unitCost || 10 }]);
                }}
                className="text-xs font-medium text-accent hover:underline"
              >
                + Add Line
              </button>
            </div>
            {poLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={line.inventoryItemId}
                  onChange={(e) => {
                    const inv = invOptions.find((i) => i._id === e.target.value);
                    const next = [...poLines];
                    next[idx] = { inventoryItemId: e.target.value, itemName: inv?.name || line.itemName, qty: line.qty, unitCost: inv?.unitCost ?? line.unitCost };
                    setPoLines(next);
                  }}
                  className="col-span-6 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {invOptions.map((opt) => (
                    <option key={opt._id} value={opt._id}>
                      {opt.name} ({opt.sku})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={line.qty}
                  onChange={(e) => {
                    const next = [...poLines];
                    next[idx] = { ...line, qty: Number(e.target.value) };
                    setPoLines(next);
                  }}
                  className="col-span-2 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={line.unitCost}
                  onChange={(e) => {
                    const next = [...poLines];
                    next[idx] = { ...line, unitCost: Number(e.target.value) };
                    setPoLines(next);
                  }}
                  className="col-span-3 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
                />
                <button type="button" onClick={() => setPoLines(poLines.filter((_, i) => i !== idx))} className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Payment Terms</label>
              <input type="text" value={poPaymentTerms} onChange={(e) => setPoPaymentTerms(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tax ({currencySymbol})</label>
              <input type="number" min={0} step="0.01" value={poTaxAmount} onChange={(e) => setPoTaxAmount(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Shipping ({currencySymbol})</label>
              <input type="number" min={0} step="0.01" value={poShippingFee} onChange={(e) => setPoShippingFee(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Initial Action</label>
              <select value={poStatusMode} onChange={(e) => setPoStatusMode(e.target.value as 'Ordered' | 'Draft')} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Ordered">Issue / Route Approval</option>
                <option value="Draft">Save as Draft</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Total PO Amount: <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{formatMoney(poSubtotal + poTaxAmount + poShippingFee)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPoModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
                Create Purchase Order
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* PO Detail Modal */}
      <Modal isOpen={Boolean(poDetail)} onClose={() => setPoDetail(null)} title={poDetail ? `${poDetail.poNumber} · Order Details` : 'PO Details'} maxWidthClass="max-w-2xl">
        {poDetail && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div><div className="text-slate-500">Vendor</div><div className="font-medium mt-0.5">{poDetail.supplierName}</div></div>
              <div><div className="text-slate-500">Warehouse</div><div className="font-medium mt-0.5">{poDetail.warehouseName}</div></div>
              <div><div className="text-slate-500">Expected</div><div className="font-mono mt-0.5">{poDetail.expectedDate}</div></div>
              <div><div className="text-slate-500">Status</div><div className="mt-0.5"><StatusIndicator status={poDetail.status} /></div></div>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 px-3">Item</th>
                    <th className="py-2 px-3 text-right">Ordered</th>
                    <th className="py-2 px-3 text-right">Received</th>
                    <th className="py-2 px-3 text-right">Unit Cost</th>
                    <th className="py-2 px-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {poDetail.lines.map((l, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-medium">{l.itemName}</td>
                      <td className="py-2 px-3 text-right font-mono">{l.qty} {l.unit || ''}</td>
                      <td className="py-2 px-3 text-right font-mono">{l.receivedQty ?? 0}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatMoney(l.unitCost)}</td>
                      <td className="py-2 px-3 text-right font-mono font-medium">{formatMoney(l.qty * l.unitCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {poDetail.notes && <p className="text-slate-500 dark:text-slate-400">Notes: {poDetail.notes}</p>}
          </div>
        )}
      </Modal>

      {/* Goods Receipt (GRN) Modal */}
      <Modal isOpen={grnModalOpen} onClose={() => setGrnModalOpen(false)} title="Log Goods Receipt (GRN)" maxWidthClass="max-w-3xl">
        <form onSubmit={submitGrn} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Link Open PO (Optional)</label>
              <select
                value={grnPoId}
                onChange={(e) => {
                  const po = openPosRef.find((p) => p._id === e.target.value);
                  if (po) {
                    openGrnModalForPo(po);
                  } else {
                    setGrnPoId('');
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Direct / Standalone Receipt</option>
                {openPosRef
                  .filter((p) => ['Ordered', 'Partially Received'].includes(p.status))
                  .map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.poNumber} · {p.supplierName}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Warehouse</label>
              <select value={grnWarehouseId} onChange={(e) => setGrnWarehouseId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {warehouses.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Received Date</label>
              <input type="date" required value={grnDate} onChange={(e) => setGrnDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>

          {!grnPoId && (
            <div>
              <label className="block text-xs font-medium mb-1">Supplier</label>
              <select value={grnSupplierId} onChange={(e) => setGrnSupplierId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {allSuppliers.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>Line Receiving &amp; QC Inspection</span>
              <button
                type="button"
                onClick={() => {
                  const first = invOptions[0];
                  if (first) {
                    setGrnLines([
                      ...grnLines,
                      { inventoryItemId: first._id, itemName: first.name, qty: 10, rejectedQty: 0, unitCost: first.unitCost, batchNumber: 'LOT-NEW', expiryDate: '', qcNote: '' },
                    ]);
                  }
                }}
                className="text-accent hover:underline"
              >
                + Add Item
              </button>
            </div>
            {grnLines.map((l, idx) => (
              <div key={idx} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={l.inventoryItemId}
                    onChange={(e) => {
                      const inv = invOptions.find((i) => i._id === e.target.value);
                      const next = [...grnLines];
                      next[idx] = { ...l, inventoryItemId: e.target.value, itemName: inv?.name || l.itemName, unitCost: inv?.unitCost ?? l.unitCost };
                      setGrnLines(next);
                    }}
                    className="col-span-5 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {invOptions.map((opt) => (
                      <option key={opt._id} value={opt._id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                  <div className="col-span-2">
                    <span className="block text-[10px] text-slate-400">Accepted</span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={l.qty}
                      onChange={(e) => {
                        const next = [...grnLines];
                        next[idx] = { ...l, qty: Number(e.target.value) };
                        setGrnLines(next);
                      }}
                      className="w-full px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded font-mono"
                    />
                  </div>
                  <div className="col-span-2">
                    <span className="block text-[10px] text-slate-400">Rejected</span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={l.rejectedQty}
                      onChange={(e) => {
                        const next = [...grnLines];
                        next[idx] = { ...l, rejectedQty: Number(e.target.value) };
                        setGrnLines(next);
                      }}
                      className="w-full px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded font-mono"
                    />
                  </div>
                  <div className="col-span-3">
                    <span className="block text-[10px] text-slate-400">Batch Lot</span>
                    <input
                      type="text"
                      value={l.batchNumber}
                      onChange={(e) => {
                        const next = [...grnLines];
                        next[idx] = { ...l, batchNumber: e.target.value };
                        setGrnLines(next);
                      }}
                      className="w-full px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4">
                    <span className="block text-[10px] text-slate-400">Expiry Date</span>
                    <input
                      type="date"
                      value={l.expiryDate}
                      onChange={(e) => {
                        const next = [...grnLines];
                        next[idx] = { ...l, expiryDate: e.target.value };
                        setGrnLines(next);
                      }}
                      className="w-full px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                    />
                  </div>
                  <div className="col-span-8">
                    <span className="block text-[10px] text-slate-400">QC Inspection Note</span>
                    <input
                      type="text"
                      value={l.qcNote}
                      onChange={(e) => {
                        const next = [...grnLines];
                        next[idx] = { ...l, qcNote: e.target.value };
                        setGrnLines(next);
                      }}
                      placeholder="Temperature, seal integrity, weight variance..."
                      className="w-full px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGrnModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Post GRN to Stock &amp; Ledger</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* GRN Detail Modal */}
      <Modal isOpen={Boolean(grnDetail)} onClose={() => setGrnDetail(null)} title={grnDetail ? `${grnDetail.receiptNumber} · Dock Inspection` : 'GRN'} maxWidthClass="max-w-2xl">
        {grnDetail && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div><div className="text-slate-500">Supplier</div><div className="font-medium mt-0.5">{grnDetail.supplierName}</div></div>
              <div><div className="text-slate-500">PO #</div><div className="font-mono mt-0.5">{grnDetail.poNumber || 'Direct'}</div></div>
              <div><div className="text-slate-500">QC Status</div><div className="mt-0.5"><StatusIndicator status={grnDetail.qcStatus || 'Passed'} /></div></div>
              <div><div className="text-slate-500">Total Value</div><div className="font-mono font-semibold mt-0.5">{formatMoney(grnDetail.totalValue)}</div></div>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 px-3">Item</th>
                    <th className="py-2 px-3">Batch / Expiry</th>
                    <th className="py-2 px-3 text-right">Accepted</th>
                    <th className="py-2 px-3 text-right">Rejected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {grnDetail.items.map((l, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3">
                        <div className="font-medium">{l.itemName}</div>
                        {l.qcNote && <div className="text-[11px] text-slate-500">{l.qcNote}</div>}
                      </td>
                      <td className="py-2 px-3 font-mono">{l.batchNumber || '—'} {l.expiryDate ? `· Exp ${l.expiryDate}` : ''}</td>
                      <td className="py-2 px-3 text-right font-mono">{l.qty} {l.unit}</td>
                      <td className="py-2 px-3 text-right font-mono text-rose-600 dark:text-rose-400">{l.rejectedQty ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Purchase Return Modal */}
      <Modal isOpen={retModalOpen} onClose={() => setRetModalOpen(false)} title="Create Purchase Return (RTV)">
        <form onSubmit={submitReturn} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Supplier</label>
            <select required value={retSupplierId} onChange={(e) => setRetSupplierId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              {allSuppliers.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">PO # (Optional)</label>
              <input type="text" value={retPoNumber} onChange={(e) => setRetPoNumber(e.target.value)} placeholder="PO-2026-084" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">GRN # (Optional)</label>
              <input type="text" value={retGrnNumber} onChange={(e) => setRetGrnNumber(e.target.value)} placeholder="GRN-2026-402" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Returned Inventory Item</label>
            <select
              value={retInvId}
              onChange={(e) => {
                setRetInvId(e.target.value);
                const inv = invOptions.find((i) => i._id === e.target.value);
                if (inv) setRetCost(inv.unitCost);
              }}
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {invOptions.map((i) => (
                <option key={i._id} value={i._id}>
                  {i.name} ({i.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Return Quantity</label>
              <input type="number" min={0.1} step="0.5" value={retQty} onChange={(e) => setRetQty(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit Cost ({currencySymbol})</label>
              <input type="number" min={0} step="0.01" value={retCost} onChange={(e) => setRetCost(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Return Reason</label>
            <input type="text" required value={retReason} onChange={(e) => setRetReason(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={retDeductStock} onChange={(e) => setRetDeductStock(e.target.checked)} />
            <span>Deduct returned quantity from branch inventory stock &amp; ledger</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRetModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Issue Return Note
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Catalog SKU Modal */}
      <Modal isOpen={catModalOpen} onClose={() => setCatModalOpen(false)} title={editingCatId ? 'Edit Vendor Catalog SKU' : 'Add Vendor Catalog SKU'}>
        <form onSubmit={submitCatalog} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Supplier</label>
              <select required value={catSupplierId} onChange={(e) => setCatSupplierId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {allSuppliers.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Link Inventory SKU (Optional)</label>
              <select
                value={catInvId}
                onChange={(e) => {
                  setCatInvId(e.target.value);
                  const inv = invOptions.find((i) => i._id === e.target.value);
                  if (inv) {
                    setCatItemName(inv.name);
                    setCatCategory(inv.category);
                    setCatUnit(inv.unit);
                    setCatUnitPrice(inv.unitCost);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Unlinked / New Vendor SKU</option>
                {invOptions.map((i) => (
                  <option key={i._id} value={i._id}>
                    {i.name} ({i.sku})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Vendor SKU Code</label>
              <input type="text" required value={catVendorSku} onChange={(e) => setCatVendorSku(e.target.value)} placeholder="VND-PRO-01" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Item Name</label>
              <input type="text" required value={catItemName} onChange={(e) => setCatItemName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Unit</label>
              <input type="text" required value={catUnit} onChange={(e) => setCatUnit(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Price ({currencySymbol})</label>
              <input type="number" min={0} step="0.01" required value={catUnitPrice} onChange={(e) => setCatUnitPrice(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">MOQ</label>
              <input type="number" min={1} required value={catMoq} onChange={(e) => setCatMoq(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={catPreferred} onChange={(e) => setCatPreferred(e.target.checked)} />
            <span>Mark as preferred vendor contract SKU</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCatModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Catalog Item
            </button>
          </div>
        </form>
      </Modal>

      {/* Log Supplier Invoice Modal */}
      <Modal isOpen={invModalOpen} onClose={() => setInvModalOpen(false)} title="Log Supplier Invoice (3-Way Match)">
        <form onSubmit={submitInvoice} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Link PO (Optional)</label>
              <select
                value={invPoId}
                onChange={(e) => {
                  setInvPoId(e.target.value);
                  const po = openPosRef.find((p) => p._id === e.target.value);
                  if (po) {
                    setInvSupplierId(po.supplierId);
                    setInvSubtotal(po.subtotal || po.totalAmount);
                    setInvTax(po.taxAmount || 0);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">Unlinked / Standalone Bill</option>
                {openPosRef.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.poNumber} · {p.supplierName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Link GRN (Optional)</label>
              <select value={invGrnId} onChange={(e) => setInvGrnId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="">No GRN selected</option>
                {grnsRef.map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.receiptNumber} · {g.supplierName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Supplier</label>
              <select required value={invSupplierId} onChange={(e) => setInvSupplierId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                {allSuppliers.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Vendor Invoice Ref #</label>
              <input type="text" value={invVendorRef} onChange={(e) => setInvVendorRef(e.target.value)} placeholder="BILL-44902" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Invoice Date</label>
              <input type="date" required value={invDate} onChange={(e) => setInvDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Due Date</label>
              <input type="date" required value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Subtotal ({currencySymbol})</label>
              <input type="number" min={1} step="0.01" required value={invSubtotal} onChange={(e) => setInvSubtotal(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tax ({currencySymbol})</label>
              <input type="number" min={0} step="0.01" value={invTax} onChange={(e) => setInvTax(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setInvModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Save Vendor Invoice
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal isOpen={Boolean(payModal)} onClose={() => setPayModal(null)} title={payModal ? `Record AP Payment · ${payModal.invoiceNumber}` : 'Payment'}>
        <form onSubmit={submitInvoicePayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Payment Amount ({currencySymbol})</label>
              <input
                type="number"
                min={0.01}
                max={payModal?.balanceDue ?? 999999}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Payment Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="ACH / Bank Transfer">ACH / Bank Transfer</option>
                <option value="Corporate Card">Corporate Card</option>
                <option value="Check">Check</option>
                <option value="Wire Transfer">Wire Transfer</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              Post AP Settlement
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Supplier Modal */}
      <Modal isOpen={supModalOpen} onClose={() => setSupModalOpen(false)} title={editingSupplierId ? 'Edit Supplier' : 'Add Supplier'} maxWidthClass="max-w-2xl">
        <form onSubmit={submitSupplier} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Supplier Code</label>
              <input type="text" value={supCode} onChange={(e) => setSupCode(e.target.value)} placeholder="SUP-006" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Vendor Legal Name</label>
              <input type="text" required value={supName} onChange={(e) => setSupName(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Contact Person</label>
              <input type="text" value={supContact} onChange={(e) => setSupContact(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input type="email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input type="text" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input type="text" value={supCategory} onChange={(e) => setSupCategory(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Terms</label>
              <select value={supTerms} onChange={(e) => setSupTerms(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="COD">COD</option>
                <option value="Net 7">Net 7</option>
                <option value="Net 15">Net 15</option>
                <option value="Net 30">Net 30</option>
                <option value="Net 45">Net 45</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Lead Days</label>
              <input type="number" min={1} value={supLeadDays} onChange={(e) => setSupLeadDays(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select value={supStatus} onChange={(e) => setSupStatus(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Active">Active</option>
                <option value="On Hold">On Hold</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">City</label>
              <input type="text" value={supCity} onChange={(e) => setSupCity(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tax / VAT ID</label>
              <input type="text" value={supTaxId} onChange={(e) => setSupTaxId(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Credit Limit ({currencySymbol})</label>
              <input type="number" min={0} value={supCreditLimit} onChange={(e) => setSupCreditLimit(Number(e.target.value))} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <input type="text" value={supNotes} onChange={(e) => setSupNotes(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSupModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">
              {editingSupplierId ? 'Update Supplier' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
