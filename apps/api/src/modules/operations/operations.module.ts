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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { Model, Types } from 'mongoose';
import { AuthGuard, type AuthenticatedContext, CurrentUser, RequirePermissions } from '../../common/auth.guard.ts';
import { imageMulterOptions } from '../../common/media.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  parsePaginationAndSort,
} from '../../common/security.ts';
import {
  Branch,
  CateringEvent,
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
  PaymentRecord,
  PosOrder,
  PriceList,
  ProductionBatch,
  Reservation,
  RetailSerial,
  TaxCategory,
  Tenant,
  UnitOfMeasurement,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import { ProductionController } from './production.controller.ts';
import { RetailController } from './retail.controller.ts';

@Controller('api/operations')
@UseGuards(AuthGuard)
export class OperationsController {
  constructor(
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(MenuItem.name)) private readonly menuModel: Model<MenuItem>,
    @Inject(getModelToken(MenuCategory.name)) private readonly categoryModel: Model<MenuCategory>,
    @Inject(getModelToken(MenuDefinition.name)) private readonly menuDefModel: Model<MenuDefinition>,
    @Inject(getModelToken(ModifierGroup.name)) private readonly modifierGroupModel: Model<ModifierGroup>,
    @Inject(getModelToken(PriceList.name)) private readonly priceListModel: Model<PriceList>,
    @Inject(getModelToken(TaxCategory.name)) private readonly taxCategoryModel: Model<TaxCategory>,
    @Inject(getModelToken(UnitOfMeasurement.name)) private readonly uomModel: Model<UnitOfMeasurement>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(KitchenTicket.name)) private readonly ticketModel: Model<KitchenTicket>,
    @Inject(getModelToken(KitchenStation.name)) private readonly stationModel: Model<KitchenStation>,
    @Inject(getModelToken(KitchenRoutingRule.name)) private readonly routingRuleModel: Model<KitchenRoutingRule>,
    @Inject(getModelToken(DiningTable.name)) private readonly tableModel: Model<DiningTable>,
    @Inject(getModelToken(Reservation.name)) private readonly resModel: Model<Reservation>,
    @Inject(getModelToken(CateringEvent.name)) private readonly cateringModel: Model<CateringEvent>,
    @Inject(getModelToken(ProductionBatch.name)) private readonly batchModel: Model<ProductionBatch>,
    @Inject(getModelToken(DeliveryJob.name)) private readonly deliveryModel: Model<DeliveryJob>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(FinancialAccount.name)) private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(MarketingCampaign.name)) private readonly campaignModel: Model<MarketingCampaign>,
    @Inject(getModelToken(RetailSerial.name)) private readonly serialModel: Model<RetailSerial>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
  ) {}

  @Post('upload-image')
  @RequirePermissions('pos:write')
  @UseInterceptors(FileInterceptor('file', imageMulterOptions))
  async uploadCatalogImage(
    @CurrentUser() auth: AuthenticatedContext,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Please choose a valid PNG, JPG, WebP, or GIF image.');
    const imageUrl = `/api/media/${file.filename}`;
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPLOAD',
      resource: 'CatalogImage',
      resourceId: file.filename,
      summary: `Uploaded product image ${file.originalname}`,
    });
    return { imageUrl };
  }

  // =========================================================================
  // MENU MANAGEMENT: CATALOG / PRODUCTS & AVAILABILITY
  // =========================================================================

  @Get('menu')
  async listMenuItems(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'sku', 'price', 'cost', 'stockQty', 'category', 'kitchenStation', 'isAvailable', 'brandName', 'warrantyMonths', 'createdAt'],
    );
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
  async createMenuItem(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Item name is required.');
    const created = await this.menuModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: body.branchId && Types.ObjectId.isValid(String(body.branchId)) ? new Types.ObjectId(String(body.branchId)) : undefined,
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
      taxRateOverride: body?.taxRateOverride !== undefined ? asPositiveNumber(body.taxRateOverride, 13) : 13,
      isTaxExempt: Boolean(body?.isTaxExempt),
      modifierGroupIds: Array.isArray(body?.modifierGroupIds) ? body.modifierGroupIds.map((x) => asCleanString(x, 64)).filter(Boolean) : [],
      prepTimeMinutes: asPositiveNumber(body?.prepTimeMinutes, 12),
      allergens: Array.isArray(body?.allergens) ? body.allergens.map((x) => asCleanString(x, 40)).filter(Boolean) : [],
      dietaryTags: Array.isArray(body?.dietaryTags) ? body.dietaryTags.map((x) => asCleanString(x, 40)).filter(Boolean) : [],
      calories: asPositiveNumber(body?.calories, 0),
      availableDays: Array.isArray(body?.availableDays) ? body.availableDays.map((x) => asCleanString(x, 10)).filter(Boolean) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      availableFrom: asCleanString(body?.availableFrom, 10) || '06:00',
      availableTo: asCleanString(body?.availableTo, 10) || '23:30',
      unavailableBranchIds: Array.isArray(body?.unavailableBranchIds) ? body.unavailableBranchIds.map((x) => asCleanString(x, 64)).filter(Boolean) : [],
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
  async updateMenuItem(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid item id');
    const setFields: Record<string, unknown> = {};
    if (body.name !== undefined) setFields.name = asCleanString(body.name, 100);
    if (body.sku !== undefined) setFields.sku = asCleanString(body.sku, 40);
    if (body.category !== undefined) setFields.category = asCleanString(body.category, 60);
    if (body.itemType === 'menu' || body.itemType === 'retail') setFields.itemType = body.itemType;
    if (body.kitchenStation !== undefined) setFields.kitchenStation = asCleanString(body.kitchenStation, 40);
    if (body.price !== undefined) setFields.price = asPositiveNumber(body.price, 10);
    if (body.cost !== undefined) setFields.cost = asPositiveNumber(body.cost, 0);
    if (body.stockQty !== undefined) setFields.stockQty = asPositiveNumber(body.stockQty, 0);
    if (body.isAvailable !== undefined) setFields.isAvailable = Boolean(body.isAvailable);
    if (body.description !== undefined) setFields.description = asCleanString(body.description, 250);
    if (body.imageUrl !== undefined) setFields.imageUrl = asCleanString(body.imageUrl, 300);
    if (body.uomCode !== undefined) setFields.uomCode = asCleanString(body.uomCode, 20);
    if (body.taxCategoryId !== undefined) setFields.taxCategoryId = asCleanString(body.taxCategoryId, 64);
    if (body.taxCategoryName !== undefined) setFields.taxCategoryName = asCleanString(body.taxCategoryName, 80);
    if (body.taxRateOverride !== undefined) setFields.taxRateOverride = asPositiveNumber(body.taxRateOverride, 13);
    if (body.isTaxExempt !== undefined) setFields.isTaxExempt = Boolean(body.isTaxExempt);
    if (Array.isArray(body.modifierGroupIds)) setFields.modifierGroupIds = body.modifierGroupIds.map((x) => asCleanString(x, 64)).filter(Boolean);
    if (body.prepTimeMinutes !== undefined) setFields.prepTimeMinutes = asPositiveNumber(body.prepTimeMinutes, 12);
    if (Array.isArray(body.allergens)) setFields.allergens = body.allergens.map((x) => asCleanString(x, 40)).filter(Boolean);
    if (Array.isArray(body.dietaryTags)) setFields.dietaryTags = body.dietaryTags.map((x) => asCleanString(x, 40)).filter(Boolean);
    if (body.calories !== undefined) setFields.calories = asPositiveNumber(body.calories, 0);
    if (Array.isArray(body.availableDays)) setFields.availableDays = body.availableDays.map((x) => asCleanString(x, 10)).filter(Boolean);
    if (body.availableFrom !== undefined) setFields.availableFrom = asCleanString(body.availableFrom, 10);
    if (body.availableTo !== undefined) setFields.availableTo = asCleanString(body.availableTo, 10);
    if (Array.isArray(body.unavailableBranchIds)) setFields.unavailableBranchIds = body.unavailableBranchIds.map((x) => asCleanString(x, 64)).filter(Boolean);
    if (body.brandName !== undefined) setFields.brandName = asCleanString(body.brandName, 80);
    if (body.barcode !== undefined) setFields.barcode = asCleanString(body.barcode, 40);
    if (body.trackSerials !== undefined) setFields.trackSerials = Boolean(body.trackSerials);
    if (body.warrantyMonths !== undefined) setFields.warrantyMonths = asPositiveNumber(body.warrantyMonths, 0);

    return this.menuModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: setFields },
      { new: true },
    ).lean().exec();
  }

  @Delete('menu/:id')
  @RequirePermissions('pos:write')
  async deleteMenuItem(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid item id');
    await this.menuModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // --- MENU CATEGORIES ---
  @Get('menu-categories')
  async listMenuCategories(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['displayOrder', 'name', 'code', 'kitchenStationDefault', 'catalogScope', 'isActive', 'createdAt'],
      'displayOrder',
      'asc',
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
  async createMenuCategory(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Category name is required.');
    return this.categoryModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 20) || `CAT-${Date.now().toString().slice(-4)}`,
      description: asCleanString(body?.description, 200),
      displayOrder: asPositiveNumber(body?.displayOrder, 1),
      kitchenStationDefault: asCleanString(body?.kitchenStationDefault, 40) || 'Hot Line',
      catalogScope: body?.catalogScope === 'retail' || body?.catalogScope === 'both' ? body.catalogScope : 'menu',
      isActive: body?.isActive !== false,
    });
  }

  @Patch('menu-categories/:id')
  @RequirePermissions('pos:write')
  async updateMenuCategory(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid category id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.code !== undefined) update.code = asCleanString(body.code, 20);
    if (body.description !== undefined) update.description = asCleanString(body.description, 200);
    if (body.displayOrder !== undefined) update.displayOrder = asPositiveNumber(body.displayOrder, 1);
    if (body.kitchenStationDefault !== undefined) update.kitchenStationDefault = asCleanString(body.kitchenStationDefault, 40);
    if (body.catalogScope === 'menu' || body.catalogScope === 'retail' || body.catalogScope === 'both') update.catalogScope = body.catalogScope;
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    return this.categoryModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: update },
      { new: true },
    ).lean().exec();
  }

  @Delete('menu-categories/:id')
  @RequirePermissions('pos:write')
  async deleteMenuCategory(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid category id');
    await this.categoryModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // --- MENUS & MENU BUILDER ---
  @Get('menus')
  async listMenus(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'name', 'code', 'channel', 'activeFrom', 'isActive'],
      'createdAt',
      'desc',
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
  async createMenu(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Menu name is required.');
    return this.menuDefModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 30) || `MNU-${Date.now().toString().slice(-4)}`,
      description: asCleanString(body?.description, 240),
      channel: asCleanString(body?.channel, 40) || 'All',
      branchIds: Array.isArray(body?.branchIds) ? body.branchIds.map((x) => asCleanString(x, 64)).filter(Boolean) : [],
      priceListId: asCleanString(body?.priceListId, 64),
      activeFrom: asCleanString(body?.activeFrom, 10) || '06:00',
      activeTo: asCleanString(body?.activeTo, 10) || '23:30',
      daysOfWeek: Array.isArray(body?.daysOfWeek) ? body.daysOfWeek.map((x) => asCleanString(x, 10)) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      isActive: body?.isActive !== false,
      sections: Array.isArray(body?.sections) ? body.sections : [],
    });
  }

  @Patch('menus/:id')
  @RequirePermissions('pos:write')
  async updateMenu(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 100);
    if (body.description !== undefined) update.description = asCleanString(body.description, 240);
    if (body.channel !== undefined) update.channel = asCleanString(body.channel, 40);
    if (body.priceListId !== undefined) update.priceListId = asCleanString(body.priceListId, 64);
    if (body.activeFrom !== undefined) update.activeFrom = asCleanString(body.activeFrom, 10);
    if (body.activeTo !== undefined) update.activeTo = asCleanString(body.activeTo, 10);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.branchIds)) update.branchIds = body.branchIds.map((x) => asCleanString(x, 64)).filter(Boolean);
    if (Array.isArray(body.daysOfWeek)) update.daysOfWeek = body.daysOfWeek.map((x) => asCleanString(x, 10)).filter(Boolean);
    if (Array.isArray(body.sections)) {
      update.sections = body.sections.map((s, idx) => {
        const sec = s as Record<string, unknown>;
        return {
          title: asCleanString(sec.title, 80) || `Section ${idx + 1}`,
          categoryName: asCleanString(sec.categoryName, 60) || 'General',
          itemIds: Array.isArray(sec.itemIds) ? sec.itemIds.map((x) => asCleanString(x, 64)).filter(Boolean) : [],
          displayOrder: asPositiveNumber(sec.displayOrder, idx + 1),
        };
      });
    }
    return this.menuDefModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: update },
      { new: true },
    ).lean().exec();
  }

  @Delete('menus/:id')
  @RequirePermissions('pos:write')
  async deleteMenu(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu id');
    await this.menuDefModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // --- MODIFIER GROUPS ---
  @Get('modifier-groups')
  async listModifierGroups(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'selectionType', 'required', 'minSelect', 'maxSelect', 'isActive', 'createdAt'],
      'name',
      'asc',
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
  async createModifierGroup(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Modifier group name is required.');
    const rawOptions = Array.isArray(body?.options) ? body.options : [];
    const options = rawOptions.map((o) => {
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
      maxSelect: Math.max(1, asPositiveNumber(body?.maxSelect, body?.selectionType === 'multiple' ? 3 : 1)),
      options,
      isActive: body?.isActive !== false,
    });
  }

  @Patch('modifier-groups/:id')
  @RequirePermissions('pos:write')
  async updateModifierGroup(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid modifier group id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.selectionType === 'single' || body.selectionType === 'multiple') update.selectionType = body.selectionType;
    if (body.required !== undefined) update.required = Boolean(body.required);
    if (body.minSelect !== undefined) update.minSelect = asPositiveNumber(body.minSelect, 0);
    if (body.maxSelect !== undefined) update.maxSelect = Math.max(1, asPositiveNumber(body.maxSelect, 1));
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.options)) {
      update.options = body.options.map((o) => {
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
    return this.modifierGroupModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: update },
      { new: true },
    ).lean().exec();
  }

  @Delete('modifier-groups/:id')
  @RequirePermissions('pos:write')
  async deleteModifierGroup(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid modifier group id');
    await this.modifierGroupModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // --- PRICE LISTS ---
  @Get('price-lists')
  async listPriceLists(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'name', 'code', 'channel', 'adjustmentType', 'adjustmentValue', 'isActive'],
      'createdAt',
      'desc',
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
  async createPriceList(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Price list name is required.');
    const adjType = body?.adjustmentType === 'fixed_override' || body?.adjustmentType === 'percent_markup' ? body.adjustmentType : 'percent_discount';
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
  async updatePriceList(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid price list id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.channel !== undefined) update.channel = asCleanString(body.channel, 40);
    if (body.adjustmentType === 'fixed_override' || body.adjustmentType === 'percent_markup' || body.adjustmentType === 'percent_discount') {
      update.adjustmentType = body.adjustmentType;
    }
    if (body.adjustmentValue !== undefined) update.adjustmentValue = asPositiveNumber(body.adjustmentValue, 0);
    if (body.validFrom !== undefined) update.validFrom = asCleanString(body.validFrom, 20);
    if (body.validTo !== undefined) update.validTo = asCleanString(body.validTo, 20);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.itemOverrides)) {
      update.itemOverrides = body.itemOverrides.map((ov) => {
        const o = ov as Record<string, unknown>;
        return {
          menuItemId: asCleanString(o.menuItemId, 64),
          itemName: asCleanString(o.itemName, 100),
          customPrice: asPositiveNumber(o.customPrice, 0),
        };
      });
    }
    return this.priceListModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: update },
      { new: true },
    ).lean().exec();
  }

  @Delete('price-lists/:id')
  @RequirePermissions('pos:write')
  async deletePriceList(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid price list id');
    await this.priceListModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // --- TAX CATEGORIES ---
  @Get('tax-categories')
  async listTaxCategories(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'code', 'rate', 'taxType', 'irdTaxCode', 'isDefault', 'isActive', 'createdAt'],
      'rate',
      'desc',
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
  async createTaxCategory(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 80);
    const code = asCleanString(body?.code, 30);
    if (!name || !code) throw new BadRequestException('Tax category name and code are required.');
    const allowedTypes = ['VAT', 'Sales Tax', 'Service Charge', 'Excise', 'Exempt'] as const;
    const taxType = allowedTypes.includes(body?.taxType as (typeof allowedTypes)[number]) ? (body.taxType as (typeof allowedTypes)[number]) : 'VAT';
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
  async updateTaxCategory(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tax category id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 80);
    if (body.rate !== undefined) update.rate = asPositiveNumber(body.rate, 13);
    if (body.irdTaxCode !== undefined) update.irdTaxCode = asCleanString(body.irdTaxCode, 30);
    if (body.isInclusive !== undefined) update.isInclusive = Boolean(body.isInclusive);
    if (body.isDefault !== undefined) update.isDefault = Boolean(body.isDefault);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    return this.taxCategoryModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: update },
      { new: true },
    ).lean().exec();
  }

  @Delete('tax-categories/:id')
  @RequirePermissions('pos:write')
  async deleteTaxCategory(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tax category id');
    await this.taxCategoryModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // --- UNITS OF MEASUREMENT ---
  @Get('uoms')
  async listUoms(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'symbol', 'category', 'baseUnitSymbol', 'conversionFactor', 'isActive', 'createdAt'],
      'name',
      'asc',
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
  async createUom(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 60);
    const symbol = asCleanString(body?.symbol, 20);
    if (!name || !symbol) throw new BadRequestException('UOM name and symbol are required.');
    const allowedCats = ['Weight', 'Volume', 'Count', 'Serving'] as const;
    const category = allowedCats.includes(body?.category as (typeof allowedCats)[number]) ? (body.category as (typeof allowedCats)[number]) : 'Serving';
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
    await this.uomModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // =========================================================================
  // ORDERS, IRD TAX/VAT BILLING & BILL PRINTING
  // =========================================================================

  @Get('orders/summary')
  async getOrdersSummary(@CurrentUser() auth: AuthenticatedContext, @Query('branchId') branchId?: string) {
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = new Types.ObjectId(branchId);
    const orders = await this.orderModel.find(filter).sort({ createdAt: -1 }).limit(500).lean().exec();

    const activeStatuses = new Set(['Pending', 'Confirmed', 'Preparing', 'Ready', 'Served']);
    const revenueOrders = orders.filter((o) => (o.orderStatus || o.status) !== 'Cancelled' && (o.orderStatus || o.status) !== 'Refunded');
    const totalRevenue = Number(revenueOrders.reduce((s, o) => s + (o.totalAmount || 0), 0).toFixed(2));
    const activeCount = orders.filter((o) => activeStatuses.has(o.orderStatus || '') || o.kitchenStatus === 'Queued' || o.kitchenStatus === 'Preparing').length;
    const completedCount = orders.filter((o) => (o.orderStatus || o.status) === 'Completed').length;
    const cancelledOrRefunded = orders.filter((o) => o.orderStatus === 'Cancelled' || o.orderStatus === 'Refunded').length;

    return {
      totalOrders: orders.length,
      activeOrders: activeCount,
      completedOrders: completedCount,
      cancelledOrRefunded,
      totalRevenue,
      avgOrderValue: revenueOrders.length ? Number((totalRevenue / revenueOrders.length).toFixed(2)) : 0,
    };
  }

  @Get('orders')
  async listOrders(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'orderNumber', 'irdInvoiceNumber', 'customerName', 'channel', 'serviceType', 'tableNumber', 'totalAmount', 'paymentMethod', 'paymentStatus', 'kitchenStatus', 'status', 'orderStatus'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const branchId = asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = new Types.ObjectId(branchId);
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
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.kitchenStatus = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ orderNumber: rx }, { irdInvoiceNumber: rx }, { customerName: rx }, { tableNumber: rx }, { channel: rx }];
    }
    const [items, total] = await Promise.all([
      this.orderModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.orderModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Get('orders/:id')
  async getOrderDetails(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const order = await this.orderModel.findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }).lean().exec();
    if (!order) throw new NotFoundException('Order not found');
    const [tickets, payments] = await Promise.all([
      this.ticketModel.find({ tenantId: tenantObj, orderNumber: order.orderNumber }).lean().exec(),
      this.paymentModel.find({ tenantId: tenantObj, orderNumber: order.orderNumber }).lean().exec(),
    ]);
    return { order, tickets, payments };
  }

  @Post('orders')
  @RequirePermissions('pos:write')
  async createPosOrder(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const branchIdStr = asCleanString(body?.branchId, 64) || auth.branchId;
    if (!branchIdStr || !Types.ObjectId.isValid(branchIdStr)) {
      throw new BadRequestException('Select an active branch before placing an order.');
    }
    const branchObj = new Types.ObjectId(branchIdStr);
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) throw new BadRequestException('Order must include at least one item.');

    const tenantDoc = await this.tenantModel.findById(tenantObj).lean().exec();

    const parsedItems = rawItems.map((raw) => {
      const r = raw as Record<string, unknown>;
      const modifiers = Array.isArray(r.modifiers)
        ? r.modifiers.map((m) => {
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
        taxRate: r.taxRate !== undefined ? asPositiveNumber(r.taxRate, tenantDoc?.vatRate ?? 13) : (tenantDoc?.vatRate ?? 13),
        isTaxExempt: Boolean(r.isTaxExempt),
        modifiers,
      };
    });

    const subtotal = Number(parsedItems.reduce((acc, i) => acc + i.qty * i.unitPrice, 0).toFixed(2));
    let discountAmount = asPositiveNumber(body?.discountAmount, 0);
    const promoCode = asCleanString(body?.promoCode, 40).toUpperCase();
    if (promoCode) {
      const campaign = await this.campaignModel.findOne({
        tenantId: tenantObj,
        promoCode,
        status: 'Active',
      }).exec();
      if (campaign) {
        discountAmount =
          campaign.discountType === 'Percentage'
            ? Number(((subtotal * campaign.discountValue) / 100).toFixed(2))
            : Math.min(subtotal, campaign.discountValue);
        campaign.redemptions += 1;
        campaign.revenueAttributed = Number((campaign.revenueAttributed + subtotal).toFixed(2));
        await campaign.save();
      }
    }

    const vatRate = body?.vatRate !== undefined
      ? asPositiveNumber(body.vatRate, tenantDoc?.vatRate ?? 13)
      : body?.taxRate !== undefined
        ? asPositiveNumber(body.taxRate, tenantDoc?.vatRate ?? 13)
        : (tenantDoc?.vatRate ?? 13);

    const serviceChargeRate = body?.serviceChargeRate !== undefined
      ? asPositiveNumber(body.serviceChargeRate, tenantDoc?.serviceChargeRate ?? 0)
      : (tenantDoc?.serviceChargeRate ?? 0);

    const netBeforeCharges = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
    const serviceChargeAmount = Number(((netBeforeCharges * serviceChargeRate) / 100).toFixed(2));

    // Separate taxable vs exempt amounts
    const exemptLineGross = parsedItems.filter((i) => i.isTaxExempt).reduce((s, i) => s + i.qty * i.unitPrice, 0);
    const discountRatio = subtotal > 0 ? netBeforeCharges / subtotal : 1;
    const nonTaxableAmount = Number((exemptLineGross * discountRatio).toFixed(2));
    const taxableAmount = Math.max(0, Number((netBeforeCharges + serviceChargeAmount - nonTaxableAmount).toFixed(2)));
    const taxAmount = Number(((taxableAmount * vatRate) / 100).toFixed(2));
    const tipAmount = asPositiveNumber(body?.tipAmount, 0);
    const totalAmount = Number((taxableAmount + nonTaxableAmount + taxAmount + tipAmount).toFixed(2));

    const orderNumber = `ORD-${Math.floor(10000 + Math.random() * 89999)}`;
    const existingOrdersCount = await this.orderModel.countDocuments({ tenantId: tenantObj }).exec();
    const prefix = tenantDoc?.irdInvoicePrefix || 'IRD-INV';
    const fiscalYear = tenantDoc?.fiscalYear || '2083/84';
    const irdInvoiceNumber = `${prefix}-${fiscalYear.split('/')[0]}-${String(101 + existingOrdersCount).padStart(5, '0')}`;
    const invoiceType = body?.invoiceType === 'ABBREVIATED TAX INVOICE' ? 'ABBREVIATED TAX INVOICE' : 'TAX INVOICE';

    const serviceType = asCleanString(body?.serviceType, 40) || 'Dine-In';
    const tableNumber = asCleanString(body?.tableNumber, 24);
    const channel = asCleanString(body?.channel, 40) || 'POS';
    const paymentMethod = asCleanString(body?.paymentMethod, 40) || 'Card';
    const initialOrderStatus = body?.orderStatus === 'Pending' || body?.orderStatus === 'Confirmed' ? body.orderStatus : 'Completed';
    const initialPaymentStatus = paymentMethod === 'Pay Later' ? 'Pending' : 'Paid';

    const order = await this.orderModel.create({
      tenantId: tenantObj,
      branchId: branchObj,
      orderNumber,
      channel,
      serviceType,
      tableNumber,
      customerName: asCleanString(body?.customerName, 80) || 'Walk-In Guest',
      items: parsedItems,
      subtotal,
      discountAmount,
      serviceChargeAmount,
      taxableAmount,
      nonTaxableAmount,
      vatRate,
      taxAmount,
      tipAmount,
      totalAmount,
      paymentMethod,
      status: initialOrderStatus,
      orderStatus: initialOrderStatus,
      paymentStatus: initialPaymentStatus,
      orderNotes: asCleanString(body?.orderNotes, 240),
      kitchenStatus: 'Queued',
      cashierName: auth.name,
      irdInvoiceNumber,
      fiscalYear,
      buyerPan: asCleanString(body?.buyerPan, 30),
      buyerAddress: asCleanString(body?.buyerAddress, 140),
      invoiceType,
      irdSyncStatus: tenantDoc?.irdCbmsEnabled !== false ? 'Synced' : 'Pending',
      irdVerificationCode: `CBMS-${orderNumber.replace('ORD-', '')}-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      printCount: 0,
    });

    if (Array.isArray(body?.serialNumbers) && body.serialNumbers.length > 0) {
      const todayStr = new Date().toISOString().slice(0, 10);
      for (const rawSn of body.serialNumbers) {
        const sn = asCleanString(rawSn, 60);
        if (!sn) continue;
        await this.serialModel.updateOne(
          { tenantId: tenantObj, serialNumber: sn },
          { $set: { status: 'Sold', orderNumber, customerName: order.customerName, soldAt: todayStr } },
        ).exec();
      }
    }

    // Deduct stock on menu/retail items
    const itemCategoryMap = new Map<string, string>();
    for (const item of parsedItems) {
      if (Types.ObjectId.isValid(item.menuItemId)) {
        const updatedMenu = await this.menuModel.findByIdAndUpdate(
          item.menuItemId,
          { $inc: { stockQty: -item.qty } },
          { new: true },
        ).lean().exec();
        if (updatedMenu) {
          itemCategoryMap.set(item.menuItemId, updatedMenu.category);
        }
      }
    }

    // Apply Kitchen Routing Rules & Stations to split multi-station tickets
    const [routingRules, stations] = await Promise.all([
      this.routingRuleModel.find({ tenantId: tenantObj, isActive: true }).sort({ priority: 1 }).lean().exec(),
      this.stationModel.find({ tenantId: tenantObj, isActive: true }).lean().exec(),
    ]);
    const stationSlaMap = new Map(stations.map((s) => [s.name, s.slaMinutes]));

    type RoutedTicketGroup = {
      station: string;
      course: string;
      autoRush: boolean;
      ruleName: string;
      items: Array<{ name: string; qty: number; notes?: string; modifiers?: string[]; completed?: boolean }>;
    };
    const groupedByStation = new Map<string, RoutedTicketGroup>();

    for (const item of parsedItems) {
      const itemCategory = itemCategoryMap.get(item.menuItemId) || '';
      let targetStation = item.kitchenStation || 'Hot Line';
      let course = 'Main';
      let autoRush = body?.priority === 'Rush';
      let ruleName = 'Default Station';

      for (const rule of routingRules) {
        const matched =
          (rule.matchType === 'category' && itemCategory.toLowerCase() === rule.matchValue.toLowerCase()) ||
          (rule.matchType === 'channel' && channel.toLowerCase() === rule.matchValue.toLowerCase()) ||
          (rule.matchType === 'serviceType' && serviceType.toLowerCase() === rule.matchValue.toLowerCase()) ||
          (rule.matchType === 'item_sku' && item.sku.toLowerCase() === rule.matchValue.toLowerCase());
        if (matched) {
          targetStation = rule.targetStation;
          course = rule.course;
          if (rule.autoRush) autoRush = true;
          ruleName = rule.name;
          break;
        }
      }

      const key = `${targetStation}::${course}`;
      const modLabels = item.modifiers?.map((m) => m.optionName) ?? [];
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

    for (const grp of groupedByStation.values()) {
      await this.ticketModel.create({
        tenantId: tenantObj,
        branchId: branchObj,
        orderNumber,
        station: grp.station,
        serviceType,
        tableNumber,
        items: grp.items,
        priority: grp.autoRush ? 'Rush' : 'Normal',
        status: 'Queued',
        course: grp.course,
        targetPrepMinutes: stationSlaMap.get(grp.station) ?? 12,
        routingRuleName: grp.ruleName,
      });
    }

    // Record Payment & Accounting Entry
    await this.paymentModel.create({
      tenantId: tenantObj,
      branchId: branchObj,
      referenceNumber: `PAY-${Date.now().toString().slice(-6)}`,
      orderNumber,
      amount: totalAmount,
      tipAmount,
      method: paymentMethod,
      gateway: paymentMethod === 'Cash' ? 'Branch Cash Drawer' : 'Stripe Terminal',
      status: 'Captured',
    });

    await this.accountModel.findOneAndUpdate(
      { tenantId: tenantObj, code: '4000' },
      { $inc: { balance: totalAmount } },
    ).exec();

    if (serviceType === 'Dine-In' && tableNumber) {
      await this.tableModel.findOneAndUpdate(
        { tenantId: tenantObj, branchId: branchObj, tableNumber },
        { $set: { status: 'Occupied', currentOrderNumber: orderNumber, currentBillTotal: totalAmount } },
      ).exec();
    }

    if (serviceType === 'Delivery') {
      await this.deliveryModel.create({
        tenantId: tenantObj,
        branchId: branchObj,
        orderNumber,
        customerName: order.customerName,
        deliveryAddress: asCleanString(body?.deliveryAddress, 200) || 'Local Delivery Dispatch',
        provider: channel === 'UberEats' ? 'UberDirect' : 'RestroOS Fleet',
        riderName: 'Pending Assignment',
        etaMinutes: 25,
        deliveryFee: 4.5,
        status: 'Pending Pickup',
      });
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'PosOrder',
      resourceId: orderNumber,
      summary: `Placed ${channel} ${serviceType} order ${orderNumber} · IRD ${irdInvoiceNumber} ($${totalAmount.toFixed(2)})`,
    });

    return order;
  }

  @Get('orders/:id/bill')
  async getOrderIrdBill(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const order = await this.orderModel.findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }).lean().exec();
    if (!order) throw new NotFoundException('Order not found');
    const [tenant, branch] = await Promise.all([
      this.tenantModel.findById(tenantObj).lean().exec(),
      this.branchModel.findById(order.branchId).lean().exec(),
    ]);
    return { order, seller: tenant, branch };
  }

  @Post('orders/:id/print')
  async recordOrderBillPrint(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { buyerPan?: string; buyerAddress?: string; customerName?: string; invoiceType?: 'TAX INVOICE' | 'ABBREVIATED TAX INVOICE' },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {
      lastPrintedAt: new Date(),
    };
    if (body?.buyerPan !== undefined) update.buyerPan = asCleanString(body.buyerPan, 30);
    if (body?.buyerAddress !== undefined) update.buyerAddress = asCleanString(body.buyerAddress, 140);
    if (body?.customerName !== undefined) update.customerName = asCleanString(body.customerName, 80);
    if (body?.invoiceType === 'TAX INVOICE' || body?.invoiceType === 'ABBREVIATED TAX INVOICE') {
      update.invoiceType = body.invoiceType;
    }

    const order = await this.orderModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: tenantObj },
      { $inc: { printCount: 1 }, $set: update },
      { new: true },
    ).lean().exec();

    if (!order) throw new NotFoundException('Order not found');
    const [tenant, branch] = await Promise.all([
      this.tenantModel.findById(tenantObj).lean().exec(),
      this.branchModel.findById(order.branchId).lean().exec(),
    ]);

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: order.printCount > 1 ? 'REPRINT' : 'PRINT',
      resource: 'IrdBill',
      resourceId: order.irdInvoiceNumber || order.orderNumber,
      summary: `${order.printCount > 1 ? `Reprinted (#${order.printCount})` : 'Printed original'} ${order.invoiceType} for ${order.orderNumber}`,
    });

    return { order, seller: tenant, branch };
  }

  @Patch('orders/:id')
  @RequirePermissions('pos:write')
  async updateOrder(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: {
      orderStatus?: 'Pending' | 'Confirmed' | 'Preparing' | 'Ready' | 'Served' | 'Completed' | 'Cancelled' | 'Refunded';
      paymentStatus?: 'Paid' | 'Pending' | 'Refunded' | 'Partial';
      paymentMethod?: string;
      customerName?: string;
      tableNumber?: string;
      orderNotes?: string;
      cancelledReason?: string;
      restockOnCancel?: boolean;
    },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const order = await this.orderModel.findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }).exec();
    if (!order) throw new NotFoundException('Order not found');

    const prevStatus = order.orderStatus || order.status;
    if (body.customerName !== undefined) order.customerName = asCleanString(body.customerName, 80) || order.customerName;
    if (body.tableNumber !== undefined) order.tableNumber = asCleanString(body.tableNumber, 24);
    if (body.orderNotes !== undefined) order.orderNotes = asCleanString(body.orderNotes, 240);
    if (body.paymentMethod !== undefined) order.paymentMethod = asCleanString(body.paymentMethod, 40) || order.paymentMethod;
    if (body.paymentStatus) order.paymentStatus = body.paymentStatus;

    if (body.orderStatus) {
      order.orderStatus = body.orderStatus;
      order.status = body.orderStatus;
      if (body.orderStatus === 'Cancelled') {
        order.cancelledReason = asCleanString(body.cancelledReason, 160) || 'Cancelled by operator';
        if (body.restockOnCancel && prevStatus !== 'Cancelled') {
          for (const item of order.items) {
            if (item.menuItemId && Types.ObjectId.isValid(item.menuItemId)) {
              await this.menuModel.updateOne({ _id: new Types.ObjectId(item.menuItemId) }, { $inc: { stockQty: item.qty } }).exec();
            }
          }
        }
      }
      if (body.orderStatus === 'Refunded') {
        order.paymentStatus = 'Refunded';
        await this.paymentModel.updateMany({ tenantId: tenantObj, orderNumber: order.orderNumber }, { $set: { status: 'Refunded' } }).exec();
      }
      if (body.orderStatus === 'Preparing' || body.orderStatus === 'Ready' || body.orderStatus === 'Served') {
        order.kitchenStatus = body.orderStatus;
        await this.ticketModel.updateMany({ tenantId: tenantObj, orderNumber: order.orderNumber }, { $set: { status: body.orderStatus } }).exec();
      }
    }

    await order.save();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'PosOrder',
      resourceId: order.orderNumber,
      summary: `Updated order ${order.orderNumber} (${order.orderStatus} / ${order.paymentStatus})`,
    });
    return order.toObject();
  }

  @Patch('orders/:id/kitchen-status')
  @RequirePermissions('kitchen:write')
  async updateOrderKitchenStatus(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { kitchenStatus?: string },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid order id');
    const nextStatus = asCleanString(body?.kitchenStatus, 30) || 'Preparing';
    const order = await this.orderModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: { kitchenStatus: nextStatus } },
      { new: true },
    ).lean().exec();
    if (order) {
      await this.ticketModel.updateMany(
        { tenantId: new Types.ObjectId(auth.activeTenantId), orderNumber: order.orderNumber },
        { $set: { status: nextStatus } },
      ).exec();
    }
    return order;
  }

  // =========================================================================
  // KITCHEN MANAGEMENT: DISPLAY, PERFORMANCE, ROUTING, TICKETS, STATIONS
  // =========================================================================

  @Get('kitchen-tickets')
  async listKitchenTickets(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'orderNumber', 'tableNumber', 'course', 'assignedChef', 'priority', 'status', 'station', 'prepDurationSec'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const branchId = asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = new Types.ObjectId(branchId);
    const station = asCleanString(query.category, 40);
    if (station && station !== 'All') filter.station = station;
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ orderNumber: rx }, { tableNumber: rx }, { station: rx }, { assignedChef: rx }];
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
    @Body() body: {
      status?: 'Queued' | 'Preparing' | 'Ready' | 'Served';
      priority?: 'Normal' | 'Rush';
      assignedChef?: string;
      itemIndex?: number;
      itemCompleted?: boolean;
    },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid ticket id');
    const ticket = await this.ticketModel.findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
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
        const createdTime = (ticket as unknown as { createdAt?: Date }).createdAt?.getTime() ?? now.getTime();
        const startMs = ticket.startedAt?.getTime() ?? createdTime;
        ticket.prepDurationSec = Math.max(15, Math.round((now.getTime() - startMs) / 1000));
      }
      if (body.status === 'Served') {
        ticket.servedAt = now;
        if (!ticket.readyAt) {
          const createdTime = (ticket as unknown as { createdAt?: Date }).createdAt?.getTime() ?? now.getTime();
          const startMs = ticket.startedAt?.getTime() ?? createdTime;
          ticket.prepDurationSec = Math.max(15, Math.round((now.getTime() - startMs) / 1000));
        }
      }
    }

    await ticket.save();

    if (body?.status) {
      await this.orderModel.updateOne(
        { tenantId: new Types.ObjectId(auth.activeTenantId), orderNumber: ticket.orderNumber },
        { $set: { kitchenStatus: ticket.status } },
      ).exec();
    }
    return ticket.toObject();
  }

  @Get('kitchen-performance')
  async getKitchenPerformance(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchId = asCleanString(query?.branchId, 64);
    const branchMatch = branchId && Types.ObjectId.isValid(branchId) ? { branchId: new Types.ObjectId(branchId) } : {};

    const [tickets, stations] = await Promise.all([
      this.ticketModel.find({ tenantId: tenantObj, ...branchMatch }).sort({ createdAt: -1 }).limit(300).lean().exec(),
      this.stationModel.find({ tenantId: tenantObj }).lean().exec(),
    ]);

    const totalTickets = tickets.length;
    const completedTickets = tickets.filter((t) => t.status === 'Ready' || t.status === 'Served');
    const activeTickets = tickets.filter((t) => t.status === 'Queued' || t.status === 'Preparing');
    const rushTickets = tickets.filter((t) => t.priority === 'Rush');

    const durationsSec = completedTickets.map((t) => t.prepDurationSec || 320);
    const avgPrepSeconds = durationsSec.length ? Math.round(durationsSec.reduce((a, b) => a + b, 0) / durationsSec.length) : 0;

    const withinSlaCount = completedTickets.filter((t) => {
      const dur = t.prepDurationSec || 320;
      return dur <= (t.targetPrepMinutes || 12) * 60;
    }).length;
    const slaCompliancePct = completedTickets.length ? Math.round((withinSlaCount / completedTickets.length) * 100) : 100;

    const stationBreakdownMap = new Map<
      string,
      { station: string; total: number; active: number; completed: number; rush: number; totalSec: number; slaHits: number; slaTargetMin: number }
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

    let stationMetrics = Array.from(stationBreakdownMap.values()).map((s) => ({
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
      stationMetrics = stationMetrics.filter((s) => s.station.toLowerCase().includes(search));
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
      courseBreakdown: Array.from(courseCounts.entries()).map(([course, count]) => ({ course, count })),
      recentCompleted: completedTickets.slice(0, 8),
    };
  }

  // --- KITCHEN STATIONS ---
  @Get('kitchen-stations')
  async listKitchenStations(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'code', 'printerName', 'slaMinutes', 'maxConcurrentTickets', 'isActive', 'createdAt'],
      'name',
      'asc',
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
  async createKitchenStation(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 60);
    if (!name) throw new BadRequestException('Station name is required.');
    return this.stationModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: body?.branchId && Types.ObjectId.isValid(String(body.branchId)) ? new Types.ObjectId(String(body.branchId)) : undefined,
      name,
      code: asCleanString(body?.code, 20) || `KDS-${name.slice(0, 3).toUpperCase()}`,
      printerName: asCleanString(body?.printerName, 60) || 'KDS-Display-Main',
      displayColor: asCleanString(body?.displayColor, 20) || '#059669',
      slaMinutes: Math.max(1, asPositiveNumber(body?.slaMinutes, 12)),
      maxConcurrentTickets: Math.max(1, asPositiveNumber(body?.maxConcurrentTickets, 15)),
      assignedStaff: Array.isArray(body?.assignedStaff) ? body.assignedStaff.map((x) => asCleanString(x, 60)).filter(Boolean) : [],
      autoPrintTicket: body?.autoPrintTicket !== false,
      isActive: body?.isActive !== false,
    });
  }

  @Patch('kitchen-stations/:id')
  @RequirePermissions('kitchen:write')
  async updateKitchenStation(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid station id');
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) update.name = asCleanString(body.name, 60);
    if (body.printerName !== undefined) update.printerName = asCleanString(body.printerName, 60);
    if (body.displayColor !== undefined) update.displayColor = asCleanString(body.displayColor, 20);
    if (body.slaMinutes !== undefined) update.slaMinutes = Math.max(1, asPositiveNumber(body.slaMinutes, 12));
    if (body.maxConcurrentTickets !== undefined) update.maxConcurrentTickets = Math.max(1, asPositiveNumber(body.maxConcurrentTickets, 15));
    if (body.autoPrintTicket !== undefined) update.autoPrintTicket = Boolean(body.autoPrintTicket);
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (Array.isArray(body.assignedStaff)) update.assignedStaff = body.assignedStaff.map((x) => asCleanString(x, 60)).filter(Boolean);
    return this.stationModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: update },
      { new: true },
    ).lean().exec();
  }

  @Delete('kitchen-stations/:id')
  @RequirePermissions('kitchen:write')
  async deleteKitchenStation(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid station id');
    await this.stationModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // --- KITCHEN ROUTING RULES ---
  @Get('kitchen-routing')
  async listKitchenRouting(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['priority', 'name', 'matchType', 'matchValue', 'targetStation', 'course', 'autoRush', 'isActive', 'createdAt'],
      'priority',
      'asc',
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
  async createKitchenRouting(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const name = asCleanString(body?.name, 80);
    const matchValue = asCleanString(body?.matchValue, 80);
    const targetStation = asCleanString(body?.targetStation, 60);
    if (!name || !matchValue || !targetStation) throw new BadRequestException('Rule name, match value, and target station are required.');
    const allowedMatch = ['category', 'channel', 'serviceType', 'item_sku'] as const;
    const matchType = allowedMatch.includes(body?.matchType as (typeof allowedMatch)[number]) ? (body.matchType as (typeof allowedMatch)[number]) : 'category';
    const allowedCourse = ['Starter', 'Main', 'Dessert', 'Beverage'] as const;
    const course = allowedCourse.includes(body?.course as (typeof allowedCourse)[number]) ? (body.course as (typeof allowedCourse)[number]) : 'Main';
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
  async updateKitchenRouting(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid routing rule id');
    const update: Record<string, unknown> = {};
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (body.autoRush !== undefined) update.autoRush = Boolean(body.autoRush);
    if (body.priority !== undefined) update.priority = asPositiveNumber(body.priority, 10);
    if (body.targetStation !== undefined) update.targetStation = asCleanString(body.targetStation, 60);
    return this.routingRuleModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: update },
      { new: true },
    ).lean().exec();
  }

  @Delete('kitchen-routing/:id')
  @RequirePermissions('kitchen:write')
  async deleteKitchenRouting(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid routing rule id');
    await this.routingRuleModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  // =========================================================================
  // FLOOR TABLES, RESERVATIONS, CATERING, PRODUCTION, DELIVERIES
  // =========================================================================

  @Get('tables')
  async listTables(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['tableNumber', 'zone', 'seats', 'shape', 'status', 'currentBillTotal', 'createdAt'],
      'tableNumber',
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const branchId = asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = new Types.ObjectId(branchId);
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ tableNumber: rx }, { zone: rx }];
    }
    const [items, total] = await Promise.all([
      this.tableModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.tableModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('tables')
  @RequirePermissions('tables:write')
  async createTable(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const branchIdStr = asCleanString(body?.branchId, 64) || auth.branchId;
    if (!branchIdStr || !Types.ObjectId.isValid(branchIdStr)) {
      throw new BadRequestException('Branch is required for floor table.');
    }
    const tableNumber = asCleanString(body?.tableNumber, 20);
    if (!tableNumber) throw new BadRequestException('Table number is required.');
    return this.tableModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: new Types.ObjectId(branchIdStr),
      tableNumber,
      zone: asCleanString(body?.zone, 60) || 'Main Dining',
      seats: Math.max(1, asPositiveNumber(body?.seats, 4)),
      shape: body?.shape === 'round' || body?.shape === 'rect' ? body.shape : 'square',
      status: 'Available',
    });
  }

  @Patch('tables/:id')
  @RequirePermissions('tables:write')
  async updateTableStatus(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Available' | 'Occupied' | 'Reserved' | 'Cleaning' },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid table id');
    const nextStatus = body?.status ?? 'Available';
    const clearOrder = nextStatus === 'Available' || nextStatus === 'Cleaning';
    return this.tableModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      {
        $set: {
          status: nextStatus,
          ...(clearOrder ? { currentOrderNumber: '', currentBillTotal: 0 } : {}),
        },
      },
      { new: true },
    ).lean().exec();
  }

  @Get('reservations')
  async listReservations(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['reservationTime', 'guestName', 'guestPhone', 'partySize', 'tableNumber', 'status', 'createdAt'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const branchId = asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = new Types.ObjectId(branchId);
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ guestName: rx }, { guestPhone: rx }, { tableNumber: rx }];
    }
    const [items, total] = await Promise.all([
      this.resModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.resModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('reservations')
  @RequirePermissions('reservations:write')
  async createReservation(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const branchIdStr = asCleanString(body?.branchId, 64) || auth.branchId;
    if (!branchIdStr || !Types.ObjectId.isValid(branchIdStr)) throw new BadRequestException('Branch is required.');
    const guestName = asCleanString(body?.guestName, 100);
    if (!guestName) throw new BadRequestException('Guest name is required.');

    const tableNumber = asCleanString(body?.tableNumber, 20);
    const created = await this.resModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: new Types.ObjectId(branchIdStr),
      guestName,
      guestPhone: asCleanString(body?.guestPhone, 40),
      guestEmail: asCleanString(body?.guestEmail, 100),
      partySize: Math.max(1, asPositiveNumber(body?.partySize, 2)),
      reservationTime: asCleanString(body?.reservationTime, 40) || '2026-12-01 19:00',
      tableNumber,
      notes: asCleanString(body?.notes, 200),
      status: 'Confirmed',
    });

    if (tableNumber) {
      await this.tableModel.updateOne(
        { tenantId: new Types.ObjectId(auth.activeTenantId), branchId: new Types.ObjectId(branchIdStr), tableNumber, status: 'Available' },
        { $set: { status: 'Reserved' } },
      ).exec();
    }
    return created;
  }

  @Patch('reservations/:id')
  @RequirePermissions('reservations:write')
  async updateReservation(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: { status?: string }) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid reservation id');
    const nextStatus = asCleanString(body?.status, 30) || 'Seated';
    const resDoc = await this.resModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: { status: nextStatus } },
      { new: true },
    ).lean().exec();
    if (resDoc?.tableNumber && nextStatus === 'Seated') {
      await this.tableModel.updateOne(
        { tenantId: new Types.ObjectId(auth.activeTenantId), branchId: resDoc.branchId, tableNumber: resDoc.tableNumber },
        { $set: { status: 'Occupied' } },
      ).exec();
    }
    return resDoc;
  }

  @Get('catering')
  async listCatering(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['eventDate', 'eventName', 'clientName', 'guestCount', 'packageName', 'totalValue', 'depositPaid', 'status', 'createdAt'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ eventName: rx }, { clientName: rx }, { packageName: rx }];
    }
    const [items, total] = await Promise.all([
      this.cateringModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.cateringModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('catering')
  @RequirePermissions('catering:write')
  async createCatering(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const eventName = asCleanString(body?.eventName, 120);
    const clientName = asCleanString(body?.clientName, 100);
    if (!eventName || !clientName) throw new BadRequestException('Event and client names are required.');
    return this.cateringModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: body.branchId && Types.ObjectId.isValid(String(body.branchId)) ? new Types.ObjectId(String(body.branchId)) : undefined,
      eventName,
      clientName,
      clientContact: asCleanString(body?.clientContact, 120),
      eventDate: asCleanString(body?.eventDate, 30) || '2026-12-20',
      venueAddress: asCleanString(body?.venueAddress, 200),
      guestCount: Math.max(10, asPositiveNumber(body?.guestCount, 50)),
      packageName: asCleanString(body?.packageName, 80) || 'Signature Banquet',
      totalValue: asPositiveNumber(body?.totalValue, 3500),
      depositPaid: asPositiveNumber(body?.depositPaid, 1000),
      status: asCleanString(body?.status, 30) || 'Confirmed',
    });
  }

  @Patch('catering/:id')
  @RequirePermissions('catering:write')
  async updateCatering(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: { status?: string; depositPaid?: number }) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid catering id');
    return this.cateringModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      {
        $set: {
          ...(body.status ? { status: asCleanString(body.status, 30) } : {}),
          ...(body.depositPaid !== undefined ? { depositPaid: asPositiveNumber(body.depositPaid, 0) } : {}),
        },
      },
      { new: true },
    ).lean().exec();
  }

  @Get('production')
  async listProduction(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'batchCode', 'productName', 'department', 'plannedQty', 'producedQty', 'wasteQty', 'leadChef', 'status'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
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
  async createProduction(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const productName = asCleanString(body?.productName, 100);
    if (!productName) throw new BadRequestException('Product name is required.');
    return this.batchModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: body.branchId && Types.ObjectId.isValid(String(body.branchId)) ? new Types.ObjectId(String(body.branchId)) : undefined,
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
    @Body() body: { status?: 'Planned' | 'In Progress' | 'Completed' | 'Cancelled'; producedQty?: number; wasteQty?: number; notes?: string },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid batch id');
    const setFields: Record<string, unknown> = {};
    if (body.status) {
      setFields.status = body.status;
      if (body.status === 'In Progress') setFields.startedAt = new Date();
      if (body.status === 'Completed') setFields.completedAt = new Date();
    }
    if (body.producedQty !== undefined) setFields.producedQty = asPositiveNumber(body.producedQty, 0);
    if (body.wasteQty !== undefined) setFields.wasteQty = asPositiveNumber(body.wasteQty, 0);
    if (body.notes !== undefined) setFields.notes = asCleanString(body.notes, 200);
    return this.batchModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: setFields },
      { new: true },
    ).lean().exec();
  }

  @Get('deliveries')
  async listDeliveries(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'orderNumber', 'customerName', 'provider', 'riderName', 'etaMinutes', 'deliveryFee', 'status'],
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ orderNumber: rx }, { customerName: rx }, { riderName: rx }, { deliveryAddress: rx }];
    }
    const [items, total] = await Promise.all([
      this.deliveryModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.deliveryModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Patch('deliveries/:id')
  @RequirePermissions('delivery:write')
  async updateDelivery(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { riderName?: string; etaMinutes?: number; status?: 'Pending Pickup' | 'Out for Delivery' | 'Delivered' | 'Cancelled' },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid delivery id');
    return this.deliveryModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      {
        $set: {
          ...(body.riderName ? { riderName: asCleanString(body.riderName, 80) } : {}),
          ...(body.etaMinutes !== undefined ? { etaMinutes: asPositiveNumber(body.etaMinutes, 20) } : {}),
          ...(body.status ? { status: body.status } : {}),
        },
      },
      { new: true },
    ).lean().exec();
  }
}

@Module({
  controllers: [OperationsController, RetailController, ProductionController],
})
export class OperationsModule {}
