import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { AuthGuard, type AuthenticatedContext, CurrentUser, RequirePermissions } from '../../common/auth.guard.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  parsePaginationAndSort,
} from '../../common/security.ts';
import {
  FinancialAccount,
  InventoryItem,
  PurchaseOrder,
  StoredFile,
  Supplier,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    cb(null, UPLOAD_ROOT);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

@Controller('api/supply')
@UseGuards(AuthGuard)
export class SupplyController {
  constructor(
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(Supplier.name)) private readonly supplierModel: Model<Supplier>,
    @Inject(getModelToken(PurchaseOrder.name)) private readonly poModel: Model<PurchaseOrder>,
    @Inject(getModelToken(StoredFile.name)) private readonly fileModel: Model<StoredFile>,
    @Inject(getModelToken(FinancialAccount.name)) private readonly accountModel: Model<FinancialAccount>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
  ) {}

  @Get('inventory')
  @RequirePermissions('inventory:read')
  async listInventory(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['name', 'sku', 'currentStock', 'unitCost', 'status']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const branchId = asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = new Types.ObjectId(branchId);
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const category = asCleanString(query.category, 60);
    if (category && category !== 'All') filter.category = category;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { sku: rx }, { supplierName: rx }, { category: rx }];
    }
    const [items, total] = await Promise.all([
      this.invModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.invModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('inventory')
  @RequirePermissions('inventory:write')
  async createInventoryItem(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Ingredient/item name is required.');
    const currentStock = asPositiveNumber(body?.currentStock, 0);
    const reorderLevel = asPositiveNumber(body?.reorderLevel, 10);
    return this.invModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: body.branchId && Types.ObjectId.isValid(String(body.branchId)) ? new Types.ObjectId(String(body.branchId)) : undefined,
      name,
      sku: asCleanString(body?.sku, 40) || `INV-${Date.now().toString().slice(-5)}`,
      category: asCleanString(body?.category, 60) || 'Produce',
      unit: asCleanString(body?.unit, 20) || 'kg',
      currentStock,
      reorderLevel,
      unitCost: asPositiveNumber(body?.unitCost, 1),
      supplierName: asCleanString(body?.supplierName, 100),
      status: currentStock <= reorderLevel ? 'Low Stock' : 'In Stock',
    });
  }

  @Patch('inventory/:id/adjust')
  @RequirePermissions('inventory:write')
  async adjustStock(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { delta?: number; reason?: string },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid inventory id');
    const item = await this.invModel.findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    if (!item) throw new NotFoundException('Inventory item not found');

    const delta = Number(body?.delta) || 0;
    item.currentStock = Math.max(0, Number((item.currentStock + delta).toFixed(2)));
    item.status = item.currentStock <= item.reorderLevel ? 'Low Stock' : 'In Stock';
    await item.save();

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
      summary: `Adjusted ${item.name} by ${delta >= 0 ? '+' : ''}${delta} ${item.unit} (${asCleanString(body?.reason, 80) || 'Manual count'})`,
    });
    return item;
  }

  @Get('suppliers')
  @RequirePermissions('procurement:read')
  async listSuppliers(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['name', 'category', 'createdAt']);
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
  async createSupplier(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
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
  async listPurchaseOrders(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['createdAt', 'poNumber', 'totalAmount', 'status']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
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
  async createPurchaseOrder(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const supplierName = asCleanString(body?.supplierName, 100);
    if (!supplierName) throw new BadRequestException('Supplier name is required.');
    const rawLines = Array.isArray(body?.lines) ? body.lines : [];
    const lines = rawLines.map((l) => {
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
    const po = await this.poModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: body.branchId && Types.ObjectId.isValid(String(body.branchId)) ? new Types.ObjectId(String(body.branchId)) : undefined,
      poNumber,
      supplierName,
      lines,
      totalAmount,
      expectedDate: asCleanString(body?.expectedDate, 30) || '2026-12-05',
      status: 'Ordered',
    });

    await this.accountModel.findOneAndUpdate(
      { tenantId: new Types.ObjectId(auth.activeTenantId), code: '2010' },
      { $inc: { balance: totalAmount } },
    ).exec();

    return po;
  }

  @Patch('purchase-orders/:id/receive')
  @RequirePermissions('procurement:write')
  async receivePurchaseOrder(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid PO id');
    const po = await this.poModel.findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    if (!po) throw new NotFoundException('Purchase order not found');
    if (po.status === 'Received') return po;

    po.status = 'Received';
    await po.save();

    for (const line of po.lines) {
      if (line.inventoryItemId && Types.ObjectId.isValid(line.inventoryItemId)) {
        const inv = await this.invModel.findOne({ _id: new Types.ObjectId(line.inventoryItemId), tenantId: po.tenantId }).exec();
        if (inv) {
          inv.currentStock = Number((inv.currentStock + line.qty).toFixed(2));
          inv.status = inv.currentStock <= inv.reorderLevel ? 'Low Stock' : 'In Stock';
          await inv.save();
        }
      }
    }

    await this.accountModel.findOneAndUpdate(
      { tenantId: po.tenantId, code: '5000' },
      { $inc: { balance: po.totalAmount } },
    ).exec();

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
  async listFiles(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['createdAt', 'originalName', 'sizeBytes', 'folder']);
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
    return { items, meta: buildPaginationMeta(page, limit, total), activeProvider: process.env.STORAGE_PROVIDER === 'cloud' ? 'cloud' : 'local' };
  }

  @Post('files/upload')
  @RequirePermissions('files:write')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage,
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async uploadFile(
    @CurrentUser() auth: AuthenticatedContext,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { folder?: string; storageProvider?: string },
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
    const doc = await this.fileModel.findOneAndDelete({
      _id: new Types.ObjectId(id),
      tenantId: new Types.ObjectId(auth.activeTenantId),
    }).lean().exec();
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
  controllers: [SupplyController],
})
export class SupplyModule {}
