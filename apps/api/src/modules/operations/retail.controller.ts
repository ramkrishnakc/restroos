import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { Connection, Model, Types } from 'mongoose';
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
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  MenuItem,
  PosOrder,
  RetailBrand,
  RetailBundle,
  RetailLayoutZone,
  RetailReturn,
  RetailSerial,
  RetailServiceTicket,
  RetailSetting,
  RetailWarranty,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/retail')
@UseGuards(AuthGuard)
export class RetailController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(MenuItem.name)) private readonly menuModel: Model<MenuItem>,
    @Inject(getModelToken(RetailBrand.name)) private readonly brandModel: Model<RetailBrand>,
    @Inject(getModelToken(RetailBundle.name)) private readonly bundleModel: Model<RetailBundle>,
    @Inject(getModelToken(RetailLayoutZone.name))
    private readonly layoutModel: Model<RetailLayoutZone>,
    @Inject(getModelToken(RetailSerial.name)) private readonly serialModel: Model<RetailSerial>,
    @Inject(getModelToken(RetailReturn.name)) private readonly returnModel: Model<RetailReturn>,
    @Inject(getModelToken(RetailServiceTicket.name))
    private readonly serviceModel: Model<RetailServiceTicket>,
    @Inject(getModelToken(RetailWarranty.name))
    private readonly warrantyModel: Model<RetailWarranty>,
    @Inject(getModelToken(RetailSetting.name)) private readonly settingModel: Model<RetailSetting>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown): Record<string, unknown> {
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(queryBranchId, 64);
    return bId && Types.ObjectId.isValid(bId) ? { branchId: new Types.ObjectId(bId) } : {};
  }

  @Get('dashboard')
  @RequirePermissions('pos:read')
  async getDashboard(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') branchId?: string
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth, branchId);
    const [products, brands, bundles, zones, serials, returns, services, warranties] =
      await Promise.all([
        this.menuModel.find({ tenantId: tenantObj, itemType: 'retail' }).lean().exec(),
        this.brandModel.find({ tenantId: tenantObj }).lean().exec(),
        this.bundleModel.find({ tenantId: tenantObj }).lean().exec(),
        this.layoutModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.serialModel.find({ tenantId: tenantObj }).lean().exec(),
        this.returnModel.find({ tenantId: tenantObj }).sort({ createdAt: -1 }).lean().exec(),
        this.serviceModel.find({ tenantId: tenantObj }).sort({ createdAt: -1 }).lean().exec(),
        this.warrantyModel.find({ tenantId: tenantObj }).sort({ createdAt: -1 }).lean().exec(),
      ]);

    const totalValuation = Number(
      products.reduce((s, p) => s + (p.stockQty || 0) * (p.cost || 0), 0).toFixed(2)
    );
    const potentialRetailValue = Number(
      products.reduce((s, p) => s + (p.stockQty || 0) * (p.price || 0), 0).toFixed(2)
    );
    const lowStockProducts = products.filter(p => (p.stockQty ?? 0) <= 10);

    const categoryMap = new Map<
      string,
      { category: string; count: number; stockUnits: number; retailValue: number }
    >();
    for (const p of products) {
      const cat = p.category || 'General Retail';
      const entry = categoryMap.get(cat) ?? {
        category: cat,
        count: 0,
        stockUnits: 0,
        retailValue: 0,
      };
      entry.count += 1;
      entry.stockUnits += p.stockQty || 0;
      entry.retailValue = Number(
        (entry.retailValue + (p.stockQty || 0) * (p.price || 0)).toFixed(2)
      );
      categoryMap.set(cat, entry);
    }

    return {
      summary: {
        totalProducts: products.length,
        totalUnitsInStock: products.reduce((s, p) => s + (p.stockQty || 0), 0),
        totalValuation,
        potentialRetailValue,
        lowStockCount: lowStockProducts.length,
        activeBrands: brands.filter(b => b.isActive).length,
        activeBundles: bundles.filter(b => b.isActive).length,
        layoutZonesCount: zones.length,
        serialsInStock: serials.filter(s => s.status === 'In Stock').length,
        serialsSold: serials.filter(s => s.status === 'Sold').length,
        openReturns: returns.filter(r => r.status === 'Requested' || r.status === 'Approved')
          .length,
        openServices: services.filter(s => s.status !== 'Completed').length,
        activeWarranties: warranties.filter(w => w.status === 'Active' || w.status === 'Claim Open')
          .length,
        openWarrantyClaims: warranties.filter(w => w.status === 'Claim Open').length,
      },
      categoryBreakdown: Array.from(categoryMap.values()),
      lowStockProducts: lowStockProducts.slice(0, 6),
      recentReturns: returns.slice(0, 5),
      recentServices: services.slice(0, 5),
    };
  }

  // --- BRANDS ---
  @Get('brands')
  @RequirePermissions('pos:read')
  async listBrands(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'code', 'country', 'website', 'isActive', 'createdAt'],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { country: rx }, { supportContact: rx }];
    }
    const [items, total] = await Promise.all([
      this.brandModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.brandModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('brands')
  @RequirePermissions('pos:write')
  async createBrand(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Brand name is required.');
    return this.brandModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 20) || name.slice(0, 3).toUpperCase(),
      country: asCleanString(body?.country, 60),
      website: asCleanString(body?.website, 160),
      supportContact: asCleanString(body?.supportContact, 120),
      description: asCleanString(body?.description, 240),
      isActive: body?.isActive !== false,
    });
  }

  @Patch('brands/:id')
  @RequirePermissions('pos:write')
  async updateBrand(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid brand id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.code !== undefined) update.code = asCleanString(body.code, 20);
    if (body.country !== undefined) update.country = asCleanString(body.country, 60);
    if (body.website !== undefined) update.website = asCleanString(body.website, 160);
    if (body.supportContact !== undefined)
      update.supportContact = asCleanString(body.supportContact, 120);
    if (body.description !== undefined) update.description = asCleanString(body.description, 240);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    return this.brandModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('brands/:id')
  @RequirePermissions('pos:write')
  async deleteBrand(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid brand id');
    await this.brandModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- BUNDLES ---
  @Get('bundles')
  @RequirePermissions('pos:read')
  async listBundles(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'name', 'sku', 'bundlePrice', 'compareAtPrice', 'isActive'],
      'createdAt',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { sku: rx }, { description: rx }];
    }
    const [items, total] = await Promise.all([
      this.bundleModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.bundleModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('bundles')
  @RequirePermissions('pos:write')
  async createBundle(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Bundle name is required.');
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const items = rawItems.map(raw => {
      const r = raw as Record<string, unknown>;
      return {
        menuItemId: asCleanString(r.menuItemId, 64),
        itemName: asCleanString(r.itemName, 100),
        sku: asCleanString(r.sku, 40),
        qty: Math.max(1, asPositiveNumber(r.qty, 1)),
      };
    });
    return this.bundleModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      sku: asCleanString(body?.sku, 40) || `BND-${Date.now().toString().slice(-4)}`,
      bundlePrice: asPositiveNumber(body?.bundlePrice, 50),
      compareAtPrice: asPositiveNumber(body?.compareAtPrice, 65),
      items,
      description: asCleanString(body?.description, 240),
      imageUrl: asCleanString(body?.imageUrl, 300),
      isActive: body?.isActive !== false,
    });
  }

  @Patch('bundles/:id')
  @RequirePermissions('pos:write')
  async updateBundle(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid bundle id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 100);
    if (body.bundlePrice !== undefined) update.bundlePrice = asPositiveNumber(body.bundlePrice, 0);
    if (body.compareAtPrice !== undefined)
      update.compareAtPrice = asPositiveNumber(body.compareAtPrice, 0);
    if (body.description !== undefined) update.description = asCleanString(body.description, 240);
    if (body.imageUrl !== undefined) update.imageUrl = asCleanString(body.imageUrl, 300);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    return this.bundleModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('bundles/:id')
  @RequirePermissions('pos:write')
  async deleteBundle(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid bundle id');
    await this.bundleModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- LAYOUT ZONES ---
  @Get('layout-zones')
  @RequirePermissions('pos:read')
  async listLayoutZones(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'zoneCode',
        'zoneName',
        'zoneType',
        'aisle',
        'shelvesCount',
        'capacityUnits',
        'isActive',
        'createdAt',
      ],
      'zoneCode',
      'asc'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    const category = asCleanString(query.category, 40);
    if (category && category !== 'All') filter.zoneType = category;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ zoneName: rx }, { zoneCode: rx }, { zoneType: rx }, { aisle: rx }];
    }
    const [items, total] = await Promise.all([
      this.layoutModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.layoutModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('layout-zones')
  @RequirePermissions('pos:write')
  async createLayoutZone(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const zoneName = asCleanString(body?.zoneName, 80);
    if (!zoneName) throw new BadRequestException('Zone name is required.');
    const allowedTypes = [
      'Wall Bay',
      'Island Gondola',
      'Checkout Counter',
      'Chiller Display',
      'Service Desk',
    ] as const;
    const zoneType = allowedTypes.includes(body?.zoneType as (typeof allowedTypes)[number])
      ? (body.zoneType as (typeof allowedTypes)[number])
      : 'Wall Bay';
    const resolvedBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? new Types.ObjectId(auth.enforcedBranchId)
        : body?.branchId && Types.ObjectId.isValid(String(body.branchId))
          ? new Types.ObjectId(String(body.branchId))
          : auth.branchId && Types.ObjectId.isValid(auth.branchId)
            ? new Types.ObjectId(auth.branchId)
            : undefined;
    return this.layoutModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: resolvedBranchId,
      zoneName,
      zoneCode: asCleanString(body?.zoneCode, 20) || `ZN-${Date.now().toString().slice(-4)}`,
      zoneType,
      aisle: asCleanString(body?.aisle, 40) || 'Aisle 1',
      shelvesCount: Math.max(1, asPositiveNumber(body?.shelvesCount, 4)),
      capacityUnits: Math.max(1, asPositiveNumber(body?.capacityUnits, 80)),
      assignedCategories: Array.isArray(body?.assignedCategories)
        ? body.assignedCategories.map(x => asCleanString(x, 60)).filter(Boolean)
        : [],
      assignedSkus: Array.isArray(body?.assignedSkus)
        ? body.assignedSkus.map(x => asCleanString(x, 40)).filter(Boolean)
        : [],
      notes: asCleanString(body?.notes, 200),
      isActive: body?.isActive !== false,
    });
  }

  @Delete('layout-zones/:id')
  @RequirePermissions('pos:write')
  async deleteLayoutZone(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid layout zone id');
    await this.layoutModel
      .deleteOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    return { ok: true };
  }

  // --- SERIAL NUMBERS ---
  @Get('serials')
  @RequirePermissions('pos:read')
  async listSerials(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'serialNumber',
      'itemName',
      'sku',
      'warehouseName',
      'customerName',
      'warrantyExpiresAt',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { serialNumber: rx },
        { itemName: rx },
        { sku: rx },
        { customerName: rx },
        { orderNumber: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.serialModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.serialModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('serials')
  @RequirePermissions('pos:write')
  async createSerial(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const menuItemId = asCleanString(body?.menuItemId, 64);
    let itemName = asCleanString(body?.itemName, 100);
    let sku = asCleanString(body?.sku, 40);
    let warrantyMonths = asPositiveNumber(body?.warrantyMonths, 12);

    if (menuItemId && Types.ObjectId.isValid(menuItemId)) {
      const item = await this.menuModel
        .findOne({
          _id: new Types.ObjectId(menuItemId),
          tenantId: new Types.ObjectId(auth.activeTenantId),
        })
        .lean()
        .exec();
      if (item) {
        itemName = item.name;
        sku = item.sku;
        if (item.warrantyMonths) warrantyMonths = item.warrantyMonths;
      }
    }
    if (!itemName) throw new BadRequestException('Retail product is required.');

    const bulkCount = Math.min(25, Math.max(1, Number(body?.bulkCount) || 1));
    const serialPrefix =
      asCleanString(body?.serialNumber, 60) ||
      `SN-${sku || 'RTL'}-${Date.now().toString().slice(-4)}`;
    const docs = [];
    for (let i = 0; i < bulkCount; i++) {
      const serialNumber =
        bulkCount === 1 ? serialPrefix : `${serialPrefix}-${String(i + 1).padStart(2, '0')}`;
      docs.push({
        tenantId: new Types.ObjectId(auth.activeTenantId),
        menuItemId,
        itemName,
        sku,
        serialNumber,
        batchNumber: asCleanString(body?.batchNumber, 40),
        warehouseName: asCleanString(body?.warehouseName, 80) || 'Main Retail Floor',
        status: 'In Stock' as const,
        warrantyMonths,
        notes: asCleanString(body?.notes, 200),
      });
    }
    return this.serialModel.create(docs);
  }

  @Patch('serials/:id')
  @RequirePermissions('pos:write')
  async updateSerial(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid serial id');
    const allowedStatus = [
      'In Stock',
      'Reserved',
      'Sold',
      'Returned',
      'In Service',
      'Defective',
    ] as const;
    const update: Record<string, unknown> = {};
    if (body.status && allowedStatus.includes(body.status as (typeof allowedStatus)[number])) {
      update.status = body.status;
    }
    if (body.customerName !== undefined) update.customerName = asCleanString(body.customerName, 80);
    if (body.orderNumber !== undefined) update.orderNumber = asCleanString(body.orderNumber, 40);
    if (body.notes !== undefined) update.notes = asCleanString(body.notes, 200);
    if (body.status === 'Sold') {
      const today = new Date();
      update.soldAt = today.toISOString().slice(0, 10);
      const months = asPositiveNumber(body.warrantyMonths, 12);
      const exp = new Date(today.getTime());
      exp.setMonth(exp.getMonth() + months);
      update.warrantyExpiresAt = exp.toISOString().slice(0, 10);
    }
    return this.serialModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  // --- RETAIL RETURNS ---
  @Get('returns')
  @RequirePermissions('pos:read')
  async listReturns(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'returnNumber',
      'orderNumber',
      'customerName',
      'condition',
      'resolution',
      'refundAmount',
      'restocked',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { returnNumber: rx },
        { orderNumber: rx },
        { customerName: rx },
        { returnReason: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.returnModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.returnModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('returns')
  @RequirePermissions('pos:write')
  async createReturn(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const customerName = asCleanString(body?.customerName, 80);
    if (!customerName) throw new BadRequestException('Customer name is required.');
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const items = rawItems.map(raw => {
      const r = raw as Record<string, unknown>;
      return {
        menuItemId: asCleanString(r.menuItemId, 64),
        itemName: asCleanString(r.itemName, 100),
        sku: asCleanString(r.sku, 40),
        serialNumber: asCleanString(r.serialNumber, 60),
        qty: Math.max(1, asPositiveNumber(r.qty, 1)),
        unitPrice: asPositiveNumber(r.unitPrice, 0),
      };
    });
    const computedRefund = items.reduce((s, it) => s + it.qty * it.unitPrice, 0);
    const refundAmount =
      body?.refundAmount !== undefined
        ? asPositiveNumber(body.refundAmount, computedRefund)
        : computedRefund;
    return this.returnModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      returnNumber: `RMA-${Date.now().toString().slice(-6)}`,
      orderNumber: asCleanString(body?.orderNumber, 40),
      customerName,
      items,
      returnReason: asCleanString(body?.returnReason, 160) || 'Customer Return',
      condition:
        body?.condition === 'Unopened' || body?.condition === 'Defective'
          ? body.condition
          : 'Opened',
      resolution:
        body?.resolution === 'Exchange' || body?.resolution === 'Store Credit'
          ? body.resolution
          : 'Refund',
      refundAmount: Number(refundAmount.toFixed(2)),
      restocked: false,
      status: 'Requested',
      processedBy: auth.name,
    });
  }

  @Patch('returns/:id')
  @RequirePermissions('pos:write')
  async updateReturn(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: { status?: 'Requested' | 'Approved' | 'Completed' | 'Rejected'; restockItems?: boolean }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid return id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const doc = await this.returnModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, undefined, opts)
        .exec();
      if (!doc) throw new NotFoundException('Return record not found');

      const prevStatus = doc.status;
      if (body.status) doc.status = body.status;
      doc.processedBy = auth.name;

      if (
        doc.status === 'Completed' &&
        prevStatus !== 'Completed' &&
        body.restockItems &&
        !doc.restocked
      ) {
        for (const it of doc.items) {
          if (it.menuItemId && Types.ObjectId.isValid(it.menuItemId)) {
            await this.menuModel
              .updateOne(
                { _id: new Types.ObjectId(it.menuItemId), tenantId: tenantObj },
                { $inc: { stockQty: it.qty } },
                opts
              )
              .exec();
          }
          if (it.serialNumber) {
            await this.serialModel
              .updateOne(
                { tenantId: tenantObj, serialNumber: it.serialNumber },
                { $set: { status: doc.condition === 'Defective' ? 'Defective' : 'Returned' } },
                opts
              )
              .exec();
          }
        }
        doc.restocked = true;
      }

      await doc.save(opts);
      return doc.toObject();
    });
  }

  // --- RETAIL SERVICES ---
  @Get('services')
  @RequirePermissions('pos:read')
  async listServices(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'ticketNumber',
      'customerName',
      'itemName',
      'serviceType',
      'assignedTechnician',
      'promisedDate',
      'fee',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { ticketNumber: rx },
        { customerName: rx },
        { itemName: rx },
        { serialNumber: rx },
        { serviceType: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.serviceModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.serviceModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('services')
  @RequirePermissions('pos:write')
  async createServiceTicket(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const customerName = asCleanString(body?.customerName, 80);
    const itemName = asCleanString(body?.itemName, 100);
    if (!customerName || !itemName)
      throw new BadRequestException('Customer and item name are required.');
    const allowedTypes = [
      'Calibration & Setup',
      'Repair',
      'Gift Wrapping',
      'Custom Grinding',
      'Engraving',
      'Warranty Inspection',
    ] as const;
    const serviceType = allowedTypes.includes(body?.serviceType as (typeof allowedTypes)[number])
      ? (body.serviceType as (typeof allowedTypes)[number])
      : 'Calibration & Setup';
    return this.serviceModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ticketNumber: `SRV-${Date.now().toString().slice(-6)}`,
      customerName,
      customerPhone: asCleanString(body?.customerPhone, 40),
      itemName,
      serialNumber: asCleanString(body?.serialNumber, 60),
      serviceType,
      fee: asPositiveNumber(body?.fee, 0),
      assignedTechnician: asCleanString(body?.assignedTechnician, 80) || auth.name,
      promisedDate:
        asCleanString(body?.promisedDate, 30) ||
        new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
      notes: asCleanString(body?.notes, 200),
      status: 'Queued',
    });
  }

  @Patch('services/:id')
  @RequirePermissions('pos:write')
  async updateServiceTicket(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: { status?: 'Queued' | 'In Progress' | 'Ready' | 'Completed'; assignedTechnician?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid service ticket id');
    return this.serviceModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        {
          $set: {
            ...(body.status ? { status: body.status } : {}),
            ...(body.assignedTechnician !== undefined
              ? { assignedTechnician: asCleanString(body.assignedTechnician, 80) }
              : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  // --- WARRANTIES ---
  @Get('warranties')
  @RequirePermissions('pos:read')
  async listWarranties(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'warrantyNumber',
      'serialNumber',
      'customerName',
      'itemName',
      'coverageMonths',
      'startDate',
      'endDate',
      'claimCount',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { warrantyNumber: rx },
        { serialNumber: rx },
        { customerName: rx },
        { itemName: rx },
        { orderNumber: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.warrantyModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.warrantyModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('warranties')
  @RequirePermissions('pos:write')
  async createWarranty(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const itemName = asCleanString(body?.itemName, 100);
    const customerName = asCleanString(body?.customerName, 80);
    if (!itemName || !customerName)
      throw new BadRequestException('Item and customer names are required.');
    const coverageMonths = Math.max(1, asPositiveNumber(body?.coverageMonths, 12));
    const startDate = asCleanString(body?.startDate, 20) || new Date().toISOString().slice(0, 10);
    const endDt = new Date(startDate);
    endDt.setMonth(endDt.getMonth() + coverageMonths);
    const endDate = asCleanString(body?.endDate, 20) || endDt.toISOString().slice(0, 10);

    return this.warrantyModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      warrantyNumber: `WRN-${Date.now().toString().slice(-6)}`,
      menuItemId: asCleanString(body?.menuItemId, 64),
      itemName,
      serialNumber: asCleanString(body?.serialNumber, 60),
      orderNumber: asCleanString(body?.orderNumber, 40),
      customerName,
      coverageMonths,
      startDate,
      endDate,
      coverageTerms:
        asCleanString(body?.coverageTerms, 200) ||
        `${coverageMonths}-month hardware & store parts coverage`,
      claimCount: 0,
      status: 'Active',
    });
  }

  @Patch('warranties/:id')
  @RequirePermissions('pos:write')
  async updateWarranty(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Active' | 'Claim Open' | 'Replaced' | 'Expired'; claimNotes?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid warranty id');
    const update: Record<string, unknown> = {};
    if (body.status) update.status = body.status;
    if (body.claimNotes !== undefined) update.lastClaimNotes = asCleanString(body.claimNotes, 200);
    const inc = body.status === 'Claim Open' ? { claimCount: 1 } : undefined;
    return this.warrantyModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update, ...(inc ? { $inc: inc } : {}) },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  // --- RETAIL STOCK ADJUSTMENT ---
  @Post('stock-adjustment')
  @RequirePermissions('pos:write')
  async adjustRetailStock(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { menuItemId?: string; qtyChange?: number; reason?: string }
  ) {
    const id = asCleanString(body?.menuItemId, 64);
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Select a valid retail product.');
    const delta = Number(body?.qtyChange);
    if (!Number.isFinite(delta) || delta === 0)
      throw new BadRequestException('Quantity delta must be non-zero.');

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const item = await this.menuModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .exec();
    if (!item) throw new NotFoundException('Retail product not found.');

    item.stockQty = Math.max(0, (item.stockQty || 0) + delta);
    await item.save();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'ADJUST',
      resource: 'RetailStock',
      resourceId: item.sku,
      summary: `Adjusted retail stock for ${item.name} by ${delta >= 0 ? '+' : ''}${delta} (${asCleanString(body?.reason, 120) || 'Retail Count'})`,
    });

    return item.toObject();
  }

  // --- RETAIL SETTINGS ---
  @Get('settings')
  @RequirePermissions('pos:read')
  async getSettings(@CurrentUser() auth: AuthenticatedContext) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    return (
      (await this.settingModel.findOne({ tenantId: tenantObj }).lean().exec()) ??
      (await this.settingModel.create({ tenantId: tenantObj })).toObject()
    );
  }

  @Patch('settings')
  @RequirePermissions('pos:write')
  async updateSettings(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};
    if (body.storeDisplayName !== undefined)
      update.storeDisplayName = asCleanString(body.storeDisplayName, 100);
    if (body.defaultWarrantyMonths !== undefined)
      update.defaultWarrantyMonths = Math.max(0, asPositiveNumber(body.defaultWarrantyMonths, 12));
    if (body.returnWindowDays !== undefined)
      update.returnWindowDays = Math.max(0, asPositiveNumber(body.returnWindowDays, 14));
    if (body.autoGenerateSerials !== undefined)
      update.autoGenerateSerials = Boolean(body.autoGenerateSerials);
    if (body.requireSerialOnHighValue !== undefined)
      update.requireSerialOnHighValue = Boolean(body.requireSerialOnHighValue);
    if (body.highValueThreshold !== undefined)
      update.highValueThreshold = asPositiveNumber(body.highValueThreshold, 50);
    if (body.barcodeFormat !== undefined)
      update.barcodeFormat = asCleanString(body.barcodeFormat, 20) || 'EAN-13';
    if (body.receiptFooterNote !== undefined)
      update.receiptFooterNote = asCleanString(body.receiptFooterNote, 240);
    if (body.allowNegativeRetailStock !== undefined)
      update.allowNegativeRetailStock = Boolean(body.allowNegativeRetailStock);
    if (body.defaultTaxCategoryCode !== undefined)
      update.defaultTaxCategoryCode = asCleanString(body.defaultTaxCategoryCode, 20);
    if (body.enableStoreLayoutZones !== undefined)
      update.enableStoreLayoutZones = Boolean(body.enableStoreLayoutZones);

    return this.settingModel
      .findOneAndUpdate(
        { tenantId: tenantObj },
        { $set: update },
        { returnDocument: 'after', upsert: true }
      )
      .lean()
      .exec();
  }
}
