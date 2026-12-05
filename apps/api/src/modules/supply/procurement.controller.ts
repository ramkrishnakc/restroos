import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { type ClientSession, Connection, Model, Types } from 'mongoose';
import { AuthGuard, type AuthenticatedContext, CurrentUser, RequirePermissions } from '../../common/auth.guard.ts';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  parsePaginationAndSort,
} from '../../common/security.ts';
import {
  FinancialAccount,
  InventoryBatch,
  InventoryItem,
  InventoryLedgerEntry,
  ProcurementSettings,
  PurchaseOrder,
  PurchaseRequisition,
  PurchaseReturn,
  StockReceipt,
  Supplier,
  SupplierCatalogItem,
  SupplierInvoice,
  Warehouse,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

function computeBatchStatus(expiryDateStr: string, remainingQty: number): 'Active' | 'Expiring Soon' | 'Expired' | 'Depleted' {
  if (remainingQty <= 0) return 'Depleted';
  const expMs = Date.parse(expiryDateStr);
  if (Number.isNaN(expMs)) return 'Active';
  const daysLeft = Math.ceil((expMs - Date.now()) / 86400000);
  if (daysLeft < 0) return 'Expired';
  if (daysLeft <= 7) return 'Expiring Soon';
  return 'Active';
}

const DEFAULT_WORKFLOW_STAGES = [
  { stageKey: 'requisition', stageName: 'Purchase Requisition', ownerRole: 'Kitchen / Department Lead', slaHours: 12, isRequired: true },
  { stageKey: 'approval', stageName: 'Budget & Manager Approval', ownerRole: 'General Manager', slaHours: 24, isRequired: true },
  { stageKey: 'po', stageName: 'Purchase Order Dispatch', ownerRole: 'Procurement Desk', slaHours: 8, isRequired: true },
  { stageKey: 'grn', stageName: 'Goods Receipt & QC Inspection', ownerRole: 'Receiving Clerk / Chef', slaHours: 4, isRequired: true },
  { stageKey: 'invoice', stageName: '3-Way Invoice Match & AP Settlement', ownerRole: 'Finance / Accountant', slaHours: 48, isRequired: true },
  { stageKey: 'return', stageName: 'Purchase Returns & Debit Notes', ownerRole: 'Storekeeper / Vendor Desk', slaHours: 24, isRequired: false },
];

@Controller('api/supply/procurement')
@UseGuards(AuthGuard)
export class ProcurementController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(Supplier.name)) private readonly supplierModel: Model<Supplier>,
    @Inject(getModelToken(SupplierCatalogItem.name)) private readonly catalogModel: Model<SupplierCatalogItem>,
    @Inject(getModelToken(PurchaseRequisition.name)) private readonly reqModel: Model<PurchaseRequisition>,
    @Inject(getModelToken(PurchaseOrder.name)) private readonly poModel: Model<PurchaseOrder>,
    @Inject(getModelToken(StockReceipt.name)) private readonly receiptModel: Model<StockReceipt>,
    @Inject(getModelToken(SupplierInvoice.name)) private readonly invoiceModel: Model<SupplierInvoice>,
    @Inject(getModelToken(PurchaseReturn.name)) private readonly returnModel: Model<PurchaseReturn>,
    @Inject(getModelToken(ProcurementSettings.name)) private readonly settingsModel: Model<ProcurementSettings>,
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(InventoryBatch.name)) private readonly batchModel: Model<InventoryBatch>,
    @Inject(getModelToken(InventoryLedgerEntry.name)) private readonly ledgerModel: Model<InventoryLedgerEntry>,
    @Inject(getModelToken(Warehouse.name)) private readonly warehouseModel: Model<Warehouse>,
    @Inject(getModelToken(FinancialAccount.name)) private readonly accountModel: Model<FinancialAccount>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
  ) {}

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown): Record<string, unknown> {
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(queryBranchId, 64);
    return bId && Types.ObjectId.isValid(bId) ? { branchId: new Types.ObjectId(bId) } : {};
  }

  private async getBranchWarehouseIds(
    auth: AuthenticatedContext,
    queryBranchId?: unknown
  ): Promise<Types.ObjectId[] | null> {
    const scope = this.branchScope(auth, queryBranchId);
    if (!scope.branchId) return null;
    const whs = await this.warehouseModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId), ...scope })
      .select('_id')
      .lean()
      .exec();
    return whs.map((w) => w._id as Types.ObjectId);
  }

  private async ensureSettings(tenantId: Types.ObjectId): Promise<ProcurementSettings> {
    let settings = await this.settingsModel.findOne({ tenantId }).exec();
    if (!settings) {
      const defaultWh = await this.warehouseModel.findOne({ tenantId, isDefault: true }).lean().exec();
      settings = await this.settingsModel.create({
        tenantId,
        autoApproveLimit: 1000,
        requireRequisitionApproval: true,
        requireGrnBeforeInvoice: true,
        threeWayMatchTolerancePct: 2.5,
        defaultPaymentTerms: 'Net 15',
        defaultTaxRatePct: 13,
        defaultWarehouseId: defaultWh ? String(defaultWh._id) : '',
        defaultWarehouseName: defaultWh?.name ?? 'Main Walk-In Cooler',
        enableQcInspection: true,
        workflowStages: DEFAULT_WORKFLOW_STAGES,
      });
    } else if (!settings.workflowStages || settings.workflowStages.length === 0) {
      settings.workflowStages = DEFAULT_WORKFLOW_STAGES;
      await settings.save();
    }
    return settings;
  }

  private async appendLedger(params: {
    tenantId: Types.ObjectId;
    warehouseId?: Types.ObjectId;
    warehouseName?: string;
    inventoryItemId: string;
    itemName: string;
    sku: string;
    movementType: 'Receipt' | 'Adjustment';
    referenceNo: string;
    qtyChange: number;
    balanceAfter: number;
    unit: string;
    unitCost: number;
    reason: string;
    performedBy: string;
    session?: ClientSession | null;
  }) {
    await new this.ledgerModel({
      tenantId: params.tenantId,
      warehouseId: params.warehouseId,
      warehouseName: params.warehouseName || 'Main Walk-In Cooler',
      inventoryItemId: params.inventoryItemId,
      itemName: params.itemName,
      sku: params.sku,
      movementType: params.movementType,
      referenceNo: params.referenceNo,
      qtyChange: Number(params.qtyChange.toFixed(2)),
      balanceAfter: Number(params.balanceAfter.toFixed(2)),
      unit: params.unit,
      unitCost: params.unitCost,
      totalValue: Number((Math.abs(params.qtyChange) * params.unitCost).toFixed(2)),
      reason: params.reason,
      performedBy: params.performedBy,
    }).save(sessionOpts(params.session ?? undefined));
  }

  // =========================================================================
  // 1. PROCUREMENT DASHBOARD
  // =========================================================================

  @Get('dashboard')
  @RequirePermissions('procurement:read')
  async getDashboard(@CurrentUser() auth: AuthenticatedContext, @Query('branchId') branchId?: string) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth, branchId);
    const whIds = await this.getBranchWarehouseIds(auth, branchId);
    const whFilter = whIds ? { warehouseId: { $in: whIds } } : {};

    const [suppliers, catalog, reqs, pos, receipts, invoices, returns] = await Promise.all([
      this.supplierModel.find({ tenantId }).lean().exec(),
      this.catalogModel.find({ tenantId }).lean().exec(),
      this.reqModel.find({ tenantId, ...branchMatch }).sort({ createdAt: -1 }).lean().exec(),
      this.poModel.find({ tenantId, ...branchMatch }).sort({ createdAt: -1 }).lean().exec(),
      this.receiptModel.find({ tenantId, ...whFilter }).sort({ createdAt: -1 }).lean().exec(),
      this.invoiceModel.find({ tenantId, ...branchMatch }).sort({ createdAt: -1 }).lean().exec(),
      this.returnModel.find({ tenantId, ...branchMatch }).sort({ createdAt: -1 }).lean().exec(),
    ]);

    const activePos = pos.filter((p) => p.status !== 'Cancelled');
    const openPos = pos.filter((p) => ['Draft', 'Pending Approval', 'Ordered', 'Partially Received'].includes(p.status));
    const totalPoSpend = Number(activePos.reduce((s, p) => s + (p.totalAmount || 0), 0).toFixed(2));
    const openPoValue = Number(openPos.reduce((s, p) => s + (p.totalAmount || 0), 0).toFixed(2));

    const pendingReqs = reqs.filter((r) => r.status === 'Submitted' || r.status === 'Draft');
    const approvedReqs = reqs.filter((r) => r.status === 'Approved');

    const grnTotalValue = Number(receipts.reduce((s, r) => s + (r.totalValue || 0), 0).toFixed(2));
    const qcHoldCount = receipts.filter((r) => r.qcStatus === 'Partial Hold' || r.qcStatus === 'Failed').length;

    const todayStr = new Date().toISOString().slice(0, 10);
    const unpaidInvoices = invoices.filter((i) => i.status !== 'Paid');
    const unpaidApBalance = Number(unpaidInvoices.reduce((s, i) => s + (i.balanceDue ?? Math.max(0, i.totalAmount - (i.paidAmount || 0))), 0).toFixed(2));
    const overdueInvoices = unpaidInvoices.filter((i) => i.status === 'Overdue' || (i.dueDate && i.dueDate < todayStr));
    const overdueBalance = Number(overdueInvoices.reduce((s, i) => s + (i.balanceDue ?? 0), 0).toFixed(2));

    const creditedReturns = returns.filter((r) => r.status === 'Credited');
    const creditedReturnsValue = Number(creditedReturns.reduce((s, r) => s + (r.totalAmount || 0), 0).toFixed(2));

    const supplierCatMap = new Map<string, string>();
    for (const s of suppliers) supplierCatMap.set(s.name, s.category || 'General');

    const categorySpendMap = new Map<string, { category: string; spend: number; orderCount: number }>();
    for (const p of activePos) {
      const cat = supplierCatMap.get(p.supplierName) || 'General Supply';
      const entry = categorySpendMap.get(cat) ?? { category: cat, spend: 0, orderCount: 0 };
      entry.spend = Number((entry.spend + (p.totalAmount || 0)).toFixed(2));
      entry.orderCount += 1;
      categorySpendMap.set(cat, entry);
    }

    const vendorPerfMap = new Map<
      string,
      {
        supplierId: string;
        supplierName: string;
        category: string;
        poCount: number;
        totalSpend: number;
        openBalance: number;
        rating: number;
        onTimeDeliveryRate: number;
      }
    >();

    for (const s of suppliers) {
      vendorPerfMap.set(s.name, {
        supplierId: String(s._id),
        supplierName: s.name,
        category: s.category,
        poCount: 0,
        totalSpend: 0,
        openBalance: 0,
        rating: s.rating ?? 4.7,
        onTimeDeliveryRate: s.onTimeDeliveryRate ?? 96,
      });
    }
    for (const p of activePos) {
      const entry = vendorPerfMap.get(p.supplierName) ?? {
        supplierId: p.supplierId || '',
        supplierName: p.supplierName,
        category: 'General',
        poCount: 0,
        totalSpend: 0,
        openBalance: 0,
        rating: 4.5,
        onTimeDeliveryRate: 94,
      };
      entry.poCount += 1;
      entry.totalSpend = Number((entry.totalSpend + (p.totalAmount || 0)).toFixed(2));
      vendorPerfMap.set(p.supplierName, entry);
    }
    for (const inv of unpaidInvoices) {
      const entry = vendorPerfMap.get(inv.supplierName);
      if (entry) {
        entry.openBalance = Number((entry.openBalance + (inv.balanceDue ?? 0)).toFixed(2));
      }
    }

    const recentActivity = [
      ...reqs.slice(0, 4).map((r) => ({
        id: String(r._id),
        docType: 'Requisition',
        docNumber: r.prNumber,
        party: `${r.departmentName} · ${r.requestedBy}`,
        amount: r.estimatedTotal,
        status: r.status,
        date: r.neededByDate,
        createdAt: (r as unknown as { createdAt?: Date }).createdAt,
      })),
      ...pos.slice(0, 4).map((p) => ({
        id: String(p._id),
        docType: 'Purchase Order',
        docNumber: p.poNumber,
        party: p.supplierName,
        amount: p.totalAmount,
        status: p.status,
        date: p.expectedDate,
        createdAt: (p as unknown as { createdAt?: Date }).createdAt,
      })),
      ...receipts.slice(0, 4).map((g) => ({
        id: String(g._id),
        docType: 'Goods Receipt',
        docNumber: g.receiptNumber,
        party: `${g.supplierName}${g.poNumber ? ` (${g.poNumber})` : ''}`,
        amount: g.totalValue,
        status: g.qcStatus || g.status,
        date: g.receivedDate,
        createdAt: (g as unknown as { createdAt?: Date }).createdAt,
      })),
      ...invoices.slice(0, 4).map((inv) => ({
        id: String(inv._id),
        docType: 'Supplier Invoice',
        docNumber: inv.invoiceNumber,
        party: inv.supplierName,
        amount: inv.totalAmount,
        status: inv.status,
        date: inv.dueDate,
        createdAt: (inv as unknown as { createdAt?: Date }).createdAt,
      })),
      ...returns.slice(0, 3).map((ret) => ({
        id: String(ret._id),
        docType: 'Purchase Return',
        docNumber: ret.returnNumber,
        party: ret.supplierName,
        amount: ret.totalAmount,
        status: ret.status,
        date: ret.returnDate,
        createdAt: (ret as unknown as { createdAt?: Date }).createdAt,
      })),
    ]
      .sort((a, b) => new Date(String(b.createdAt ?? 0)).getTime() - new Date(String(a.createdAt ?? 0)).getTime())
      .slice(0, 12);

    const attentionItems = [
      ...overdueInvoices.map((inv) => ({
        kind: 'overdue_invoice',
        title: `${inv.invoiceNumber} — ${inv.supplierName}`,
        detail: `Due ${inv.dueDate} · Balance ${inv.balanceDue}`,
        severity: 'critical',
        tab: 'invoices',
      })),
      ...pendingReqs.map((r) => ({
        kind: 'pending_pr',
        title: `${r.prNumber} — ${r.departmentName}`,
        detail: `${r.priority} priority · Needed ${r.neededByDate}`,
        severity: r.priority === 'Urgent' ? 'critical' : 'warning',
        tab: 'requisitions',
      })),
      ...pos
        .filter((p) => p.status === 'Pending Approval' || p.status === 'Partially Received')
        .map((p) => ({
          kind: p.status === 'Pending Approval' ? 'po_approval' : 'partial_grn',
          title: `${p.poNumber} — ${p.supplierName}`,
          detail: `${p.status} · Expected ${p.expectedDate}`,
          severity: 'warning',
          tab: 'pos',
        })),
    ].slice(0, 8);

    return {
      summary: {
        totalPoSpend,
        openPoCount: openPos.length,
        openPoValue,
        pendingPrCount: pendingReqs.length,
        approvedPrCount: approvedReqs.length,
        grnCount: receipts.length,
        grnTotalValue,
        qcHoldCount,
        invoiceCount: invoices.length,
        unpaidApBalance,
        overdueInvoicesCount: overdueInvoices.length,
        overdueBalance,
        returnsCount: returns.length,
        creditedReturnsValue,
        activeSuppliersCount: suppliers.filter((s) => s.status === 'Active').length,
        totalSuppliersCount: suppliers.length,
        catalogSkusCount: catalog.filter((c) => c.isActive).length,
      },
      spendByCategory: Array.from(categorySpendMap.values()).sort((a, b) => b.spend - a.spend),
      topVendors: Array.from(vendorPerfMap.values()).sort((a, b) => b.totalSpend - a.totalSpend).slice(0, 8),
      recentActivity,
      attentionItems,
    };
  }

  // =========================================================================
  // 2. PROCUREMENT WORKFLOW & POLICY
  // =========================================================================

  @Get('workflow')
  @RequirePermissions('procurement:read')
  async getWorkflow(@CurrentUser() auth: AuthenticatedContext) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const [settings, reqs, pos, receipts, invoices, returns] = await Promise.all([
      this.ensureSettings(tenantId),
      this.reqModel.find({ tenantId }).sort({ createdAt: -1 }).lean().exec(),
      this.poModel.find({ tenantId }).sort({ createdAt: -1 }).lean().exec(),
      this.receiptModel.find({ tenantId }).sort({ createdAt: -1 }).lean().exec(),
      this.invoiceModel.find({ tenantId }).sort({ createdAt: -1 }).lean().exec(),
      this.returnModel.find({ tenantId }).sort({ createdAt: -1 }).lean().exec(),
    ]);

    const stages = [
      {
        stageKey: 'requisition',
        title: '1. Purchase Requisitions',
        tab: 'requisitions',
        openCount: reqs.filter((r) => r.status === 'Draft' || r.status === 'Submitted').length,
        readyCount: reqs.filter((r) => r.status === 'Approved').length,
        totalCount: reqs.length,
        value: Number(reqs.filter((r) => r.status !== 'Rejected').reduce((s, r) => s + (r.estimatedTotal || 0), 0).toFixed(2)),
      },
      {
        stageKey: 'approval',
        title: '2. PO Approvals',
        tab: 'pos',
        openCount: pos.filter((p) => p.status === 'Draft' || p.status === 'Pending Approval').length,
        readyCount: pos.filter((p) => p.status === 'Ordered').length,
        totalCount: pos.length,
        value: Number(pos.filter((p) => p.status === 'Pending Approval' || p.status === 'Draft').reduce((s, p) => s + (p.totalAmount || 0), 0).toFixed(2)),
      },
      {
        stageKey: 'po',
        title: '3. Active Purchase Orders',
        tab: 'pos',
        openCount: pos.filter((p) => p.status === 'Ordered' || p.status === 'Partially Received').length,
        readyCount: pos.filter((p) => p.status === 'Received').length,
        totalCount: pos.length,
        value: Number(pos.filter((p) => p.status === 'Ordered' || p.status === 'Partially Received').reduce((s, p) => s + (p.totalAmount || 0), 0).toFixed(2)),
      },
      {
        stageKey: 'grn',
        title: '4. Goods Receipts (GRN)',
        tab: 'receipts',
        openCount: receipts.filter((r) => r.qcStatus === 'Partial Hold' || r.qcStatus === 'Failed').length,
        readyCount: receipts.filter((r) => r.qcStatus === 'Passed').length,
        totalCount: receipts.length,
        value: Number(receipts.reduce((s, r) => s + (r.totalValue || 0), 0).toFixed(2)),
      },
      {
        stageKey: 'invoice',
        title: '5. Supplier Invoices & AP',
        tab: 'invoices',
        openCount: invoices.filter((i) => i.status !== 'Paid').length,
        readyCount: invoices.filter((i) => i.matchStatus === 'Matched').length,
        totalCount: invoices.length,
        value: Number(invoices.filter((i) => i.status !== 'Paid').reduce((s, i) => s + (i.balanceDue || 0), 0).toFixed(2)),
      },
      {
        stageKey: 'return',
        title: '6. Purchase Returns (RTV)',
        tab: 'returns',
        openCount: returns.filter((r) => ['Draft', 'Issued', 'Shipped'].includes(r.status)).length,
        readyCount: returns.filter((r) => r.status === 'Credited').length,
        totalCount: returns.length,
        value: Number(returns.reduce((s, r) => s + (r.totalAmount || 0), 0).toFixed(2)),
      },
    ];

    return {
      settings,
      stages,
      queue: {
        submittedRequisitions: reqs.filter((r) => r.status === 'Submitted').slice(0, 6),
        approvedRequisitions: reqs.filter((r) => r.status === 'Approved').slice(0, 6),
        pendingApprovalPos: pos.filter((p) => p.status === 'Pending Approval' || p.status === 'Draft').slice(0, 6),
        awaitingDeliveryPos: pos.filter((p) => p.status === 'Ordered' || p.status === 'Partially Received').slice(0, 6),
        pendingInvoices: invoices.filter((i) => i.status !== 'Paid').slice(0, 6),
      },
    };
  }

  @Patch('workflow')
  @RequirePermissions('procurement:write')
  async updateWorkflow(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const settings = await this.ensureSettings(tenantId);

    if (body.autoApproveLimit !== undefined) settings.autoApproveLimit = asPositiveNumber(body.autoApproveLimit, 1000);
    if (typeof body.requireRequisitionApproval === 'boolean') settings.requireRequisitionApproval = body.requireRequisitionApproval;
    if (typeof body.requireGrnBeforeInvoice === 'boolean') settings.requireGrnBeforeInvoice = body.requireGrnBeforeInvoice;
    if (body.threeWayMatchTolerancePct !== undefined) {
      settings.threeWayMatchTolerancePct = Math.min(25, asPositiveNumber(body.threeWayMatchTolerancePct, 2.5));
    }
    if (body.defaultPaymentTerms !== undefined) settings.defaultPaymentTerms = asCleanString(body.defaultPaymentTerms, 40) || 'Net 15';
    if (body.defaultTaxRatePct !== undefined) settings.defaultTaxRatePct = Math.min(35, asPositiveNumber(body.defaultTaxRatePct, 13));
    if (typeof body.enableQcInspection === 'boolean') settings.enableQcInspection = body.enableQcInspection;

    if (body.defaultWarehouseId && Types.ObjectId.isValid(String(body.defaultWarehouseId))) {
      const wh = await this.warehouseModel.findOne({ _id: new Types.ObjectId(String(body.defaultWarehouseId)), tenantId }).lean().exec();
      if (wh) {
        settings.defaultWarehouseId = String(wh._id);
        settings.defaultWarehouseName = wh.name;
      }
    }

    if (Array.isArray(body.workflowStages)) {
      settings.workflowStages = body.workflowStages.map((s) => {
        const st = s as Record<string, unknown>;
        return {
          stageKey: asCleanString(st.stageKey, 40),
          stageName: asCleanString(st.stageName, 80),
          ownerRole: asCleanString(st.ownerRole, 80),
          slaHours: Math.max(1, asPositiveNumber(st.slaHours, 24)),
          isRequired: Boolean(st.isRequired),
        };
      });
    }

    await settings.save();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'ProcurementSettings',
      resourceId: String(settings._id),
      summary: `Updated procurement workflow rules (auto-approve up to ${settings.autoApproveLimit})`,
    });
    return settings;
  }

  // =========================================================================
  // 3. PURCHASE REQUISITIONS
  // =========================================================================

  @Get('requisitions')
  @RequirePermissions('procurement:read')
  async listRequisitions(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'prNumber', 'departmentName', 'requestedBy', 'neededByDate', 'priority', 'estimatedTotal', 'status'],
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ prNumber: rx }, { departmentName: rx }, { requestedBy: rx }, { purpose: rx }];
    }
    const [items, total] = await Promise.all([
      this.reqModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.reqModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('requisitions')
  @RequirePermissions('procurement:write')
  async createRequisition(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    if (rawLines.length === 0) throw new BadRequestException('Add at least one requisition line item.');

    const lines: PurchaseRequisition['lines'] = [];
    for (const raw of rawLines) {
      const r = raw as Record<string, unknown>;
      const invId = asCleanString(r.inventoryItemId, 64);
      const inv = Types.ObjectId.isValid(invId)
        ? await this.invModel.findOne({ _id: new Types.ObjectId(invId), tenantId }).lean().exec()
        : null;
      const qty = Math.max(0.1, asPositiveNumber(r.qty, 1));
      const estimatedUnitCost = r.estimatedUnitCost !== undefined ? asPositiveNumber(r.estimatedUnitCost, inv?.unitCost ?? 10) : (inv?.unitCost ?? 10);
      lines.push({
        inventoryItemId: inv ? String(inv._id) : invId,
        itemName: inv ? inv.name : asCleanString(r.itemName, 120) || 'Supply Item',
        sku: inv ? inv.sku : asCleanString(r.sku, 40),
        unit: inv ? inv.unit : asCleanString(r.unit, 20) || 'kg',
        qty,
        estimatedUnitCost,
      });
    }

    const estimatedTotal = Number(lines.reduce((s, l) => s + l.qty * l.estimatedUnitCost, 0).toFixed(2));
    const priority = (['Low', 'Normal', 'High', 'Urgent'].includes(String(body?.priority))
      ? body.priority
      : 'Normal') as 'Low' | 'Normal' | 'High' | 'Urgent';
    const initialStatus = body?.status === 'Submitted' ? 'Submitted' : 'Draft';

    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body.branchId, 64);
    const doc = await this.reqModel.create({
      tenantId,
      branchId:
        effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
          ? new Types.ObjectId(effectiveBranchId)
          : undefined,
      prNumber: `PR-2026-${Math.floor(100 + Math.random() * 899)}`,
      departmentName: asCleanString(body?.departmentName, 80) || 'Culinary & Hot Line',
      requestedBy: asCleanString(body?.requestedBy, 80) || auth.name,
      neededByDate: asCleanString(body?.neededByDate, 20) || new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
      priority,
      purpose: asCleanString(body?.purpose, 240),
      lines,
      estimatedTotal,
      status: initialStatus,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'PurchaseRequisition',
      resourceId: doc.prNumber,
      summary: `Created requisition ${doc.prNumber} for ${doc.departmentName} (${doc.lines.length} items)`,
    });
    return doc;
  }

  @Patch('requisitions/:id')
  @RequirePermissions('procurement:write')
  async updateRequisition(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid requisition id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const doc = await this.reqModel
      .findOne({ _id: new Types.ObjectId(id), tenantId, ...this.branchScope(auth) })
      .exec();
    if (!doc) throw new NotFoundException('Purchase requisition not found');
    if (doc.status === 'Converted') throw new BadRequestException('Converted requisition cannot be modified.');

    const nextStatus = asCleanString(body?.status, 30);
    if (nextStatus && ['Draft', 'Submitted', 'Approved', 'Rejected'].includes(nextStatus)) {
      doc.status = nextStatus as PurchaseRequisition['status'];
      if (nextStatus === 'Approved' || nextStatus === 'Rejected') {
        doc.reviewedBy = auth.name;
        doc.reviewedAt = new Date();
      }
    }
    if (body.reviewNote !== undefined) doc.reviewNote = asCleanString(body.reviewNote, 240);
    if (body.priority && ['Low', 'Normal', 'High', 'Urgent'].includes(String(body.priority))) {
      doc.priority = body.priority as PurchaseRequisition['priority'];
    }
    if (body.neededByDate) doc.neededByDate = asCleanString(body.neededByDate, 20);
    await doc.save();

    if (nextStatus) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: nextStatus.toUpperCase(),
        resource: 'PurchaseRequisition',
        resourceId: doc.prNumber,
        summary: `Updated requisition ${doc.prNumber} status to ${doc.status}`,
      });
    }
    return doc;
  }

  @Post('requisitions/:id/convert')
  @RequirePermissions('procurement:write')
  async convertRequisitionToPo(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid requisition id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const settings = await this.ensureSettings(tenantId);
    const supplierId = asCleanString(body?.supplierId, 64);

    const { requisition: reqDoc, purchaseOrder: po } = await runInTransaction(
      this.mongoConnection,
      async (session) => {
        const sOpts = sessionOpts(session);
        const reqDoc = await this.reqModel
          .findOne({ _id: new Types.ObjectId(id), tenantId, ...this.branchScope(auth) }, null, sOpts)
          .exec();
        if (!reqDoc) throw new NotFoundException('Purchase requisition not found');
        if (reqDoc.status === 'Converted') throw new BadRequestException('Requisition already converted to a Purchase Order.');
        if (reqDoc.status === 'Rejected') throw new BadRequestException('Rejected requisition cannot be converted.');

        const supplier =
          supplierId && Types.ObjectId.isValid(supplierId)
            ? await this.supplierModel.findOne({ _id: new Types.ObjectId(supplierId), tenantId }, null, sOpts).exec()
            : null;
        const supplierName = supplier?.name || asCleanString(body?.supplierName, 100);
        if (!supplierName) throw new BadRequestException('Select a vendor to issue the Purchase Order.');

        const lines = reqDoc.lines.map((l) => ({
          inventoryItemId: l.inventoryItemId,
          itemName: l.itemName,
          sku: l.sku || '',
          unit: l.unit || 'kg',
          qty: l.qty,
          receivedQty: 0,
          unitCost: l.estimatedUnitCost,
        }));

        const subtotal = Number(lines.reduce((s, l) => s + l.qty * l.unitCost, 0).toFixed(2));
        const taxRate = body?.taxRatePct !== undefined ? asPositiveNumber(body.taxRatePct, settings.defaultTaxRatePct) : settings.defaultTaxRatePct;
        const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
        const totalAmount = Number((subtotal + taxAmount).toFixed(2));
        const poNumber = `PO-2026-${Math.floor(100 + Math.random() * 899)}`;

        const po = await new this.poModel({
          tenantId,
          branchId: reqDoc.branchId,
          poNumber,
          supplierId: supplier ? String(supplier._id) : '',
          supplierName,
          requisitionId: String(reqDoc._id),
          requisitionNumber: reqDoc.prNumber,
          warehouseName: settings.defaultWarehouseName || 'Main Walk-In Cooler',
          paymentTerms: supplier?.paymentTerms || settings.defaultPaymentTerms || 'Net 15',
          lines,
          subtotal,
          taxAmount,
          shippingFee: 0,
          totalAmount,
          expectedDate: asCleanString(body?.expectedDate, 20) || reqDoc.neededByDate,
          notes: `Converted from requisition ${reqDoc.prNumber}${reqDoc.purpose ? ` — ${reqDoc.purpose}` : ''}`,
          approvedBy: auth.name,
          approvedAt: new Date(),
          status: 'Ordered',
        }).save(sOpts);

        reqDoc.status = 'Converted';
        reqDoc.convertedPoId = String(po._id);
        reqDoc.convertedPoNumber = po.poNumber;
        if (!reqDoc.reviewedBy) {
          reqDoc.reviewedBy = auth.name;
          reqDoc.reviewedAt = new Date();
        }
        await reqDoc.save(sOpts);

        await this.accountModel.findOneAndUpdate({ tenantId, code: '2010' }, { $inc: { balance: totalAmount } }, sOpts).exec();
        return { requisition: reqDoc.toObject(), purchaseOrder: po.toObject() };
      }
    );

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CONVERT',
      resource: 'PurchaseRequisition',
      resourceId: reqDoc.prNumber,
      summary: `Converted ${reqDoc.prNumber} into ${po.poNumber} for ${po.supplierName}`,
    });

    return { requisition: reqDoc, purchaseOrder: po };
  }

  @Delete('requisitions/:id')
  @RequirePermissions('procurement:write')
  async deleteRequisition(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid requisition id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const doc = await this.reqModel
      .findOne({ _id: new Types.ObjectId(id), tenantId, ...this.branchScope(auth) })
      .exec();
    if (!doc) throw new NotFoundException('Requisition not found');
    if (doc.status === 'Converted') throw new BadRequestException('Converted requisition cannot be deleted.');
    await doc.deleteOne();
    return { ok: true };
  }

  // =========================================================================
  // 4. PURCHASE ORDERS (RICH MULTI-LINE LIFECYCLE)
  // =========================================================================

  @Get('purchase-orders')
  @RequirePermissions('procurement:read')
  async listPurchaseOrders(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'poNumber', 'supplierName', 'expectedDate', 'totalAmount', 'status', 'warehouseName'],
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const supplierId = asCleanString(query.supplierId, 64);
    if (supplierId) filter.supplierId = supplierId;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ poNumber: rx }, { supplierName: rx }, { requisitionNumber: rx }, { warehouseName: rx }];
    }
    const [items, total] = await Promise.all([
      this.poModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.poModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('purchase-orders')
  @RequirePermissions('procurement:write')
  async createPurchaseOrder(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const settings = await this.ensureSettings(tenantId);

    let supplier: Supplier | null = null;
    const supplierId = asCleanString(body?.supplierId, 64);
    if (supplierId && Types.ObjectId.isValid(supplierId)) {
      supplier = await this.supplierModel.findOne({ _id: new Types.ObjectId(supplierId), tenantId }).exec();
    }
    const supplierName = supplier?.name || asCleanString(body?.supplierName, 100);
    if (!supplierName) throw new BadRequestException('Supplier is required.');

    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    if (rawLines.length === 0) throw new BadRequestException('Add at least one line item.');

    const lines: PurchaseOrder['lines'] = [];
    for (const raw of rawLines) {
      const l = raw as Record<string, unknown>;
      const invId = asCleanString(l.inventoryItemId, 64);
      const inv = Types.ObjectId.isValid(invId)
        ? await this.invModel.findOne({ _id: new Types.ObjectId(invId), tenantId }).lean().exec()
        : null;
      const qty = Math.max(0.1, asPositiveNumber(l.qty, 1));
      const unitCost = l.unitCost !== undefined ? asPositiveNumber(l.unitCost, inv?.unitCost ?? 10) : (inv?.unitCost ?? 10);
      lines.push({
        inventoryItemId: inv ? String(inv._id) : invId,
        itemName: inv ? inv.name : asCleanString(l.itemName, 120) || 'Supply Item',
        sku: inv ? inv.sku : asCleanString(l.sku, 40),
        unit: inv ? inv.unit : asCleanString(l.unit, 20) || 'kg',
        qty,
        receivedQty: 0,
        unitCost,
      });
    }

    let warehouseId: Types.ObjectId | undefined;
    let warehouseName = asCleanString(body?.warehouseName, 80) || settings.defaultWarehouseName || 'Main Walk-In Cooler';
    if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
      const wh = await this.warehouseModel.findOne({ _id: new Types.ObjectId(String(body.warehouseId)), tenantId }).lean().exec();
      if (wh) {
        warehouseId = wh._id as Types.ObjectId;
        warehouseName = wh.name;
      }
    }

    const subtotal = Number(lines.reduce((acc, l) => acc + l.qty * l.unitCost, 0).toFixed(2));
    const taxAmount = body.taxAmount !== undefined ? asPositiveNumber(body.taxAmount, 0) : 0;
    const shippingFee = body.shippingFee !== undefined ? asPositiveNumber(body.shippingFee, 0) : 0;
    const totalAmount = Number((subtotal + taxAmount + shippingFee).toFixed(2));

    let status: PurchaseOrder['status'] = 'Ordered';
    if (body.status === 'Draft') status = 'Draft';
    else if (body.status === 'Pending Approval') status = 'Pending Approval';
    else if (body.status === 'Ordered') {
      status = totalAmount > settings.autoApproveLimit && body.bypassApproval !== true ? 'Pending Approval' : 'Ordered';
    }

    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body.branchId, 64);

    const po = await runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const created = await new this.poModel({
        tenantId,
        branchId:
          effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
            ? new Types.ObjectId(effectiveBranchId)
            : undefined,
        poNumber: `PO-2026-${Math.floor(100 + Math.random() * 899)}`,
        supplierId: supplier ? String(supplier._id) : supplierId,
        supplierName,
        warehouseId,
        warehouseName,
        paymentTerms: asCleanString(body?.paymentTerms, 40) || supplier?.paymentTerms || settings.defaultPaymentTerms,
        lines,
        subtotal,
        taxAmount,
        shippingFee,
        totalAmount,
        expectedDate: asCleanString(body?.expectedDate, 30) || new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10),
        notes: asCleanString(body?.notes, 240),
        approvedBy: status === 'Ordered' ? auth.name : '',
        approvedAt: status === 'Ordered' ? new Date() : undefined,
        status,
      }).save(sOpts);

      if (status === 'Ordered') {
        await this.accountModel.findOneAndUpdate({ tenantId, code: '2010' }, { $inc: { balance: totalAmount } }, sOpts).exec();
      }
      return created.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'PurchaseOrder',
      resourceId: po.poNumber,
      summary: `Created ${po.poNumber} for ${supplierName} (${po.status})`,
    });

    return po;
  }

  @Patch('purchase-orders/:id')
  @RequirePermissions('procurement:write')
  async updatePurchaseOrder(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid PO id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const nextStatus = asCleanString(body?.status, 30) as PurchaseOrder['status'];

    const { po, prevStatus } = await runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const doc = await this.poModel
        .findOne({ _id: new Types.ObjectId(id), tenantId, ...this.branchScope(auth) }, null, sOpts)
        .exec();
      if (!doc) throw new NotFoundException('Purchase order not found');

      const previousStatus = doc.status;
      if (nextStatus && ['Draft', 'Pending Approval', 'Ordered', 'Cancelled'].includes(nextStatus)) {
        if (doc.status === 'Received') throw new BadRequestException('Fully received PO cannot change lifecycle status.');
        doc.status = nextStatus;
        if (nextStatus === 'Ordered' && previousStatus !== 'Ordered') {
          doc.approvedBy = auth.name;
          doc.approvedAt = new Date();
          await this.accountModel.findOneAndUpdate({ tenantId, code: '2010' }, { $inc: { balance: doc.totalAmount } }, sOpts).exec();
        }
      }
      if (body.expectedDate !== undefined) doc.expectedDate = asCleanString(body.expectedDate, 30);
      if (body.notes !== undefined) doc.notes = asCleanString(body.notes, 240);

      await doc.save(sOpts);
      return { po: doc.toObject(), prevStatus: previousStatus };
    });

    if (nextStatus && nextStatus !== prevStatus) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: nextStatus.toUpperCase(),
        resource: 'PurchaseOrder',
        resourceId: po.poNumber,
        summary: `Moved ${po.poNumber} from ${prevStatus} to ${nextStatus}`,
      });
    }
    return po;
  }

  @Delete('purchase-orders/:id')
  @RequirePermissions('procurement:write')
  async deletePurchaseOrder(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid PO id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const po = await this.poModel
      .findOne({ _id: new Types.ObjectId(id), tenantId, ...this.branchScope(auth) })
      .exec();
    if (!po) throw new NotFoundException('Purchase order not found');
    if (!['Draft', 'Cancelled'].includes(po.status)) {
      throw new BadRequestException('Only Draft or Cancelled purchase orders can be deleted.');
    }
    await po.deleteOne();
    return { ok: true };
  }

  // =========================================================================
  // 5. GOODS RECEIPT NOTES (GRN) WITH PO LINKING & QC INSPECTION
  // =========================================================================

  @Get('receipts')
  @RequirePermissions('procurement:read')
  async listReceipts(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'receiptNumber', 'poNumber', 'supplierName', 'warehouseName', 'receivedDate', 'totalValue', 'qcStatus', 'status'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) filter.warehouseId = { $in: whIds };
    const qcStatus = asCleanString(query.qcStatus, 30);
    if (qcStatus && qcStatus !== 'All') filter.qcStatus = qcStatus;
    const supplierId = asCleanString(query.supplierId, 64);
    if (supplierId) filter.supplierId = supplierId;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ receiptNumber: rx }, { poNumber: rx }, { supplierName: rx }, { warehouseName: rx }];
    }
    const [items, total] = await Promise.all([
      this.receiptModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.receiptModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('receipts')
  @RequirePermissions('procurement:write')
  async createGoodsReceipt(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const poId = asCleanString(body?.poId, 64);
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) throw new BadRequestException('Add at least one received line item.');

    const receipt = await runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const po = poId && Types.ObjectId.isValid(poId)
        ? await this.poModel.findOne({ _id: new Types.ObjectId(poId), tenantId, ...this.branchScope(auth) }, null, sOpts).exec()
        : null;
      if (poId && Types.ObjectId.isValid(poId) && !po && !auth.hasAllBranchAccess) {
        throw new ForbiddenException('Purchase order belongs to another branch.');
      }

      let supplierId = asCleanString(body?.supplierId, 64) || po?.supplierId || '';
      const supplierName = asCleanString(body?.supplierName, 100) || po?.supplierName || '';
      if (!supplierName) throw new BadRequestException('Supplier or Purchase Order is required.');

      if (!supplierId) {
        const matchedSup = await this.supplierModel.findOne({ tenantId, name: supplierName }, null, sOpts).lean().exec();
        if (matchedSup) supplierId = String(matchedSup._id);
      }

      const receiptNumber = `GRN-2026-${Math.floor(100 + Math.random() * 899)}`;
      const receivedDate = asCleanString(body?.receivedDate, 20) || new Date().toISOString().slice(0, 10);

      let warehouseId: Types.ObjectId | undefined = po?.warehouseId;
      let warehouseName = asCleanString(body?.warehouseName, 80) || po?.warehouseName || 'Main Walk-In Cooler';
      if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
        const wh = await this.warehouseModel.findOne({ _id: new Types.ObjectId(String(body.warehouseId)), tenantId }, null, sOpts).lean().exec();
        if (wh) {
          warehouseId = wh._id as Types.ObjectId;
          warehouseName = wh.name;
        }
      }

      const lines = [];
      let totalValue = 0;
      let totalRejected = 0;

      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const invId = asCleanString(r.inventoryItemId, 64);
        const qty = Math.max(0, asPositiveNumber(r.qty, 0));
        const rejectedQty = Math.max(0, asPositiveNumber(r.rejectedQty, 0));
        if (qty === 0 && rejectedQty === 0) continue;
        totalRejected += rejectedQty;

        const inv = Types.ObjectId.isValid(invId)
          ? await this.invModel.findOne({ _id: new Types.ObjectId(invId), tenantId }, null, sOpts).exec()
          : null;

        const itemName = inv ? inv.name : asCleanString(r.itemName, 120) || 'Supply Goods';
        const sku = inv ? inv.sku : asCleanString(r.sku, 40);
        const unit = inv ? inv.unit : asCleanString(r.unit, 20) || 'kg';
        const unitCost = r.unitCost !== undefined ? asPositiveNumber(r.unitCost, inv?.unitCost ?? 10) : (inv?.unitCost ?? 10);

        if (inv && qty > 0) {
          inv.currentStock = Number((inv.currentStock + qty).toFixed(2));
          inv.unitCost = unitCost;
          inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
          await inv.save(sOpts);

          const batchNumber = asCleanString(r.batchNumber, 40) || `LOT-${receiptNumber.slice(-3)}-${sku || 'ITM'}`;
          const expiryDate = asCleanString(r.expiryDate, 20);
          if (expiryDate) {
            await new this.batchModel({
              tenantId,
              warehouseId: warehouseId ?? inv.warehouseId,
              warehouseName: warehouseName || inv.warehouseName,
              inventoryItemId: String(inv._id),
              itemName: inv.name,
              sku: inv.sku,
              batchNumber,
              quantity: qty,
              remainingQty: qty,
              unit: inv.unit,
              unitCost,
              manufacturedDate: receivedDate,
              expiryDate,
              supplierName,
              status: computeBatchStatus(expiryDate, qty),
            }).save(sOpts);
          }

          await this.appendLedger({
            tenantId,
            warehouseId: warehouseId ?? inv.warehouseId,
            warehouseName: warehouseName || inv.warehouseName,
            inventoryItemId: String(inv._id),
            itemName: inv.name,
            sku: inv.sku,
            movementType: 'Receipt',
            referenceNo: receiptNumber,
            qtyChange: qty,
            balanceAfter: inv.currentStock,
            unit: inv.unit,
            unitCost,
            reason: `GRN ${receiptNumber}${po ? ` against ${po.poNumber}` : ''} from ${supplierName}`,
            performedBy: auth.name,
            session,
          });
        }

        if (po) {
          const poLine = po.lines.find(
            (pl) => (invId && pl.inventoryItemId === invId) || pl.itemName.toLowerCase() === itemName.toLowerCase(),
          );
          if (poLine) {
            poLine.receivedQty = Number(((poLine.receivedQty ?? 0) + qty).toFixed(2));
          }
        }

        totalValue += qty * unitCost;
        lines.push({
          inventoryItemId: inv ? String(inv._id) : invId,
          itemName,
          sku,
          qty,
          rejectedQty,
          unit,
          unitCost,
          batchNumber: asCleanString(r.batchNumber, 40),
          expiryDate: asCleanString(r.expiryDate, 20),
          qcNote: asCleanString(r.qcNote, 120),
        });
      }

      if (lines.length === 0) throw new BadRequestException('Enter a positive accepted or rejected quantity.');

      const qcStatusRaw = asCleanString(body?.qcStatus, 30);
      const qcStatus: StockReceipt['qcStatus'] =
        qcStatusRaw === 'Failed' || qcStatusRaw === 'Partial Hold' || qcStatusRaw === 'Passed'
          ? qcStatusRaw
          : totalRejected > 0
            ? 'Partial Hold'
            : 'Passed';

      const roundedTotal = Number(totalValue.toFixed(2));
      const createdReceipt = await new this.receiptModel({
        tenantId,
        warehouseId,
        warehouseName,
        receiptNumber,
        poId: po ? String(po._id) : '',
        poNumber: po?.poNumber || asCleanString(body?.poNumber, 40),
        supplierId,
        supplierName,
        receivedDate,
        items: lines,
        totalValue: roundedTotal,
        receivedBy: auth.name,
        qcStatus,
        notes: asCleanString(body?.notes, 240),
        status: 'Received',
      }).save(sOpts);

      if (po) {
        const allReceived = po.lines.every((l) => (l.receivedQty ?? 0) >= l.qty);
        const anyReceived = po.lines.some((l) => (l.receivedQty ?? 0) > 0);
        if (allReceived) po.status = 'Received';
        else if (anyReceived) po.status = 'Partially Received';
        await po.save(sOpts);
      }

      if (roundedTotal > 0) {
        await this.accountModel.findOneAndUpdate({ tenantId, code: '5000' }, { $inc: { balance: roundedTotal } }, sOpts).exec();
      }

      return createdReceipt.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'RECEIVE',
      resource: 'StockReceipt',
      resourceId: receipt.receiptNumber,
      summary: `Logged ${receipt.receiptNumber} (${receipt.qcStatus}) from ${receipt.supplierName}${receipt.poNumber ? ` for ${receipt.poNumber}` : ''}`,
    });

    return receipt;
  }

  // =========================================================================
  // 6. PURCHASE RETURNS (RTV / DEBIT NOTES)
  // =========================================================================

  @Get('returns')
  @RequirePermissions('procurement:read')
  async listReturns(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'returnNumber', 'supplierName', 'poNumber', 'returnDate', 'totalAmount', 'status'],
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const supplierId = asCleanString(query.supplierId, 64);
    if (supplierId) filter.supplierId = supplierId;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ returnNumber: rx }, { supplierName: rx }, { poNumber: rx }, { reason: rx }, { creditNoteRef: rx }];
    }
    const [items, total] = await Promise.all([
      this.returnModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.returnModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('returns')
  @RequirePermissions('procurement:write')
  async createReturn(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const supplierId = asCleanString(body?.supplierId, 64);
    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    if (rawLines.length === 0) throw new BadRequestException('Add at least one item to return.');

    const returnNumber = `RTV-2026-${Math.floor(100 + Math.random() * 899)}`;
    const deductFromStock = body?.deductedFromStock !== false;
    const status = (['Draft', 'Issued', 'Shipped', 'Credited'].includes(String(body?.status))
      ? body.status
      : 'Issued') as PurchaseReturn['status'];
    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body.branchId, 64);

    const doc = await runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const supplier =
        supplierId && Types.ObjectId.isValid(supplierId)
          ? await this.supplierModel.findOne({ _id: new Types.ObjectId(supplierId), tenantId }, null, sOpts).exec()
          : null;
      const supplierName = supplier?.name || asCleanString(body?.supplierName, 100);
      if (!supplierName) throw new BadRequestException('Supplier is required.');

      const lines = [];
      let totalAmount = 0;

      let warehouseId: Types.ObjectId | undefined;
      let warehouseName = asCleanString(body?.warehouseName, 80) || 'Main Walk-In Cooler';
      if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
        const wh = await this.warehouseModel.findOne({ _id: new Types.ObjectId(String(body.warehouseId)), tenantId }, null, sOpts).lean().exec();
        if (wh) {
          warehouseId = wh._id as Types.ObjectId;
          warehouseName = wh.name;
        }
      }

      for (const raw of rawLines) {
        const r = raw as Record<string, unknown>;
        const invId = asCleanString(r.inventoryItemId, 64);
        const qty = Math.max(0.1, asPositiveNumber(r.qty, 1));
        const inv = Types.ObjectId.isValid(invId)
          ? await this.invModel.findOne({ _id: new Types.ObjectId(invId), tenantId }, null, sOpts).exec()
          : null;
        const unitCost = r.unitCost !== undefined ? asPositiveNumber(r.unitCost, inv?.unitCost ?? 10) : (inv?.unitCost ?? 10);

        if (inv && deductFromStock) {
          inv.currentStock = Math.max(0, Number((inv.currentStock - qty).toFixed(2)));
          inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
          await inv.save(sOpts);

          await this.appendLedger({
            tenantId,
            warehouseId: warehouseId ?? inv.warehouseId,
            warehouseName: warehouseName || inv.warehouseName,
            inventoryItemId: String(inv._id),
            itemName: inv.name,
            sku: inv.sku,
            movementType: 'Adjustment',
            referenceNo: returnNumber,
            qtyChange: -qty,
            balanceAfter: inv.currentStock,
            unit: inv.unit,
            unitCost,
            reason: `Return to vendor (${supplierName}): ${asCleanString(body?.reason, 80) || 'Damaged / Defective'}`,
            performedBy: auth.name,
            session,
          });
        }

        totalAmount += qty * unitCost;
        lines.push({
          inventoryItemId: inv ? String(inv._id) : invId,
          itemName: inv ? inv.name : asCleanString(r.itemName, 120) || 'Returned Item',
          sku: inv ? inv.sku : asCleanString(r.sku, 40),
          unit: inv ? inv.unit : asCleanString(r.unit, 20) || 'kg',
          qty,
          unitCost,
        });
      }

      const roundedTotal = Number(totalAmount.toFixed(2));
      const createdDoc = await new this.returnModel({
        tenantId,
        branchId:
          effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
            ? new Types.ObjectId(effectiveBranchId)
            : undefined,
        returnNumber,
        supplierId: supplier ? String(supplier._id) : supplierId,
        supplierName,
        poNumber: asCleanString(body?.poNumber, 40),
        grnNumber: asCleanString(body?.grnNumber, 40),
        warehouseId,
        warehouseName,
        returnDate: asCleanString(body?.returnDate, 20) || new Date().toISOString().slice(0, 10),
        reason: asCleanString(body?.reason, 120) || 'Damaged / Defective',
        lines,
        totalAmount: roundedTotal,
        creditNoteRef: asCleanString(body?.creditNoteRef, 60),
        deductedFromStock: deductFromStock,
        status,
        notes: asCleanString(body?.notes, 240),
      }).save(sOpts);

      if (status === 'Credited') {
        await this.accountModel.findOneAndUpdate({ tenantId, code: '2010' }, { $inc: { balance: -roundedTotal } }, sOpts).exec();
      }
      return createdDoc.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'PurchaseReturn',
      resourceId: doc.returnNumber,
      summary: `Issued purchase return ${doc.returnNumber} to ${doc.supplierName} (${doc.totalAmount})`,
    });

    return doc;
  }

  @Patch('returns/:id')
  @RequirePermissions('procurement:write')
  async updateReturn(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid return id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const nextStatus = asCleanString(body?.status, 30) as PurchaseReturn['status'];

    return runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const doc = await this.returnModel
        .findOne({ _id: new Types.ObjectId(id), tenantId, ...this.branchScope(auth) }, null, sOpts)
        .exec();
      if (!doc) throw new NotFoundException('Purchase return not found');

      const prevStatus = doc.status;
      if (nextStatus && ['Draft', 'Issued', 'Shipped', 'Credited', 'Cancelled'].includes(nextStatus)) {
        doc.status = nextStatus;
        if (nextStatus === 'Credited' && prevStatus !== 'Credited') {
          doc.creditNoteRef = asCleanString(body?.creditNoteRef, 60) || doc.creditNoteRef || `CN-${doc.returnNumber.slice(-5)}`;
          await this.accountModel.findOneAndUpdate({ tenantId, code: '2010' }, { $inc: { balance: -doc.totalAmount } }, sOpts).exec();
        }
      }
      if (body.creditNoteRef !== undefined) doc.creditNoteRef = asCleanString(body.creditNoteRef, 60);
      if (body.notes !== undefined) doc.notes = asCleanString(body.notes, 240);
      await doc.save(sOpts);

      return doc.toObject();
    });
  }

  @Delete('returns/:id')
  @RequirePermissions('procurement:write')
  async deleteReturn(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid return id');
    const doc = await this.returnModel
      .findOneAndDelete({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .lean()
      .exec();
    if (!doc) throw new NotFoundException('Purchase return not found');
    return { ok: true };
  }

  // =========================================================================
  // 7. SUPPLIERS CATALOG
  // =========================================================================

  @Get('catalog')
  @RequirePermissions('procurement:read')
  async listCatalog(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['itemName', 'vendorSku', 'supplierName', 'category', 'unitPrice', 'moq', 'leadTimeDays', 'lastQuotedDate', 'createdAt'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const supplierId = asCleanString(query.supplierId, 64);
    if (supplierId && supplierId !== 'All') filter.supplierId = supplierId;
    const category = asCleanString(query.category, 60);
    if (category && category !== 'All') filter.category = category;
    if (query.preferredOnly === 'true') filter.isPreferred = true;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ itemName: rx }, { vendorSku: rx }, { supplierName: rx }, { inventorySku: rx }, { category: rx }];
    }
    const [items, total] = await Promise.all([
      this.catalogModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.catalogModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('catalog')
  @RequirePermissions('procurement:write')
  async createCatalogItem(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const supplierId = asCleanString(body?.supplierId, 64);
    const supplier = Types.ObjectId.isValid(supplierId)
      ? await this.supplierModel.findOne({ _id: new Types.ObjectId(supplierId), tenantId }).lean().exec()
      : null;
    const supplierName = supplier?.name || asCleanString(body?.supplierName, 100);
    if (!supplierName) throw new BadRequestException('Supplier is required.');

    const invId = asCleanString(body?.inventoryItemId, 64);
    const inv = Types.ObjectId.isValid(invId)
      ? await this.invModel.findOne({ _id: new Types.ObjectId(invId), tenantId }).lean().exec()
      : null;

    const itemName = asCleanString(body?.itemName, 120) || inv?.name;
    if (!itemName) throw new BadRequestException('Catalog item name is required.');

    return this.catalogModel.create({
      tenantId,
      supplierId: supplier ? String(supplier._id) : supplierId,
      supplierName,
      inventoryItemId: inv ? String(inv._id) : invId,
      inventorySku: inv?.sku || asCleanString(body?.inventorySku, 40),
      vendorSku: asCleanString(body?.vendorSku, 50) || `VND-${Math.floor(1000 + Math.random() * 8999)}`,
      itemName,
      category: asCleanString(body?.category, 60) || inv?.category || supplier?.category || 'General Produce',
      unit: asCleanString(body?.unit, 20) || inv?.unit || 'kg',
      unitPrice: asPositiveNumber(body?.unitPrice, inv?.unitCost ?? 10),
      moq: Math.max(1, asPositiveNumber(body?.moq, 1)),
      leadTimeDays: Math.max(1, asPositiveNumber(body?.leadTimeDays, supplier?.leadTimeDays ?? 2)),
      lastQuotedDate: asCleanString(body?.lastQuotedDate, 20) || new Date().toISOString().slice(0, 10),
      isPreferred: body?.isPreferred !== false,
      isActive: body?.isActive !== false,
      notes: asCleanString(body?.notes, 200),
    });
  }

  @Patch('catalog/:id')
  @RequirePermissions('procurement:write')
  async updateCatalogItem(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid catalog id');
    const doc = await this.catalogModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    if (!doc) throw new NotFoundException('Catalog item not found');

    if (body.itemName !== undefined) doc.itemName = asCleanString(body.itemName, 120);
    if (body.vendorSku !== undefined) doc.vendorSku = asCleanString(body.vendorSku, 50);
    if (body.category !== undefined) doc.category = asCleanString(body.category, 60);
    if (body.unit !== undefined) doc.unit = asCleanString(body.unit, 20);
    if (body.unitPrice !== undefined) doc.unitPrice = asPositiveNumber(body.unitPrice, doc.unitPrice);
    if (body.moq !== undefined) doc.moq = Math.max(1, asPositiveNumber(body.moq, doc.moq));
    if (body.leadTimeDays !== undefined) doc.leadTimeDays = Math.max(1, asPositiveNumber(body.leadTimeDays, doc.leadTimeDays));
    if (body.lastQuotedDate !== undefined) doc.lastQuotedDate = asCleanString(body.lastQuotedDate, 20);
    if (typeof body.isPreferred === 'boolean') doc.isPreferred = body.isPreferred;
    if (typeof body.isActive === 'boolean') doc.isActive = body.isActive;
    if (body.notes !== undefined) doc.notes = asCleanString(body.notes, 200);
    await doc.save();
    return doc;
  }

  @Delete('catalog/:id')
  @RequirePermissions('procurement:write')
  async deleteCatalogItem(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid catalog id');
    await this.catalogModel
      .findOneAndDelete({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .lean()
      .exec();
    return { ok: true };
  }

  // =========================================================================
  // 8. SUPPLIERS INVOICES (3-WAY MATCH & AP SETTLEMENT)
  // =========================================================================

  @Get('invoices')
  @RequirePermissions('procurement:read')
  async listInvoices(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'invoiceNumber', 'supplierName', 'poNumber', 'invoiceDate', 'dueDate', 'totalAmount', 'balanceDue', 'matchStatus', 'status'],
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const matchStatus = asCleanString(query.matchStatus, 30);
    if (matchStatus && matchStatus !== 'All') filter.matchStatus = matchStatus;
    const supplierId = asCleanString(query.supplierId, 64);
    if (supplierId) filter.supplierId = supplierId;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ invoiceNumber: rx }, { vendorInvoiceRef: rx }, { supplierName: rx }, { poNumber: rx }, { grnNumber: rx }];
    }
    const [items, total] = await Promise.all([
      this.invoiceModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.invoiceModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('invoices')
  @RequirePermissions('procurement:write')
  async createInvoice(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const settings = await this.ensureSettings(tenantId);

    const poId = asCleanString(body?.poId, 64);
    const po = poId && Types.ObjectId.isValid(poId) ? await this.poModel.findOne({ _id: new Types.ObjectId(poId), tenantId }).lean().exec() : null;
    const grnId = asCleanString(body?.grnId, 64);
    const grn = grnId && Types.ObjectId.isValid(grnId) ? await this.receiptModel.findOne({ _id: new Types.ObjectId(grnId), tenantId }).exec() : null;

    let supplierId = asCleanString(body?.supplierId, 64) || po?.supplierId || grn?.supplierId || '';
    const supplierName = asCleanString(body?.supplierName, 100) || po?.supplierName || grn?.supplierName;
    if (!supplierName) throw new BadRequestException('Supplier is required.');
    if (!supplierId) {
      const sup = await this.supplierModel.findOne({ tenantId, name: supplierName }).lean().exec();
      if (sup) supplierId = String(sup._id);
    }

    const subtotal = body?.subtotal !== undefined ? asPositiveNumber(body.subtotal, 0) : asPositiveNumber(body?.totalAmount, po?.subtotal ?? po?.totalAmount ?? 0);
    const taxAmount = body?.taxAmount !== undefined ? asPositiveNumber(body.taxAmount, 0) : Number(((subtotal * settings.defaultTaxRatePct) / 100).toFixed(2));
    const totalAmount = body?.totalAmount !== undefined && body?.subtotal === undefined
      ? asPositiveNumber(body.totalAmount, subtotal + taxAmount)
      : Number((subtotal + taxAmount).toFixed(2));
    if (totalAmount <= 0) throw new BadRequestException('Invoice total must be greater than zero.');

    let matchStatus: SupplierInvoice['matchStatus'] = 'Unmatched';
    if (po && grn) {
      const refVal = po.totalAmount || grn.totalValue || totalAmount;
      const diffPct = refVal > 0 ? (Math.abs(totalAmount - refVal) / refVal) * 100 : 0;
      matchStatus = diffPct <= settings.threeWayMatchTolerancePct ? 'Matched' : 'Variance';
    } else if (po) {
      const diffPct = po.totalAmount > 0 ? (Math.abs(totalAmount - po.totalAmount) / po.totalAmount) * 100 : 0;
      matchStatus = diffPct <= settings.threeWayMatchTolerancePct ? 'Matched' : 'Variance';
    }

    const lines = Array.isArray(body?.lines) && body.lines.length > 0
      ? body.lines.map((l) => {
          const r = l as Record<string, unknown>;
          return {
            inventoryItemId: asCleanString(r.inventoryItemId, 64),
            itemName: asCleanString(r.itemName, 120),
            sku: asCleanString(r.sku, 40),
            qty: Math.max(0.1, asPositiveNumber(r.qty, 1)),
            unitCost: asPositiveNumber(r.unitCost, 0),
          };
        })
      : (po?.lines ?? []).map((l) => ({
          inventoryItemId: l.inventoryItemId,
          itemName: l.itemName,
          sku: l.sku || '',
          qty: l.qty,
          unitCost: l.unitCost,
        }));

    const invoiceDate = asCleanString(body?.invoiceDate, 20) || new Date().toISOString().slice(0, 10);
    const dueDate = asCleanString(body?.dueDate, 20) || new Date(Date.now() + 86400000 * 15).toISOString().slice(0, 10);
    const status = (['Draft', 'Pending Approval', 'Approved', 'Overdue'].includes(String(body?.status))
      ? body.status
      : 'Pending Approval') as SupplierInvoice['status'];

    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64);

    const doc = await runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const created = await new this.invoiceModel({
        tenantId,
        branchId:
          effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
            ? new Types.ObjectId(effectiveBranchId)
            : po?.branchId,
        invoiceNumber: `INV-AP-${Math.floor(1000 + Math.random() * 8999)}`,
        vendorInvoiceRef: asCleanString(body?.vendorInvoiceRef, 60) || `BILL-${Math.floor(10000 + Math.random() * 89999)}`,
        supplierId,
        supplierName,
        poId: po ? String(po._id) : '',
        poNumber: po?.poNumber || asCleanString(body?.poNumber, 40),
        grnId: grn ? String(grn._id) : '',
        grnNumber: grn?.receiptNumber || asCleanString(body?.grnNumber, 40),
        invoiceDate,
        dueDate,
        lines,
        subtotal,
        taxAmount,
        totalAmount,
        paidAmount: 0,
        balanceDue: totalAmount,
        matchStatus,
        status,
        notes: asCleanString(body?.notes, 240),
      }).save(sOpts);

      if (grn) {
        await this.receiptModel.updateOne({ _id: grn._id, tenantId }, { $set: { invoiceLinked: true } }, sOpts).exec();
      }
      return created.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'SupplierInvoice',
      resourceId: doc.invoiceNumber,
      summary: `Logged vendor invoice ${doc.invoiceNumber} for ${supplierName} (${matchStatus})`,
    });

    return doc;
  }

  @Patch('invoices/:id')
  @RequirePermissions('procurement:write')
  async updateInvoice(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid invoice id');
    const doc = await this.invoiceModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!doc) throw new NotFoundException('Supplier invoice not found');

    if (body.status && ['Draft', 'Pending Approval', 'Approved', 'Disputed', 'Overdue'].includes(String(body.status))) {
      doc.status = body.status as SupplierInvoice['status'];
    }
    if (body.matchStatus && ['Matched', 'Variance', 'Unmatched'].includes(String(body.matchStatus))) {
      doc.matchStatus = body.matchStatus as SupplierInvoice['matchStatus'];
    }
    if (body.notes !== undefined) doc.notes = asCleanString(body.notes, 240);
    await doc.save();
    return doc;
  }

  @Post('invoices/:id/pay')
  @RequirePermissions('procurement:write')
  async payInvoice(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid invoice id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);

    const { inv, payAmount } = await runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const doc = await this.invoiceModel
        .findOne({ _id: new Types.ObjectId(id), tenantId, ...this.branchScope(auth) }, null, sOpts)
        .exec();
      if (!doc) throw new NotFoundException('Supplier invoice not found');
      if (doc.status === 'Paid' || doc.balanceDue <= 0) {
        return { inv: doc.toObject(), payAmount: 0 };
      }

      const amount = Math.min(doc.balanceDue, Math.max(0.01, asPositiveNumber(body?.amount, doc.balanceDue)));
      doc.paidAmount = Number((doc.paidAmount + amount).toFixed(2));
      doc.balanceDue = Math.max(0, Number((doc.totalAmount - doc.paidAmount).toFixed(2)));
      doc.paymentMethod = asCleanString(body?.paymentMethod, 40) || 'ACH / Bank Transfer';
      doc.paidAt = new Date();
      doc.status = doc.balanceDue <= 0.01 ? 'Paid' : 'Partially Paid';
      if (doc.status === 'Paid') doc.balanceDue = 0;
      await doc.save(sOpts);

      await this.accountModel.findOneAndUpdate({ tenantId, code: '2010' }, { $inc: { balance: -amount } }, sOpts).exec();
      await this.accountModel.findOneAndUpdate({ tenantId, code: '1010' }, { $inc: { balance: -amount } }, sOpts).exec();

      return { inv: doc.toObject(), payAmount: amount };
    });

    if (payAmount > 0) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'PAY',
        resource: 'SupplierInvoice',
        resourceId: inv.invoiceNumber,
        summary: `Settled ${payAmount} on ${inv.invoiceNumber} (${inv.supplierName}) via ${inv.paymentMethod}`,
      });
    }

    return inv;
  }

  @Delete('invoices/:id')
  @RequirePermissions('procurement:write')
  async deleteInvoice(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid invoice id');
    const inv = await this.invoiceModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!inv) throw new NotFoundException('Invoice not found');
    if (inv.paidAmount > 0) throw new BadRequestException('Paid invoices cannot be deleted.');
    await inv.deleteOne();
    return { ok: true };
  }

  // =========================================================================
  // 9. SUPPLIERS PAGES (DIRECTORY & VENDOR PROFILE WORKSPACE)
  // =========================================================================

  @Get('suppliers')
  @RequirePermissions('procurement:read')
  async listSuppliers(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'supplierCode', 'contactPerson', 'email', 'category', 'paymentTerms', 'rating', 'leadTimeDays', 'status', 'createdAt'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const category = asCleanString(query.category, 60);
    if (category && category !== 'All') filter.category = category;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { supplierCode: rx }, { contactPerson: rx }, { category: rx }, { city: rx }, { email: rx }];
    }
    const [items, total] = await Promise.all([
      this.supplierModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.supplierModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Get('suppliers/:id/profile')
  @RequirePermissions('procurement:read')
  async getSupplierProfile(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid supplier id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const supplier = await this.supplierModel.findOne({ _id: new Types.ObjectId(id), tenantId }).lean().exec();
    if (!supplier) throw new NotFoundException('Supplier not found');

    const supplierIdStr = String(supplier._id);
    const [catalogItems, purchaseOrders, receipts, invoices, returns] = await Promise.all([
      this.catalogModel.find({ tenantId, $or: [{ supplierId: supplierIdStr }, { supplierName: supplier.name }] }).sort({ itemName: 1 }).lean().exec(),
      this.poModel.find({ tenantId, $or: [{ supplierId: supplierIdStr }, { supplierName: supplier.name }] }).sort({ createdAt: -1 }).lean().exec(),
      this.receiptModel.find({ tenantId, $or: [{ supplierId: supplierIdStr }, { supplierName: supplier.name }] }).sort({ createdAt: -1 }).lean().exec(),
      this.invoiceModel.find({ tenantId, $or: [{ supplierId: supplierIdStr }, { supplierName: supplier.name }] }).sort({ createdAt: -1 }).lean().exec(),
      this.returnModel.find({ tenantId, $or: [{ supplierId: supplierIdStr }, { supplierName: supplier.name }] }).sort({ createdAt: -1 }).lean().exec(),
    ]);

    const totalPoSpend = Number(purchaseOrders.filter((p) => p.status !== 'Cancelled').reduce((s, p) => s + (p.totalAmount || 0), 0).toFixed(2));
    const openApBalance = Number(invoices.filter((i) => i.status !== 'Paid').reduce((s, i) => s + (i.balanceDue ?? 0), 0).toFixed(2));
    const creditedReturns = Number(returns.filter((r) => r.status === 'Credited').reduce((s, r) => s + (r.totalAmount || 0), 0).toFixed(2));

    return {
      supplier,
      metrics: {
        catalogCount: catalogItems.length,
        poCount: purchaseOrders.length,
        grnCount: receipts.length,
        invoiceCount: invoices.length,
        returnCount: returns.length,
        totalPoSpend,
        openApBalance,
        creditedReturns,
      },
      catalogItems,
      purchaseOrders,
      receipts,
      invoices,
      returns,
    };
  }

  @Post('suppliers')
  @RequirePermissions('procurement:write')
  async createSupplier(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Supplier name is required.');
    return this.supplierModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      supplierCode: asCleanString(body?.supplierCode, 30) || `SUP-${Math.floor(100 + Math.random() * 899)}`,
      name,
      contactPerson: asCleanString(body?.contactPerson, 80),
      email: asCleanString(body?.email, 120),
      phone: asCleanString(body?.phone, 40),
      category: asCleanString(body?.category, 60) || 'General Produce',
      paymentTerms: asCleanString(body?.paymentTerms, 40) || 'Net 15',
      address: asCleanString(body?.address, 180),
      city: asCleanString(body?.city, 80),
      country: asCleanString(body?.country, 60) || 'USA',
      taxId: asCleanString(body?.taxId, 50),
      website: asCleanString(body?.website, 120),
      leadTimeDays: Math.max(1, asPositiveNumber(body?.leadTimeDays, 2)),
      rating: Math.min(5, Math.max(1, asPositiveNumber(body?.rating, 4.8))),
      creditLimit: asPositiveNumber(body?.creditLimit, 25000),
      onTimeDeliveryRate: Math.min(100, Math.max(0, asPositiveNumber(body?.onTimeDeliveryRate, 96))),
      notes: asCleanString(body?.notes, 240),
      status: ['Active', 'On Hold', 'Inactive'].includes(String(body?.status)) ? String(body.status) : 'Active',
    });
  }

  @Patch('suppliers/:id')
  @RequirePermissions('procurement:write')
  async updateSupplier(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid supplier id');
    const doc = await this.supplierModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    if (!doc) throw new NotFoundException('Supplier not found');

    if (body.name !== undefined) doc.name = asCleanString(body.name, 100) || doc.name;
    if (body.supplierCode !== undefined) doc.supplierCode = asCleanString(body.supplierCode, 30);
    if (body.contactPerson !== undefined) doc.contactPerson = asCleanString(body.contactPerson, 80);
    if (body.email !== undefined) doc.email = asCleanString(body.email, 120);
    if (body.phone !== undefined) doc.phone = asCleanString(body.phone, 40);
    if (body.category !== undefined) doc.category = asCleanString(body.category, 60);
    if (body.paymentTerms !== undefined) doc.paymentTerms = asCleanString(body.paymentTerms, 40);
    if (body.address !== undefined) doc.address = asCleanString(body.address, 180);
    if (body.city !== undefined) doc.city = asCleanString(body.city, 80);
    if (body.country !== undefined) doc.country = asCleanString(body.country, 60);
    if (body.taxId !== undefined) doc.taxId = asCleanString(body.taxId, 50);
    if (body.website !== undefined) doc.website = asCleanString(body.website, 120);
    if (body.leadTimeDays !== undefined) doc.leadTimeDays = Math.max(1, asPositiveNumber(body.leadTimeDays, doc.leadTimeDays));
    if (body.rating !== undefined) doc.rating = Math.min(5, Math.max(1, asPositiveNumber(body.rating, doc.rating)));
    if (body.creditLimit !== undefined) doc.creditLimit = asPositiveNumber(body.creditLimit, doc.creditLimit);
    if (body.onTimeDeliveryRate !== undefined) doc.onTimeDeliveryRate = Math.min(100, Math.max(0, asPositiveNumber(body.onTimeDeliveryRate, doc.onTimeDeliveryRate)));
    if (body.notes !== undefined) doc.notes = asCleanString(body.notes, 240);
    if (body.status && ['Active', 'On Hold', 'Inactive'].includes(String(body.status))) doc.status = String(body.status);

    await doc.save();
    return doc;
  }

  @Delete('suppliers/:id')
  @RequirePermissions('procurement:write')
  async deleteSupplier(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid supplier id');
    const doc = await this.supplierModel
      .findOneAndDelete({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .lean()
      .exec();
    if (!doc) throw new NotFoundException('Supplier not found');
    return { ok: true };
  }
}
