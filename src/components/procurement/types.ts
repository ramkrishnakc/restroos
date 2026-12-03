export type ProcurementTabKey =
  | 'dashboard'
  | 'workflow'
  | 'requisitions'
  | 'pos'
  | 'receipts'
  | 'returns'
  | 'catalog'
  | 'invoices'
  | 'suppliers';

export interface ProcurementLineItem {
  inventoryItemId?: string;
  itemName: string;
  sku?: string;
  unit?: string;
  qty: number;
  receivedQty?: number;
  unitCost: number;
}

export interface SupplierRow {
  _id: string;
  supplierCode: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  category: string;
  paymentTerms: string;
  address: string;
  city: string;
  country: string;
  taxId: string;
  website: string;
  leadTimeDays: number;
  rating: number;
  creditLimit: number;
  onTimeDeliveryRate: number;
  notes: string;
  status: string;
}

export interface PurchaseOrderRow {
  _id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  requisitionNumber: string;
  warehouseId?: string;
  warehouseName: string;
  paymentTerms: string;
  lines: ProcurementLineItem[];
  subtotal: number;
  taxAmount: number;
  shippingFee: number;
  totalAmount: number;
  expectedDate: string;
  notes: string;
  approvedBy: string;
  status: 'Draft' | 'Pending Approval' | 'Ordered' | 'Partially Received' | 'Received' | 'Cancelled';
}

export interface PurchaseRequisitionRow {
  _id: string;
  prNumber: string;
  departmentName: string;
  requestedBy: string;
  neededByDate: string;
  priority: 'Low' | 'Normal' | 'High' | 'Urgent';
  purpose: string;
  lines: Array<{
    inventoryItemId?: string;
    itemName: string;
    sku?: string;
    unit?: string;
    qty: number;
    estimatedUnitCost: number;
  }>;
  estimatedTotal: number;
  status: 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Converted';
  convertedPoId: string;
  convertedPoNumber: string;
  reviewedBy: string;
  reviewNote: string;
}

export interface GoodsReceiptRow {
  _id: string;
  receiptNumber: string;
  poId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  warehouseId?: string;
  warehouseName: string;
  receivedDate: string;
  items: Array<{
    inventoryItemId: string;
    itemName: string;
    sku: string;
    qty: number;
    rejectedQty?: number;
    unit: string;
    unitCost: number;
    batchNumber?: string;
    expiryDate?: string;
    qcNote?: string;
  }>;
  totalValue: number;
  receivedBy: string;
  qcStatus: 'Passed' | 'Partial Hold' | 'Failed';
  invoiceLinked: boolean;
  notes: string;
  status: string;
}

export interface PurchaseReturnRow {
  _id: string;
  returnNumber: string;
  supplierId: string;
  supplierName: string;
  poNumber: string;
  grnNumber: string;
  warehouseName: string;
  returnDate: string;
  reason: string;
  lines: ProcurementLineItem[];
  totalAmount: number;
  creditNoteRef: string;
  deductedFromStock: boolean;
  status: 'Draft' | 'Issued' | 'Shipped' | 'Credited' | 'Cancelled';
  notes: string;
}

export interface SupplierCatalogRow {
  _id: string;
  supplierId: string;
  supplierName: string;
  inventoryItemId: string;
  inventorySku: string;
  vendorSku: string;
  itemName: string;
  category: string;
  unit: string;
  unitPrice: number;
  moq: number;
  leadTimeDays: number;
  lastQuotedDate: string;
  isPreferred: boolean;
  isActive: boolean;
  notes: string;
}

export interface SupplierInvoiceRow {
  _id: string;
  invoiceNumber: string;
  vendorInvoiceRef: string;
  supplierId: string;
  supplierName: string;
  poId: string;
  poNumber: string;
  grnId: string;
  grnNumber: string;
  invoiceDate: string;
  dueDate: string;
  lines: Array<{
    inventoryItemId?: string;
    itemName: string;
    sku?: string;
    qty: number;
    unitCost: number;
  }>;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  matchStatus: 'Matched' | 'Variance' | 'Unmatched';
  status: 'Draft' | 'Pending Approval' | 'Approved' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Disputed';
  paymentMethod: string;
  notes: string;
}

export interface InventoryRef {
  _id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  unitCost: number;
  currentStock: number;
  supplierName: string;
}

export interface WarehouseRef {
  _id: string;
  code: string;
  name: string;
  warehouseType: string;
  isDefault: boolean;
}

export interface ProcurementDashboardData {
  summary: {
    totalPoSpend: number;
    openPoCount: number;
    openPoValue: number;
    pendingPrCount: number;
    approvedPrCount: number;
    grnCount: number;
    grnTotalValue: number;
    qcHoldCount: number;
    invoiceCount: number;
    unpaidApBalance: number;
    overdueInvoicesCount: number;
    overdueBalance: number;
    returnsCount: number;
    creditedReturnsValue: number;
    activeSuppliersCount: number;
    totalSuppliersCount: number;
    catalogSkusCount: number;
  };
  spendByCategory: Array<{ category: string; spend: number; orderCount: number }>;
  topVendors: Array<{
    supplierId: string;
    supplierName: string;
    category: string;
    poCount: number;
    totalSpend: number;
    openBalance: number;
    rating: number;
    onTimeDeliveryRate: number;
  }>;
  recentActivity: Array<{
    id: string;
    docType: string;
    docNumber: string;
    party: string;
    amount: number;
    status: string;
    date: string;
  }>;
  attentionItems: Array<{
    kind: string;
    title: string;
    detail: string;
    severity: string;
    tab: ProcurementTabKey;
  }>;
}

export interface ProcurementWorkflowData {
  settings: {
    _id: string;
    autoApproveLimit: number;
    requireRequisitionApproval: boolean;
    requireGrnBeforeInvoice: boolean;
    threeWayMatchTolerancePct: number;
    defaultPaymentTerms: string;
    defaultTaxRatePct: number;
    defaultWarehouseId: string;
    defaultWarehouseName: string;
    enableQcInspection: boolean;
    workflowStages: Array<{
      stageKey: string;
      stageName: string;
      ownerRole: string;
      slaHours: number;
      isRequired: boolean;
    }>;
  };
  stages: Array<{
    stageKey: string;
    title: string;
    tab: ProcurementTabKey;
    openCount: number;
    readyCount: number;
    totalCount: number;
    value: number;
  }>;
  queue: {
    submittedRequisitions: PurchaseRequisitionRow[];
    approvedRequisitions: PurchaseRequisitionRow[];
    pendingApprovalPos: PurchaseOrderRow[];
    awaitingDeliveryPos: PurchaseOrderRow[];
    pendingInvoices: SupplierInvoiceRow[];
  };
}
