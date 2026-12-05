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
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { ALL_PERMISSIONS, PERMISSION_CATALOG, RoleKey } from '@restro/shared';
import type { Response } from 'express';
import { type ClientSession, Connection, Model, Types } from 'mongoose';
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
import { RateLimit } from '../../common/rate-limit.guard.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  parsePaginationAndSort,
} from '../../common/security.ts';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  Branch,
  FinancialAccount,
  InventoryBatch,
  InventoryItem,
  InventoryLedgerEntry,
  PurchaseOrder,
  Role,
  StockAdjustment,
  StockCount,
  StockIssue,
  StockReceipt,
  StockReservation,
  StockTransfer,
  StoredFile,
  Supplier,
  User,
  Warehouse,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import { ProcurementController } from './procurement.controller.ts';

const ALLOWED_FILE_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.csv',
  '.txt',
  '.xls',
  '.xlsx',
  '.doc',
  '.docx',
  '.json',
  '.zip',
]);

const ALLOWED_FILE_MIME_PREFIXES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/csv',
  'text/plain',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.',
];

function parseStringArrayInput(raw: unknown, maxLen = 64): string[] {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((v) => asCleanString(v, maxLen)).filter(Boolean)));
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return Array.from(new Set(parsed.map((v) => asCleanString(v, maxLen)).filter(Boolean)));
        }
      } catch {
        // fall through to comma split
      }
    }
    return Array.from(
      new Set(
        trimmed
          .split(',')
          .map((v) => asCleanString(v, maxLen))
          .filter(Boolean)
      )
    );
  }
  return [];
}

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
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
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
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private canManageFileAcls(auth: AuthenticatedContext): boolean {
    return (
      auth.isSuperAdmin ||
      auth.permissions.includes('platform:manage') ||
      auth.roleKey === RoleKey.TENANT_OWNER ||
      auth.roleKey === RoleKey.TENANT_ADMIN
    );
  }

  private canUserAccessFile(
    doc: {
      tenantId?: Types.ObjectId | string;
      branchId?: Types.ObjectId | string;
      uploadedByUserId?: string;
      visibilityScope?: string;
      allowedRoleKeys?: string[];
      allowedUserIds?: string[];
      allowedPermissions?: string[];
    },
    auth: AuthenticatedContext
  ): boolean {
    if (!auth.isSuperAdmin && String(doc.tenantId) !== auth.activeTenantId) {
      return false;
    }
    if (this.canManageFileAcls(auth)) {
      return true;
    }
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      doc.branchId &&
      String(doc.branchId) !== auth.enforcedBranchId
    ) {
      return false;
    }
    if (doc.uploadedByUserId && doc.uploadedByUserId === auth.userId) {
      return true;
    }
    const scope = doc.visibilityScope || 'ALL_TENANT';
    if (scope === 'ADMINS_ONLY') {
      return false;
    }
    if (scope === 'ALL_TENANT') {
      return true;
    }
    if (scope === 'ROLE_AND_USER') {
      if ((doc.allowedUserIds || []).includes(auth.userId)) return true;
      if ((doc.allowedRoleKeys || []).includes(auth.roleKey)) return true;
      if ((doc.allowedPermissions || []).some((p) => auth.permissions.includes(p))) return true;
      return false;
    }
    return false;
  }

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

  private async appendLedger(
    params: {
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
    },
    dbSession?: ClientSession
  ) {
    await this.ledgerModel.create(
      [
        {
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
        },
      ],
      sessionOpts(dbSession)
    );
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
    const delta = Number(body?.delta) || 0;
    const reason = asCleanString(body?.reason, 80) || 'Quick count adjustment';
    const branchMatch = this.branchScope(auth);

    const item = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const doc = await this.invModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...branchMatch }, undefined, opts)
        .exec();
      if (!doc) throw new NotFoundException('Inventory item not found');

      doc.currentStock = Math.max(0, Number((doc.currentStock + delta).toFixed(2)));
      doc.status = doc.currentStock <= doc.reorderLevel ? 'Low Stock' : 'In Stock';
      await doc.save(opts);

      await this.appendLedger(
        {
          tenantId: tenantObj,
          warehouseId: doc.warehouseId,
          warehouseName: doc.warehouseName,
          inventoryItemId: String(doc._id),
          itemName: doc.name,
          sku: doc.sku,
          movementType: 'Adjustment',
          referenceNo: `ADJ-${Date.now().toString().slice(-5)}`,
          qtyChange: delta,
          balanceAfter: doc.currentStock,
          unit: doc.unit,
          unitCost: doc.unitCost,
          reason,
          performedBy: auth.name,
        },
        dbSession
      );
      return doc.toObject();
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
    const whIds = await this.getBranchWarehouseIds(auth);

    const { batch, wasteQty } = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const batchDoc = await this.batchModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, undefined, opts)
        .exec();
      if (!batchDoc) throw new NotFoundException('Batch not found');
      if (whIds && batchDoc.warehouseId && !whIds.some((w) => String(w) === String(batchDoc.warehouseId))) {
        throw new ForbiddenException('Batch belongs to another branch.');
      }
      const wasted = batchDoc.remainingQty;
      if (wasted <= 0) return { batch: batchDoc.toObject(), wasteQty: 0 };

      batchDoc.remainingQty = 0;
      batchDoc.status = 'Depleted';
      await batchDoc.save(opts);

      if (Types.ObjectId.isValid(batchDoc.inventoryItemId)) {
        const inv = await this.invModel
          .findOne({ _id: new Types.ObjectId(batchDoc.inventoryItemId), tenantId: tenantObj }, undefined, opts)
          .exec();
        if (inv) {
          inv.currentStock = Math.max(0, Number((inv.currentStock - wasted).toFixed(2)));
          inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
          await inv.save(opts);

          await this.appendLedger(
            {
              tenantId: tenantObj,
              warehouseId: batchDoc.warehouseId,
              warehouseName: batchDoc.warehouseName,
              inventoryItemId: String(inv._id),
              itemName: inv.name,
              sku: inv.sku,
              movementType: 'Batch Waste',
              referenceNo: batchDoc.batchNumber,
              qtyChange: -wasted,
              balanceAfter: inv.currentStock,
              unit: inv.unit,
              unitCost: inv.unitCost,
              reason: `Expired/spoiled batch write-off (${batchDoc.expiryDate})`,
              performedBy: auth.name,
            },
            dbSession
          );
        }
      }
      return { batch: batchDoc.toObject(), wasteQty: wasted };
    });

    if (wasteQty > 0) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'WRITE_OFF',
        resource: 'InventoryBatch',
        resourceId: batch.batchNumber,
        summary: `Wrote off ${wasteQty} ${batch.unit} of ${batch.itemName} (Batch ${batch.batchNumber})`,
      });
    }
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
    const qtyChange = Number(body?.qtyChange) || 0;
    if (qtyChange === 0) throw new BadRequestException('Adjustment quantity cannot be zero.');
    const allowed = ['Damage', 'Spoilage', 'Shrinkage', 'Correction', 'Found Stock'] as const;
    const adjustmentType = allowed.includes(body?.adjustmentType as (typeof allowed)[number])
      ? (body.adjustmentType as (typeof allowed)[number])
      : 'Correction';
    const adjustmentNumber = `ADJ-2026-${Math.floor(100 + Math.random() * 899)}`;
    const reason = asCleanString(body?.reason, 160) || adjustmentType;
    const branchMatch = this.branchScope(auth);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const inv = Types.ObjectId.isValid(invId)
        ? await this.invModel
            .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...branchMatch }, undefined, opts)
            .exec()
        : null;
      if (!inv) throw new BadRequestException('Select a valid inventory item.');

      inv.currentStock = Math.max(0, Number((inv.currentStock + qtyChange).toFixed(2)));
      inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
      await inv.save(opts);

      const [created] = await this.adjModel.create(
        [
          {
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
          },
        ],
        opts
      );

      await this.appendLedger(
        {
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
        },
        dbSession
      );

      return created!.toObject();
    });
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

    const countType =
      body?.countType === 'Full Physical' || body?.countType === 'Spot Check'
        ? body.countType
        : 'Cycle Count';
    const postImmediately = body?.status === 'Posted';
    const countNumber = `CNT-2026-${Math.floor(100 + Math.random() * 899)}`;

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      let warehouseName = asCleanString(body?.warehouseName, 80) || 'Main Walk-In Cooler';
      let warehouseId: Types.ObjectId | undefined;
      if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
        const wh = await this.warehouseModel.findById(String(body.warehouseId), undefined, opts).lean().exec();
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
          ? await this.invModel.findById(invId, undefined, opts).lean().exec()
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

      const [doc] = await this.countModel.create(
        [
          {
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
          },
        ],
        opts
      );

      if (postImmediately && doc) {
        await this.applyStockCountVariances(tenantObj, doc, auth.name, dbSession);
      }

      return doc!.toObject();
    });
  }

  @Patch('counts/:id/post')
  @RequirePermissions('inventory:write')
  async postCount(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid count id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const whIds = await this.getBranchWarehouseIds(auth);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const doc = await this.countModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, undefined, opts)
        .exec();
      if (!doc) throw new NotFoundException('Stock count not found');
      if (whIds && doc.warehouseId && !whIds.some((w) => String(w) === String(doc.warehouseId))) {
        throw new ForbiddenException('Stock count belongs to another branch.');
      }
      if (doc.status === 'Posted') return doc.toObject();
      doc.status = 'Posted';
      await doc.save(opts);
      await this.applyStockCountVariances(tenantObj, doc, auth.name, dbSession);
      return doc.toObject();
    });
  }

  private async applyStockCountVariances(
    tenantObj: Types.ObjectId,
    doc: StockCount,
    actorName: string,
    dbSession?: ClientSession
  ) {
    const opts = sessionOpts(dbSession);
    for (const line of doc.items) {
      if (!Types.ObjectId.isValid(line.inventoryItemId)) continue;
      const inv = await this.invModel
        .findOne({ _id: new Types.ObjectId(line.inventoryItemId), tenantId: tenantObj }, undefined, opts)
        .exec();
      if (!inv) continue;
      const variance = Number((line.countedQty - inv.currentStock).toFixed(2));
      inv.currentStock = Math.max(0, line.countedQty);
      inv.lastCountedAt = new Date();
      inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
      await inv.save(opts);

      if (variance !== 0) {
        await this.appendLedger(
          {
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
          },
          dbSession
        );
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
    const branchMatch = this.branchScope(auth);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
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
              .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...branchMatch }, undefined, opts)
              .exec()
          : null;
        if (!inv) continue;

        warehouseId = warehouseId ?? inv.warehouseId;
        warehouseName = inv.warehouseName || warehouseName;
        inv.currentStock = Math.max(0, Number((inv.currentStock - qty).toFixed(2)));
        inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
        await inv.save(opts);

        totalValue += qty * inv.unitCost;
        lines.push({
          inventoryItemId: String(inv._id),
          itemName: inv.name,
          sku: inv.sku,
          qty,
          unit: inv.unit,
          unitCost: inv.unitCost,
        });

        await this.appendLedger(
          {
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
          },
          dbSession
        );
      }

      const [created] = await this.issueModel.create(
        [
          {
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
          },
        ],
        opts
      );
      return created!.toObject();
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
    const branchMatch = this.branchScope(auth);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      let warehouseId: Types.ObjectId | undefined;
      let warehouseName = asCleanString(body?.warehouseName, 80) || 'Main Walk-In Cooler';
      if (body.warehouseId && Types.ObjectId.isValid(String(body.warehouseId))) {
        const wh = await this.warehouseModel.findById(String(body.warehouseId), undefined, opts).lean().exec();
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
              .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...branchMatch }, undefined, opts)
              .exec()
          : null;
        if (!inv) continue;

        const unitCost =
          r.unitCost !== undefined ? asPositiveNumber(r.unitCost, inv.unitCost) : inv.unitCost;
        inv.currentStock = Number((inv.currentStock + qty).toFixed(2));
        inv.unitCost = unitCost;
        inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
        await inv.save(opts);

        const batchNumber = asCleanString(r.batchNumber, 40);
        const expiryDate = asCleanString(r.expiryDate, 20);
        if (batchNumber && expiryDate) {
          await this.batchModel.create(
            [
              {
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
              },
            ],
            opts
          );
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

        await this.appendLedger(
          {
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
          },
          dbSession
        );
      }

      const [created] = await this.receiptModel.create(
        [
          {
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
          },
        ],
        opts
      );
      return created!.toObject();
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
    const qty = Math.max(0.1, asPositiveNumber(body?.reservedQty, 1));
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
    const branchMatch = this.branchScope(auth);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const inv = Types.ObjectId.isValid(invId)
        ? await this.invModel
            .findOne({ _id: new Types.ObjectId(invId), tenantId: tenantObj, ...branchMatch }, undefined, opts)
            .exec()
        : null;
      if (!inv) throw new BadRequestException('Select a valid inventory item.');
      const available = Math.max(0, inv.currentStock - (inv.reservedQty || 0));
      if (qty > available) {
        throw new BadRequestException(`Only ${available} ${inv.unit} available to reserve.`);
      }

      inv.reservedQty = Number(((inv.reservedQty || 0) + qty).toFixed(2));
      await inv.save(opts);

      const [created] = await this.reservationModel.create(
        [
          {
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
          },
        ],
        opts
      );

      await this.appendLedger(
        {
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
          reason: `Reserved ${qty} ${inv.unit} for ${purpose}: ${created!.referenceLabel}`,
          performedBy: auth.name,
        },
        dbSession
      );

      return created!.toObject();
    });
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
    const whIds = await this.getBranchWarehouseIds(auth);
    const nextStatus = body?.status === 'Fulfilled' ? 'Fulfilled' : 'Released';

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const resDoc = await this.reservationModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, undefined, opts)
        .exec();
      if (!resDoc) throw new NotFoundException('Reservation not found');
      if (whIds && resDoc.warehouseId && !whIds.some((w) => String(w) === String(resDoc.warehouseId))) {
        throw new ForbiddenException('Stock reservation belongs to another branch.');
      }
      if (resDoc.status !== 'Active') return resDoc.toObject();

      resDoc.status = nextStatus;
      await resDoc.save(opts);

      if (Types.ObjectId.isValid(resDoc.inventoryItemId)) {
        const inv = await this.invModel
          .findOne({ _id: new Types.ObjectId(resDoc.inventoryItemId), tenantId: tenantObj }, undefined, opts)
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
          await inv.save(opts);

          await this.appendLedger(
            {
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
            },
            dbSession
          );
        }
      }
      return resDoc.toObject();
    });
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
    const nextStatus = body?.status ?? 'In Transit';

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const trf = await this.transferModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, undefined, opts)
        .exec();
      if (!trf) throw new NotFoundException('Transfer not found');
      if (trf.status === 'Completed' || trf.status === 'Cancelled') return trf.toObject();

      trf.status = nextStatus;
      await trf.save(opts);

      if (nextStatus === 'Completed') {
        for (const line of trf.items) {
          if (!Types.ObjectId.isValid(line.inventoryItemId)) continue;
          const inv = await this.invModel
            .findOne({ _id: new Types.ObjectId(line.inventoryItemId), tenantId: tenantObj }, undefined, opts)
            .exec();
          if (!inv) continue;
          inv.warehouseId = new Types.ObjectId(trf.toWarehouseId);
          inv.warehouseName = trf.toWarehouseName;
          await inv.save(opts);

          await this.appendLedger(
            {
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
            },
            dbSession
          );
          await this.appendLedger(
            {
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
            },
            dbSession
          );
        }
      }
      return trf.toObject();
    });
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

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const [po] = await this.poModel.create(
        [
          {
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
          },
        ],
        opts
      );

      await this.accountModel
        .findOneAndUpdate(
          { tenantId: new Types.ObjectId(auth.activeTenantId), code: '2010' },
          { $inc: { balance: totalAmount } },
          opts
        )
        .exec();

      return po!.toObject();
    });
  }

  @Patch('purchase-orders/:id/receive')
  @RequirePermissions('procurement:write')
  async receivePurchaseOrder(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid PO id');
    const branchMatch = this.branchScope(auth);

    const { po, wasAlreadyReceived } = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const poDoc = await this.poModel
        .findOne(
          {
            _id: new Types.ObjectId(id),
            tenantId: new Types.ObjectId(auth.activeTenantId),
            ...branchMatch,
          },
          undefined,
          opts
        )
        .exec();
      if (!poDoc) throw new NotFoundException('Purchase order not found');
      if (poDoc.status === 'Received') return { po: poDoc.toObject(), wasAlreadyReceived: true };

      poDoc.status = 'Received';
      await poDoc.save(opts);

      for (const line of poDoc.lines) {
        if (line.inventoryItemId && Types.ObjectId.isValid(line.inventoryItemId)) {
          const inv = await this.invModel
            .findOne({ _id: new Types.ObjectId(line.inventoryItemId), tenantId: poDoc.tenantId }, undefined, opts)
            .exec();
          if (inv) {
            inv.currentStock = Number((inv.currentStock + line.qty).toFixed(2));
            inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
            await inv.save(opts);

            await this.appendLedger(
              {
                tenantId: poDoc.tenantId,
                warehouseId: inv.warehouseId,
                warehouseName: inv.warehouseName,
                inventoryItemId: String(inv._id),
                itemName: inv.name,
                sku: inv.sku,
                movementType: 'Receipt',
                referenceNo: poDoc.poNumber,
                qtyChange: line.qty,
                balanceAfter: inv.currentStock,
                unit: inv.unit,
                unitCost: line.unitCost,
                reason: `PO receipt from ${poDoc.supplierName}`,
                performedBy: auth.name,
              },
              dbSession
            );
          }
        }
      }

      await this.accountModel
        .findOneAndUpdate(
          { tenantId: poDoc.tenantId, code: '5000' },
          { $inc: { balance: poDoc.totalAmount } },
          opts
        )
        .exec();

      return { po: poDoc.toObject(), wasAlreadyReceived: false };
    });

    if (!wasAlreadyReceived) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'RECEIVE',
        resource: 'PurchaseOrder',
        resourceId: po.poNumber,
        summary: `Received ${po.poNumber} from ${po.supplierName} and updated inventory stock`,
      });
    }

    return po;
  }

  @Get('files/access-options')
  @RequirePermissions('files:read')
  async getFileAccessOptions(@CurrentUser() auth: AuthenticatedContext) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const [roles, users, branches] = await Promise.all([
      this.roleModel
        .find({ tenantId: tenantObj })
        .select('key name isSystem')
        .sort({ isSystem: -1, name: 1 })
        .lean()
        .exec(),
      this.userModel
        .find({ tenantId: tenantObj, isActive: true })
        .select('name email roleKey branchId')
        .sort({ name: 1 })
        .lean()
        .exec(),
      this.branchModel
        .find({ tenantId: tenantObj })
        .select('name code isFlagship')
        .sort({ isFlagship: -1, name: 1 })
        .lean()
        .exec(),
    ]);

    return {
      canManageAccess: this.canManageFileAcls(auth),
      roles: roles.map((r) => ({ key: r.key, name: r.name, isSystem: r.isSystem })),
      users: users.map((u) => ({
        _id: String(u._id),
        name: u.name,
        email: u.email,
        roleKey: u.roleKey,
        branchId: u.branchId ? String(u.branchId) : undefined,
      })),
      branches: branches.map((b) => ({
        _id: String(b._id),
        name: b.name,
        code: b.code,
        isFlagship: b.isFlagship,
      })),
      permissions: PERMISSION_CATALOG.map((p) => ({
        key: p.key,
        label: p.label,
        module: p.module,
      })),
    };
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
      'visibilityScope',
    ]);
    const andClauses: Array<Record<string, unknown>> = [
      { tenantId: new Types.ObjectId(auth.activeTenantId) },
    ];

    const folder = asCleanString(query.category, 60);
    if (folder && folder !== 'All') andClauses.push({ folder });

    const reqBranchId = asCleanString(query.branchId, 64);
    if (reqBranchId && reqBranchId !== 'ALL' && Types.ObjectId.isValid(reqBranchId)) {
      if (this.canManageFileAcls(auth)) {
        andClauses.push({ branchId: new Types.ObjectId(reqBranchId) });
      } else {
        andClauses.push({
          $or: [
            { branchId: new Types.ObjectId(reqBranchId) },
            { branchId: null },
            { branchId: { $exists: false } },
          ],
        });
      }
    } else if (!auth.hasAllBranchAccess && auth.enforcedBranchId && Types.ObjectId.isValid(auth.enforcedBranchId)) {
      andClauses.push({
        $or: [
          { branchId: new Types.ObjectId(auth.enforcedBranchId) },
          { branchId: null },
          { branchId: { $exists: false } },
        ],
      });
    }

    if (!this.canManageFileAcls(auth)) {
      const aclOr: Array<Record<string, unknown>> = [
        { visibilityScope: { $in: ['ALL_TENANT', null, ''] } },
        { visibilityScope: { $exists: false } },
        { uploadedByUserId: auth.userId },
        { visibilityScope: 'ROLE_AND_USER', allowedUserIds: auth.userId },
        { visibilityScope: 'ROLE_AND_USER', allowedRoleKeys: auth.roleKey },
      ];
      if (auth.permissions.length > 0) {
        aclOr.push({
          visibilityScope: 'ROLE_AND_USER',
          allowedPermissions: { $in: auth.permissions },
        });
      }
      andClauses.push({ $or: aclOr });
    }

    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      andClauses.push({
        $or: [{ originalName: rx }, { folder: rx }, { mimeType: rx }, { branchName: rx }],
      });
    }

    const filter = andClauses.length === 1 ? andClauses[0]! : { $and: andClauses };
    const [items, total] = await Promise.all([
      this.fileModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.fileModel.countDocuments(filter).exec(),
    ]);
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      activeProvider: process.env.STORAGE_PROVIDER === 'cloud' ? 'cloud' : 'local',
      canManageAccess: this.canManageFileAcls(auth),
    };
  }

  @Post('files/upload')
  @RequirePermissions('files:write')
  @RateLimit({ bucket: 'files', limit: 40, windowSeconds: 60 })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage,
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const mime = (file.mimetype || '').toLowerCase();
        const extAllowed = ALLOWED_FILE_EXTENSIONS.has(ext);
        const mimeAllowed =
          mime === 'application/octet-stream' ||
          ALLOWED_FILE_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));
        if (!extAllowed || !mimeAllowed) {
          cb(
            new BadRequestException(
              'Unsupported file type. Allowed formats: PDF, PNG, JPG, WEBP, GIF, CSV, TXT, XLS/XLSX, DOC/DOCX, JSON, ZIP.'
            ),
            false
          );
          return;
        }
        cb(null, true);
      },
    })
  )
  async uploadFile(
    @CurrentUser() auth: AuthenticatedContext,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body()
    body: {
      folder?: string;
      storageProvider?: string;
      branchId?: string;
      visibilityScope?: string;
      allowedRoleKeys?: unknown;
      allowedUserIds?: unknown;
      allowedPermissions?: unknown;
    }
  ) {
    if (!file) throw new BadRequestException('Please select a file to upload.');

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const canManageAcls = this.canManageFileAcls(auth);

    let resolvedBranchId: Types.ObjectId | undefined;
    let resolvedBranchName = '';
    const requestedBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64) || auth.branchId || '';

    if (requestedBranchId && requestedBranchId !== 'ALL' && Types.ObjectId.isValid(requestedBranchId)) {
      const branch = await this.branchModel
        .findOne({ _id: new Types.ObjectId(requestedBranchId), tenantId: tenantObj })
        .select('name')
        .lean()
        .exec();
      if (branch) {
        resolvedBranchId = branch._id as Types.ObjectId;
        resolvedBranchName = branch.name;
      }
    }

    let visibilityScope: 'ALL_TENANT' | 'ROLE_AND_USER' | 'ADMINS_ONLY' = 'ALL_TENANT';
    let allowedRoleKeys: string[] = [];
    let allowedUserIds: string[] = [];
    let allowedPermissions: string[] = [];

    if (canManageAcls) {
      if (body?.visibilityScope === 'ADMINS_ONLY' || body?.visibilityScope === 'ROLE_AND_USER') {
        visibilityScope = body.visibilityScope;
      }
      if (visibilityScope === 'ROLE_AND_USER') {
        allowedRoleKeys = parseStringArrayInput(body?.allowedRoleKeys, 60);
        allowedUserIds = parseStringArrayInput(body?.allowedUserIds, 64).filter((id) =>
          Types.ObjectId.isValid(id)
        );
        const validPerms = new Set<string>(ALL_PERMISSIONS);
        allowedPermissions = parseStringArrayInput(body?.allowedPermissions, 60).filter((p) =>
          validPerms.has(p)
        );
      }
    }

    const storageProvider = body?.storageProvider === 'cloud' ? 'cloud' : 'local';
    const created = await this.fileModel.create({
      tenantId: tenantObj,
      branchId: resolvedBranchId,
      branchName: resolvedBranchName,
      originalName: asCleanString(file.originalname, 180) || file.filename,
      storedName: file.filename,
      mimeType: file.mimetype || 'application/octet-stream',
      sizeBytes: file.size,
      storageProvider,
      folder: asCleanString(body?.folder, 60) || 'Invoices & Menus',
      uploadedBy: auth.name,
      uploadedByUserId: auth.userId,
      visibilityScope,
      allowedRoleKeys,
      allowedUserIds,
      allowedPermissions,
      publicUrl: `/api/supply/files/download/${file.filename}`,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPLOAD',
      resource: 'FileAsset',
      resourceId: String(created._id),
      summary: `Uploaded ${created.originalName} (${Math.round(created.sizeBytes / 1024)} KB, scope: ${visibilityScope})`,
    });

    return created;
  }

  @Patch('files/:id/access')
  @RequirePermissions('files:write')
  async updateFileAccess(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      folder?: string;
      branchId?: string;
      visibilityScope?: 'ALL_TENANT' | 'ROLE_AND_USER' | 'ADMINS_ONLY';
      allowedRoleKeys?: unknown;
      allowedUserIds?: unknown;
      allowedPermissions?: unknown;
    }
  ) {
    if (!this.canManageFileAcls(auth)) {
      throw new ForbiddenException(
        'Only Tenant Owners and Tenant Admins can configure file access policies.'
      );
    }
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid file id');

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const doc = await this.fileModel.findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }).exec();
    if (!doc) throw new NotFoundException('File asset not found.');

    if (body?.folder !== undefined) {
      const folder = asCleanString(body.folder, 60);
      if (folder) doc.folder = folder;
    }

    if (body?.branchId !== undefined) {
      const rawBranchId = asCleanString(body.branchId, 64);
      if (!rawBranchId || rawBranchId === 'ALL') {
        doc.branchId = undefined;
        doc.branchName = '';
      } else if (Types.ObjectId.isValid(rawBranchId)) {
        const branch = await this.branchModel
          .findOne({ _id: new Types.ObjectId(rawBranchId), tenantId: tenantObj })
          .select('name')
          .lean()
          .exec();
        if (!branch) throw new BadRequestException('Target branch not found in workspace.');
        doc.branchId = branch._id as Types.ObjectId;
        doc.branchName = branch.name;
      }
    }

    if (
      body?.visibilityScope === 'ALL_TENANT' ||
      body?.visibilityScope === 'ROLE_AND_USER' ||
      body?.visibilityScope === 'ADMINS_ONLY'
    ) {
      doc.visibilityScope = body.visibilityScope;
    }

    if (doc.visibilityScope === 'ROLE_AND_USER') {
      if (body?.allowedRoleKeys !== undefined) {
        doc.allowedRoleKeys = parseStringArrayInput(body.allowedRoleKeys, 60);
      }
      if (body?.allowedUserIds !== undefined) {
        doc.allowedUserIds = parseStringArrayInput(body.allowedUserIds, 64).filter((uid) =>
          Types.ObjectId.isValid(uid)
        );
      }
      if (body?.allowedPermissions !== undefined) {
        const validPerms = new Set<string>(ALL_PERMISSIONS);
        doc.allowedPermissions = parseStringArrayInput(body.allowedPermissions, 60).filter((p) =>
          validPerms.has(p)
        );
      }
    } else {
      doc.allowedRoleKeys = [];
      doc.allowedUserIds = [];
      doc.allowedPermissions = [];
    }

    await doc.save();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'FileAccessControl',
      resourceId: id,
      summary: `Updated access policy for ${doc.originalName} (${doc.visibilityScope})`,
    });

    return doc.toObject();
  }

  @Get('files/download/:storedName')
  @RequirePermissions('files:read')
  @RateLimit({ bucket: 'files', limit: 80, windowSeconds: 60 })
  async downloadFile(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('storedName') storedName: string,
    @Res() res: Response
  ) {
    const safeName = path.basename(asCleanString(storedName, 160));
    if (!safeName) throw new NotFoundException('File not found');

    const docFilter: Record<string, unknown> = { storedName: safeName };
    if (!auth.isSuperAdmin) {
      docFilter.tenantId = new Types.ObjectId(auth.activeTenantId);
    }

    const doc = await this.fileModel.findOne(docFilter).lean().exec();
    if (!doc) {
      throw new NotFoundException('File record not found');
    }

    if (!this.canUserAccessFile(doc, auth)) {
      throw new ForbiddenException('You do not have permission to access or download this file.');
    }

    const resolved = path.resolve(UPLOAD_ROOT, safeName);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(resolved)) {
      throw new NotFoundException('File not found on storage volume');
    }

    const cleanDownloadName = (doc.originalName || safeName)
      .replace(/["\\\r\n]/g, '_')
      .slice(0, 180);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${cleanDownloadName}"`);
    res.sendFile(resolved);
  }

  @Delete('files/:id')
  @RequirePermissions('files:write')
  async deleteFile(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid file id');
    const doc = await this.fileModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
      })
      .lean()
      .exec();
    if (!doc) throw new NotFoundException('File record not found');

    if (!this.canManageFileAcls(auth) && doc.uploadedByUserId !== auth.userId) {
      throw new ForbiddenException('Only admins or the file uploader can delete this file.');
    }

    await this.fileModel
      .deleteOne({ _id: doc._id, tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();

    const safeName = path.basename(doc.storedName);
    const resolved = path.resolve(UPLOAD_ROOT, safeName);
    if (resolved.startsWith(UPLOAD_ROOT + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'FileAsset',
      resourceId: id,
      summary: `Deleted file ${doc.originalName}`,
    });

    return { ok: true };
  }
}

@Module({
  controllers: [SupplyController, ProcurementController],
})
export class SupplyModule {}
