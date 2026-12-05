import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Model, Types } from 'mongoose';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import {
  AuthGuard,
  type AuthenticatedContext,
  CurrentUser,
  RequirePermissions,
} from '../../common/auth.guard.ts';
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
  PurchaseOrder,
  StockAdjustment,
  StockCount,
  StockIssue,
  StockReceipt,
  StockReservation,
  StockTransfer,
  StoredFile,
  Supplier,
  Warehouse,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import { ProcurementController } from './procurement.controller.ts';

const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    cb(null, UPLOAD_ROOT);
  },
  filename: (_req, file, cb) => {
    const ext = path
      .extname(file.originalname)
      .replace(/[^a-zA-Z0-9.]/g, '')
      .slice(0, 12);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

function computeBatchStatus(
  expiryDateStr: string,
  remainingQty: number
): 'Active' | 'Expiring Soon' | 'Expired' | 'Depleted' {
  if (remainingQty <= 0) return 'Depleted';
  const expMs = Date.parse(expiryDateStr);
  if (Number.isNaN(expMs)) return 'Active';
  const daysLeft = Math.ceil((expMs - Date.now()) / 86400000);
  if (daysLeft < 0) return 'Expired';
  if (daysLeft <= 7) return 'Expiring Soon';
  return 'Active';
}

@Controller('api/supply')
@UseGuards(AuthGuard)
export class SupplyController {
  constructor(
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(Warehouse.name)) private readonly warehouseModel: Model<Warehouse>,
    @Inject(getModelToken(InventoryBatch.name)) private readonly batchModel: Model<InventoryBatch>,
    @Inject(getModelToken(InventoryLedgerEntry.name))
    private readonly ledgerModel: Model<InventoryLedgerEntry>,
    @Inject(getModelToken(StockAdjustment.name)) private readonly adjModel: Model<StockAdjustment>,
    @Inject(getModelToken(StockCount.name)) private readonly countModel: Model<StockCount>,
    @Inject(getModelToken(StockIssue.name)) private readonly issueModel: Model<StockIssue>,
    @Inject(getModelToken(StockReceipt.name)) private readonly receiptModel: Model<StockReceipt>,
    @Inject(getModelToken(StockReservation.name))
    private readonly reservationModel: Model<StockReservation>,
    @Inject(getModelToken(StockTransfer.name)) private readonly transferModel: Model<StockTransfer>,
    @Inject(getModelToken(Supplier.name)) private readonly supplierModel: Model<Supplier>,
    @Inject(getModelToken(PurchaseOrder.name)) private readonly poModel: Model<PurchaseOrder>,
    @Inject(getModelToken(StoredFile.name)) private readonly fileModel: Model<StoredFile>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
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

  private async appendLedger(params: {
    tenantId: Types.ObjectId;
    warehouseId?: Types.ObjectId;
    warehouseName?: string;
    inventoryItemId: string;
    itemName: string;
    sku: string;
    movementType:
      | 'Receipt'
      | 'Issue'
      | 'Adjustment'
      | 'Count Variance'
      | 'Transfer In'
      | 'Transfer Out'
      | 'Reservation'
      | 'Release'
      | 'Batch Waste';
    referenceNo: string;
    qtyChange: number;
    balanceAfter: number;
    unit: string;
    unitCost: number;
    reason: string;
    performedBy: string;
  }) {
    await this.ledgerModel.create({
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
    });
  }

  // =========================================================================
  // INVENTORY DASHBOARD
  // =========================================================================

  @Get('inventory/dashboard')
  @RequirePermissions('inventory:read')
  async getInventoryDashboard(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') branchId?: string
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth, branchId);
    const whIds = await this.getBranchWarehouseIds(auth, branchId);
    const whFilter = whIds ? { warehouseId: { $in: whIds } } : {};

    const [items, warehouses, batches, ledger, reservations, transfers] = await Promise.all([
      this.invModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .lean()
        .exec(),
      this.warehouseModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
      this.batchModel.find({ tenantId: tenantObj, ...whFilter }).lean().exec(),
      this.ledgerModel
        .find({ tenantId: tenantObj, ...whFilter })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean()
        .exec(),
      this.reservationModel.find({ tenantId: tenantObj, status: 'Active', ...whFilter }).lean().exec(),
      this.transferModel
        .find({
          tenantId: tenantObj,
          status: { $in: ['Requested', 'In Transit'] },
          ...(whIds
            ? {
                $or: [
                  { fromWarehouseId: { $in: whIds.map(String) } },
                  { toWarehouseId: { $in: whIds.map(String) } },
                ],
              }
            : {}),
        })
        .lean()
        .exec(),
    ]);

    const totalValuation = Number(
      items.reduce((s, i) => s + i.currentStock * i.unitCost, 0).toFixed(2)
    );
    const lowStockItems = items.filter(
      i => i.currentStock <= i.reorderLevel || i.status === 'Low Stock'
    );
    const reservedUnits = Number(reservations.reduce((s, r) => s + r.reservedQty, 0).toFixed(2));

    const enrichedBatches = batches.map(b => ({
      ...b,
      computedStatus: computeBatchStatus(b.expiryDate, b.remainingQty),
    }));
    const expiringSoonBatches = enrichedBatches.filter(b => b.computedStatus === 'Expiring Soon');
    const expiredBatches = enrichedBatches.filter(b => b.computedStatus === 'Expired');

    const catMap = new Map<string, { category: string; skuCount: number; valuation: number }>();
    for (const i of items) {
      const entry = catMap.get(i.category) ?? { category: i.category, skuCount: 0, valuation: 0 };
      entry.skuCount += 1;
      entry.valuation = Number((entry.valuation + i.currentStock * i.unitCost).toFixed(2));
      catMap.set(i.category, entry);
    }

    const warehouseSummary = warehouses.map(wh => {
      const whItems = items.filter(
        i => String(i.warehouseId) === String(wh._id) || i.warehouseName === wh.name
      );
      const val = Number(whItems.reduce((s, i) => s + i.currentStock * i.unitCost, 0).toFixed(2));
      const units = Number(whItems.reduce((s, i) => s + i.currentStock, 0).toFixed(2));
      return {
        _id: wh._id,
        code: wh.code,
        name: wh.name,
        warehouseType: wh.warehouseType,
        temperatureRange: wh.temperatureRange,
        skuCount: whItems.length,
        totalUnits: units,
        valuation: val,
      };
    });

    return {
      summary: {
        totalSkus: items.length,
        totalValuation,
        lowStockCount: lowStockItems.length,
        warehouseCount: warehouses.length,
        expiringSoonCount: expiringSoonBatches.length,
        expiredCount: expiredBatches.length,
        activeReservationsCount: reservations.length,
        reservedUnits,
        pendingTransfersCount: transfers.length,
      },
      categoryValuation: Array.from(catMap.values()).sort((a, b) => b.valuation - a.valuation),
      warehouseSummary,
      expiringAlerts: [...expiredBatches, ...expiringSoonBatches].slice(0, 8),
      lowStockItems: lowStockItems.slice(0, 8),
      recentMovements: ledger,
    };
  }

  // =========================================================================
  // INVENTORY ITEMS
  // =========================================================================

  @Get('inventory')
  @RequirePermissions('inventory:read')
  async listInventory(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'name',
      'sku',
      'category',
      'currentStock',
      'reorderLevel',
      'unitCost',
      'unit',
      'supplierName',
      'status',
      'warehouseName',
      'createdAt',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const warehouseId = asCleanString(query.warehouseId, 64);
    if (warehouseId && Types.ObjectId.isValid(warehouseId))
      filter.warehouseId = new Types.ObjectId(warehouseId);
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const category = asCleanString(query.category, 60);
    if (category && category !== 'All') filter.category = category;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { name: rx },
        { sku: rx },
        { supplierName: rx },
        { category: rx },
        { warehouseName: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.invModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.invModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('inventory')
  @RequirePermissions('inventory:write')
  async createInventoryItem(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Ingredient/item name is required.');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const currentStock = asPositiveNumber(body?.currentStock, 0);
    const reorderLevel = asPositiveNumber(body?.reorderLevel, 10);
    const unitCost = asPositiveNumber(body?.unitCost, 1);

    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body.branchId, 64);

    let warehouseDoc = null;
    if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
      warehouseDoc = await this.warehouseModel
        .findOne({ _id: new Types.ObjectId(String(body.warehouseId)), tenantId: tenantObj })
        .lean()
        .exec();
      if (
        warehouseDoc &&
        effectiveBranchId &&
        warehouseDoc.branchId &&
        String(warehouseDoc.branchId) !== effectiveBranchId
      ) {
        throw new ForbiddenException('Selected warehouse belongs to another branch.');
      }
    }
    if (!warehouseDoc) {
      const whFilter: Record<string, unknown> = { tenantId: tenantObj };
      if (effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)) {
        whFilter.branchId = new Types.ObjectId(effectiveBranchId);
      }
      warehouseDoc = await this.warehouseModel
        .findOne(whFilter)
        .sort({ isDefault: -1 })
        .lean()
        .exec();
    }

    const created = await this.invModel.create({
      tenantId: tenantObj,
      branchId:
        effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
          ? new Types.ObjectId(effectiveBranchId)
          : warehouseDoc?.branchId,
      warehouseId: warehouseDoc?._id,
      warehouseName:
        warehouseDoc?.name || asCleanString(body?.warehouseName, 80) || 'Main Walk-In Cooler',
      name,
      sku: asCleanString(body?.sku, 40) || `INV-${Date.now().toString().slice(-5)}`,
      category: asCleanString(body?.category, 60) || 'Produce',
      unit: asCleanString(body?.unit, 20) || 'kg',
      currentStock,
      reorderLevel,
      unitCost,
      supplierName: asCleanString(body?.supplierName, 100),
      trackBatches: body?.trackBatches !== false,
      status: currentStock <= reorderLevel ? 'Low Stock' : 'In Stock',
    });

    if (currentStock > 0) {
      await this.appendLedger({
        tenantId: tenantObj,
        warehouseId: warehouseDoc?._id as Types.ObjectId | undefined,
        warehouseName: created.warehouseName,
        inventoryItemId: String(created._id),
        itemName: created.name,
        sku: created.sku,
        movementType: 'Receipt',
        referenceNo: `INIT-${created.sku}`,
        qtyChange: currentStock,
        balanceAfter: currentStock,
        unit: created.unit,
        unitCost,
        reason: 'Opening inventory balance',
        performedBy: auth.name,
      });
    }

    return created;
  }

  @Patch('inventory/:id')
  @RequirePermissions('inventory:write')
  async updateInventoryItem(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid inventory id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 100);
    if (body.category !== undefined) update.category = asCleanString(body.category, 60);
    if (body.unit !== undefined) update.unit = asCleanString(body.unit, 20);
    if (body.reorderLevel !== undefined)
      update.reorderLevel = asPositiveNumber(body.reorderLevel, 10);
    if (body.unitCost !== undefined) update.unitCost = asPositiveNumber(body.unitCost, 1);
    if (body.supplierName !== undefined)
      update.supplierName = asCleanString(body.supplierName, 100);
    if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
      const wh = await this.warehouseModel
        .findOne({ _id: new Types.ObjectId(String(body.warehouseId)), tenantId: tenantObj })
        .lean()
        .exec();
      if (wh) {
        update.warehouseId = wh._id;
        update.warehouseName = wh.name;
      }
    }
    return this.invModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Patch('inventory/:id/adjust')
  @RequirePermissions('inventory:write')
  async adjustStock(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { delta?: number; reason?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid inventory id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const item = await this.invModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) })
      .exec();
    if (!item) throw new NotFoundException('Inventory item not found');

    const delta = Number(body?.delta) || 0;
    item.currentStock = Math.max(0, Number((item.currentStock + delta).toFixed(2)));
    item.status = item.currentStock <= item.reorderLevel ? 'Low Stock' : 'In Stock';
    await item.save();

    const reason = asCleanString(body?.reason, 80) || 'Quick count adjustment';
    await this.appendLedger({
      tenantId: tenantObj,
      warehouseId: item.warehouseId,
      warehouseName: item.warehouseName,
      inventoryItemId: String(item._id),
      itemName: item.name,
      sku: item.sku,
      movementType: 'Adjustment',
      referenceNo: `ADJ-${Date.now().toString().slice(-5)}`,
      qtyChange: delta,
      balanceAfter: item.currentStock,
      unit: item.unit,
      unitCost: item.unitCost,
      reason,
      performedBy: auth.name,
    });

    if (item.status === 'Low Stock') {
      await this.governanceService.createNotification({
        tenantId: auth.activeTenantId,
        title: `Low Stock Alert: ${item.name}`,
        message: `${item.name} (${item.currentStock} ${item.unit}) dropped below reorder threshold (${item.reorderLevel} ${item.unit}).`,
        severity: 'warning',
        module: 'Inventory',
      });
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'ADJUST',
      resource: 'Inventory',
      resourceId: item.sku,
      summary: `Adjusted ${item.name} by ${delta >= 0 ? '+' : ''}${delta} ${item.unit} (${reason})`,
    });
    return item;
  }

  // =========================================================================
  // WAREHOUSES
  // =========================================================================

  @Get('warehouses')
  @RequirePermissions('inventory:read')
  async listWarehouses(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'code',
        'warehouseType',
        'managerName',
        'capacityUnits',
        'isDefault',
        'isActive',
        'createdAt',
      ],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    const category = asCleanString(query.category, 60);
    if (category && category !== 'All') filter.warehouseType = category;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { name: rx },
        { code: rx },
        { warehouseType: rx },
        { managerName: rx },
        { temperatureRange: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.warehouseModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.warehouseModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('warehouses')
  @RequirePermissions('inventory:write')
  async createWarehouse(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Warehouse name is required.');
    const allowedTypes = [
      'Cold Storage',
      'Dry Store',
      'Freezer',
      'Bar Cellar',
      'Commissary',
      'Branch Store',
    ] as const;
    const warehouseType = allowedTypes.includes(
      body?.warehouseType as (typeof allowedTypes)[number]
    )
      ? (body.warehouseType as (typeof allowedTypes)[number])
      : 'Dry Store';
    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64);
    return this.warehouseModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId:
        effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
          ? new Types.ObjectId(effectiveBranchId)
          : undefined,
      branchName: asCleanString(body?.branchName, 100),
      code: asCleanString(body?.code, 20) || `WH-${Date.now().toString().slice(-4)}`,
      name,
      warehouseType,
      temperatureRange: asCleanString(body?.temperatureRange, 40) || 'Ambient (18°C)',
      managerName: asCleanString(body?.managerName, 80) || auth.name,
      capacityUnits: Math.max(100, asPositiveNumber(body?.capacityUnits, 5000)),
      isDefault: Boolean(body?.isDefault),
      isActive: body?.isActive !== false,
    });
  }

  @Patch('warehouses/:id')
  @RequirePermissions('inventory:write')
  async updateWarehouse(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid warehouse id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 100);
    if (body.temperatureRange !== undefined)
      update.temperatureRange = asCleanString(body.temperatureRange, 40);
    if (body.managerName !== undefined) update.managerName = asCleanString(body.managerName, 80);
    if (body.capacityUnits !== undefined)
      update.capacityUnits = asPositiveNumber(body.capacityUnits, 5000);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    return this.warehouseModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(auth.activeTenantId),
          ...this.branchScope(auth),
        },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('warehouses/:id')
  @RequirePermissions('inventory:write')
  async deleteWarehouse(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid warehouse id');
    await this.warehouseModel
      .deleteOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    return { ok: true };
  }

  // =========================================================================
  // BATCH EXPIRY
  // =========================================================================

  @Get('batches')
  @RequirePermissions('inventory:read')
  async listBatches(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const { page, limit, skip, search } = parsePaginationAndSort(
      query,
      [
        'expiryDate',
        'batchNumber',
        'itemName',
        'sku',
        'warehouseName',
        'quantity',
        'remainingQty',
        'status',
        'daysRemaining',
        'createdAt',
      ],
      'expiryDate',
      'asc'
    );
    const statusFilter = asCleanString(query.status, 30);
    const filter: Record<string, unknown> = { tenantId: tenantObj };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) filter.warehouseId = { $in: whIds };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { batchNumber: rx },
        { itemName: rx },
        { sku: rx },
        { supplierName: rx },
        { warehouseName: rx },
      ];
    }
    const raw = await this.batchModel.find(filter).sort({ expiryDate: 1 }).lean().exec();
    const enriched = raw.map(b => ({
      ...b,
      status: computeBatchStatus(b.expiryDate, b.remainingQty),
      daysRemaining: Math.ceil((Date.parse(b.expiryDate) - Date.now()) / 86400000),
    }));
    const filtered =
      statusFilter && statusFilter !== 'All'
        ? enriched.filter(b => b.status === statusFilter)
        : enriched;

    const sortBy = asCleanString(query.sortBy, 40) || 'expiryDate';
    const sortDir = query.sortOrder === 'desc' ? -1 : 1;
    filtered.sort((a, b) => {
      if (sortBy === 'remainingQty' || sortBy === 'quantity' || sortBy === 'daysRemaining') {
        return ((Number(a[sortBy]) || 0) - (Number(b[sortBy]) || 0)) * sortDir;
      }
      if (
        sortBy === 'batchNumber' ||
        sortBy === 'itemName' ||
        sortBy === 'sku' ||
        sortBy === 'warehouseName' ||
        sortBy === 'status' ||
        sortBy === 'expiryDate'
      ) {
        return String(a[sortBy] ?? '').localeCompare(String(b[sortBy] ?? '')) * sortDir;
      }
      const ad = new Date(String((a as { createdAt?: unknown }).createdAt ?? 0)).getTime();
      const bd = new Date(String((b as { createdAt?: unknown }).createdAt ?? 0)).getTime();
      return (ad - bd) * sortDir;
    });

    const total = filtered.length;
    const items = filtered.slice(skip, skip + limit);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('batches')
  @RequirePermissions('inventory:write')
  async createBatch(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const invId = asCleanString(body?.inventoryItemId, 64);
    const invItem = Types.ObjectId.isValid(invId)
      ? await this.invModel
          .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...this.branchScope(auth) })
          .lean()
          .exec()
      : null;
    if (!invItem) throw new BadRequestException('Select a valid inventory item.');

    const qty = Math.max(0.1, asPositiveNumber(body?.quantity, 10));
    const expiryDate = asCleanString(body?.expiryDate, 20);
    if (!expiryDate) throw new BadRequestException('Expiry date is required.');
    const batchNumber =
      asCleanString(body?.batchNumber, 40) || `LOT-${Date.now().toString().slice(-6)}`;

    let warehouseName = invItem.warehouseName;
    let warehouseId = invItem.warehouseId;
    if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
      const wh = await this.warehouseModel.findById(String(body.warehouseId)).lean().exec();
      if (wh) {
        warehouseId = wh._id as Types.ObjectId;
        warehouseName = wh.name;
      }
    }

    return this.batchModel.create({
      tenantId: tenantObj,
      warehouseId,
      warehouseName,
      inventoryItemId: String(invItem._id),
      itemName: invItem.name,
      sku: invItem.sku,
      batchNumber,
      quantity: qty,
      remainingQty: qty,
      unit: invItem.unit,
      unitCost: invItem.unitCost,
      manufacturedDate:
        asCleanString(body?.manufacturedDate, 20) || new Date().toISOString().slice(0, 10),
      expiryDate,
      supplierName: asCleanString(body?.supplierName, 100) || invItem.supplierName,
      status: computeBatchStatus(expiryDate, qty),
    });
  }

  @Patch('batches/:id/write-off')
  @RequirePermissions('inventory:write')
  async writeOffBatch(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid batch id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const batch = await this.batchModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .exec();
    if (!batch) throw new NotFoundException('Batch not found');
    const whIds = await this.getBranchWarehouseIds(auth);
    if (whIds && batch.warehouseId && !whIds.some((w) => String(w) === String(batch.warehouseId))) {
      throw new ForbiddenException('Batch belongs to another branch.');
    }
    const wasteQty = batch.remainingQty;
    if (wasteQty <= 0) return batch;

    batch.remainingQty = 0;
    batch.status = 'Depleted';
    await batch.save();

    if (Types.ObjectId.isValid(batch.inventoryItemId)) {
      const inv = await this.invModel
        .findOne({ _id: new Types.ObjectId(batch.inventoryItemId), tenantId: tenantObj })
        .exec();
      if (inv) {
        inv.currentStock = Math.max(0, Number((inv.currentStock - wasteQty).toFixed(2)));
        inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
        await inv.save();

        await this.appendLedger({
          tenantId: tenantObj,
          warehouseId: batch.warehouseId,
          warehouseName: batch.warehouseName,
          inventoryItemId: String(inv._id),
          itemName: inv.name,
          sku: inv.sku,
          movementType: 'Batch Waste',
          referenceNo: batch.batchNumber,
          qtyChange: -wasteQty,
          balanceAfter: inv.currentStock,
          unit: inv.unit,
          unitCost: inv.unitCost,
          reason: `Expired/spoiled batch write-off (${batch.expiryDate})`,
          performedBy: auth.name,
        });
      }
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'WRITE_OFF',
      resource: 'InventoryBatch',
      resourceId: batch.batchNumber,
      summary: `Wrote off ${wasteQty} ${batch.unit} of ${batch.itemName} (Batch ${batch.batchNumber})`,
    });
    return batch;
  }

  // =========================================================================
  // INVENTORY LEDGER
  // =========================================================================

  @Get('ledger')
  @RequirePermissions('inventory:read')
  async listLedger(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'itemName',
      'sku',
      'warehouseName',
      'movementType',
      'referenceNo',
      'qtyChange',
      'balanceAfter',
      'totalValue',
      'performedBy',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) filter.warehouseId = { $in: whIds };
    const movementType = asCleanString(query.status, 40);
    if (movementType && movementType !== 'All') filter.movementType = movementType;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { itemName: rx },
        { sku: rx },
        { referenceNo: rx },
        { warehouseName: rx },
        { reason: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.ledgerModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.ledgerModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  // =========================================================================
  // STOCK ADJUSTMENTS
  // =========================================================================

  @Get('adjustments')
  @RequirePermissions('inventory:read')
  async listAdjustments(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'adjustmentNumber',
      'itemName',
      'sku',
      'adjustmentType',
      'qtyChange',
      'approvedBy',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) filter.warehouseId = { $in: whIds };
    const adjType = asCleanString(query.status, 30);
    if (adjType && adjType !== 'All') filter.adjustmentType = adjType;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ adjustmentNumber: rx }, { itemName: rx }, { sku: rx }, { reason: rx }];
    }
    const [items, total] = await Promise.all([
      this.adjModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.adjModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('adjustments')
  @RequirePermissions('inventory:write')
  async createAdjustment(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const invId = asCleanString(body?.inventoryItemId, 64);
    const inv = Types.ObjectId.isValid(invId)
      ? await this.invModel
          .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...this.branchScope(auth) })
          .exec()
      : null;
    if (!inv) throw new BadRequestException('Select a valid inventory item.');

    const qtyChange = Number(body?.qtyChange) || 0;
    if (qtyChange === 0) throw new BadRequestException('Adjustment quantity cannot be zero.');
    const allowed = ['Damage', 'Spoilage', 'Shrinkage', 'Correction', 'Found Stock'] as const;
    const adjustmentType = allowed.includes(body?.adjustmentType as (typeof allowed)[number])
      ? (body.adjustmentType as (typeof allowed)[number])
      : 'Correction';

    inv.currentStock = Math.max(0, Number((inv.currentStock + qtyChange).toFixed(2)));
    inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
    await inv.save();

    const adjustmentNumber = `ADJ-2026-${Math.floor(100 + Math.random() * 899)}`;
    const reason = asCleanString(body?.reason, 160) || adjustmentType;
    const created = await this.adjModel.create({
      tenantId: tenantObj,
      warehouseId: inv.warehouseId,
      warehouseName: inv.warehouseName,
      adjustmentNumber,
      inventoryItemId: String(inv._id),
      itemName: inv.name,
      sku: inv.sku,
      adjustmentType,
      qtyChange,
      unit: inv.unit,
      unitCost: inv.unitCost,
      reason,
      approvedBy: auth.name,
      status: 'Completed',
    });

    await this.appendLedger({
      tenantId: tenantObj,
      warehouseId: inv.warehouseId,
      warehouseName: inv.warehouseName,
      inventoryItemId: String(inv._id),
      itemName: inv.name,
      sku: inv.sku,
      movementType: 'Adjustment',
      referenceNo: adjustmentNumber,
      qtyChange,
      balanceAfter: inv.currentStock,
      unit: inv.unit,
      unitCost: inv.unitCost,
      reason: `${adjustmentType}: ${reason}`,
      performedBy: auth.name,
    });

    return created;
  }

  // =========================================================================
  // STOCK COUNTS
  // =========================================================================

  @Get('counts')
  @RequirePermissions('inventory:read')
  async listCounts(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'countNumber',
      'warehouseName',
      'countDate',
      'countType',
      'totalVarianceValue',
      'countedBy',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) filter.warehouseId = { $in: whIds };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ countNumber: rx }, { warehouseName: rx }, { countedBy: rx }];
    }
    const [items, total] = await Promise.all([
      this.countModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.countModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('counts')
  @RequirePermissions('inventory:write')
  async createCount(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0)
      throw new BadRequestException('Count must include at least one item.');

    let warehouseName = asCleanString(body?.warehouseName, 80) || 'Main Walk-In Cooler';
    let warehouseId: Types.ObjectId | undefined;
    if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
      const wh = await this.warehouseModel.findById(String(body.warehouseId)).lean().exec();
      if (wh) {
        warehouseId = wh._id as Types.ObjectId;
        warehouseName = wh.name;
      }
    }

    const lines = [];
    let totalVarianceValue = 0;
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const invId = asCleanString(r.inventoryItemId, 64);
      const inv = Types.ObjectId.isValid(invId)
        ? await this.invModel.findById(invId).lean().exec()
        : null;
      const systemQty = inv ? inv.currentStock : asPositiveNumber(r.systemQty, 0);
      const countedQty = asPositiveNumber(r.countedQty, systemQty);
      const variance = Number((countedQty - systemQty).toFixed(2));
      const unitCost = inv ? inv.unitCost : asPositiveNumber(r.unitCost, 0);
      totalVarianceValue += variance * unitCost;
      lines.push({
        inventoryItemId: inv ? String(inv._id) : invId,
        itemName: inv ? inv.name : asCleanString(r.itemName, 100),
        sku: inv ? inv.sku : asCleanString(r.sku, 40),
        unit: inv ? inv.unit : asCleanString(r.unit, 20) || 'kg',
        systemQty,
        countedQty,
        variance,
        unitCost,
      });
    }

    const countType =
      body?.countType === 'Full Physical' || body?.countType === 'Spot Check'
        ? body.countType
        : 'Cycle Count';
    const postImmediately = body?.status === 'Posted';
    const countNumber = `CNT-2026-${Math.floor(100 + Math.random() * 899)}`;

    const doc = await this.countModel.create({
      tenantId: tenantObj,
      warehouseId,
      warehouseName,
      countNumber,
      countDate: asCleanString(body?.countDate, 20) || new Date().toISOString().slice(0, 10),
      countType,
      countedBy: auth.name,
      items: lines,
      totalVarianceValue: Number(totalVarianceValue.toFixed(2)),
      status: postImmediately ? 'Posted' : 'Draft',
    });

    if (postImmediately) {
      await this.applyStockCountVariances(tenantObj, doc, auth.name);
    }

    return doc;
  }

  @Patch('counts/:id/post')
  @RequirePermissions('inventory:write')
  async postCount(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid count id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const doc = await this.countModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .exec();
    if (!doc) throw new NotFoundException('Stock count not found');
    const whIds = await this.getBranchWarehouseIds(auth);
    if (whIds && doc.warehouseId && !whIds.some((w) => String(w) === String(doc.warehouseId))) {
      throw new ForbiddenException('Stock count belongs to another branch.');
    }
    if (doc.status === 'Posted') return doc;
    doc.status = 'Posted';
    await doc.save();
    await this.applyStockCountVariances(tenantObj, doc, auth.name);
    return doc;
  }

  private async applyStockCountVariances(
    tenantObj: Types.ObjectId,
    doc: StockCount,
    actorName: string
  ) {
    for (const line of doc.items) {
      if (!Types.ObjectId.isValid(line.inventoryItemId)) continue;
      const inv = await this.invModel
        .findOne({ _id: new Types.ObjectId(line.inventoryItemId), tenantId: tenantObj })
        .exec();
      if (!inv) continue;
      const variance = Number((line.countedQty - inv.currentStock).toFixed(2));
      inv.currentStock = Math.max(0, line.countedQty);
      inv.lastCountedAt = new Date();
      inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
      await inv.save();

      if (variance !== 0) {
        await this.appendLedger({
          tenantId: tenantObj,
          warehouseId: doc.warehouseId ?? inv.warehouseId,
          warehouseName: doc.warehouseName || inv.warehouseName,
          inventoryItemId: String(inv._id),
          itemName: inv.name,
          sku: inv.sku,
          movementType: 'Count Variance',
          referenceNo: doc.countNumber,
          qtyChange: variance,
          balanceAfter: inv.currentStock,
          unit: inv.unit,
          unitCost: inv.unitCost,
          reason: `${doc.countType} variance reconciliation`,
          performedBy: actorName,
        });
      }
    }
  }

  // =========================================================================
  // STOCK ISSUES
  // =========================================================================

  @Get('issues')
  @RequirePermissions('inventory:read')
  async listIssues(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'issueNumber',
      'issuedToDepartment',
      'issuedToPerson',
      'warehouseName',
      'totalValue',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) filter.warehouseId = { $in: whIds };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ issueNumber: rx }, { issuedToDepartment: rx }, { issuedToPerson: rx }];
    }
    const [items, total] = await Promise.all([
      this.issueModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.issueModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('issues')
  @RequirePermissions('inventory:write')
  async createIssue(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const dept = asCleanString(body?.issuedToDepartment, 80);
    if (!dept) throw new BadRequestException('Receiving department is required.');
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) throw new BadRequestException('Select at least one item to issue.');

    const issueNumber = `ISS-2026-${Math.floor(100 + Math.random() * 899)}`;
    const lines = [];
    let totalValue = 0;
    let warehouseName = asCleanString(body?.warehouseName, 80) || 'Main Walk-In Cooler';
    let warehouseId: Types.ObjectId | undefined;

    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const invId = asCleanString(r.inventoryItemId, 64);
      const qty = Math.max(0.1, asPositiveNumber(r.qty, 1));
      const inv = Types.ObjectId.isValid(invId)
        ? await this.invModel
            .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...this.branchScope(auth) })
            .exec()
        : null;
      if (!inv) continue;

      warehouseId = warehouseId ?? inv.warehouseId;
      warehouseName = inv.warehouseName || warehouseName;
      inv.currentStock = Math.max(0, Number((inv.currentStock - qty).toFixed(2)));
      inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
      await inv.save();

      totalValue += qty * inv.unitCost;
      lines.push({
        inventoryItemId: String(inv._id),
        itemName: inv.name,
        sku: inv.sku,
        qty,
        unit: inv.unit,
        unitCost: inv.unitCost,
      });

      await this.appendLedger({
        tenantId: tenantObj,
        warehouseId: inv.warehouseId,
        warehouseName: inv.warehouseName,
        inventoryItemId: String(inv._id),
        itemName: inv.name,
        sku: inv.sku,
        movementType: 'Issue',
        referenceNo: issueNumber,
        qtyChange: -qty,
        balanceAfter: inv.currentStock,
        unit: inv.unit,
        unitCost: inv.unitCost,
        reason: `Issued to ${dept}`,
        performedBy: auth.name,
      });
    }

    return this.issueModel.create({
      tenantId: tenantObj,
      warehouseId,
      warehouseName,
      issueNumber,
      issuedToDepartment: dept,
      issuedToPerson: asCleanString(body?.issuedToPerson, 80) || auth.name,
      items: lines,
      totalValue: Number(totalValue.toFixed(2)),
      notes: asCleanString(body?.notes, 200),
      status: 'Issued',
    });
  }

  // =========================================================================
  // STOCK RECEIPTS
  // =========================================================================

  @Get('receipts')
  @RequirePermissions('inventory:read')
  async listReceipts(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'receiptNumber',
      'poNumber',
      'supplierName',
      'warehouseName',
      'receivedDate',
      'totalValue',
      'receivedBy',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) filter.warehouseId = { $in: whIds };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ receiptNumber: rx }, { poNumber: rx }, { supplierName: rx }];
    }
    const [items, total] = await Promise.all([
      this.receiptModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.receiptModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('receipts')
  @RequirePermissions('inventory:write')
  async createReceipt(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const supplierName = asCleanString(body?.supplierName, 100);
    if (!supplierName) throw new BadRequestException('Supplier name is required.');
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) throw new BadRequestException('Select at least one item received.');

    const receiptNumber = `GRN-2026-${Math.floor(100 + Math.random() * 899)}`;
    const receivedDate =
      asCleanString(body?.receivedDate, 20) || new Date().toISOString().slice(0, 10);
    let warehouseId: Types.ObjectId | undefined;
    let warehouseName = asCleanString(body?.warehouseName, 80) || 'Main Walk-In Cooler';
    if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
      const wh = await this.warehouseModel.findById(String(body.warehouseId)).lean().exec();
      if (wh) {
        warehouseId = wh._id as Types.ObjectId;
        warehouseName = wh.name;
      }
    }

    const lines = [];
    let totalValue = 0;
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const invId = asCleanString(r.inventoryItemId, 64);
      const qty = Math.max(0.1, asPositiveNumber(r.qty, 1));
      const inv = Types.ObjectId.isValid(invId)
        ? await this.invModel
            .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...this.branchScope(auth) })
            .exec()
        : null;
      if (!inv) continue;

      const unitCost =
        r.unitCost !== undefined ? asPositiveNumber(r.unitCost, inv.unitCost) : inv.unitCost;
      inv.currentStock = Number((inv.currentStock + qty).toFixed(2));
      inv.unitCost = unitCost;
      inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
      await inv.save();

      const batchNumber = asCleanString(r.batchNumber, 40);
      const expiryDate = asCleanString(r.expiryDate, 20);
      if (batchNumber && expiryDate) {
        await this.batchModel.create({
          tenantId: tenantObj,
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
        });
      }

      totalValue += qty * unitCost;
      lines.push({
        inventoryItemId: String(inv._id),
        itemName: inv.name,
        sku: inv.sku,
        qty,
        unit: inv.unit,
        unitCost,
        batchNumber,
        expiryDate,
      });

      await this.appendLedger({
        tenantId: tenantObj,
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
        reason: `Goods receipt from ${supplierName}`,
        performedBy: auth.name,
      });
    }

    return this.receiptModel.create({
      tenantId: tenantObj,
      warehouseId,
      warehouseName,
      receiptNumber,
      poNumber: asCleanString(body?.poNumber, 40),
      supplierName,
      receivedDate,
      items: lines,
      totalValue: Number(totalValue.toFixed(2)),
      receivedBy: auth.name,
      notes: asCleanString(body?.notes, 200),
      status: 'Received',
    });
  }

  // =========================================================================
  // STOCK RESERVATIONS
  // =========================================================================

  @Get('reservations')
  @RequirePermissions('inventory:read')
  async listReservations(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'reservationNumber',
      'itemName',
      'reservedQty',
      'purpose',
      'referenceLabel',
      'status',
      'neededByDate',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) filter.warehouseId = { $in: whIds };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { reservationNumber: rx },
        { itemName: rx },
        { referenceLabel: rx },
        { purpose: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.reservationModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.reservationModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('reservations')
  @RequirePermissions('inventory:write')
  async createReservation(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const invId = asCleanString(body?.inventoryItemId, 64);
    const inv = Types.ObjectId.isValid(invId)
      ? await this.invModel
          .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...this.branchScope(auth) })
          .exec()
      : null;
    if (!inv) throw new BadRequestException('Select a valid inventory item.');
    const qty = Math.max(0.1, asPositiveNumber(body?.reservedQty, 1));
    const available = Math.max(0, inv.currentStock - (inv.reservedQty || 0));
    if (qty > available) {
      throw new BadRequestException(`Only ${available} ${inv.unit} available to reserve.`);
    }

    inv.reservedQty = Number(((inv.reservedQty || 0) + qty).toFixed(2));
    await inv.save();

    const reservationNumber = `RSV-2026-${Math.floor(100 + Math.random() * 899)}`;
    const allowedPurpose = [
      'Catering Event',
      'Production Batch',
      'VIP Banquet',
      'Order Hold',
    ] as const;
    const purpose = allowedPurpose.includes(body?.purpose as (typeof allowedPurpose)[number])
      ? (body.purpose as (typeof allowedPurpose)[number])
      : 'Catering Event';

    const created = await this.reservationModel.create({
      tenantId: tenantObj,
      warehouseId: inv.warehouseId,
      warehouseName: inv.warehouseName,
      reservationNumber,
      inventoryItemId: String(inv._id),
      itemName: inv.name,
      sku: inv.sku,
      reservedQty: qty,
      unit: inv.unit,
      purpose,
      referenceLabel: asCleanString(body?.referenceLabel, 120) || 'Scheduled Banquet',
      neededByDate: asCleanString(body?.neededByDate, 20) || new Date().toISOString().slice(0, 10),
      status: 'Active',
    });

    await this.appendLedger({
      tenantId: tenantObj,
      warehouseId: inv.warehouseId,
      warehouseName: inv.warehouseName,
      inventoryItemId: String(inv._id),
      itemName: inv.name,
      sku: inv.sku,
      movementType: 'Reservation',
      referenceNo: reservationNumber,
      qtyChange: 0,
      balanceAfter: inv.currentStock,
      unit: inv.unit,
      unitCost: inv.unitCost,
      reason: `Reserved ${qty} ${inv.unit} for ${purpose}: ${created.referenceLabel}`,
      performedBy: auth.name,
    });

    return created;
  }

  @Patch('reservations/:id')
  @RequirePermissions('inventory:write')
  async updateReservation(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Fulfilled' | 'Released' }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid reservation id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const resDoc = await this.reservationModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .exec();
    if (!resDoc) throw new NotFoundException('Reservation not found');
    const whIds = await this.getBranchWarehouseIds(auth);
    if (whIds && resDoc.warehouseId && !whIds.some((w) => String(w) === String(resDoc.warehouseId))) {
      throw new ForbiddenException('Stock reservation belongs to another branch.');
    }
    if (resDoc.status !== 'Active') return resDoc;

    const nextStatus = body?.status === 'Fulfilled' ? 'Fulfilled' : 'Released';
    resDoc.status = nextStatus;
    await resDoc.save();

    if (Types.ObjectId.isValid(resDoc.inventoryItemId)) {
      const inv = await this.invModel
        .findOne({ _id: new Types.ObjectId(resDoc.inventoryItemId), tenantId: tenantObj })
        .exec();
      if (inv) {
        inv.reservedQty = Math.max(
          0,
          Number(((inv.reservedQty || 0) - resDoc.reservedQty).toFixed(2))
        );
        if (nextStatus === 'Fulfilled') {
          inv.currentStock = Math.max(
            0,
            Number((inv.currentStock - resDoc.reservedQty).toFixed(2))
          );
          inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
        }
        await inv.save();

        await this.appendLedger({
          tenantId: tenantObj,
          warehouseId: inv.warehouseId,
          warehouseName: inv.warehouseName,
          inventoryItemId: String(inv._id),
          itemName: inv.name,
          sku: inv.sku,
          movementType: nextStatus === 'Fulfilled' ? 'Issue' : 'Release',
          referenceNo: resDoc.reservationNumber,
          qtyChange: nextStatus === 'Fulfilled' ? -resDoc.reservedQty : 0,
          balanceAfter: inv.currentStock,
          unit: inv.unit,
          unitCost: inv.unitCost,
          reason: `${nextStatus} stock reservation (${resDoc.referenceLabel})`,
          performedBy: auth.name,
        });
      }
    }
    return resDoc;
  }

  // =========================================================================
  // STOCK TRANSFERS
  // =========================================================================

  @Get('transfers')
  @RequirePermissions('inventory:read')
  async listTransfers(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'transferNumber',
      'fromWarehouseName',
      'toWarehouseName',
      'requestedBy',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const whIds = await this.getBranchWarehouseIds(auth, query.branchId);
    if (whIds) {
      filter.$or = [
        { fromWarehouseId: { $in: whIds.map(String) } },
        { toWarehouseId: { $in: whIds.map(String) } },
      ];
    }
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ transferNumber: rx }, { fromWarehouseName: rx }, { toWarehouseName: rx }];
    }
    const [items, total] = await Promise.all([
      this.transferModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.transferModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('transfers')
  @RequirePermissions('inventory:write')
  async createTransfer(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const fromId = asCleanString(body?.fromWarehouseId, 64);
    const toId = asCleanString(body?.toWarehouseId, 64);
    if (!Types.ObjectId.isValid(fromId) || !Types.ObjectId.isValid(toId) || fromId === toId) {
      throw new BadRequestException('Select distinct source and destination warehouses.');
    }
    const [fromWh, toWh] = await Promise.all([
      this.warehouseModel
        .findOne({ _id: new Types.ObjectId(fromId), tenantId: tenantObj })
        .lean()
        .exec(),
      this.warehouseModel
        .findOne({ _id: new Types.ObjectId(toId), tenantId: tenantObj })
        .lean()
        .exec(),
    ]);
    if (!fromWh || !toWh) throw new BadRequestException('Invalid warehouse selection.');

    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) throw new BadRequestException('Add at least one item to transfer.');

    const lines = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const invId = asCleanString(r.inventoryItemId, 64);
      const inv = Types.ObjectId.isValid(invId)
        ? await this.invModel.findById(invId).lean().exec()
        : null;
      if (!inv) continue;
      lines.push({
        inventoryItemId: String(inv._id),
        itemName: inv.name,
        sku: inv.sku,
        qty: Math.max(0.1, asPositiveNumber(r.qty, 1)),
        unit: inv.unit,
      });
    }

    return this.transferModel.create({
      tenantId: tenantObj,
      transferNumber: `TRF-2026-${Math.floor(100 + Math.random() * 899)}`,
      fromWarehouseId: String(fromWh._id),
      fromWarehouseName: fromWh.name,
      toWarehouseId: String(toWh._id),
      toWarehouseName: toWh.name,
      items: lines,
      requestedBy: auth.name,
      notes: asCleanString(body?.notes, 200),
      status: 'Requested',
    });
  }

  @Patch('transfers/:id')
  @RequirePermissions('inventory:write')
  async updateTransferStatus(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'In Transit' | 'Completed' | 'Cancelled' }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid transfer id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const trf = await this.transferModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .exec();
    if (!trf) throw new NotFoundException('Transfer not found');

    const nextStatus = body?.status ?? 'In Transit';
    if (trf.status === 'Completed' || trf.status === 'Cancelled') return trf;

    trf.status = nextStatus;
    await trf.save();

    if (nextStatus === 'Completed') {
      for (const line of trf.items) {
        if (!Types.ObjectId.isValid(line.inventoryItemId)) continue;
        const inv = await this.invModel
          .findOne({ _id: new Types.ObjectId(line.inventoryItemId), tenantId: tenantObj })
          .exec();
        if (!inv) continue;
        inv.warehouseId = new Types.ObjectId(trf.toWarehouseId);
        inv.warehouseName = trf.toWarehouseName;
        await inv.save();

        await this.appendLedger({
          tenantId: tenantObj,
          warehouseId: new Types.ObjectId(trf.fromWarehouseId),
          warehouseName: trf.fromWarehouseName,
          inventoryItemId: String(inv._id),
          itemName: inv.name,
          sku: inv.sku,
          movementType: 'Transfer Out',
          referenceNo: trf.transferNumber,
          qtyChange: -line.qty,
          balanceAfter: inv.currentStock,
          unit: inv.unit,
          unitCost: inv.unitCost,
          reason: `Transferred to ${trf.toWarehouseName}`,
          performedBy: auth.name,
        });
        await this.appendLedger({
          tenantId: tenantObj,
          warehouseId: new Types.ObjectId(trf.toWarehouseId),
          warehouseName: trf.toWarehouseName,
          inventoryItemId: String(inv._id),
          itemName: inv.name,
          sku: inv.sku,
          movementType: 'Transfer In',
          referenceNo: trf.transferNumber,
          qtyChange: line.qty,
          balanceAfter: inv.currentStock,
          unit: inv.unit,
          unitCost: inv.unitCost,
          reason: `Received from ${trf.fromWarehouseName}`,
          performedBy: auth.name,
        });
      }
    }

    return trf;
  }

  // =========================================================================
  // SUPPLIERS, PURCHASE ORDERS & FILES
  // =========================================================================

  @Get('suppliers')
  @RequirePermissions('procurement:read')
  async listSuppliers(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'name',
      'contactPerson',
      'email',
      'category',
      'paymentTerms',
      'createdAt',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { contactPerson: rx }, { category: rx }];
    }
    const [items, total] = await Promise.all([
      this.supplierModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.supplierModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('suppliers')
  @RequirePermissions('procurement:write')
  async createSupplier(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Supplier name is required.');
    return this.supplierModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      contactPerson: asCleanString(body?.contactPerson, 80),
      email: asCleanString(body?.email, 120),
      phone: asCleanString(body?.phone, 40),
      category: asCleanString(body?.category, 60) || 'General Produce',
      paymentTerms: asCleanString(body?.paymentTerms, 40) || 'Net 15',
    });
  }

  @Get('purchase-orders')
  @RequirePermissions('procurement:read')
  async listPurchaseOrders(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'poNumber',
      'supplierName',
      'expectedDate',
      'totalAmount',
      'status',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ poNumber: rx }, { supplierName: rx }];
    }
    const [items, total] = await Promise.all([
      this.poModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.poModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('purchase-orders')
  @RequirePermissions('procurement:write')
  async createPurchaseOrder(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const supplierName = asCleanString(body?.supplierName, 100);
    if (!supplierName) throw new BadRequestException('Supplier name is required.');
    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    const lines = rawLines.map(l => {
      const line = l as Record<string, unknown>;
      return {
        inventoryItemId: asCleanString(line.inventoryItemId, 64),
        itemName: asCleanString(line.itemName, 100) || 'Supply Item',
        qty: Math.max(1, asPositiveNumber(line.qty, 1)),
        unitCost: asPositiveNumber(line.unitCost, 10),
      };
    });
    const totalAmount = Number(lines.reduce((acc, l) => acc + l.qty * l.unitCost, 0).toFixed(2));
    const poNumber = `PO-2026-${Math.floor(100 + Math.random() * 899)}`;
    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body.branchId, 64);
    const po = await this.poModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId:
        effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
          ? new Types.ObjectId(effectiveBranchId)
          : undefined,
      poNumber,
      supplierName,
      lines,
      totalAmount,
      expectedDate: asCleanString(body?.expectedDate, 30) || '2026-12-05',
      status: 'Ordered',
    });

    await this.accountModel
      .findOneAndUpdate(
        { tenantId: new Types.ObjectId(auth.activeTenantId), code: '2010' },
        { $inc: { balance: totalAmount } }
      )
      .exec();

    return po;
  }

  @Patch('purchase-orders/:id/receive')
  @RequirePermissions('procurement:write')
  async receivePurchaseOrder(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid PO id');
    const po = await this.poModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!po) throw new NotFoundException('Purchase order not found');
    if (po.status === 'Received') return po;

    po.status = 'Received';
    await po.save();

    for (const line of po.lines) {
      if (line.inventoryItemId && Types.ObjectId.isValid(line.inventoryItemId)) {
        const inv = await this.invModel
          .findOne({ _id: new Types.ObjectId(line.inventoryItemId), tenantId: po.tenantId })
          .exec();
        if (inv) {
          inv.currentStock = Number((inv.currentStock + line.qty).toFixed(2));
          inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
          await inv.save();

          await this.appendLedger({
            tenantId: po.tenantId,
            warehouseId: inv.warehouseId,
            warehouseName: inv.warehouseName,
            inventoryItemId: String(inv._id),
            itemName: inv.name,
            sku: inv.sku,
            movementType: 'Receipt',
            referenceNo: po.poNumber,
            qtyChange: line.qty,
            balanceAfter: inv.currentStock,
            unit: inv.unit,
            unitCost: line.unitCost,
            reason: `PO receipt from ${po.supplierName}`,
            performedBy: auth.name,
          });
        }
      }
    }

    await this.accountModel
      .findOneAndUpdate(
        { tenantId: po.tenantId, code: '5000' },
        { $inc: { balance: po.totalAmount } }
      )
      .exec();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'RECEIVE',
      resource: 'PurchaseOrder',
      resourceId: po.poNumber,
      summary: `Received ${po.poNumber} from ${po.supplierName} and updated inventory stock`,
    });

    return po;
  }

  @Get('files')
  @RequirePermissions('files:read')
  async listFiles(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'originalName',
      'mimeType',
      'sizeBytes',
      'folder',
      'storageProvider',
      'uploadedBy',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const folder = asCleanString(query.category, 60);
    if (folder && folder !== 'All') filter.folder = folder;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ originalName: rx }, { folder: rx }, { mimeType: rx }];
    }
    const [items, total] = await Promise.all([
      this.fileModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.fileModel.countDocuments(filter).exec(),
    ]);
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      activeProvider: process.env.STORAGE_PROVIDER === 'cloud' ? 'cloud' : 'local',
    };
  }

  @Post('files/upload')
  @RequirePermissions('files:write')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage,
      limits: { fileSize: 10 * 1024 * 1024 },
    })
  )
  async uploadFile(
    @CurrentUser() auth: AuthenticatedContext,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { folder?: string; storageProvider?: string }
  ) {
    if (!file) throw new BadRequestException('Please select a file to upload.');
    const storageProvider = body?.storageProvider === 'cloud' ? 'cloud' : 'local';
    const created = await this.fileModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      originalName: asCleanString(file.originalname, 180) || file.filename,
      storedName: file.filename,
      mimeType: file.mimetype || 'application/octet-stream',
      sizeBytes: file.size,
      storageProvider,
      folder: asCleanString(body?.folder, 60) || 'Invoices & Menus',
      uploadedBy: auth.name,
      publicUrl: `/api/supply/files/download/${file.filename}`,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPLOAD',
      resource: 'FileAsset',
      resourceId: String(created._id),
      summary: `Uploaded ${created.originalName} (${Math.round(created.sizeBytes / 1024)} KB) via ${storageProvider} storage`,
    });

    return created;
  }

  @Get('files/download/:storedName')
  async downloadFile(@Param('storedName') storedName: string, @Res() res: Response) {
    const safeName = path.basename(storedName);
    const resolved = path.resolve(UPLOAD_ROOT, safeName);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(resolved)) {
      throw new NotFoundException('File not found');
    }
    res.sendFile(resolved);
  }

  @Delete('files/:id')
  @RequirePermissions('files:write')
  async deleteFile(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid file id');
    const doc = await this.fileModel
      .findOneAndDelete({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
      })
      .lean()
      .exec();
    if (doc) {
      const safeName = path.basename(doc.storedName);
      const resolved = path.resolve(UPLOAD_ROOT, safeName);
      if (resolved.startsWith(UPLOAD_ROOT + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    }
    return { ok: true };
  }
}

@Module({
  controllers: [SupplyController, ProcurementController],
})
export class SupplyModule {}
