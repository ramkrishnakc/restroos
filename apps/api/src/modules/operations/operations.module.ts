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
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import type { BillSplitDTO, BillSplitMode } from '@restro/shared';
import type { Request } from 'express';
import { Connection, Model, Types } from 'mongoose';
import path from 'node:path';
import fs from 'node:fs';
import {
  AuthGuard,
  type AuthenticatedContext,
  CurrentUser,
  RequireAnyPermissions,
  RequirePermissions,
} from '../../common/auth.guard.ts';
import { imageMulterOptions, MEDIA_ROOT } from '../../common/media.ts';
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
  DeliveryJob,
  DiningTable,
  FinancialAccount,
  KitchenRoutingRule,
  KitchenStation,
  KitchenTicket,
  MarketingCampaign,
  MenuCategory,
  MenuDefinition,
  MenuItem,
  ModifierGroup,
  PaymentQrSession,
  PaymentRecord,
  PosOrder,
  PriceList,
  ProductionBatch,
  Reservation,
  RetailSerial,
  TableSettings,
  TaxCategory,
  Tenant,
  UnitOfMeasurement,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import {
  computeBillSplits,
  generateQrCodeDataUrl,
  generateQrSessionToken,
  normalizeJoinedTables,
  normalizePaymentMethod,
  resolveAppBaseUrl,
  resolveGatewayName,
  resolveSettlementAccount,
  type RawSplitInput,
} from './billing.helpers.ts';
import { CateringController } from './catering.controller.ts';
import { DeliveryController } from './delivery.controller.ts';
import { ProductionController } from './production.controller.ts';
import { PublicQrPayController } from './public-qr-pay.controller.ts';
import { RetailController } from './retail.controller.ts';
import { ImageCompressionPipe } from '../../common/sharp.pipe.ts';

@Controller('api/operations')
@UseGuards(AuthGuard)
export class OperationsController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(MenuItem.name)) private readonly menuModel: Model<MenuItem>,
    @Inject(getModelToken(MenuCategory.name)) private readonly categoryModel: Model<MenuCategory>,
    @Inject(getModelToken(MenuDefinition.name))
    private readonly menuDefModel: Model<MenuDefinition>,
    @Inject(getModelToken(ModifierGroup.name))
    private readonly modifierGroupModel: Model<ModifierGroup>,
    @Inject(getModelToken(PriceList.name)) private readonly priceListModel: Model<PriceList>,
    @Inject(getModelToken(TaxCategory.name)) private readonly taxCategoryModel: Model<TaxCategory>,
    @Inject(getModelToken(UnitOfMeasurement.name))
    private readonly uomModel: Model<UnitOfMeasurement>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(KitchenTicket.name)) private readonly ticketModel: Model<KitchenTicket>,
    @Inject(getModelToken(KitchenStation.name))
    private readonly stationModel: Model<KitchenStation>,
    @Inject(getModelToken(KitchenRoutingRule.name))
    private readonly routingRuleModel: Model<KitchenRoutingRule>,
    @Inject(getModelToken(DiningTable.name)) private readonly tableModel: Model<DiningTable>,
    @Inject(getModelToken(TableSettings.name))
    private readonly tableSettingsModel: Model<TableSettings>,
    @Inject(getModelToken(Reservation.name)) private readonly resModel: Model<Reservation>,
    @Inject(getModelToken(ProductionBatch.name))
    private readonly batchModel: Model<ProductionBatch>,
    @Inject(getModelToken(DeliveryJob.name)) private readonly deliveryModel: Model<DeliveryJob>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(PaymentQrSession.name))
    private readonly qrSessionModel: Model<PaymentQrSession>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(MarketingCampaign.name))
    private readonly campaignModel: Model<MarketingCampaign>,
    @Inject(getModelToken(RetailSerial.name)) private readonly serialModel: Model<RetailSerial>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown): Record<string, unknown> {
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(queryBranchId, 64);
    return bId && Types.ObjectId.isValid(bId) ? { branchId: new Types.ObjectId(bId) } : {};
  }

  @Post(['upload-image', 'upload-image/:productId'])
  @RequirePermissions('pos:write')
  @UseInterceptors(FileInterceptor('file', imageMulterOptions))
  async uploadCatalogImage(
    @CurrentUser() auth: AuthenticatedContext,
    @UploadedFile(new ImageCompressionPipe({ height: 400, width: 400 })) filename: string,
    @Param('productId') productId?: string
  ) {
    if (!filename) throw new BadRequestException('Please choose a valid PNG, JPG, or JPEG image.');
    const imageUrl = `/api/media/${filename}`;

    if (productId) {
      const product = await this.menuModel
        .findById(productId)
        .select({ _id: 1, imageUrl: 1 })
        .lean()
        .exec();
      // Remove recently uplaoded avatar file if employee not found
      if (!product) {
        const filePath = path.join(MEDIA_ROOT, filename);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
        throw new NotFoundException('Product not found.');
      }

      // Remove old avatar file if it exists and is stored in the media folder
      const oldFileName = product.imageUrl ? product.imageUrl.split('/').pop() : null;
      if (oldFileName && product.imageUrl.includes('/api/')) {
        const oldFilePath = path.join(MEDIA_ROOT, oldFileName);
        if (fs.existsSync(oldFilePath)) {
          fs.unlinkSync(oldFilePath);
        }
      }
      // Update product record with new image URL
      await this.menuModel.updateOne({ _id: product._id }, { $set: { imageUrl } }).exec();
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPLOAD',
      resource: 'CatalogImage',
      resourceId: filename,
      summary: `Uploaded product image`,
    });
    return { imageUrl };
  }

  // =========================================================================
  // MENU MANAGEMENT: CATALOG / PRODUCTS & AVAILABILITY
  // =========================================================================

  @Get('menu')
  @RequirePermissions('pos:read')
  async listMenuItems(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'name',
      'sku',
      'price',
      'cost',
      'stockQty',
      'category',
      'kitchenStation',
      'isAvailable',
      'brandName',
      'warrantyMonths',
      'createdAt',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const itemType = asCleanString(query.itemType, 20);
    if (itemType === 'menu' || itemType === 'retail') filter.itemType = itemType;
    const category = asCleanString(query.category, 60);
    if (category && category !== 'All') filter.category = category;
    const availability = asCleanString(query.availability, 20);
    if (availability === 'available') filter.isAvailable = true;
    if (availability === 'unavailable') filter.isAvailable = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { sku: rx }, { category: rx }, { description: rx }];
    }
    const [items, total] = await Promise.all([
      this.menuModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.menuModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('menu')
  @RequirePermissions('pos:write')
  async createMenuItem(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Item name is required.');
    const created = await this.menuModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId:
        body.branchId && Types.ObjectId.isValid(String(body.branchId))
          ? new Types.ObjectId(String(body.branchId))
          : undefined,
      name,
      sku: asCleanString(body?.sku, 40) || `SKU-${Date.now().toString().slice(-5)}`,
      category: asCleanString(body?.category, 60) || 'General',
      itemType: body?.itemType === 'retail' ? 'retail' : 'menu',
      kitchenStation: asCleanString(body?.kitchenStation, 40) || 'Hot Line',
      price: asPositiveNumber(body?.price, 10),
      cost: asPositiveNumber(body?.cost, 3),
      stockQty: asPositiveNumber(body?.stockQty, 50),
      isAvailable: body?.isAvailable !== false,
      imageUrl: asCleanString(body?.imageUrl, 300),
      description: asCleanString(body?.description, 250),
      uomCode: asCleanString(body?.uomCode, 20) || 'portion',
      taxCategoryId: asCleanString(body?.taxCategoryId, 64),
      taxCategoryName: asCleanString(body?.taxCategoryName, 80) || 'Standard VAT (13%)',
      taxRateOverride:
        body?.taxRateOverride !== undefined ? asPositiveNumber(body.taxRateOverride, 13) : 13,
      isTaxExempt: Boolean(body?.isTaxExempt),
      modifierGroupIds: Array.isArray(body?.modifierGroupIds)
        ? body.modifierGroupIds.map(x => asCleanString(x, 64)).filter(Boolean)
        : [],
      prepTimeMinutes: asPositiveNumber(body?.prepTimeMinutes, 12),
      allergens: Array.isArray(body?.allergens)
        ? body.allergens.map(x => asCleanString(x, 40)).filter(Boolean)
        : [],
      dietaryTags: Array.isArray(body?.dietaryTags)
        ? body.dietaryTags.map(x => asCleanString(x, 40)).filter(Boolean)
        : [],
      calories: asPositiveNumber(body?.calories, 0),
      availableDays: Array.isArray(body?.availableDays)
        ? body.availableDays.map(x => asCleanString(x, 10)).filter(Boolean)
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      availableFrom: asCleanString(body?.availableFrom, 10) || '06:00',
      availableTo: asCleanString(body?.availableTo, 10) || '23:30',
      unavailableBranchIds: Array.isArray(body?.unavailableBranchIds)
        ? body.unavailableBranchIds.map(x => asCleanString(x, 64)).filter(Boolean)
        : [],
      brandName: asCleanString(body?.brandName, 80),
      barcode: asCleanString(body?.barcode, 40),
      trackSerials: Boolean(body?.trackSerials),
      warrantyMonths: asPositiveNumber(body?.warrantyMonths, 0),
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'MenuItem',
      resourceId: created.sku,
      summary: `Created catalog item ${created.name} (${created.price.toFixed(2)})`,
    });
    return created;
  }

  @Patch('menu/:id')
  @RequirePermissions('pos:write')
  async updateMenuItem(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid item id');
    const setFields: Record<string, unknown> = {};
    if (body.name !== undefined) setFields.name = asCleanString(body.name, 100);
    if (body.sku !== undefined) setFields.sku = asCleanString(body.sku, 40);
    if (body.category !== undefined) setFields.category = asCleanString(body.category, 60);
    if (body.itemType === 'menu' || body.itemType === 'retail') setFields.itemType = body.itemType;
    if (body.kitchenStation !== undefined)
      setFields.kitchenStation = asCleanString(body.kitchenStation, 40);
    if (body.price !== undefined) setFields.price = asPositiveNumber(body.price, 10);
    if (body.cost !== undefined) setFields.cost = asPositiveNumber(body.cost, 0);
    if (body.stockQty !== undefined) setFields.stockQty = asPositiveNumber(body.stockQty, 0);
    if (body.isAvailable !== undefined) setFields.isAvailable = Boolean(body.isAvailable);
    if (body.description !== undefined)
      setFields.description = asCleanString(body.description, 250);
    if (body.imageUrl !== undefined) setFields.imageUrl = asCleanString(body.imageUrl, 300);
    if (body.uomCode !== undefined) setFields.uomCode = asCleanString(body.uomCode, 20);
    if (body.taxCategoryId !== undefined)
      setFields.taxCategoryId = asCleanString(body.taxCategoryId, 64);
    if (body.taxCategoryName !== undefined)
      setFields.taxCategoryName = asCleanString(body.taxCategoryName, 80);
    if (body.taxRateOverride !== undefined)
      setFields.taxRateOverride = asPositiveNumber(body.taxRateOverride, 13);
    if (body.isTaxExempt !== undefined) setFields.isTaxExempt = Boolean(body.isTaxExempt);
    if (Array.isArray(body.modifierGroupIds))
      setFields.modifierGroupIds = body.modifierGroupIds
        .map(x => asCleanString(x, 64))
        .filter(Boolean);
    if (body.prepTimeMinutes !== undefined)
      setFields.prepTimeMinutes = asPositiveNumber(body.prepTimeMinutes, 12);
    if (Array.isArray(body.allergens))
      setFields.allergens = body.allergens.map(x => asCleanString(x, 40)).filter(Boolean);
    if (Array.isArray(body.dietaryTags))
      setFields.dietaryTags = body.dietaryTags.map(x => asCleanString(x, 40)).filter(Boolean);
    if (body.calories !== undefined) setFields.calories = asPositiveNumber(body.calories, 0);
    if (Array.isArray(body.availableDays))
      setFields.availableDays = body.availableDays.map(x => asCleanString(x, 10)).filter(Boolean);
    if (body.availableFrom !== undefined)
      setFields.availableFrom = asCleanString(body.availableFrom, 10);
    if (body.availableTo !== undefined) setFields.availableTo = asCleanString(body.availableTo, 10);
    if (Array.isArray(body.unavailableBranchIds))
      setFields.unavailableBranchIds = body.unavailableBranchIds
        .map(x => asCleanString(x, 64))
        .filter(Boolean);
    if (body.brandName !== undefined) setFields.brandName = asCleanString(body.brandName, 80);
    if (body.barcode !== undefined) setFields.barcode = asCleanString(body.barcode, 40);
    if (body.trackSerials !== undefined) setFields.trackSerials = Boolean(body.trackSerials);
    if (body.warrantyMonths !== undefined)
      setFields.warrantyMonths = asPositiveNumber(body.warrantyMonths, 0);

    return this.menuModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: setFields },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('menu/:id')
  @RequirePermissions('pos:write')
  async deleteMenuItem(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid item id');
    await this.menuModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- MENU CATEGORIES ---
  @Get('menu-categories')
  @RequirePermissions('pos:read')
  async listMenuCategories(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'displayOrder',
        'name',
        'code',
        'kitchenStationDefault',
        'catalogScope',
        'isActive',
        'createdAt',
      ],
      'displayOrder',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    const scope = asCleanString(query.category, 30);
    if (scope && scope !== 'All') filter.catalogScope = scope;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { description: rx }, { kitchenStationDefault: rx }];
    }
    const [items, total] = await Promise.all([
      this.categoryModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.categoryModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('menu-categories')
  @RequirePermissions('pos:write')
  async createMenuCategory(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Category name is required.');
    return this.categoryModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 20) || `CAT-${Date.now().toString().slice(-4)}`,
      description: asCleanString(body?.description, 200),
      displayOrder: asPositiveNumber(body?.displayOrder, 1),
      kitchenStationDefault: asCleanString(body?.kitchenStationDefault, 40) || 'Hot Line',
      catalogScope:
        body?.catalogScope === 'retail' || body?.catalogScope === 'both'
          ? body.catalogScope
          : 'menu',
      isActive: body?.isActive !== false,
    });
  }

  @Patch('menu-categories/:id')
  @RequirePermissions('pos:write')
  async updateMenuCategory(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid category id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.code !== undefined) update.code = asCleanString(body.code, 20);
    if (body.description !== undefined) update.description = asCleanString(body.description, 200);
    if (body.displayOrder !== undefined)
      update.displayOrder = asPositiveNumber(body.displayOrder, 1);
    if (body.kitchenStationDefault !== undefined)
      update.kitchenStationDefault = asCleanString(body.kitchenStationDefault, 40);
    if (
      body.catalogScope === 'menu' ||
      body.catalogScope === 'retail' ||
      body.catalogScope === 'both'
    )
      update.catalogScope = body.catalogScope;
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    return this.categoryModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('menu-categories/:id')
  @RequirePermissions('pos:write')
  async deleteMenuCategory(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid category id');
    await this.categoryModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- MENUS & MENU BUILDER ---
  @Get('menus')
  @RequirePermissions('pos:read')
  async listMenus(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'name', 'code', 'channel', 'activeFrom', 'isActive'],
      'createdAt',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { description: rx }, { channel: rx }];
    }
    const [items, total] = await Promise.all([
      this.menuDefModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.menuDefModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('menus')
  @RequirePermissions('pos:write')
  async createMenu(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Menu name is required.');
    return this.menuDefModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 30) || `MNU-${Date.now().toString().slice(-4)}`,
      description: asCleanString(body?.description, 240),
      channel: asCleanString(body?.channel, 40) || 'All',
      branchIds: Array.isArray(body?.branchIds)
        ? body.branchIds.map(x => asCleanString(x, 64)).filter(Boolean)
        : [],
      priceListId: asCleanString(body?.priceListId, 64),
      activeFrom: asCleanString(body?.activeFrom, 10) || '06:00',
      activeTo: asCleanString(body?.activeTo, 10) || '23:30',
      daysOfWeek: Array.isArray(body?.daysOfWeek)
        ? body.daysOfWeek.map(x => asCleanString(x, 10))
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      isActive: body?.isActive !== false,
      sections: Array.isArray(body?.sections) ? body.sections : [],
    });
  }

  @Patch('menus/:id')
  @RequirePermissions('pos:write')
  async updateMenu(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 100);
    if (body.description !== undefined) update.description = asCleanString(body.description, 240);
    if (body.channel !== undefined) update.channel = asCleanString(body.channel, 40);
    if (body.priceListId !== undefined) update.priceListId = asCleanString(body.priceListId, 64);
    if (body.activeFrom !== undefined) update.activeFrom = asCleanString(body.activeFrom, 10);
    if (body.activeTo !== undefined) update.activeTo = asCleanString(body.activeTo, 10);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.branchIds))
      update.branchIds = body.branchIds.map(x => asCleanString(x, 64)).filter(Boolean);
    if (Array.isArray(body.daysOfWeek))
      update.daysOfWeek = body.daysOfWeek.map(x => asCleanString(x, 10)).filter(Boolean);
    if (Array.isArray(body.sections)) {
      update.sections = body.sections.map((s, idx) => {
        const sec = s as Record<string, unknown>;
        return {
          title: asCleanString(sec.title, 80) || `Section ${idx + 1}`,
          categoryName: asCleanString(sec.categoryName, 60) || 'General',
          itemIds: Array.isArray(sec.itemIds)
            ? sec.itemIds.map(x => asCleanString(x, 64)).filter(Boolean)
            : [],
          displayOrder: asPositiveNumber(sec.displayOrder, idx + 1),
        };
      });
    }
    return this.menuDefModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('menus/:id')
  @RequirePermissions('pos:write')
  async deleteMenu(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu id');
    await this.menuDefModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- MODIFIER GROUPS ---
  @Get('modifier-groups')
  @RequirePermissions('pos:read')
  async listModifierGroups(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'selectionType', 'required', 'minSelect', 'maxSelect', 'isActive', 'createdAt'],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { selectionType: rx }, { 'options.name': rx }];
    }
    const [items, total] = await Promise.all([
      this.modifierGroupModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.modifierGroupModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('modifier-groups')
  @RequirePermissions('pos:write')
  async createModifierGroup(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Modifier group name is required.');
    const rawOptions = Array.isArray(body?.options) ? body.options : [];
    const options = rawOptions.map(o => {
      const opt = o as Record<string, unknown>;
      return {
        name: asCleanString(opt.name, 80) || 'Option',
        priceDelta: Number(opt.priceDelta) || 0,
        isDefault: Boolean(opt.isDefault),
        isAvailable: opt.isAvailable !== false,
        sku: asCleanString(opt.sku, 30),
      };
    });
    return this.modifierGroupModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      selectionType: body?.selectionType === 'multiple' ? 'multiple' : 'single',
      required: Boolean(body?.required),
      minSelect: asPositiveNumber(body?.minSelect, body?.required ? 1 : 0),
      maxSelect: Math.max(
        1,
        asPositiveNumber(body?.maxSelect, body?.selectionType === 'multiple' ? 3 : 1)
      ),
      options,
      isActive: body?.isActive !== false,
    });
  }

  @Patch('modifier-groups/:id')
  @RequirePermissions('pos:write')
  async updateModifierGroup(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid modifier group id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.selectionType === 'single' || body.selectionType === 'multiple')
      update.selectionType = body.selectionType;
    if (body.required !== undefined) update.required = Boolean(body.required);
    if (body.minSelect !== undefined) update.minSelect = asPositiveNumber(body.minSelect, 0);
    if (body.maxSelect !== undefined)
      update.maxSelect = Math.max(1, asPositiveNumber(body.maxSelect, 1));
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.options)) {
      update.options = body.options.map(o => {
        const opt = o as Record<string, unknown>;
        return {
          name: asCleanString(opt.name, 80) || 'Option',
          priceDelta: Number(opt.priceDelta) || 0,
          isDefault: Boolean(opt.isDefault),
          isAvailable: opt.isAvailable !== false,
          sku: asCleanString(opt.sku, 30),
        };
      });
    }
    return this.modifierGroupModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('modifier-groups/:id')
  @RequirePermissions('pos:write')
  async deleteModifierGroup(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid modifier group id');
    await this.modifierGroupModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- PRICE LISTS ---
  @Get('price-lists')
  @RequirePermissions('pos:read')
  async listPriceLists(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'name', 'code', 'channel', 'adjustmentType', 'adjustmentValue', 'isActive'],
      'createdAt',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { channel: rx }];
    }
    const [items, total] = await Promise.all([
      this.priceListModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.priceListModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('price-lists')
  @RequirePermissions('pos:write')
  async createPriceList(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Price list name is required.');
    const adjType =
      body?.adjustmentType === 'fixed_override' || body?.adjustmentType === 'percent_markup'
        ? body.adjustmentType
        : 'percent_discount';
    return this.priceListModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 30) || `PL-${Date.now().toString().slice(-4)}`,
      channel: asCleanString(body?.channel, 40) || 'POS',
      currency: asCleanString(body?.currency, 10) || 'USD',
      adjustmentType: adjType,
      adjustmentValue: asPositiveNumber(body?.adjustmentValue, 0),
      itemOverrides: Array.isArray(body?.itemOverrides) ? body.itemOverrides : [],
      validFrom: asCleanString(body?.validFrom, 20),
      validTo: asCleanString(body?.validTo, 20),
      isActive: body?.isActive !== false,
    });
  }

  @Patch('price-lists/:id')
  @RequirePermissions('pos:write')
  async updatePriceList(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid price list id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.channel !== undefined) update.channel = asCleanString(body.channel, 40);
    if (
      body.adjustmentType === 'fixed_override' ||
      body.adjustmentType === 'percent_markup' ||
      body.adjustmentType === 'percent_discount'
    ) {
      update.adjustmentType = body.adjustmentType;
    }
    if (body.adjustmentValue !== undefined)
      update.adjustmentValue = asPositiveNumber(body.adjustmentValue, 0);
    if (body.validFrom !== undefined) update.validFrom = asCleanString(body.validFrom, 20);
    if (body.validTo !== undefined) update.validTo = asCleanString(body.validTo, 20);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.itemOverrides)) {
      update.itemOverrides = body.itemOverrides.map(ov => {
        const o = ov as Record<string, unknown>;
        return {
          menuItemId: asCleanString(o.menuItemId, 64),
          itemName: asCleanString(o.itemName, 100),
          customPrice: asPositiveNumber(o.customPrice, 0),
        };
      });
    }
    return this.priceListModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('price-lists/:id')
  @RequirePermissions('pos:write')
  async deletePriceList(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid price list id');
    await this.priceListModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- TAX CATEGORIES ---
  @Get('tax-categories')
  @RequirePermissions('pos:read')
  async listTaxCategories(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'code', 'rate', 'taxType', 'irdTaxCode', 'isDefault', 'isActive', 'createdAt'],
      'rate',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { taxType: rx }, { irdTaxCode: rx }];
    }
    const [items, total] = await Promise.all([
      this.taxCategoryModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.taxCategoryModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('tax-categories')
  @RequirePermissions('pos:write')
  async createTaxCategory(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    const code = asCleanString(body?.code, 30);
    if (!name || !code) throw new BadRequestException('Tax category name and code are required.');
    const allowedTypes = ['VAT', 'Sales Tax', 'Service Charge', 'Excise', 'Exempt'] as const;
    const taxType = allowedTypes.includes(body?.taxType as (typeof allowedTypes)[number])
      ? (body.taxType as (typeof allowedTypes)[number])
      : 'VAT';
    return this.taxCategoryModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: code.toUpperCase(),
      rate: asPositiveNumber(body?.rate, 13),
      taxType,
      isInclusive: Boolean(body?.isInclusive),
      isDefault: Boolean(body?.isDefault),
      irdTaxCode: asCleanString(body?.irdTaxCode, 30) || 'VAT13',
      isActive: body?.isActive !== false,
    });
  }

  @Patch('tax-categories/:id')
  @RequirePermissions('pos:write')
  async updateTaxCategory(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tax category id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.rate !== undefined) update.rate = asPositiveNumber(body.rate, 13);
    if (body.irdTaxCode !== undefined) update.irdTaxCode = asCleanString(body.irdTaxCode, 30);
    if (body.isInclusive !== undefined) update.isInclusive = Boolean(body.isInclusive);
    if (body.isDefault !== undefined) update.isDefault = Boolean(body.isDefault);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    return this.taxCategoryModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('tax-categories/:id')
  @RequirePermissions('pos:write')
  async deleteTaxCategory(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tax category id');
    await this.taxCategoryModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- UNITS OF MEASUREMENT ---
  @Get('uoms')
  @RequirePermissions('pos:read')
  async listUoms(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'symbol', 'category', 'baseUnitSymbol', 'conversionFactor', 'isActive', 'createdAt'],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const category = asCleanString(query.category, 40);
    if (category && category !== 'All') filter.category = category;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { symbol: rx }, { category: rx }, { baseUnitSymbol: rx }];
    }
    const [items, total] = await Promise.all([
      this.uomModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.uomModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('uoms')
  @RequirePermissions('pos:write')
  async createUom(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 60);
    const symbol = asCleanString(body?.symbol, 20);
    if (!name || !symbol) throw new BadRequestException('UOM name and symbol are required.');
    const allowedCats = ['Weight', 'Volume', 'Count', 'Serving'] as const;
    const category = allowedCats.includes(body?.category as (typeof allowedCats)[number])
      ? (body.category as (typeof allowedCats)[number])
      : 'Serving';
    return this.uomModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      symbol,
      category,
      baseUnitSymbol: asCleanString(body?.baseUnitSymbol, 20) || symbol,
      conversionFactor: Math.max(0.0001, asPositiveNumber(body?.conversionFactor, 1)),
      isActive: body?.isActive !== false,
    });
  }

  @Delete('uoms/:id')
  @RequirePermissions('pos:write')
  async deleteUom(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid UOM id');
    await this.uomModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // =========================================================================
  // ORDERS, IRD TAX/VAT BILLING & BILL PRINTING
  // =========================================================================

  @Get('orders/summary')
  @RequireAnyPermissions('pos:read', 'online_orders:read', 'delivery:read')
  async getOrdersSummary(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') branchId?: string
  ) {
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, branchId),
    };
    const orders = await this.orderModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(500)
      .lean()
      .exec();

    const activeStatuses = new Set(['Pending', 'Confirmed', 'Preparing', 'Ready', 'Served']);
    const revenueOrders = orders.filter(
      o => (o.orderStatus || o.status) !== 'Cancelled' && (o.orderStatus || o.status) !== 'Refunded'
    );
    const totalRevenue = Number(
      revenueOrders.reduce((s, o) => s + (o.totalAmount || 0), 0).toFixed(2)
    );
    const activeCount = orders.filter(
      o =>
        activeStatuses.has(o.orderStatus || '') ||
        o.kitchenStatus === 'Queued' ||
        o.kitchenStatus === 'Preparing'
    ).length;
    const completedCount = orders.filter(o => (o.orderStatus || o.status) === 'Completed').length;
    const cancelledOrRefunded = orders.filter(
      o => o.orderStatus === 'Cancelled' || o.orderStatus === 'Refunded'
    ).length;

    return {
      totalOrders: orders.length,
      activeOrders: activeCount,
      completedOrders: completedCount,
      cancelledOrRefunded,
      totalRevenue,
      avgOrderValue: revenueOrders.length
        ? Number((totalRevenue / revenueOrders.length).toFixed(2))
        : 0,
    };
  }

  @Get('orders')
  @RequireAnyPermissions('pos:read', 'online_orders:read', 'delivery:read')
  async listOrders(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'orderNumber',
      'irdInvoiceNumber',
      'customerName',
      'channel',
      'serviceType',
      'tableNumber',
      'totalAmount',
      'paymentMethod',
      'paymentStatus',
      'kitchenStatus',
      'status',
      'orderStatus',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const channel = asCleanString(query.channel, 40);
    if (channel && channel !== 'All') {
      if (channel === 'Online') {
        filter.channel = { $in: ['Online Direct', 'UberEats', 'DoorDash', 'Table QR'] };
      } else {
        filter.channel = channel;
      }
    }
    const serviceType = asCleanString(query.serviceType, 40);
    if (serviceType && serviceType !== 'All') filter.serviceType = serviceType;
    const orderStatus = asCleanString(query.orderStatus, 30);
    if (orderStatus && orderStatus !== 'All') filter.orderStatus = orderStatus;
    const paymentStatus = asCleanString(query.paymentStatus, 30);
    if (paymentStatus && paymentStatus !== 'All') {
      if (paymentStatus === 'Unpaid') {
        filter.paymentStatus = { $in: ['Pending', 'Partial'] };
      } else {
        filter.paymentStatus = paymentStatus;
      }
    }
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.kitchenStatus = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { orderNumber: rx },
        { irdInvoiceNumber: rx },
        { customerName: rx },
        { companyName: rx },
        { companyPanVat: rx },
        { companyContactPerson: rx },
        { companyNumber: rx },
        { tableNumber: rx },
        { channel: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.orderModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.orderModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Get('orders/:id')
  @RequireAnyPermissions('pos:read', 'online_orders:read', 'delivery:read')
  async getOrderDetails(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const order = await this.orderModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) })
      .lean()
      .exec();
    if (!order) throw new NotFoundException('Order not found');
    const [tickets, payments, qrSessions] = await Promise.all([
      this.ticketModel.find({ tenantId: tenantObj, orderNumber: order.orderNumber }).lean().exec(),
      this.paymentModel.find({ tenantId: tenantObj, orderNumber: order.orderNumber }).sort({ createdAt: -1 }).lean().exec(),
      this.qrSessionModel
        .find({ tenantId: tenantObj, orderId: order._id })
        .sort({ createdAt: -1 })
        .limit(12)
        .lean()
        .exec(),
    ]);
    return { order, tickets, payments, qrSessions };
  }

  @Post('orders')
  @RequirePermissions('pos:write')
  async createPosOrder(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>,
    @Req() req: Request
  ) {
    const branchIdStr =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64) || auth.branchId;
    if (!branchIdStr || !Types.ObjectId.isValid(branchIdStr)) {
      throw new BadRequestException('Select an active branch before placing an order.');
    }
    const branchObj = new Types.ObjectId(branchIdStr);
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) {
      throw new BadRequestException('Order must include at least one item.');
    }

    const parsedItems = rawItems.map(raw => {
      const r = raw as Record<string, unknown>;
      const modifiers = Array.isArray(r.modifiers)
        ? r.modifiers.map(m => {
            const mod = m as Record<string, unknown>;
            return {
              groupName: asCleanString(mod.groupName, 60),
              optionName: asCleanString(mod.optionName, 60),
              priceDelta: Number(mod.priceDelta) || 0,
            };
          })
        : [];
      return {
        menuItemId: asCleanString(r.menuItemId, 64),
        name: asCleanString(r.name, 120),
        sku: asCleanString(r.sku, 40),
        qty: Math.max(1, asPositiveNumber(r.qty, 1)),
        unitPrice: asPositiveNumber(r.unitPrice, 0),
        kitchenStation: asCleanString(r.kitchenStation, 40) || 'Hot Line',
        notes: asCleanString(r.notes, 120),
        taxRate: r.taxRate !== undefined ? asPositiveNumber(r.taxRate, 13) : undefined,
        isTaxExempt: Boolean(r.isTaxExempt),
        modifiers,
      };
    });

    const subtotal = Number(
      parsedItems.reduce((acc, i) => acc + i.qty * i.unitPrice, 0).toFixed(2)
    );
    const serviceType = asCleanString(body?.serviceType, 40) || 'Dine-In';
    const { primaryTableNumber, joinedTableNumbers } = normalizeJoinedTables(
      body?.tableNumber,
      body?.joinedTableNumbers ?? body?.tableNumbers
    );
    const effectiveTableList =
      joinedTableNumbers.length > 0
        ? joinedTableNumbers
        : primaryTableNumber
          ? [primaryTableNumber]
          : [];
    const displayTableLabel =
      effectiveTableList.length > 1 ? effectiveTableList.join(' + ') : primaryTableNumber;
    const channel = asCleanString(body?.channel, 40) || 'POS';
    const paymentMethod = normalizePaymentMethod(body?.paymentMethod, 'Card');
    const baseUrl = resolveAppBaseUrl(req);

    const txResult = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const tenantDoc = await this.tenantModel.findById(tenantObj, undefined, opts).lean().exec();
      const defaultVat = tenantDoc?.vatRate ?? 13;
      const itemsWithTax = parsedItems.map(it => ({
        ...it,
        taxRate: it.taxRate ?? defaultVat,
      }));

      let discountAmount = asPositiveNumber(body?.discountAmount, 0);
      const promoCode = asCleanString(body?.promoCode, 40).toUpperCase();
      if (promoCode) {
        const campaign = await this.campaignModel
          .findOne({ tenantId: tenantObj, promoCode, status: 'Active' }, undefined, opts)
          .exec();
        if (campaign) {
          discountAmount =
            campaign.discountType === 'Percentage'
              ? Number(((subtotal * campaign.discountValue) / 100).toFixed(2))
              : Math.min(subtotal, campaign.discountValue);
          campaign.redemptions += 1;
          campaign.revenueAttributed = Number((campaign.revenueAttributed + subtotal).toFixed(2));
          await campaign.save(opts);
        }
      }

      const vatRate =
        body?.vatRate !== undefined
          ? asPositiveNumber(body.vatRate, defaultVat)
          : body?.taxRate !== undefined
            ? asPositiveNumber(body.taxRate, defaultVat)
            : defaultVat;

      const serviceChargeRate =
        body?.serviceChargeRate !== undefined
          ? asPositiveNumber(body.serviceChargeRate, tenantDoc?.serviceChargeRate ?? 0)
          : (tenantDoc?.serviceChargeRate ?? 0);

      const netBeforeCharges = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
      const serviceChargeAmount = Number(((netBeforeCharges * serviceChargeRate) / 100).toFixed(2));

      const exemptLineGross = itemsWithTax
        .filter(i => i.isTaxExempt)
        .reduce((s, i) => s + i.qty * i.unitPrice, 0);
      const discountRatio = subtotal > 0 ? netBeforeCharges / subtotal : 1;
      const nonTaxableAmount = Number((exemptLineGross * discountRatio).toFixed(2));
      const taxableAmount = Math.max(
        0,
        Number((netBeforeCharges + serviceChargeAmount - nonTaxableAmount).toFixed(2))
      );
      const taxAmount = Number(((taxableAmount * vatRate) / 100).toFixed(2));
      const tipAmount = asPositiveNumber(body?.tipAmount, 0);
      const totalAmount = Number(
        (taxableAmount + nonTaxableAmount + taxAmount + tipAmount).toFixed(2)
      );

      const orderNumber = `ORD-${Math.floor(10000 + Math.random() * 89999)}`;
      const existingOrdersCount = await this.orderModel
        .countDocuments({ tenantId: tenantObj }, opts)
        .exec();
      const prefix = tenantDoc?.irdInvoicePrefix || 'IRD-INV';
      const fiscalYear = tenantDoc?.fiscalYear || '2083/84';
      const irdInvoiceNumber = `${prefix}-${fiscalYear.split('/')[0]}-${String(101 + existingOrdersCount).padStart(5, '0')}`;
      const invoiceType =
        body?.invoiceType === 'ABBREVIATED TAX INVOICE' ? 'ABBREVIATED TAX INVOICE' : 'TAX INVOICE';
      const initialOrderStatus =
        body?.orderStatus === 'Pending' || body?.orderStatus === 'Confirmed'
          ? body.orderStatus
          : 'Completed';

      // Build optional creation-time bill splits
      const splitConfig = (body?.splitConfig ?? null) as {
        splitMode?: BillSplitMode;
        count?: number;
        splits?: RawSplitInput[];
      } | null;
      const rawSplitsInput = Array.isArray(body?.billSplits)
        ? (body.billSplits as RawSplitInput[])
        : Array.isArray(splitConfig?.splits)
          ? splitConfig.splits
          : undefined;
      const requestedSplitMode = (splitConfig?.splitMode ||
        asCleanString(body?.splitMode, 30)) as BillSplitMode | '';

      let computedSplits: BillSplitDTO[] = [];
      if (
        requestedSplitMode === 'equal' ||
        requestedSplitMode === 'by_items' ||
        requestedSplitMode === 'custom_amount' ||
        (rawSplitsInput && rawSplitsInput.length >= 2)
      ) {
        const mode: BillSplitMode =
          requestedSplitMode === 'by_items' || requestedSplitMode === 'custom_amount'
            ? requestedSplitMode
            : 'equal';
        computedSplits = computeBillSplits({
          pricing: {
            subtotal,
            discountAmount,
            serviceChargeAmount,
            taxableAmount,
            nonTaxableAmount,
            vatRate,
            taxAmount,
            tipAmount,
            totalAmount,
            items: itemsWithTax.map(it => ({
              menuItemId: it.menuItemId,
              name: it.name,
              qty: it.qty,
              unitPrice: it.unitPrice,
              isTaxExempt: it.isTaxExempt,
            })),
          },
          splitMode: mode,
          count: splitConfig?.count ?? Number(body?.splitCount),
          rawSplits: rawSplitsInput,
        });
      }

      const now = new Date();
      let paidAmount = 0;
      let cashTendered = 0;
      let changeDue = 0;
      let orderPaymentReference = asCleanString(body?.paymentReference, 80);
      let effectivePaymentMethod: string = paymentMethod;
      let initialPaymentStatus: 'Paid' | 'Pending' | 'Refunded' | 'Partial' = 'Pending';

      const pendingPaymentDocs: Array<Record<string, unknown>> = [];
      const pendingQrDrafts: Array<{
        splitId: string;
        splitLabel: string;
        fixedAmount: number;
      }> = [];

      if (computedSplits.length >= 2) {
        effectivePaymentMethod = 'Split Bill';
        for (let idx = 0; idx < computedSplits.length; idx++) {
          const split = computedSplits[idx]!;
          const rawIn = rawSplitsInput?.[idx];
          const sMethod = normalizePaymentMethod(split.paymentMethod, paymentMethod);
          split.paymentMethod = sMethod;
          if (sMethod === 'QR Payment') {
            split.paymentStatus = 'Pending';
            pendingQrDrafts.push({
              splitId: split.splitId,
              splitLabel: split.label,
              fixedAmount: split.amountDue,
            });
          } else if (sMethod === 'Pay Later') {
            split.paymentStatus = 'Pending';
          } else {
            let splitCashTendered = 0;
            let splitChange = 0;
            if (sMethod === 'Cash') {
              splitCashTendered =
                rawIn?.cashTendered !== undefined
                  ? asPositiveNumber(rawIn.cashTendered, split.amountDue)
                  : split.amountDue;
              if (splitCashTendered < split.amountDue - 0.01) {
                throw new BadRequestException(
                  `Cash tendered for ${split.label} must be at least ${split.amountDue.toFixed(2)}.`
                );
              }
              splitChange = Number((splitCashTendered - split.amountDue).toFixed(2));
              cashTendered += splitCashTendered;
              changeDue += splitChange;
            }
            const ref =
              asCleanString(rawIn?.paymentReference, 80) ||
              `PAY-${Date.now().toString().slice(-6)}-${idx + 1}`;
            split.paymentStatus = 'Paid';
            split.paidAmount = split.amountDue;
            split.paymentReference = ref;
            split.paidAt = now.toISOString();
            paidAmount = Number((paidAmount + split.amountDue).toFixed(2));
            pendingPaymentDocs.push({
              tenantId: tenantObj,
              branchId: branchObj,
              referenceNumber: ref,
              orderNumber,
              amount: split.amountDue,
              tipAmount: idx === 0 ? tipAmount : 0,
              method: sMethod,
              gateway: resolveGatewayName(sMethod, tenantDoc),
              status: 'Captured',
              splitId: split.splitId,
              splitLabel: split.label,
              settlementAccount: resolveSettlementAccount(sMethod, tenantDoc),
              cashTendered: splitCashTendered,
              changeDue: splitChange,
            });
          }
        }
        initialPaymentStatus =
          paidAmount >= totalAmount - 0.01 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Pending';
      } else if (paymentMethod === 'QR Payment') {
        initialPaymentStatus = 'Pending';
        paidAmount = 0;
        pendingQrDrafts.push({ splitId: '', splitLabel: '', fixedAmount: totalAmount });
      } else if (paymentMethod === 'Pay Later') {
        initialPaymentStatus = 'Pending';
        paidAmount = 0;
      } else {
        if (paymentMethod === 'Cash') {
          cashTendered =
            body?.cashTendered !== undefined
              ? asPositiveNumber(body.cashTendered, totalAmount)
              : totalAmount;
          if (cashTendered < totalAmount - 0.01) {
            throw new BadRequestException(
              `Cash tendered (${cashTendered.toFixed(2)}) cannot be less than bill total (${totalAmount.toFixed(2)}).`
            );
          }
          changeDue = Number((cashTendered - totalAmount).toFixed(2));
        }
        const ref = orderPaymentReference || `PAY-${Date.now().toString().slice(-6)}`;
        orderPaymentReference = ref;
        paidAmount = totalAmount;
        initialPaymentStatus = 'Paid';
        pendingPaymentDocs.push({
          tenantId: tenantObj,
          branchId: branchObj,
          referenceNumber: ref,
          orderNumber,
          amount: totalAmount,
          tipAmount,
          method: paymentMethod,
          gateway: resolveGatewayName(paymentMethod, tenantDoc),
          status: 'Captured',
          settlementAccount: resolveSettlementAccount(paymentMethod, tenantDoc),
          cashTendered,
          changeDue,
        });
      }

      const [order] = await this.orderModel.create(
        [
          {
            tenantId: tenantObj,
            branchId: branchObj,
            orderNumber,
            channel,
            serviceType,
            tableNumber: primaryTableNumber,
            joinedTableNumbers,
            customerName: asCleanString(body?.customerName, 80) || 'Walk-In Guest',
            items: itemsWithTax,
            subtotal,
            discountAmount,
            serviceChargeAmount,
            taxableAmount,
            nonTaxableAmount,
            vatRate,
            taxAmount,
            tipAmount,
            totalAmount,
            paidAmount,
            cashTendered: Number(cashTendered.toFixed(2)),
            changeDue: Number(changeDue.toFixed(2)),
            paymentReference: orderPaymentReference,
            paymentMethod: effectivePaymentMethod,
            status: initialOrderStatus,
            orderStatus: initialOrderStatus,
            paymentStatus: initialPaymentStatus,
            orderNotes: asCleanString(body?.orderNotes, 240),
            kitchenStatus: 'Queued',
            cashierName: auth.name,
            irdInvoiceNumber,
            fiscalYear,
            buyerPan: asCleanString(body?.buyerPan, 30) || asCleanString(body?.companyPanVat, 40),
            buyerAddress:
              asCleanString(body?.buyerAddress, 140) || asCleanString(body?.companyAddress, 180),
            companyName: asCleanString(body?.companyName, 140),
            companyNumber: asCleanString(body?.companyNumber, 60),
            companyAddress:
              asCleanString(body?.companyAddress, 180) || asCleanString(body?.buyerAddress, 140),
            companyDetailAddress: asCleanString(body?.companyDetailAddress, 260),
            companyPanVat:
              asCleanString(body?.companyPanVat, 40) || asCleanString(body?.buyerPan, 30),
            companyContactPerson: asCleanString(body?.companyContactPerson, 100),
            companyContactPhone: asCleanString(body?.companyContactPhone, 40),
            invoiceType,
            irdSyncStatus: tenantDoc?.irdCbmsEnabled !== false ? 'Synced' : 'Pending',
            irdVerificationCode: `CBMS-${orderNumber.replace('ORD-', '')}-${Date.now().toString(36).slice(-4).toUpperCase()}`,
            printCount: 0,
            isSplitBill: computedSplits.length >= 2,
            billSplits: computedSplits.map(s => ({
              ...s,
              paidAt: s.paidAt ? new Date(s.paidAt) : undefined,
            })),
          },
        ],
        opts
      );

      if (Array.isArray(body?.serialNumbers) && body.serialNumbers.length > 0) {
        const todayStr = new Date().toISOString().slice(0, 10);
        for (const rawSn of body.serialNumbers) {
          const sn = asCleanString(rawSn, 60);
          if (!sn) continue;
          await this.serialModel
            .updateOne(
              { tenantId: tenantObj, serialNumber: sn },
              {
                $set: {
                  status: 'Sold',
                  orderNumber,
                  customerName: order!.customerName,
                  soldAt: todayStr,
                },
              },
              opts
            )
            .exec();
        }
      }

      // Deduct stock on menu/retail items inside transaction
      const itemCategoryMap = new Map<string, string>();
      for (const item of itemsWithTax) {
        if (Types.ObjectId.isValid(item.menuItemId)) {
          const updatedMenu = await this.menuModel
            .findByIdAndUpdate(
              item.menuItemId,
              { $inc: { stockQty: -item.qty } },
              { ...opts, returnDocument: 'after' }
            )
            .lean()
            .exec();
          if (updatedMenu) {
            itemCategoryMap.set(item.menuItemId, updatedMenu.category);
          }
        }
      }

      // Route kitchen tickets (sequential within MongoDB transaction session)
      const routingRules = await this.routingRuleModel
        .find({ tenantId: tenantObj, isActive: true }, undefined, opts)
        .sort({ priority: 1 })
        .lean()
        .exec();
      const stations = await this.stationModel
        .find({ tenantId: tenantObj, isActive: true }, undefined, opts)
        .lean()
        .exec();
      const stationSlaMap = new Map(stations.map(s => [s.name, s.slaMinutes]));

      type RoutedTicketGroup = {
        station: string;
        course: string;
        autoRush: boolean;
        ruleName: string;
        items: Array<{
          name: string;
          qty: number;
          notes?: string;
          modifiers?: string[];
          completed?: boolean;
        }>;
      };
      const groupedByStation = new Map<string, RoutedTicketGroup>();

      for (const item of itemsWithTax) {
        const itemCategory = itemCategoryMap.get(item.menuItemId) || '';
        let targetStation = item.kitchenStation || 'Hot Line';
        let course = 'Main';
        let autoRush = body?.priority === 'Rush';
        let ruleName = 'Default Station';

        for (const rule of routingRules) {
          const matched =
            (rule.matchType === 'category' &&
              itemCategory.toLowerCase() === rule.matchValue.toLowerCase()) ||
            (rule.matchType === 'channel' &&
              channel.toLowerCase() === rule.matchValue.toLowerCase()) ||
            (rule.matchType === 'serviceType' &&
              serviceType.toLowerCase() === rule.matchValue.toLowerCase()) ||
            (rule.matchType === 'item_sku' &&
              item.sku.toLowerCase() === rule.matchValue.toLowerCase());
          if (matched) {
            targetStation = rule.targetStation;
            course = rule.course;
            if (rule.autoRush) autoRush = true;
            ruleName = rule.name;
            break;
          }
        }

        const key = `${targetStation}::${course}`;
        const modLabels = item.modifiers?.map(m => m.optionName) ?? [];
        const existingGroup = groupedByStation.get(key) ?? {
          station: targetStation,
          course,
          autoRush,
          ruleName,
          items: [],
        };
        if (autoRush) existingGroup.autoRush = true;
        existingGroup.items.push({
          name: item.name,
          qty: item.qty,
          notes: item.notes,
          modifiers: modLabels,
          completed: false,
        });
        groupedByStation.set(key, existingGroup);
      }

      const ticketPayloads = Array.from(groupedByStation.values()).map(grp => ({
        tenantId: tenantObj,
        branchId: branchObj,
        orderNumber,
        station: grp.station,
        serviceType,
        tableNumber: displayTableLabel,
        items: grp.items,
        priority: (grp.autoRush ? 'Rush' : 'Normal') as 'Rush' | 'Normal',
        status: 'Queued' as const,
        course: grp.course,
        targetPrepMinutes: stationSlaMap.get(grp.station) ?? 12,
        routingRuleName: grp.ruleName,
      }));
      if (ticketPayloads.length > 0) {
        await this.ticketModel.create(ticketPayloads, { ...opts, ordered: true });
      }

      if (pendingPaymentDocs.length > 0) {
        await this.paymentModel.create(pendingPaymentDocs, { ...opts, ordered: true });
      }
      if (paidAmount > 0) {
        await this.accountModel
          .findOneAndUpdate(
            { tenantId: tenantObj, code: '4000' },
            { $inc: { balance: paidAmount } },
            opts
          )
          .exec();
      }

      const createdQrSessions = [];
      for (const draft of pendingQrDrafts) {
        if (draft.fixedAmount <= 0) continue;
        const qrToken = generateQrSessionToken();
        const payloadUri = baseUrl ? `${baseUrl}/pay-qr/${qrToken}` : `/pay-qr/${qrToken}`;
        const bankName = tenantDoc?.bankName || 'Restro Commercial Bank';
        const accountNumber = tenantDoc?.bankAccountNumber || '0019482710042';
        const accountTitle = tenantDoc?.bankAccountTitle || tenantDoc?.legalName || tenantDoc?.name || 'RestroOS Venue';
        const qrMerchantCode = tenantDoc?.qrMerchantCode || 'RST-QR-PAY';
        const mobileBankingProvider = tenantDoc?.mobileBankingProvider || 'Fonepay / Mobile Banking';
        const mobileBankingNumber = tenantDoc?.mobileBankingNumber || accountNumber;
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

        const [qrDoc] = await this.qrSessionModel.create(
          [
            {
              token: qrToken,
              tenantId: tenantObj,
              branchId: branchObj,
              orderId: order!._id,
              orderNumber,
              irdInvoiceNumber,
              splitId: draft.splitId,
              splitLabel: draft.splitLabel,
              merchantName: tenantDoc?.legalName || tenantDoc?.name || 'RestroOS Venue',
              bankName,
              accountNumber,
              accountTitle,
              qrMerchantCode,
              mobileBankingProvider,
              mobileBankingNumber,
              currency: tenantDoc?.currency || 'NPR',
              currencySymbol: tenantDoc?.currencySymbol || 'Rs.',
              fixedAmount: draft.fixedAmount,
              payloadUri,
              status: 'Active',
              expiresAt,
            },
          ],
          opts
        );
        if (draft.splitId) {
          const sp = order!.billSplits.find(s => s.splitId === draft.splitId);
          if (sp) sp.qrSessionToken = qrToken;
        }
        createdQrSessions.push(qrDoc!.toObject());
      }
      if (createdQrSessions.length > 0 && computedSplits.length > 0) {
        order!.markModified('billSplits');
        await order!.save(opts);
      }

      if (serviceType === 'Dine-In' && effectiveTableList.length > 0) {
        const matchingTables = await this.tableModel
          .find(
            {
              tenantId: tenantObj,
              branchId: branchObj,
              tableNumber: { $in: effectiveTableList },
            },
            undefined,
            opts
          )
          .exec();

        if (effectiveTableList.length > 1) {
          const nonCombinable = matchingTables.find(t => t.isCombinable === false);
          if (nonCombinable) {
            throw new BadRequestException(
              `Table "${nonCombinable.tableNumber}" is not marked combinable and cannot be joined.`
            );
          }
        }

        for (const tbl of matchingTables) {
          tbl.status = 'Occupied';
          tbl.currentOrderNumber = orderNumber;
          tbl.currentBillTotal = totalAmount;
          tbl.occupiedSince = now;
          tbl.combinedWith =
            effectiveTableList.length > 1
              ? effectiveTableList.filter(n => n !== tbl.tableNumber).join(', ')
              : tbl.combinedWith;
          await tbl.save(opts);
        }
      }

      if (serviceType === 'Delivery') {
        await this.deliveryModel.create(
          [
            {
              tenantId: tenantObj,
              branchId: branchObj,
              trackingCode: `TRK-${Math.floor(10000 + Math.random() * 89999)}`,
              orderNumber,
              customerName: order!.customerName,
              customerPhone: asCleanString(body?.customerPhone, 40),
              pickupAddress: 'Flagship Kitchen Dispatch Bay',
              deliveryAddress:
                asCleanString(body?.deliveryAddress, 200) || 'Local Delivery Dispatch',
              provider: channel === 'UberEats' ? 'UberDirect' : 'RestroOS Fleet',
              riderName: 'Pending Assignment',
              etaMinutes: 25,
              deliveryFee: 4.5,
              orderTotal: totalAmount,
              paymentStatus: order!.paymentStatus,
              status: 'Pending Pickup',
              trackingEvents: [
                {
                  stage: 'Pending Pickup',
                  label: 'POS delivery order queued at dispatch bay',
                  locationNote: 'Kitchen Pass',
                  actor: auth.name,
                  timestamp: new Date(),
                },
              ],
            },
          ],
          opts
        );
      }

      return { order: order!.toObject(), createdQrSessions };
    });

    const initialQrSessionsWithDataUrl = await Promise.all(
      txResult.createdQrSessions.map(async sess => ({
        ...sess,
        scanUrl: `/pay-qr/${sess.token}`,
        qrDataUrl: await generateQrCodeDataUrl(sess.payloadUri).catch(() => ''),
      }))
    );

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'PosOrder',
      resourceId: txResult.order.orderNumber,
      summary: `Placed ${channel} ${serviceType} order ${txResult.order.orderNumber}${displayTableLabel ? ` (Table ${displayTableLabel})` : ''} · IRD ${txResult.order.irdInvoiceNumber} (${txResult.order.totalAmount.toFixed(2)})`,
    });

    return {
      ...txResult.order,
      initialQrSession: initialQrSessionsWithDataUrl[0] ?? null,
      initialQrSessions: initialQrSessionsWithDataUrl,
    };
  }

  @Post('orders/:id/split-bill')
  @RequirePermissions('pos:write')
  async splitOrderBill(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      splitMode?: BillSplitMode;
      count?: number;
      splits?: RawSplitInput[];
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const splitMode: BillSplitMode =
      body?.splitMode === 'by_items' || body?.splitMode === 'custom_amount'
        ? body.splitMode
        : 'equal';

    const updated = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const order = await this.orderModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .exec();
      if (!order) throw new NotFoundException('Order not found');
      if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Refunded') {
        throw new BadRequestException(`Cannot split a ${order.orderStatus.toLowerCase()} order.`);
      }
      if ((order.paidAmount || 0) > 0 || order.billSplits?.some(s => s.paymentStatus === 'Paid')) {
        throw new BadRequestException(
          'Cannot re-split an order that already has captured payments.'
        );
      }

      const splits = computeBillSplits({
        pricing: {
          subtotal: order.subtotal,
          discountAmount: order.discountAmount,
          serviceChargeAmount: order.serviceChargeAmount,
          taxableAmount: order.taxableAmount,
          nonTaxableAmount: order.nonTaxableAmount,
          vatRate: order.vatRate,
          taxAmount: order.taxAmount,
          tipAmount: order.tipAmount,
          totalAmount: order.totalAmount,
          items: order.items.map(it => ({
            menuItemId: it.menuItemId,
            name: it.name,
            qty: it.qty,
            unitPrice: it.unitPrice,
            isTaxExempt: Boolean(it.isTaxExempt),
          })),
        },
        splitMode,
        count: body?.count,
        rawSplits: body?.splits,
      });

      await this.qrSessionModel
        .updateMany(
          { tenantId: tenantObj, orderId: order._id, status: 'Active' },
          { $set: { status: 'Cancelled' } },
          opts
        )
        .exec();

      order.isSplitBill = true;
      order.billSplits = splits.map(s => ({
        ...s,
        paidAt: s.paidAt ? new Date(s.paidAt) : undefined,
      }));
      order.paymentMethod = 'Split Bill';
      order.paymentStatus = 'Pending';
      await order.save(opts);
      return order.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'SPLIT_BILL',
      resource: 'PosOrder',
      resourceId: updated.orderNumber,
      summary: `Split order ${updated.orderNumber} into ${updated.billSplits.length} bills (${splitMode})`,
    });

    return updated;
  }

  @Post('orders/:id/unsplit-bill')
  @RequirePermissions('pos:write')
  async unsplitOrderBill(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const updated = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const order = await this.orderModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .exec();
      if (!order) throw new NotFoundException('Order not found');
      if ((order.paidAmount || 0) > 0 || order.billSplits?.some(s => s.paymentStatus === 'Paid')) {
        throw new BadRequestException('Cannot remove bill splits after a split has been paid.');
      }
      await this.qrSessionModel
        .updateMany(
          { tenantId: tenantObj, orderId: order._id, status: 'Active' },
          { $set: { status: 'Cancelled' } },
          opts
        )
        .exec();
      order.isSplitBill = false;
      order.billSplits = [];
      order.paymentMethod = 'Pay Later';
      order.paymentStatus = 'Pending';
      await order.save(opts);
      return order.toObject();
    });

    return updated;
  }

  @Post('orders/:id/settle')
  @RequirePermissions('pos:write')
  async settleOrderPayment(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      splitId?: string;
      paymentMethod?: string;
      cashTendered?: number;
      paymentReference?: string;
      customerNote?: string;
      releaseTables?: boolean;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const method = normalizePaymentMethod(body?.paymentMethod, 'Cash');
    if (method === 'Pay Later') {
      throw new BadRequestException('Choose Cash, Card, QR Payment, Bank Transfer, or Mobile Banking to settle.');
    }

    const splitId = asCleanString(body?.splitId, 40);
    const refNote = asCleanString(body?.paymentReference, 80);
    const customerNote = asCleanString(body?.customerNote, 120);
    const now = new Date();

    const settled = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const order = await this.orderModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .exec();
      const tenant = await this.tenantModel.findById(tenantObj, undefined, opts).lean().exec();

      if (!order) throw new NotFoundException('Order not found');
      if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Refunded') {
        throw new BadRequestException(`Cannot settle a ${order.orderStatus.toLowerCase()} order.`);
      }

      let amountDue = 0;
      let splitLabel = '';

      if (splitId) {
        const targetSplit = order.billSplits?.find(s => s.splitId === splitId);
        if (!targetSplit) throw new NotFoundException(`Bill split "${splitId}" not found.`);
        if (targetSplit.paymentStatus === 'Paid') {
          throw new BadRequestException(`${targetSplit.label} is already paid.`);
        }
        amountDue = Number((targetSplit.amountDue - (targetSplit.paidAmount || 0)).toFixed(2));
        splitLabel = targetSplit.label;
      } else {
        amountDue = Number((order.totalAmount - (order.paidAmount || 0)).toFixed(2));
      }

      if (amountDue <= 0.009) {
        throw new BadRequestException('No remaining balance due on this bill.');
      }

      let cashTendered = 0;
      let changeDue = 0;
      if (method === 'Cash') {
        cashTendered =
          body?.cashTendered !== undefined
            ? asPositiveNumber(body.cashTendered, amountDue)
            : amountDue;
        if (cashTendered < amountDue - 0.01) {
          throw new BadRequestException(
            `Cash tendered (${cashTendered.toFixed(2)}) must be at least ${amountDue.toFixed(2)}.`
          );
        }
        changeDue = Number((cashTendered - amountDue).toFixed(2));
      }

      const refNumber = refNote || `PAY-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
      const settlementAccount = resolveSettlementAccount(method, tenant);

      const [paymentDoc] = await this.paymentModel.create(
        [
          {
            tenantId: tenantObj,
            branchId: order.branchId,
            referenceNumber: refNumber,
            orderNumber: order.orderNumber,
            amount: amountDue,
            tipAmount: 0,
            method,
            gateway: resolveGatewayName(method, tenant),
            status: 'Captured',
            splitId: splitId || '',
            splitLabel,
            settlementAccount,
            cashTendered,
            changeDue,
            customerNote,
          },
        ],
        opts
      );

      await this.accountModel
        .findOneAndUpdate(
          { tenantId: tenantObj, code: '4000' },
          { $inc: { balance: amountDue } },
          opts
        )
        .exec();

      // Supersede/close matching active QR sessions so they cannot be paid twice
      const qrFilter: Record<string, unknown> = {
        tenantId: tenantObj,
        orderId: order._id,
        status: 'Active',
      };
      if (splitId) qrFilter.splitId = splitId;
      await this.qrSessionModel
        .updateMany(
          qrFilter,
          {
            $set: {
              status: 'Paid',
              paidMethod: method,
              paidReference: refNumber,
              paidAt: now,
            },
          },
          opts
        )
        .exec();

      if (splitId) {
        const targetSplit = order.billSplits.find(s => s.splitId === splitId)!;
        targetSplit.paidAmount = targetSplit.amountDue;
        targetSplit.paymentStatus = 'Paid';
        targetSplit.paymentMethod = method;
        targetSplit.paymentReference = refNumber;
        targetSplit.paidAt = now;
        order.markModified('billSplits');
      } else if (Array.isArray(order.billSplits) && order.billSplits.length > 0) {
        for (const sp of order.billSplits) {
          if (sp.paymentStatus !== 'Paid') {
            sp.paidAmount = sp.amountDue;
            sp.paymentStatus = 'Paid';
            sp.paymentMethod = method;
            sp.paymentReference = refNumber;
            sp.paidAt = now;
          }
        }
        order.markModified('billSplits');
      }

      const nextPaid = Math.min(order.totalAmount, Number(((order.paidAmount || 0) + amountDue).toFixed(2)));
      order.paidAmount = nextPaid;
      order.paymentReference = refNumber;
      if (method === 'Cash') {
        order.cashTendered = Number(((order.cashTendered || 0) + cashTendered).toFixed(2));
        order.changeDue = Number(((order.changeDue || 0) + changeDue).toFixed(2));
      }
      if (nextPaid >= order.totalAmount - 0.01) {
        order.paidAmount = order.totalAmount;
        order.paymentStatus = 'Paid';
        if (!order.isSplitBill) order.paymentMethod = method;
      } else {
        order.paymentStatus = 'Partial';
      }

      await order.save(opts);

      if (body?.releaseTables && order.paymentStatus === 'Paid') {
        await this.tableModel
          .updateMany(
            {
              tenantId: tenantObj,
              branchId: order.branchId,
              currentOrderNumber: order.orderNumber,
            },
            {
              $set: {
                status: 'Available',
                currentOrderNumber: '',
                currentBillTotal: 0,
                combinedWith: '',
                occupiedSince: null,
              },
            },
            opts
          )
          .exec();
      }

      return { order: order.toObject(), payment: paymentDoc!.toObject(), settlementAccount, cashTendered, changeDue };
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'SETTLE_PAYMENT',
      resource: 'PosOrder',
      resourceId: settled.order.orderNumber,
      summary: `Settled ${settled.payment.amount.toFixed(2)} via ${method} for ${settled.order.orderNumber}${splitId ? ` (${splitId})` : ''} · Ref ${settled.payment.referenceNumber}`,
    });

    return settled;
  }

  @Post('orders/:id/qr-session')
  @RequirePermissions('pos:write')
  async createOrderQrSession(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { splitId?: string },
    @Req() req: Request
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const splitId = asCleanString(body?.splitId, 40);
    const baseUrl = resolveAppBaseUrl(req);

    const sessionDoc = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const order = await this.orderModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .exec();
      const tenant = await this.tenantModel.findById(tenantObj, undefined, opts).lean().exec();
      if (!order) throw new NotFoundException('Order not found');
      if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Refunded') {
        throw new BadRequestException(`Cannot generate QR for a ${order.orderStatus.toLowerCase()} order.`);
      }

      let fixedAmount = 0;
      let splitLabel = '';
      if (splitId) {
        const sp = order.billSplits?.find(s => s.splitId === splitId);
        if (!sp) throw new NotFoundException(`Bill split "${splitId}" not found.`);
        if (sp.paymentStatus === 'Paid') {
          throw new BadRequestException(`${sp.label} is already paid.`);
        }
        fixedAmount = Number((sp.amountDue - (sp.paidAmount || 0)).toFixed(2));
        splitLabel = sp.label;
      } else {
        if (order.paymentStatus === 'Paid') {
          throw new BadRequestException('This order is already fully paid.');
        }
        fixedAmount = Number((order.totalAmount - (order.paidAmount || 0)).toFixed(2));
      }

      if (fixedAmount <= 0.009) {
        throw new BadRequestException('Remaining balance due is zero.');
      }

      await this.qrSessionModel
        .updateMany(
          { tenantId: tenantObj, orderId: order._id, splitId: splitId || '', status: 'Active' },
          { $set: { status: 'Cancelled' } },
          opts
        )
        .exec();

      const qrToken = generateQrSessionToken();
      const payloadUri = baseUrl ? `${baseUrl}/pay-qr/${qrToken}` : `/pay-qr/${qrToken}`;
      const bankName = tenant?.bankName || 'Restro Commercial Bank';
      const accountNumber = tenant?.bankAccountNumber || '0019482710042';
      const accountTitle = tenant?.bankAccountTitle || tenant?.legalName || tenant?.name || 'RestroOS Venue';
      const qrMerchantCode = tenant?.qrMerchantCode || 'RST-QR-PAY';
      const mobileBankingProvider = tenant?.mobileBankingProvider || 'Fonepay / Mobile Banking';
      const mobileBankingNumber = tenant?.mobileBankingNumber || accountNumber;
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      const [created] = await this.qrSessionModel.create(
        [
          {
            token: qrToken,
            tenantId: tenantObj,
            branchId: order.branchId,
            orderId: order._id,
            orderNumber: order.orderNumber,
            irdInvoiceNumber: order.irdInvoiceNumber || '',
            splitId: splitId || '',
            splitLabel,
            merchantName: tenant?.legalName || tenant?.name || 'RestroOS Venue',
            bankName,
            accountNumber,
            accountTitle,
            qrMerchantCode,
            mobileBankingProvider,
            mobileBankingNumber,
            currency: tenant?.currency || 'NPR',
            currencySymbol: tenant?.currencySymbol || 'Rs.',
            fixedAmount,
            payloadUri,
            status: 'Active',
            expiresAt,
          },
        ],
        opts
      );

      if (splitId) {
        const sp = order.billSplits.find(s => s.splitId === splitId);
        if (sp) {
          sp.qrSessionToken = qrToken;
          order.markModified('billSplits');
          await order.save(opts);
        }
      }

      return created!.toObject();
    });

    const qrDataUrl = await generateQrCodeDataUrl(sessionDoc.payloadUri).catch(() => '');
    return { ...sessionDoc, scanUrl: `/pay-qr/${sessionDoc.token}`, qrDataUrl };
  }

  @Post('orders/:id/join-tables')
  @RequirePermissions('pos:write')
  async joinOrderTables(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { tableNumbers?: string[] }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const requested = Array.isArray(body?.tableNumbers)
      ? Array.from(new Set(body.tableNumbers.map(t => asCleanString(t, 24)).filter(Boolean)))
      : [];
    if (requested.length === 0) {
      throw new BadRequestException('Select at least one table to join.');
    }

    const updated = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const order = await this.orderModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .exec();
      if (!order) throw new NotFoundException('Order not found');
      if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Refunded') {
        throw new BadRequestException('Cannot join tables on a cancelled or refunded order.');
      }

      const combinedSet = Array.from(
        new Set([
          ...(order.tableNumber ? [order.tableNumber] : []),
          ...(order.joinedTableNumbers ?? []),
          ...requested,
        ])
      );
      if (combinedSet.length === 0) {
        throw new BadRequestException('No valid tables specified.');
      }

      const tables = await this.tableModel
        .find(
          {
            tenantId: tenantObj,
            branchId: order.branchId,
            tableNumber: { $in: combinedSet },
          },
          undefined,
          opts
        )
        .exec();

      for (const tbl of tables) {
        if (combinedSet.length > 1 && tbl.isCombinable === false) {
          throw new BadRequestException(`Table "${tbl.tableNumber}" is marked non-combinable.`);
        }
        if (
          tbl.status === 'Occupied' &&
          tbl.currentOrderNumber &&
          tbl.currentOrderNumber !== order.orderNumber
        ) {
          throw new BadRequestException(
            `Table "${tbl.tableNumber}" currently belongs to active order ${tbl.currentOrderNumber}.`
          );
        }
      }

      const now = new Date();
      for (const tbl of tables) {
        tbl.status = 'Occupied';
        tbl.currentOrderNumber = order.orderNumber;
        tbl.currentBillTotal = order.totalAmount;
        tbl.occupiedSince = tbl.occupiedSince || now;
        tbl.combinedWith =
          combinedSet.length > 1
            ? combinedSet.filter(n => n !== tbl.tableNumber).join(', ')
            : '';
        await tbl.save(opts);
      }

      order.serviceType = 'Dine-In';
      order.tableNumber = combinedSet[0]!;
      order.joinedTableNumbers = combinedSet.length > 1 ? combinedSet : [];
      await order.save(opts);

      const displayLabel = combinedSet.length > 1 ? combinedSet.join(' + ') : combinedSet[0]!;
      await this.ticketModel
        .updateMany(
          { tenantId: tenantObj, orderNumber: order.orderNumber },
          { $set: { tableNumber: displayLabel } },
          opts
        )
        .exec();

      return order.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'JOIN_TABLES',
      resource: 'PosOrder',
      resourceId: updated.orderNumber,
      summary: `Joined tables (${updated.joinedTableNumbers?.join(' + ') || updated.tableNumber}) on order ${updated.orderNumber}`,
    });

    return updated;
  }

  @Get('orders/:id/bill')
  @RequirePermissions('pos:read')
  async getOrderIrdBill(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const order = await this.orderModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) })
      .lean()
      .exec();
    if (!order) throw new NotFoundException('Order not found');
    const [tenant, branch, payments, qrSessionDocs] = await Promise.all([
      this.tenantModel.findById(tenantObj).lean().exec(),
      this.branchModel.findById(order.branchId).lean().exec(),
      this.paymentModel
        .find({ tenantId: tenantObj, orderNumber: order.orderNumber })
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.qrSessionModel
        .find({ tenantId: tenantObj, orderId: order._id, status: 'Active' })
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
    ]);
    const qrSessions = await Promise.all(
      qrSessionDocs.map(async q => ({
        ...q,
        scanUrl: `/pay-qr/${q.token}`,
        qrDataUrl: await generateQrCodeDataUrl(q.payloadUri).catch(() => ''),
      }))
    );
    return { order, seller: tenant, branch, payments, qrSessions };
  }

  @Post('orders/:id/print')
  @RequirePermissions('pos:write')
  async recordOrderBillPrint(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      buyerPan?: string;
      buyerAddress?: string;
      customerName?: string;
      companyName?: string;
      companyNumber?: string;
      companyAddress?: string;
      companyDetailAddress?: string;
      companyPanVat?: string;
      companyContactPerson?: string;
      companyContactPhone?: string;
      invoiceType?: 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE';
      splitId?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const splitId = asCleanString(body?.splitId, 40);

    const order = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const doc = await this.orderModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .exec();
      if (!doc) throw new NotFoundException('Order not found');

      doc.printCount = (doc.printCount || 0) + 1;
      doc.lastPrintedAt = new Date();
      if (body?.buyerPan !== undefined) doc.buyerPan = asCleanString(body.buyerPan, 30);
      if (body?.buyerAddress !== undefined)
        doc.buyerAddress = asCleanString(body.buyerAddress, 140);
      if (body?.customerName !== undefined && !splitId)
        doc.customerName = asCleanString(body.customerName, 80);
      if (body?.companyName !== undefined) doc.companyName = asCleanString(body.companyName, 140);
      if (body?.companyNumber !== undefined)
        doc.companyNumber = asCleanString(body.companyNumber, 60);
      if (body?.companyAddress !== undefined)
        doc.companyAddress = asCleanString(body.companyAddress, 180);
      if (body?.companyDetailAddress !== undefined)
        doc.companyDetailAddress = asCleanString(body.companyDetailAddress, 260);
      if (body?.companyPanVat !== undefined)
        doc.companyPanVat = asCleanString(body.companyPanVat, 40);
      if (body?.companyContactPerson !== undefined)
        doc.companyContactPerson = asCleanString(body.companyContactPerson, 100);
      if (body?.companyContactPhone !== undefined)
        doc.companyContactPhone = asCleanString(body.companyContactPhone, 40);
      if (!doc.buyerPan && doc.companyPanVat) doc.buyerPan = doc.companyPanVat;
      if (!doc.companyPanVat && doc.buyerPan) doc.companyPanVat = doc.buyerPan;
      if (!doc.buyerAddress && doc.companyAddress) doc.buyerAddress = doc.companyAddress;
      if (body?.invoiceType === 'TAX INVOICE' || body?.invoiceType === 'ABBREVIATED TAX INVOICE') {
        doc.invoiceType = body.invoiceType;
      }
      if (splitId && Array.isArray(doc.billSplits)) {
        const sp = doc.billSplits.find(s => s.splitId === splitId);
        if (sp) {
          sp.printCount = (sp.printCount || 0) + 1;
          if (body?.customerName !== undefined) sp.customerName = asCleanString(body.customerName, 80);
          if (body?.buyerPan !== undefined) sp.buyerPan = asCleanString(body.buyerPan, 30);
          doc.markModified('billSplits');
        }
      }
      await doc.save(opts);
      return doc.toObject();
    });

    const [tenant, branch, payments, qrSessionDocs] = await Promise.all([
      this.tenantModel.findById(tenantObj).lean().exec(),
      this.branchModel.findById(order.branchId).lean().exec(),
      this.paymentModel
        .find({ tenantId: tenantObj, orderNumber: order.orderNumber })
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.qrSessionModel
        .find({ tenantId: tenantObj, orderId: order._id, status: 'Active' })
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
    ]);
    const qrSessions = await Promise.all(
      qrSessionDocs.map(async q => ({
        ...q,
        scanUrl: `/pay-qr/${q.token}`,
        qrDataUrl: await generateQrCodeDataUrl(q.payloadUri).catch(() => ''),
      }))
    );

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: order.printCount > 1 ? 'REPRINT' : 'PRINT',
      resource: 'IrdBill',
      resourceId: order.irdInvoiceNumber || order.orderNumber,
      summary: `${order.printCount > 1 ? `Reprinted (#${order.printCount})` : 'Printed original'} ${order.invoiceType} for ${order.orderNumber}${splitId ? ` (${splitId})` : ''}`,
    });

    return { order, seller: tenant, branch, payments, qrSessions };
  }

  @Patch('orders/:id')
  @RequirePermissions('pos:write')
  async updateOrder(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      orderStatus?:
        | 'Pending'
        | 'Confirmed'
        | 'Preparing'
        | 'Ready'
        | 'Served'
        | 'Completed'
        | 'Cancelled'
        | 'Refunded';
      paymentStatus?: 'Paid' | 'Pending' | 'Refunded' | 'Partial';
      paymentMethod?: string;
      customerName?: string;
      buyerPan?: string;
      buyerAddress?: string;
      companyName?: string;
      companyNumber?: string;
      companyAddress?: string;
      companyDetailAddress?: string;
      companyPanVat?: string;
      companyContactPerson?: string;
      companyContactPhone?: string;
      invoiceType?: 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE';
      tableNumber?: string;
      orderNotes?: string;
      cancelledReason?: string;
      restockOnCancel?: boolean;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const updatedOrder = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const order = await this.orderModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .exec();
      if (!order) throw new NotFoundException('Order not found');

      const prevStatus = order.orderStatus || order.status;
      if (body.customerName !== undefined)
        order.customerName = asCleanString(body.customerName, 80) || order.customerName;
      if (body.buyerPan !== undefined) order.buyerPan = asCleanString(body.buyerPan, 30);
      if (body.buyerAddress !== undefined)
        order.buyerAddress = asCleanString(body.buyerAddress, 140);
      if (body.companyName !== undefined) order.companyName = asCleanString(body.companyName, 140);
      if (body.companyNumber !== undefined)
        order.companyNumber = asCleanString(body.companyNumber, 60);
      if (body.companyAddress !== undefined)
        order.companyAddress = asCleanString(body.companyAddress, 180);
      if (body.companyDetailAddress !== undefined)
        order.companyDetailAddress = asCleanString(body.companyDetailAddress, 260);
      if (body.companyPanVat !== undefined)
        order.companyPanVat = asCleanString(body.companyPanVat, 40);
      if (body.companyContactPerson !== undefined)
        order.companyContactPerson = asCleanString(body.companyContactPerson, 100);
      if (body.companyContactPhone !== undefined)
        order.companyContactPhone = asCleanString(body.companyContactPhone, 40);
      if (body.invoiceType === 'TAX INVOICE' || body.invoiceType === 'ABBREVIATED TAX INVOICE') {
        order.invoiceType = body.invoiceType;
      }
      if (body.tableNumber !== undefined) order.tableNumber = asCleanString(body.tableNumber, 24);
      if (body.orderNotes !== undefined) order.orderNotes = asCleanString(body.orderNotes, 240);
      if (body.paymentMethod !== undefined)
        order.paymentMethod = asCleanString(body.paymentMethod, 40) || order.paymentMethod;
      if (body.paymentStatus) order.paymentStatus = body.paymentStatus;

      if (body.orderStatus) {
        order.orderStatus = body.orderStatus;
        order.status = body.orderStatus;
        if (body.orderStatus === 'Cancelled') {
          order.cancelledReason =
            asCleanString(body.cancelledReason, 160) || 'Cancelled by operator';
          await this.qrSessionModel
            .updateMany(
              { tenantId: tenantObj, orderId: order._id, status: 'Active' },
              { $set: { status: 'Cancelled' } },
              opts
            )
            .exec();
          if (body.restockOnCancel && prevStatus !== 'Cancelled') {
            for (const item of order.items) {
              if (item.menuItemId && Types.ObjectId.isValid(item.menuItemId)) {
                await this.menuModel
                  .updateOne(
                    { _id: new Types.ObjectId(item.menuItemId) },
                    { $inc: { stockQty: item.qty } },
                    opts
                  )
                  .exec();
              }
            }
          }
          await this.tableModel
            .updateMany(
              {
                tenantId: tenantObj,
                branchId: order.branchId,
                currentOrderNumber: order.orderNumber,
              },
              {
                $set: {
                  status: 'Available',
                  currentOrderNumber: '',
                  currentBillTotal: 0,
                  combinedWith: '',
                  occupiedSince: null,
                },
              },
              opts
            )
            .exec();
        }
        if (body.orderStatus === 'Refunded') {
          order.paymentStatus = 'Refunded';
          const refundTotal = order.paidAmount || 0;
          order.paidAmount = 0;
          if (Array.isArray(order.billSplits)) {
            for (const sp of order.billSplits) {
              if (sp.paymentStatus === 'Paid') sp.paymentStatus = 'Refunded';
            }
            order.markModified('billSplits');
          }
          await this.paymentModel
            .updateMany(
              { tenantId: tenantObj, orderNumber: order.orderNumber, status: 'Captured' },
              { $set: { status: 'Refunded' } },
              opts
            )
            .exec();
          if (refundTotal > 0) {
            await this.accountModel
              .findOneAndUpdate(
                { tenantId: tenantObj, code: '4000' },
                { $inc: { balance: -refundTotal } },
                opts
              )
              .exec();
          }
          await this.qrSessionModel
            .updateMany(
              { tenantId: tenantObj, orderId: order._id, status: 'Active' },
              { $set: { status: 'Cancelled' } },
              opts
            )
            .exec();
        }
        if (
          body.orderStatus === 'Preparing' ||
          body.orderStatus === 'Ready' ||
          body.orderStatus === 'Served'
        ) {
          order.kitchenStatus = body.orderStatus;
          await this.ticketModel
            .updateMany(
              { tenantId: tenantObj, orderNumber: order.orderNumber },
              { $set: { status: body.orderStatus } },
              opts
            )
            .exec();
        }
      }

      await order.save(opts);
      return order.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'PosOrder',
      resourceId: updatedOrder.orderNumber,
      summary: `Updated order ${updatedOrder.orderNumber} (${updatedOrder.orderStatus} / ${updatedOrder.paymentStatus})`,
    });
    return updatedOrder;
  }

  @Patch('orders/:id/kitchen-status')
  @RequirePermissions('kitchen:write')
  async updateOrderKitchenStatus(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { kitchenStatus?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const nextStatus = asCleanString(body?.kitchenStatus, 30) || 'Preparing';
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const order = await this.orderModel
        .findOneAndUpdate(
          {
            _id: new Types.ObjectId(id),
            tenantId: tenantObj,
            ...branchMatch,
          },
          { $set: { kitchenStatus: nextStatus } },
          { ...opts, returnDocument: 'after' }
        )
        .lean()
        .exec();
      if (order) {
        await this.ticketModel
          .updateMany(
            { tenantId: tenantObj, orderNumber: order.orderNumber },
            { $set: { status: nextStatus } },
            opts
          )
          .exec();
      }
      return order;
    });
  }

  // =========================================================================
  // KITCHEN MANAGEMENT: DISPLAY, PERFORMANCE, ROUTING, TICKETS, STATIONS
  // =========================================================================

  @Get('kitchen-tickets')
  @RequirePermissions('kitchen:read')
  async listKitchenTickets(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'orderNumber',
      'tableNumber',
      'course',
      'assignedChef',
      'priority',
      'status',
      'station',
      'prepDurationSec',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const station = asCleanString(query.category, 40);
    if (station && station !== 'All') filter.station = station;
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { orderNumber: rx },
        { tableNumber: rx },
        { station: rx },
        { assignedChef: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.ticketModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.ticketModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Patch('kitchen-tickets/:id')
  @RequirePermissions('kitchen:write')
  async advanceKitchenTicket(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      status?: 'Queued' | 'Preparing' | 'Ready' | 'Served';
      priority?: 'Normal' | 'Rush';
      assignedChef?: string;
      itemIndex?: number;
      itemCompleted?: boolean;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid ticket id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const ticket = await this.ticketModel
        .findOne(
          {
            _id: new Types.ObjectId(id),
            tenantId: tenantObj,
            ...branchMatch,
          },
          undefined,
          opts
        )
        .exec();
      if (!ticket) throw new NotFoundException('Ticket not found');

      if (body?.itemIndex !== undefined && ticket.items[body.itemIndex]) {
        ticket.items[body.itemIndex]!.completed = Boolean(body.itemCompleted);
        ticket.markModified('items');
      }
      if (body?.priority === 'Normal' || body?.priority === 'Rush') {
        ticket.priority = body.priority;
      }
      if (body?.assignedChef !== undefined) {
        ticket.assignedChef = asCleanString(body.assignedChef, 80);
      }

      if (body?.status) {
        ticket.status = body.status;
        const now = new Date();
        if (body.status === 'Preparing' && !ticket.startedAt) {
          ticket.startedAt = now;
          if (!ticket.assignedChef) ticket.assignedChef = auth.name;
        }
        if (body.status === 'Ready') {
          ticket.readyAt = now;
          const createdTime =
            (ticket as unknown as { createdAt?: Date }).createdAt?.getTime() ?? now.getTime();
          const startMs = ticket.startedAt?.getTime() ?? createdTime;
          ticket.prepDurationSec = Math.max(15, Math.round((now.getTime() - startMs) / 1000));
        }
        if (body.status === 'Served') {
          ticket.servedAt = now;
          if (!ticket.readyAt) {
            const createdTime =
              (ticket as unknown as { createdAt?: Date }).createdAt?.getTime() ?? now.getTime();
            const startMs = ticket.startedAt?.getTime() ?? createdTime;
            ticket.prepDurationSec = Math.max(15, Math.round((now.getTime() - startMs) / 1000));
          }
        }
      }

      await ticket.save(opts);

      if (body?.status) {
        const siblingTickets = await this.ticketModel
          .find({ tenantId: tenantObj, orderNumber: ticket.orderNumber }, { status: 1 }, opts)
          .lean()
          .exec();
        const allStatuses = siblingTickets.map((s) => s.status);
        let aggKitchenStatus: string = ticket.status;
        if (allStatuses.length > 0) {
          if (allStatuses.every((st) => st === 'Served')) {
            aggKitchenStatus = 'Served';
          } else if (allStatuses.every((st) => st === 'Ready' || st === 'Served')) {
            aggKitchenStatus = 'Ready';
          } else if (allStatuses.some((st) => st === 'Preparing' || st === 'Ready' || st === 'Served')) {
            aggKitchenStatus = 'Preparing';
          } else {
            aggKitchenStatus = 'Queued';
          }
        }

        const orderUpdate: Record<string, unknown> = { kitchenStatus: aggKitchenStatus };
        const parentOrder = await this.orderModel
          .findOne({ tenantId: tenantObj, orderNumber: ticket.orderNumber }, { orderStatus: 1 }, opts)
          .lean()
          .exec();
        if (
          parentOrder &&
          ['Pending', 'Confirmed', 'Preparing', 'Ready', 'Served'].includes(
            parentOrder.orderStatus || '',
          )
        ) {
          if (aggKitchenStatus === 'Preparing' || aggKitchenStatus === 'Ready' || aggKitchenStatus === 'Served') {
            orderUpdate.orderStatus = aggKitchenStatus;
            orderUpdate.status = aggKitchenStatus;
          }
        }

        await this.orderModel
          .updateOne(
            { tenantId: tenantObj, orderNumber: ticket.orderNumber },
            { $set: orderUpdate },
            opts
          )
          .exec();
      }
      return ticket.toObject();
    });
  }

  @Get('kitchen-performance')
  @RequirePermissions('kitchen:read')
  async getKitchenPerformance(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth, query?.branchId);

    const [tickets, stations] = await Promise.all([
      this.ticketModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(300)
        .lean()
        .exec(),
      this.stationModel.find({ tenantId: tenantObj }).lean().exec(),
    ]);

    const totalTickets = tickets.length;
    const completedTickets = tickets.filter(t => t.status === 'Ready' || t.status === 'Served');
    const activeTickets = tickets.filter(t => t.status === 'Queued' || t.status === 'Preparing');
    const rushTickets = tickets.filter(t => t.priority === 'Rush');

    const durationsSec = completedTickets.map(t => t.prepDurationSec || 320);
    const avgPrepSeconds = durationsSec.length
      ? Math.round(durationsSec.reduce((a, b) => a + b, 0) / durationsSec.length)
      : 0;

    const withinSlaCount = completedTickets.filter(t => {
      const dur = t.prepDurationSec || 320;
      return dur <= (t.targetPrepMinutes || 12) * 60;
    }).length;
    const slaCompliancePct = completedTickets.length
      ? Math.round((withinSlaCount / completedTickets.length) * 100)
      : 100;

    const stationBreakdownMap = new Map<
      string,
      {
        station: string;
        total: number;
        active: number;
        completed: number;
        rush: number;
        totalSec: number;
        slaHits: number;
        slaTargetMin: number;
      }
    >();
    for (const s of stations) {
      stationBreakdownMap.set(s.name, {
        station: s.name,
        total: 0,
        active: 0,
        completed: 0,
        rush: 0,
        totalSec: 0,
        slaHits: 0,
        slaTargetMin: s.slaMinutes,
      });
    }

    for (const t of tickets) {
      const entry = stationBreakdownMap.get(t.station) ?? {
        station: t.station,
        total: 0,
        active: 0,
        completed: 0,
        rush: 0,
        totalSec: 0,
        slaHits: 0,
        slaTargetMin: t.targetPrepMinutes || 12,
      };
      entry.total += 1;
      if (t.status === 'Queued' || t.status === 'Preparing') entry.active += 1;
      if (t.status === 'Ready' || t.status === 'Served') {
        entry.completed += 1;
        const dur = t.prepDurationSec || 320;
        entry.totalSec += dur;
        if (dur <= entry.slaTargetMin * 60) entry.slaHits += 1;
      }
      if (t.priority === 'Rush') entry.rush += 1;
      stationBreakdownMap.set(t.station, entry);
    }

    let stationMetrics = Array.from(stationBreakdownMap.values()).map(s => ({
      station: s.station,
      totalTickets: s.total,
      activeTickets: s.active,
      completedTickets: s.completed,
      rushTickets: s.rush,
      slaTargetMin: s.slaTargetMin,
      avgPrepMin: s.completed ? Number((s.totalSec / s.completed / 60).toFixed(1)) : 0,
      slaPct: s.completed ? Math.round((s.slaHits / s.completed) * 100) : 100,
    }));

    const courseCounts = new Map<string, number>();
    for (const t of tickets) {
      const c = t.course || 'Main';
      courseCounts.set(c, (courseCounts.get(c) ?? 0) + 1);
    }

    const search = asCleanString(query?.search, 80).toLowerCase();
    if (search) {
      stationMetrics = stationMetrics.filter(s => s.station.toLowerCase().includes(search));
    }
    const sortBy = asCleanString(query?.sortBy, 40) || 'totalTickets';
    const sortDir = query?.sortOrder === 'asc' ? 1 : -1;
    stationMetrics.sort((a, b) => {
      if (sortBy === 'station') return a.station.localeCompare(b.station) * sortDir;
      const av = Number((a as Record<string, unknown>)[sortBy] ?? 0);
      const bv = Number((b as Record<string, unknown>)[sortBy] ?? 0);
      return (av - bv) * sortDir;
    });

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query?.limit) || 12));
    const totalStations = stationMetrics.length;
    const pagedStationMetrics = stationMetrics.slice((page - 1) * limit, page * limit);

    return {
      summary: {
        totalTickets,
        activeCount: activeTickets.length,
        completedCount: completedTickets.length,
        rushCount: rushTickets.length,
        avgPrepMinutes: Number((avgPrepSeconds / 60).toFixed(1)),
        slaCompliancePct,
      },
      stationMetrics: pagedStationMetrics,
      stationMeta: buildPaginationMeta(page, limit, totalStations),
      courseBreakdown: Array.from(courseCounts.entries()).map(([course, count]) => ({
        course,
        count,
      })),
      recentCompleted: completedTickets.slice(0, 8),
    };
  }

  // --- KITCHEN STATIONS ---
  @Get('kitchen-stations')
  @RequirePermissions('kitchen:read')
  async listKitchenStations(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'code',
        'printerName',
        'slaMinutes',
        'maxConcurrentTickets',
        'isActive',
        'createdAt',
      ],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { printerName: rx }];
    }
    const [items, total] = await Promise.all([
      this.stationModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.stationModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('kitchen-stations')
  @RequirePermissions('kitchen:write')
  async createKitchenStation(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 60);
    if (!name) throw new BadRequestException('Station name is required.');
    return this.stationModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId:
        body?.branchId && Types.ObjectId.isValid(String(body.branchId))
          ? new Types.ObjectId(String(body.branchId))
          : undefined,
      name,
      code: asCleanString(body?.code, 20) || `KDS-${name.slice(0, 3).toUpperCase()}`,
      printerName: asCleanString(body?.printerName, 60) || 'KDS-Display-Main',
      displayColor: asCleanString(body?.displayColor, 20) || '#059669',
      slaMinutes: Math.max(1, asPositiveNumber(body?.slaMinutes, 12)),
      maxConcurrentTickets: Math.max(1, asPositiveNumber(body?.maxConcurrentTickets, 15)),
      assignedStaff: Array.isArray(body?.assignedStaff)
        ? body.assignedStaff.map(x => asCleanString(x, 60)).filter(Boolean)
        : [],
      autoPrintTicket: body?.autoPrintTicket !== false,
      isActive: body?.isActive !== false,
    });
  }

  @Patch('kitchen-stations/:id')
  @RequirePermissions('kitchen:write')
  async updateKitchenStation(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid station id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 60);
    if (body.printerName !== undefined) update.printerName = asCleanString(body.printerName, 60);
    if (body.displayColor !== undefined) update.displayColor = asCleanString(body.displayColor, 20);
    if (body.slaMinutes !== undefined)
      update.slaMinutes = Math.max(1, asPositiveNumber(body.slaMinutes, 12));
    if (body.maxConcurrentTickets !== undefined)
      update.maxConcurrentTickets = Math.max(1, asPositiveNumber(body.maxConcurrentTickets, 15));
    if (body.autoPrintTicket !== undefined) update.autoPrintTicket = Boolean(body.autoPrintTicket);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.assignedStaff))
      update.assignedStaff = body.assignedStaff.map(x => asCleanString(x, 60)).filter(Boolean);
    return this.stationModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('kitchen-stations/:id')
  @RequirePermissions('kitchen:write')
  async deleteKitchenStation(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid station id');
    await this.stationModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- KITCHEN ROUTING RULES ---
  @Get('kitchen-routing')
  @RequirePermissions('kitchen:read')
  async listKitchenRouting(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'priority',
        'name',
        'matchType',
        'matchValue',
        'targetStation',
        'course',
        'autoRush',
        'isActive',
        'createdAt',
      ],
      'priority',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { matchValue: rx }, { targetStation: rx }, { course: rx }];
    }
    const [items, total] = await Promise.all([
      this.routingRuleModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.routingRuleModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('kitchen-routing')
  @RequirePermissions('kitchen:write')
  async createKitchenRouting(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    const matchValue = asCleanString(body?.matchValue, 80);
    const targetStation = asCleanString(body?.targetStation, 60);
    if (!name || !matchValue || !targetStation)
      throw new BadRequestException('Rule name, match value, and target station are required.');
    const allowedMatch = ['category', 'channel', 'serviceType', 'item_sku'] as const;
    const matchType = allowedMatch.includes(body?.matchType as (typeof allowedMatch)[number])
      ? (body.matchType as (typeof allowedMatch)[number])
      : 'category';
    const allowedCourse = ['Starter', 'Main', 'Dessert', 'Beverage'] as const;
    const course = allowedCourse.includes(body?.course as (typeof allowedCourse)[number])
      ? (body.course as (typeof allowedCourse)[number])
      : 'Main';
    return this.routingRuleModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      priority: asPositiveNumber(body?.priority, 10),
      matchType,
      matchValue,
      targetStation,
      course,
      autoRush: Boolean(body?.autoRush),
      isActive: body?.isActive !== false,
    });
  }

  @Patch('kitchen-routing/:id')
  @RequirePermissions('kitchen:write')
  async updateKitchenRouting(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid routing rule id');
    const update: Record<string, unknown> = {};
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (body.autoRush !== undefined) update.autoRush = Boolean(body.autoRush);
    if (body.priority !== undefined) update.priority = asPositiveNumber(body.priority, 10);
    if (body.targetStation !== undefined)
      update.targetStation = asCleanString(body.targetStation, 60);
    return this.routingRuleModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('kitchen-routing/:id')
  @RequirePermissions('kitchen:write')
  async deleteKitchenRouting(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid routing rule id');
    await this.routingRuleModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // =========================================================================
  // FLOOR TABLES, RESERVATIONS, CATERING, PRODUCTION, DELIVERIES
  // =========================================================================

  @Get('tables/overview')
  @RequirePermissions('tables:read')
  async getTablesOverview(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') branchId?: string
  ) {
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, branchId),
    };
    const tables = await this.tableModel.find(filter).sort({ tableNumber: 1 }).lean().exec();

    const totalTables = tables.length;
    const totalSeats = tables.reduce((s, t) => s + (t.seats || 0), 0);
    const availableCount = tables.filter(t => t.status === 'Available').length;
    const occupiedCount = tables.filter(t => t.status === 'Occupied').length;
    const reservedCount = tables.filter(t => t.status === 'Reserved').length;
    const cleaningCount = tables.filter(t => t.status === 'Cleaning').length;
    const occupiedSeats = tables
      .filter(t => t.status === 'Occupied')
      .reduce((s, t) => s + (t.seats || 0), 0);
    const activeBillTotal = Number(
      tables.reduce((s, t) => s + (t.currentBillTotal || 0), 0).toFixed(2)
    );
    const occupancyPct = totalTables ? Math.round((occupiedCount / totalTables) * 100) : 0;

    const zoneMap = new Map<
      string,
      {
        zone: string;
        floorName: string;
        total: number;
        seats: number;
        available: number;
        occupied: number;
        reserved: number;
        cleaning: number;
        revenue: number;
      }
    >();
    const floorMap = new Map<
      string,
      { floorName: string; total: number; seats: number; occupied: number; available: number }
    >();

    for (const t of tables) {
      const zName = t.zone || 'Main Dining';
      const fName = t.floorName || 'Ground Floor';
      const zEntry = zoneMap.get(zName) ?? {
        zone: zName,
        floorName: fName,
        total: 0,
        seats: 0,
        available: 0,
        occupied: 0,
        reserved: 0,
        cleaning: 0,
        revenue: 0,
      };
      zEntry.total += 1;
      zEntry.seats += t.seats || 0;
      if (t.status === 'Available') zEntry.available += 1;
      if (t.status === 'Occupied') zEntry.occupied += 1;
      if (t.status === 'Reserved') zEntry.reserved += 1;
      if (t.status === 'Cleaning') zEntry.cleaning += 1;
      zEntry.revenue = Number((zEntry.revenue + (t.currentBillTotal || 0)).toFixed(2));
      zoneMap.set(zName, zEntry);

      const fEntry = floorMap.get(fName) ?? {
        floorName: fName,
        total: 0,
        seats: 0,
        occupied: 0,
        available: 0,
      };
      fEntry.total += 1;
      fEntry.seats += t.seats || 0;
      if (t.status === 'Occupied') fEntry.occupied += 1;
      if (t.status === 'Available') fEntry.available += 1;
      floorMap.set(fName, fEntry);
    }

    return {
      summary: {
        totalTables,
        totalSeats,
        availableCount,
        occupiedCount,
        reservedCount,
        cleaningCount,
        occupiedSeats,
        occupancyPct,
        activeBillTotal,
      },
      zoneStats: Array.from(zoneMap.values()),
      floorStats: Array.from(floorMap.values()),
    };
  }

  @Get('tables/settings')
  @RequirePermissions('tables:read')
  async getTableSettings(@CurrentUser() auth: AuthenticatedContext) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    let settings = await this.tableSettingsModel.findOne({ tenantId: tenantObj }).lean().exec();
    if (!settings) {
      const created = await this.tableSettingsModel.create({
        tenantId: tenantObj,
        defaultTurnMinutes: 90,
        reservationGraceMinutes: 15,
        autoCleaningMinutes: 10,
        gridSnapPx: 16,
        enableOnlineFloorBooking: true,
        allowTableMerge: true,
        autoReserveFromBooking: true,
        defaultMaxPartySize: 20,
        floors: ['Ground Floor', 'Garden & Terrace', 'Rooftop & Lounge'],
        zones: [
          'Main Dining',
          'Bar Counter',
          'Garden Patio',
          'Private Lounge',
          'Cafe Counter',
          'Rooftop Deck',
        ],
      });
      settings = created.toObject();
    }
    return settings;
  }

  @Patch('tables/settings')
  @RequirePermissions('tables:write')
  async updateTableSettings(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};
    if (body.defaultTurnMinutes !== undefined)
      update.defaultTurnMinutes = Math.max(
        15,
        Math.min(360, asPositiveNumber(body.defaultTurnMinutes, 90))
      );
    if (body.reservationGraceMinutes !== undefined)
      update.reservationGraceMinutes = Math.max(
        0,
        Math.min(120, asPositiveNumber(body.reservationGraceMinutes, 15))
      );
    if (body.autoCleaningMinutes !== undefined)
      update.autoCleaningMinutes = Math.max(
        0,
        Math.min(60, asPositiveNumber(body.autoCleaningMinutes, 10))
      );
    if (body.gridSnapPx !== undefined)
      update.gridSnapPx = Math.max(4, Math.min(48, asPositiveNumber(body.gridSnapPx, 16)));
    if (body.defaultMaxPartySize !== undefined)
      update.defaultMaxPartySize = Math.max(
        1,
        Math.min(100, asPositiveNumber(body.defaultMaxPartySize, 20))
      );
    if (body.enableOnlineFloorBooking !== undefined)
      update.enableOnlineFloorBooking = Boolean(body.enableOnlineFloorBooking);
    if (body.allowTableMerge !== undefined) update.allowTableMerge = Boolean(body.allowTableMerge);
    if (body.autoReserveFromBooking !== undefined)
      update.autoReserveFromBooking = Boolean(body.autoReserveFromBooking);
    if (Array.isArray(body.floors)) {
      update.floors = Array.from(
        new Set(body.floors.map(x => asCleanString(x, 60)).filter(Boolean))
      );
    }
    if (Array.isArray(body.zones)) {
      update.zones = Array.from(new Set(body.zones.map(x => asCleanString(x, 60)).filter(Boolean)));
    }

    const updated = await this.tableSettingsModel
      .findOneAndUpdate(
        { tenantId: tenantObj },
        { $set: update, $setOnInsert: { tenantId: tenantObj } },
        { returnDocument: 'after', upsert: true }
      )
      .lean()
      .exec();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'TableSettings',
      summary: 'Updated floor plan & dining room operational settings',
    });
    return updated;
  }

  @Patch('tables/layout/bulk')
  @RequirePermissions('tables:write')
  async saveFloorPlanLayout(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      positions?: Array<{
        id?: string;
        posX?: number;
        posY?: number;
        width?: number;
        height?: number;
        rotation?: number;
        floorName?: string;
        zone?: string;
      }>;
    }
  ) {
    const positions = Array.isArray(body?.positions) ? body.positions : [];
    if (positions.length === 0)
      throw new BadRequestException('No table layout positions provided.');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    let updatedCount = 0;

    for (const item of positions) {
      const id = asCleanString(item.id, 64);
      if (!Types.ObjectId.isValid(id)) continue;
      const setFields: Record<string, unknown> = {};
      if (item.posX !== undefined && Number.isFinite(Number(item.posX)))
        setFields.posX = Math.max(0, Math.min(2000, Math.round(Number(item.posX))));
      if (item.posY !== undefined && Number.isFinite(Number(item.posY)))
        setFields.posY = Math.max(0, Math.min(2000, Math.round(Number(item.posY))));
      if (item.width !== undefined && Number.isFinite(Number(item.width)))
        setFields.width = Math.max(64, Math.min(360, Math.round(Number(item.width))));
      if (item.height !== undefined && Number.isFinite(Number(item.height)))
        setFields.height = Math.max(64, Math.min(360, Math.round(Number(item.height))));
      if (item.rotation !== undefined && Number.isFinite(Number(item.rotation)))
        setFields.rotation = Math.round(Number(item.rotation)) % 360;
      if (item.floorName) setFields.floorName = asCleanString(item.floorName, 60);
      if (item.zone) setFields.zone = asCleanString(item.zone, 60);

      if (Object.keys(setFields).length > 0) {
        const res = await this.tableModel
          .updateOne(
            { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
            { $set: setFields }
          )
          .exec();
        if (res.matchedCount > 0) updatedCount += 1;
      }
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'FloorPlanLayout',
      summary: `Saved floor plan coordinates for ${updatedCount} table(s)`,
    });
    return { ok: true, updatedCount };
  }

  @Get('tables')
  @RequirePermissions('tables:read')
  async listTables(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'tableNumber',
        'floorName',
        'zone',
        'seats',
        'shape',
        'status',
        'currentBillTotal',
        'minSpend',
        'isVip',
        'createdAt',
      ],
      'tableNumber'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const zone = asCleanString(query.zone, 60) || asCleanString(query.category, 60);
    if (zone && zone !== 'All') filter.zone = zone;
    const floorName = asCleanString(query.floorName, 60);
    if (floorName && floorName !== 'All') filter.floorName = floorName;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { tableNumber: rx },
        { zone: rx },
        { floorName: rx },
        { serverName: rx },
        { notes: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.tableModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.tableModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('tables')
  @RequirePermissions('tables:write')
  async createTable(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const branchIdStr =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64) || auth.branchId;
    if (!branchIdStr || !Types.ObjectId.isValid(branchIdStr)) {
      throw new BadRequestException('Branch is required for floor table.');
    }
    const tableNumber = asCleanString(body?.tableNumber, 20);
    if (!tableNumber) throw new BadRequestException('Table number is required.');

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchObj = new Types.ObjectId(branchIdStr);
    const existing = await this.tableModel
      .findOne({ tenantId: tenantObj, branchId: branchObj, tableNumber })
      .lean()
      .exec();
    if (existing)
      throw new BadRequestException(`Table "${tableNumber}" already exists in this branch.`);

    const count = await this.tableModel
      .countDocuments({ tenantId: tenantObj, branchId: branchObj })
      .exec();
    const seats = Math.max(1, asPositiveNumber(body?.seats, 4));
    const shape = body?.shape === 'round' || body?.shape === 'rect' ? body.shape : 'square';
    const defaultWidth = shape === 'rect' ? 156 : 108;
    const defaultHeight = shape === 'rect' ? 96 : 108;

    const created = await this.tableModel.create({
      tenantId: tenantObj,
      branchId: branchObj,
      tableNumber,
      floorName: asCleanString(body?.floorName, 60) || 'Ground Floor',
      zone: asCleanString(body?.zone, 60) || 'Main Dining',
      seats,
      minCapacity: Math.max(1, Math.min(seats, asPositiveNumber(body?.minCapacity, 1))),
      maxCapacity: Math.max(seats, asPositiveNumber(body?.maxCapacity, seats + 2)),
      shape,
      posX:
        body?.posX !== undefined
          ? Math.max(0, asPositiveNumber(body.posX, 40))
          : 40 + (count % 5) * 168,
      posY:
        body?.posY !== undefined
          ? Math.max(0, asPositiveNumber(body.posY, 40))
          : 40 + Math.floor(count / 5) * 140,
      width:
        body?.width !== undefined
          ? Math.max(64, asPositiveNumber(body.width, defaultWidth))
          : defaultWidth,
      height:
        body?.height !== undefined
          ? Math.max(64, asPositiveNumber(body.height, defaultHeight))
          : defaultHeight,
      rotation: Number(body?.rotation) || 0,
      isVip: Boolean(body?.isVip),
      isAccessible: body?.isAccessible !== false,
      isCombinable: body?.isCombinable !== false,
      combinedWith: asCleanString(body?.combinedWith, 40),
      minSpend: asPositiveNumber(body?.minSpend, 0),
      serverName: asCleanString(body?.serverName, 80),
      notes: asCleanString(body?.notes, 200),
      status: 'Available',
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'DiningTable',
      resourceId: created.tableNumber,
      summary: `Created floor table ${created.tableNumber} (${created.seats} seats, ${created.zone})`,
    });
    return created;
  }

  @Patch('tables/:id')
  @RequirePermissions('tables:write')
  async updateTable(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid table id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};

    if (body.tableNumber !== undefined) {
      const nextNum = asCleanString(body.tableNumber, 20);
      if (!nextNum) throw new BadRequestException('Table number cannot be empty.');
      update.tableNumber = nextNum;
    }
    if (body.floorName !== undefined)
      update.floorName = asCleanString(body.floorName, 60) || 'Ground Floor';
    if (body.zone !== undefined) update.zone = asCleanString(body.zone, 60) || 'Main Dining';
    if (body.seats !== undefined) update.seats = Math.max(1, asPositiveNumber(body.seats, 4));
    if (body.minCapacity !== undefined)
      update.minCapacity = Math.max(1, asPositiveNumber(body.minCapacity, 1));
    if (body.maxCapacity !== undefined)
      update.maxCapacity = Math.max(1, asPositiveNumber(body.maxCapacity, 6));
    if (body.shape === 'round' || body.shape === 'square' || body.shape === 'rect')
      update.shape = body.shape;
    if (body.posX !== undefined) update.posX = Math.max(0, Math.round(Number(body.posX) || 0));
    if (body.posY !== undefined) update.posY = Math.max(0, Math.round(Number(body.posY) || 0));
    if (body.width !== undefined)
      update.width = Math.max(64, Math.min(360, Math.round(Number(body.width) || 108)));
    if (body.height !== undefined)
      update.height = Math.max(64, Math.min(360, Math.round(Number(body.height) || 108)));
    if (body.rotation !== undefined) update.rotation = Math.round(Number(body.rotation) || 0) % 360;
    if (body.isVip !== undefined) update.isVip = Boolean(body.isVip);
    if (body.isAccessible !== undefined) update.isAccessible = Boolean(body.isAccessible);
    if (body.isCombinable !== undefined) update.isCombinable = Boolean(body.isCombinable);
    if (body.combinedWith !== undefined) update.combinedWith = asCleanString(body.combinedWith, 40);
    if (body.minSpend !== undefined) update.minSpend = asPositiveNumber(body.minSpend, 0);
    if (body.serverName !== undefined) update.serverName = asCleanString(body.serverName, 80);
    if (body.notes !== undefined) update.notes = asCleanString(body.notes, 200);

    const allowedStatuses = ['Available', 'Occupied', 'Reserved', 'Cleaning'] as const;
    if (body.status !== undefined) {
      const st = allowedStatuses.includes(body.status as (typeof allowedStatuses)[number])
        ? (body.status as (typeof allowedStatuses)[number])
        : 'Available';
      update.status = st;
      if (st === 'Available' || st === 'Cleaning') {
        update.currentOrderNumber = '';
        update.currentBillTotal = 0;
        update.occupiedSince = null;
      } else if (st === 'Occupied') {
        update.occupiedSince = new Date();
      }
    }

    const updated = await this.tableModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Floor table not found.');
    return updated;
  }

  @Delete('tables/:id')
  @RequirePermissions('tables:write')
  async deleteTable(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid table id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const existing = await this.tableModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) })
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Table not found.');
    if (existing.status === 'Occupied') {
      throw new BadRequestException(
        `Cannot delete occupied table "${existing.tableNumber}". Close or clear its bill first.`
      );
    }
    await this.tableModel.deleteOne({ _id: existing._id, tenantId: tenantObj }).exec();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'DiningTable',
      resourceId: existing.tableNumber,
      summary: `Removed table ${existing.tableNumber} (${existing.zone})`,
    });
    return { ok: true };
  }

  @Post('tables/join')
  @RequirePermissions('tables:write')
  async joinTables(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      tableIds?: string[];
      tableNumbers?: string[];
      branchId?: string;
    }
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchIdStr =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64) || auth.branchId;

    const cleanIds = Array.isArray(body?.tableIds)
      ? body.tableIds.filter(id => Types.ObjectId.isValid(id)).map(id => new Types.ObjectId(id))
      : [];
    const cleanNums = Array.isArray(body?.tableNumbers)
      ? Array.from(new Set(body.tableNumbers.map(n => asCleanString(n, 24)).filter(Boolean)))
      : [];

    if (cleanIds.length < 2 && cleanNums.length < 2) {
      throw new BadRequestException('Select at least 2 tables to join.');
    }

    const result = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const query: Record<string, unknown> = { tenantId: tenantObj, ...this.branchScope(auth, branchIdStr) };
      if (cleanIds.length >= 2) {
        query._id = { $in: cleanIds };
      } else {
        query.tableNumber = { $in: cleanNums };
      }

      const tables = await this.tableModel.find(query, undefined, opts).sort({ tableNumber: 1 }).exec();
      if (tables.length < 2) {
        throw new BadRequestException('Could not locate at least 2 matching tables in this branch.');
      }
      const uniqueBranchIds = new Set(tables.map(t => String(t.branchId)));
      if (uniqueBranchIds.size > 1) {
        throw new BadRequestException('Tables must belong to the same branch to join.');
      }
      const nonCombinable = tables.find(t => t.isCombinable === false);
      if (nonCombinable) {
        throw new BadRequestException(`Table "${nonCombinable.tableNumber}" is not marked combinable.`);
      }

      const activeOrders = Array.from(
        new Set(tables.map(t => t.currentOrderNumber).filter(Boolean))
      );
      if (activeOrders.length > 1) {
        throw new BadRequestException(
          `Cannot join tables with separate active orders (${activeOrders.join(', ')}).`
        );
      }

      const joinedNums = tables.map(t => t.tableNumber);
      const sharedOrderNumber = activeOrders[0] || '';
      let sharedOrderTotal = 0;

      if (sharedOrderNumber) {
        const order = await this.orderModel
          .findOne({ tenantId: tenantObj, orderNumber: sharedOrderNumber }, undefined, opts)
          .exec();
        if (order) {
          sharedOrderTotal = order.totalAmount;
          order.tableNumber = joinedNums[0]!;
          order.joinedTableNumbers = joinedNums;
          await order.save(opts);
          await this.ticketModel
            .updateMany(
              { tenantId: tenantObj, orderNumber: sharedOrderNumber },
              { $set: { tableNumber: joinedNums.join(' + ') } },
              opts
            )
            .exec();
        }
      }

      const now = new Date();
      for (const tbl of tables) {
        tbl.combinedWith = joinedNums.filter(n => n !== tbl.tableNumber).join(', ');
        if (sharedOrderNumber) {
          tbl.status = 'Occupied';
          tbl.currentOrderNumber = sharedOrderNumber;
          tbl.currentBillTotal = sharedOrderTotal;
          tbl.occupiedSince = tbl.occupiedSince || now;
        }
        await tbl.save(opts);
      }

      return { joinedTableNumbers: joinedNums, tables: tables.map(t => t.toObject()), orderNumber: sharedOrderNumber };
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'JOIN_TABLES',
      resource: 'DiningTable',
      resourceId: result.joinedTableNumbers.join('+'),
      summary: `Joined floor tables ${result.joinedTableNumbers.join(' + ')}`,
    });

    return result;
  }

  @Post('tables/unjoin')
  @RequirePermissions('tables:write')
  async unjoinTables(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { tableId?: string; tableNumber?: string; branchId?: string }
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchIdStr =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64) || auth.branchId;

    const result = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const scope = this.branchScope(auth, branchIdStr);
      const anchor =
        body?.tableId && Types.ObjectId.isValid(body.tableId)
          ? await this.tableModel
              .findOne({ _id: new Types.ObjectId(body.tableId), tenantId: tenantObj, ...scope }, undefined, opts)
              .exec()
          : await this.tableModel
              .findOne(
                { tenantId: tenantObj, ...scope, tableNumber: asCleanString(body?.tableNumber, 24) },
                undefined,
                opts
              )
              .exec();
      if (!anchor) throw new NotFoundException('Table not found.');

      const linkedNumbers = anchor.combinedWith
        ? anchor.combinedWith.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      const groupNumbers = Array.from(new Set([anchor.tableNumber, ...linkedNumbers]));

      const rxAnchor = new RegExp(`(^|,\\s*)${escapeRegExp(anchor.tableNumber)}(\\s*,|$)`);
      const groupTables = await this.tableModel
        .find(
          {
            tenantId: tenantObj,
            branchId: anchor.branchId,
            $or: [{ tableNumber: { $in: groupNumbers } }, { combinedWith: rxAnchor }],
          },
          undefined,
          opts
        )
        .exec();

      const activeOrderNumber = anchor.currentOrderNumber;
      for (const tbl of groupTables) {
        tbl.combinedWith = '';
        if (activeOrderNumber && tbl.currentOrderNumber === activeOrderNumber && tbl.tableNumber !== anchor.tableNumber) {
          tbl.status = 'Available';
          tbl.currentOrderNumber = '';
          tbl.currentBillTotal = 0;
          tbl.occupiedSince = undefined;
        }
        await tbl.save(opts);
      }

      if (activeOrderNumber) {
        await this.orderModel
          .updateOne(
            { tenantId: tenantObj, orderNumber: activeOrderNumber },
            { $set: { tableNumber: anchor.tableNumber, joinedTableNumbers: [] } },
            opts
          )
          .exec();
        await this.ticketModel
          .updateMany(
            { tenantId: tenantObj, orderNumber: activeOrderNumber },
            { $set: { tableNumber: anchor.tableNumber } },
            opts
          )
          .exec();
      }

      return { ok: true, unjoinedTables: groupTables.map(t => t.tableNumber) };
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UNJOIN_TABLES',
      resource: 'DiningTable',
      resourceId: result.unjoinedTables.join(','),
      summary: `Unjoined floor tables (${result.unjoinedTables.join(', ')})`,
    });

    return result;
  }

  @Get('reservations/overview')
  @RequirePermissions('reservations:read')
  async getReservationsOverview(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') branchId?: string
  ) {
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, branchId),
    };
    const all = await this.resModel.find(filter).sort({ reservationTime: 1 }).lean().exec();

    const todayStr = new Date().toISOString().slice(0, 10);
    const normalized = all.map(r => ({
      ...r,
      effectiveDate: r.reservationDate || r.reservationTime.slice(0, 10),
    }));

    const todayList = normalized.filter(r => r.effectiveDate === todayStr);
    const upcomingList = normalized.filter(
      r => r.effectiveDate >= todayStr && (r.status === 'Confirmed' || r.status === 'Pending')
    );
    const channelMap = new Map<string, { channel: string; bookings: number; covers: number }>();
    for (const r of normalized) {
      const ch = r.channel || 'Phone';
      const entry = channelMap.get(ch) ?? { channel: ch, bookings: 0, covers: 0 };
      entry.bookings += 1;
      entry.covers += r.partySize || 0;
      channelMap.set(ch, entry);
    }

    return {
      todayDate: todayStr,
      summary: {
        totalBookings: normalized.length,
        todayCount: todayList.length,
        todayCovers: todayList.reduce((s, r) => s + (r.partySize || 0), 0),
        upcomingCount: upcomingList.length,
        confirmedCount: normalized.filter(r => r.status === 'Confirmed').length,
        seatedCount: normalized.filter(r => r.status === 'Seated').length,
        completedCount: normalized.filter(r => r.status === 'Completed').length,
        cancelledCount: normalized.filter(r => r.status === 'Cancelled').length,
        noShowCount: normalized.filter(r => r.status === 'No-Show').length,
        totalCovers: normalized
          .filter(r => r.status !== 'Cancelled' && r.status !== 'No-Show')
          .reduce((s, r) => s + (r.partySize || 0), 0),
        depositCollected: Number(
          normalized
            .filter(r => r.depositStatus === 'Paid')
            .reduce((s, r) => s + (r.depositAmount || 0), 0)
            .toFixed(2)
        ),
      },
      channelBreakdown: Array.from(channelMap.values()),
      upcomingArrivals: upcomingList.slice(0, 8),
    };
  }

  @Get('reservations/calendar')
  @RequirePermissions('reservations:read')
  async getReservationsCalendar(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const search = asCleanString(query.search, 80);
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { guestName: rx },
        { guestPhone: rx },
        { reservationCode: rx },
        { tableNumber: rx },
        { occasion: rx },
      ];
    }

    const month = asCleanString(query.month, 10) || new Date().toISOString().slice(0, 7);
    const all = await this.resModel.find(filter).sort({ reservationTime: 1 }).lean().exec();

    const dateStats = new Map<
      string,
      {
        date: string;
        total: number;
        covers: number;
        confirmed: number;
        seated: number;
        completed: number;
      }
    >();
    const monthItems = [];

    for (const r of all) {
      const dateStr = r.reservationDate || r.reservationTime.slice(0, 10);
      if (!dateStr.startsWith(month)) continue;
      const enriched = { ...r, reservationDate: dateStr };
      monthItems.push(enriched);

      const ds = dateStats.get(dateStr) ?? {
        date: dateStr,
        total: 0,
        covers: 0,
        confirmed: 0,
        seated: 0,
        completed: 0,
      };
      ds.total += 1;
      if (r.status !== 'Cancelled' && r.status !== 'No-Show') ds.covers += r.partySize || 0;
      if (r.status === 'Confirmed' || r.status === 'Pending') ds.confirmed += 1;
      if (r.status === 'Seated') ds.seated += 1;
      if (r.status === 'Completed') ds.completed += 1;
      dateStats.set(dateStr, ds);
    }

    return {
      month,
      days: Array.from(dateStats.values()),
      items: monthItems,
    };
  }

  @Get('reservations')
  @RequirePermissions('reservations:read')
  async listReservations(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'reservationTime',
        'reservationDate',
        'reservationCode',
        'guestName',
        'guestPhone',
        'partySize',
        'tableNumber',
        'channel',
        'depositAmount',
        'status',
        'createdAt',
      ],
      'reservationTime',
      'asc'
    );
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const channel = asCleanString(query.channel, 40) || asCleanString(query.category, 40);
    if (channel && channel !== 'All') filter.channel = channel;
    const date = asCleanString(query.date, 20);
    if (date) {
      const dateRx = new RegExp(`^${escapeRegExp(date)}`);
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        { $or: [{ reservationDate: date }, { reservationTime: dateRx }] },
      ];
    }
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { reservationCode: rx },
        { guestName: rx },
        { guestPhone: rx },
        { guestEmail: rx },
        { tableNumber: rx },
        { occasion: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.resModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.resModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Get('reservations/:id')
  @RequirePermissions('reservations:read')
  async getReservationDetail(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid reservation id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const reservation = await this.resModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) })
      .lean()
      .exec();
    if (!reservation) throw new NotFoundException('Reservation not found.');

    const [branch, table, availableTables] = await Promise.all([
      this.branchModel.findById(reservation.branchId).lean().exec(),
      reservation.tableNumber
        ? this.tableModel
            .findOne({
              tenantId: tenantObj,
              branchId: reservation.branchId,
              tableNumber: reservation.tableNumber,
            })
            .lean()
            .exec()
        : Promise.resolve(null),
      this.tableModel
        .find({ tenantId: tenantObj, branchId: reservation.branchId })
        .sort({ tableNumber: 1 })
        .lean()
        .exec(),
    ]);
    return { reservation, branch, table, availableTables };
  }

  @Post('reservations')
  @RequirePermissions('reservations:write')
  async createReservation(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const branchIdStr =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64) || auth.branchId;
    if (!branchIdStr || !Types.ObjectId.isValid(branchIdStr))
      throw new BadRequestException('Branch is required.');
    const guestName = asCleanString(body?.guestName, 100);
    if (!guestName) throw new BadRequestException('Guest name is required.');

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchObj = new Types.ObjectId(branchIdStr);
    const rawTime =
      asCleanString(body?.reservationTime, 40) || `${new Date().toISOString().slice(0, 10)} 19:00`;
    const reservationDate = asCleanString(body?.reservationDate, 20) || rawTime.slice(0, 10);
    const reservationTime =
      rawTime.length <= 5 && reservationDate ? `${reservationDate} ${rawTime}` : rawTime;

    const tableNumber = asCleanString(body?.tableNumber, 20);
    let tableId = asCleanString(body?.tableId, 64);
    let zone = asCleanString(body?.zone, 60);
    if (tableNumber) {
      const tbl = await this.tableModel
        .findOne({ tenantId: tenantObj, branchId: branchObj, tableNumber })
        .lean()
        .exec();
      if (tbl) {
        tableId = String(tbl._id);
        zone = zone || tbl.zone;
      }
    }

    const allowedChannels = [
      'Walk-in',
      'Phone',
      'Website',
      'Google Reserve',
      'VIP Concierge',
    ] as const;
    const channel = allowedChannels.includes(body?.channel as (typeof allowedChannels)[number])
      ? (body.channel as (typeof allowedChannels)[number])
      : 'Phone';
    const allowedDepositStatuses = ['None', 'Pending', 'Paid', 'Refunded'] as const;
    const depositAmount = asPositiveNumber(body?.depositAmount, 0);
    const depositStatus = allowedDepositStatuses.includes(
      body?.depositStatus as (typeof allowedDepositStatuses)[number]
    )
      ? (body.depositStatus as (typeof allowedDepositStatuses)[number])
      : depositAmount > 0
        ? 'Pending'
        : 'None';

    const allowedInitStatuses = ['Confirmed', 'Pending', 'Seated'] as const;
    const status = allowedInitStatuses.includes(
      body?.status as (typeof allowedInitStatuses)[number]
    )
      ? (body.status as (typeof allowedInitStatuses)[number])
      : 'Confirmed';

    const created = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const [resDoc] = await this.resModel.create(
        [
          {
            tenantId: tenantObj,
            branchId: branchObj,
            reservationCode:
              asCleanString(body?.reservationCode, 30) ||
              `RES-${Math.floor(10000 + Math.random() * 89999)}`,
            guestName,
            guestPhone: asCleanString(body?.guestPhone, 40),
            guestEmail: asCleanString(body?.guestEmail, 100),
            partySize: Math.max(1, asPositiveNumber(body?.partySize, 2)),
            reservationDate,
            reservationTime,
            durationMinutes: Math.max(30, asPositiveNumber(body?.durationMinutes, 90)),
            channel,
            occasion: asCleanString(body?.occasion, 80),
            dietaryNotes: asCleanString(body?.dietaryNotes, 200),
            depositAmount,
            depositStatus,
            tableId,
            tableNumber,
            zone,
            assignedServer: asCleanString(body?.assignedServer, 80),
            notes: asCleanString(body?.notes, 250),
            status,
            ...(status === 'Seated' ? { checkedInAt: new Date() } : {}),
          },
        ],
        opts
      );

      if (tableNumber) {
        await this.tableModel
          .updateOne(
            {
              tenantId: tenantObj,
              branchId: branchObj,
              tableNumber,
              status: { $in: ['Available', 'Reserved'] },
            },
            {
              $set: {
                status: status === 'Seated' ? 'Occupied' : 'Reserved',
                ...(status === 'Seated' ? { occupiedSince: new Date() } : {}),
              },
            },
            opts
          )
          .exec();
      }
      return resDoc!;
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Reservation',
      resourceId: created.reservationCode,
      summary: `Booked ${created.guestName} (party of ${created.partySize}) for ${created.reservationTime}`,
    });
    return created;
  }

  @Patch('reservations/:id')
  @RequirePermissions('reservations:write')
  async updateReservation(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid reservation id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const updatedRes = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const existing = await this.resModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .exec();
      if (!existing) throw new NotFoundException('Reservation not found.');

      const prevTable = existing.tableNumber;

      if (body.guestName !== undefined)
        existing.guestName = asCleanString(body.guestName, 100) || existing.guestName;
      if (body.guestPhone !== undefined) existing.guestPhone = asCleanString(body.guestPhone, 40);
      if (body.guestEmail !== undefined) existing.guestEmail = asCleanString(body.guestEmail, 100);
      if (body.partySize !== undefined)
        existing.partySize = Math.max(1, asPositiveNumber(body.partySize, existing.partySize));
      if (body.reservationDate !== undefined)
        existing.reservationDate = asCleanString(body.reservationDate, 20);
      if (body.reservationTime !== undefined) {
        const nextTime = asCleanString(body.reservationTime, 40);
        if (nextTime) {
          existing.reservationTime = nextTime;
          if (!body.reservationDate) existing.reservationDate = nextTime.slice(0, 10);
        }
      }
      if (body.durationMinutes !== undefined)
        existing.durationMinutes = Math.max(30, asPositiveNumber(body.durationMinutes, 90));
      if (body.occasion !== undefined) existing.occasion = asCleanString(body.occasion, 80);
      if (body.dietaryNotes !== undefined)
        existing.dietaryNotes = asCleanString(body.dietaryNotes, 200);
      if (body.assignedServer !== undefined)
        existing.assignedServer = asCleanString(body.assignedServer, 80);
      if (body.notes !== undefined) existing.notes = asCleanString(body.notes, 250);
      if (body.cancelledReason !== undefined)
        existing.cancelledReason = asCleanString(body.cancelledReason, 200);

      const allowedChannels = [
        'Walk-in',
        'Phone',
        'Website',
        'Google Reserve',
        'VIP Concierge',
      ] as const;
      if (
        body.channel &&
        allowedChannels.includes(body.channel as (typeof allowedChannels)[number])
      ) {
        existing.channel = body.channel as (typeof allowedChannels)[number];
      }
      if (body.depositAmount !== undefined)
        existing.depositAmount = asPositiveNumber(body.depositAmount, 0);
      const allowedDepositStatuses = ['None', 'Pending', 'Paid', 'Refunded'] as const;
      if (
        body.depositStatus &&
        allowedDepositStatuses.includes(body.depositStatus as (typeof allowedDepositStatuses)[number])
      ) {
        existing.depositStatus = body.depositStatus as (typeof allowedDepositStatuses)[number];
      }

      if (body.tableNumber !== undefined) {
        const nextTable = asCleanString(body.tableNumber, 20);
        existing.tableNumber = nextTable;
        if (nextTable) {
          const tbl = await this.tableModel
            .findOne(
              { tenantId: tenantObj, branchId: existing.branchId, tableNumber: nextTable },
              undefined,
              opts
            )
            .lean()
            .exec();
          if (tbl) {
            existing.tableId = String(tbl._id);
            existing.zone = tbl.zone;
          }
        } else {
          existing.tableId = '';
          existing.zone = '';
        }
      }

      const allowedStatuses = [
        'Pending',
        'Confirmed',
        'Seated',
        'Completed',
        'Cancelled',
        'No-Show',
      ] as const;
      if (body.status !== undefined) {
        const nextStatus = allowedStatuses.includes(body.status as (typeof allowedStatuses)[number])
          ? (body.status as (typeof allowedStatuses)[number])
          : existing.status;
        existing.status = nextStatus;
        if (nextStatus === 'Seated' && !existing.checkedInAt) existing.checkedInAt = new Date();
        if (nextStatus === 'Completed' && !existing.completedAt) existing.completedAt = new Date();
      }

      await existing.save(opts);

      if (prevTable && prevTable !== existing.tableNumber) {
        await this.tableModel
          .updateOne(
            {
              tenantId: tenantObj,
              branchId: existing.branchId,
              tableNumber: prevTable,
              status: 'Reserved',
            },
            { $set: { status: 'Available' } },
            opts
          )
          .exec();
      }

      if (existing.tableNumber) {
        if (existing.status === 'Seated') {
          await this.tableModel
            .updateOne(
              { tenantId: tenantObj, branchId: existing.branchId, tableNumber: existing.tableNumber },
              { $set: { status: 'Occupied', occupiedSince: new Date() } },
              opts
            )
            .exec();
        } else if (existing.status === 'Confirmed') {
          await this.tableModel
            .updateOne(
              {
                tenantId: tenantObj,
                branchId: existing.branchId,
                tableNumber: existing.tableNumber,
                status: 'Available',
              },
              { $set: { status: 'Reserved' } },
              opts
            )
            .exec();
        } else if (
          existing.status === 'Completed' ||
          existing.status === 'Cancelled' ||
          existing.status === 'No-Show'
        ) {
          await this.tableModel
            .updateOne(
              {
                tenantId: tenantObj,
                branchId: existing.branchId,
                tableNumber: existing.tableNumber,
                status: { $in: ['Reserved', 'Occupied'] },
                currentOrderNumber: { $in: ['', null] },
              },
              {
                $set: {
                  status: existing.status === 'Completed' ? 'Cleaning' : 'Available',
                  occupiedSince: null,
                },
              },
              opts
            )
            .exec();
        }
      }

      return existing.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'Reservation',
      resourceId: updatedRes.reservationCode || id,
      summary: `Updated reservation for ${updatedRes.guestName} (${updatedRes.status})`,
    });
    return updatedRes;
  }

  @Delete('reservations/:id')
  @RequirePermissions('reservations:write')
  async deleteReservation(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid reservation id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const existing = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const doc = await this.resModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          undefined,
          opts
        )
        .lean()
        .exec();
      if (!doc) throw new NotFoundException('Reservation not found.');

      await this.resModel.deleteOne({ _id: doc._id, tenantId: tenantObj }, opts).exec();
      if (doc.tableNumber) {
        await this.tableModel
          .updateOne(
            {
              tenantId: tenantObj,
              branchId: doc.branchId,
              tableNumber: doc.tableNumber,
              status: 'Reserved',
            },
            { $set: { status: 'Available' } },
            opts
          )
          .exec();
      }
      return doc;
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'Reservation',
      resourceId: existing.reservationCode || id,
      summary: `Deleted reservation for ${existing.guestName}`,
    });
    return { ok: true };
  }

  @Get('production')
  @RequirePermissions('production:read')
  async listProduction(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'batchCode',
      'productName',
      'department',
      'plannedQty',
      'producedQty',
      'wasteQty',
      'leadChef',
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
      filter.$or = [{ batchCode: rx }, { productName: rx }, { department: rx }, { leadChef: rx }];
    }
    const [items, total] = await Promise.all([
      this.batchModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.batchModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('production')
  @RequirePermissions('production:write')
  async createProduction(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const productName = asCleanString(body?.productName, 100);
    if (!productName) throw new BadRequestException('Product name is required.');
    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body.branchId, 64);
    return this.batchModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId:
        effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
          ? new Types.ObjectId(effectiveBranchId)
          : undefined,
      batchCode: asCleanString(body?.batchCode, 30) || `BCH-${Date.now().toString().slice(-5)}`,
      productName,
      department: asCleanString(body?.department, 60) || 'Bakery & Pastry Lab',
      plannedQty: Math.max(1, asPositiveNumber(body?.plannedQty, 50)),
      producedQty: asPositiveNumber(body?.producedQty, 0),
      wasteQty: asPositiveNumber(body?.wasteQty, 0),
      unit: asCleanString(body?.unit, 20) || 'units',
      leadChef: asCleanString(body?.leadChef, 80) || auth.name,
      status: 'Planned',
      recipeId: asCleanString(body?.recipeId, 64),
      recipeCode: asCleanString(body?.recipeCode, 30),
      planId: asCleanString(body?.planId, 64),
      batchCost: asPositiveNumber(body?.batchCost, 0),
      notes: asCleanString(body?.notes, 200),
    });
  }

  @Patch('production/:id')
  @RequirePermissions('production:write')
  async updateProduction(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      status?: 'Planned' | 'In Progress' | 'Completed' | 'Cancelled';
      producedQty?: number;
      wasteQty?: number;
      notes?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid batch id');
    const setFields: Record<string, unknown> = {};
    if (body.status) {
      setFields.status = body.status;
      if (body.status === 'In Progress') setFields.startedAt = new Date();
      if (body.status === 'Completed') setFields.completedAt = new Date();
    }
    if (body.producedQty !== undefined)
      setFields.producedQty = asPositiveNumber(body.producedQty, 0);
    if (body.wasteQty !== undefined) setFields.wasteQty = asPositiveNumber(body.wasteQty, 0);
    if (body.notes !== undefined) setFields.notes = asCleanString(body.notes, 200);
    return this.batchModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(auth.activeTenantId),
          ...this.branchScope(auth),
        },
        { $set: setFields },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }
}

@Module({
  controllers: [
    OperationsController,
    PublicQrPayController,
    RetailController,
    ProductionController,
    DeliveryController,
    CateringController,
  ],
})
export class OperationsModule {}
