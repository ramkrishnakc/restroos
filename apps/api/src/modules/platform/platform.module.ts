import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { RoleKey, TENANT_THEME_PRESETS, type TenantThemeConfig, ALL_PERMISSIONS, resolveCurrencySymbol } from '@restro/shared';
import { Connection, Model, Types } from 'mongoose';
import { AuthGuard, type AuthenticatedContext, CurrentUser, RequirePermissions } from '../../common/auth.guard.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  isSafePublicWebhookUrl,
  parsePaginationAndSort,
} from '../../common/security.ts';
import {
  Branch,
  IntegrationConfig,
  PosOrder,
  Role,
  SubscriptionRecord,
  Tenant,
  User,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/platform')
@UseGuards(AuthGuard)
export class PlatformController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(SubscriptionRecord.name)) private readonly subModel: Model<SubscriptionRecord>,
    @Inject(getModelToken(IntegrationConfig.name)) private readonly intModel: Model<IntegrationConfig>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
  ) {}

  @Get('tenants')
  async listTenants(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['name', 'venueType', 'status', 'createdAt']);
    const filter: Record<string, unknown> = auth.permissions.includes('platform:manage')
      ? {}
      : { _id: new Types.ObjectId(auth.tenantId) };

    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { venueType: rx }, { slug: rx }];
    }
    const [items, total] = await Promise.all([
      this.tenantModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.tenantModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('tenants')
  @RequirePermissions('platform:manage')
  async createTenant(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { name?: string; venueType?: string; currency?: string; currencySymbol?: string; timezone?: string; taxRate?: number; subscriptionPlan?: string },
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Tenant name is required.');
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`;
    const currencyCode = (asCleanString(body?.currency, 10) || 'NPR').toUpperCase();
    const currencySymbol = resolveCurrencySymbol(currencyCode, asCleanString(body?.currencySymbol, 10));

    const tenant = await this.tenantModel.create({
      name,
      slug,
      venueType: asCleanString(body?.venueType, 60) || 'Restaurant',
      currency: currencyCode,
      currencySymbol,
      timezone: asCleanString(body?.timezone, 60) || 'Asia/Kathmandu',
      taxRate: asPositiveNumber(body?.taxRate, 13),
      subscriptionPlan: asCleanString(body?.subscriptionPlan, 60) || 'Growth Multi-Branch',
      isClaimed: true,
    });

    await this.branchModel.create({
      tenantId: tenant._id,
      name: `${name} — Main Flagship`,
      code: `${slug.slice(0, 4).toUpperCase()}-01`,
      address: '100 Main Hospitality Blvd',
      seatingCapacity: 60,
      isFlagship: true,
      status: 'Open',
    });

    await this.roleModel.create({
      tenantId: tenant._id,
      key: RoleKey.TENANT_OWNER,
      name: 'Hospitality Owner',
      description: 'Full tenant operations control',
      permissions: ALL_PERMISSIONS.filter((p) => p !== 'platform:manage'),
      isSystem: true,
    });

    await this.subModel.create({
      tenantId: tenant._id,
      planName: tenant.subscriptionPlan,
      billingCycle: 'Monthly',
      monthlyPrice: 179,
      maxBranches: 5,
      maxUsers: 60,
      status: 'Active',
      renewalDate: '2026-12-29',
    });

    await this.governanceService.recordAudit({
      tenantId: String(tenant._id),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Tenant',
      resourceId: String(tenant._id),
      summary: `Provisioned new hospitality tenant ${tenant.name}`,
    });

    return tenant;
  }

  @Patch('theme')
  @RequirePermissions('theme:manage')
  async updateTenantTheme(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Partial<TenantThemeConfig>,
  ) {
    const presetKey = body?.presetName && body.presetName in TENANT_THEME_PRESETS ? body.presetName : 'atelier-emerald';
    const preset = TENANT_THEME_PRESETS[presetKey];
    const themeConfig: TenantThemeConfig = {
      presetName: presetKey,
      accentPrimary: preset.accentPrimary,
      accentHover: preset.accentHover,
      mode: body?.mode === 'dark' ? 'dark' : 'light',
      density: body?.density === 'compact' ? 'compact' : 'comfortable',
      brandTagline: asCleanString(body?.brandTagline, 120) || 'Hospitality Operations Suite',
    };

    const updated = await this.tenantModel.findByIdAndUpdate(
      auth.activeTenantId,
      { $set: { themeConfig } },
      { new: true },
    ).lean().exec();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'TenantTheme',
      resourceId: auth.activeTenantId,
      summary: `Updated tenant theme to ${preset.label} (${themeConfig.mode})`,
    });

    return updated;
  }

  @Patch('ird-config')
  @RequirePermissions('tenant:manage')
  async updateIrdConfig(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: {
      legalName?: string;
      panNumber?: string;
      vatNumber?: string;
      fiscalYear?: string;
      vatRate?: number;
      taxRate?: number;
      serviceChargeRate?: number;
      irdInvoicePrefix?: string;
      irdCbmsEnabled?: boolean;
      currency?: string;
      currencySymbol?: string;
    },
  ) {
    const update: Record<string, unknown> = {};
    if (body.legalName !== undefined) update.legalName = asCleanString(body.legalName, 140);
    if (body.panNumber !== undefined) update.panNumber = asCleanString(body.panNumber, 30);
    if (body.vatNumber !== undefined) update.vatNumber = asCleanString(body.vatNumber, 30);
    if (body.fiscalYear !== undefined) update.fiscalYear = asCleanString(body.fiscalYear, 20);
    if (body.vatRate !== undefined) {
      const rate = asPositiveNumber(body.vatRate, 13);
      update.vatRate = rate;
      update.taxRate = rate;
    } else if (body.taxRate !== undefined) {
      const rate = asPositiveNumber(body.taxRate, 13);
      update.taxRate = rate;
      update.vatRate = rate;
    }
    if (body.serviceChargeRate !== undefined) update.serviceChargeRate = asPositiveNumber(body.serviceChargeRate, 0);
    if (body.irdInvoicePrefix !== undefined) update.irdInvoicePrefix = asCleanString(body.irdInvoicePrefix, 20) || 'IRD-INV';
    if (body.irdCbmsEnabled !== undefined) update.irdCbmsEnabled = Boolean(body.irdCbmsEnabled);
    if (body.currency !== undefined) {
      const code = (asCleanString(body.currency, 10) || 'NPR').toUpperCase();
      update.currency = code;
      update.currencySymbol = resolveCurrencySymbol(code, asCleanString(body.currencySymbol, 10));
    } else if (body.currencySymbol !== undefined) {
      const customSym = asCleanString(body.currencySymbol, 10);
      if (customSym) update.currencySymbol = customSym;
    }

    const updated = await this.tenantModel.findByIdAndUpdate(
      auth.activeTenantId,
      { $set: update },
      { new: true },
    ).lean().exec();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'IrdTaxConfig',
      resourceId: auth.activeTenantId,
      summary: `Updated IRD PAN/VAT & Currency config (PAN: ${updated?.panNumber ?? ''}, VAT: ${updated?.vatRate ?? 13}%, Currency: ${updated?.currency ?? 'NPR'} ${updated?.currencySymbol ?? 'Rs.'})`,
    });

    return updated;
  }

  @Patch('currency')
  @RequirePermissions('tenant:manage')
  async updateCurrency(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { currency?: string; currencySymbol?: string },
  ) {
    const code = (asCleanString(body?.currency, 10) || 'NPR').toUpperCase();
    const symbol = resolveCurrencySymbol(code, asCleanString(body?.currencySymbol, 10));
    const updated = await this.tenantModel.findByIdAndUpdate(
      auth.activeTenantId,
      { $set: { currency: code, currencySymbol: symbol } },
      { new: true },
    ).lean().exec();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'CurrencySettings',
      resourceId: auth.activeTenantId,
      summary: `Updated workspace currency to ${code} (${symbol})`,
    });

    return updated;
  }

  @Get('branches')
  async listBranches(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['name', 'code', 'seatingCapacity', 'status', 'createdAt']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { address: rx }, { managerName: rx }];
    }
    const [items, total] = await Promise.all([
      this.branchModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.branchModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('branches')
  @RequirePermissions('branch:manage')
  async createBranch(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { name?: string; code?: string; address?: string; phone?: string; managerName?: string; seatingCapacity?: number; isFlagship?: boolean },
  ) {
    const name = asCleanString(body?.name, 100);
    const address = asCleanString(body?.address, 200);
    if (!name || !address) throw new BadRequestException('Branch name and address are required.');
    const branch = await this.branchModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 20) || `BR-${Date.now().toString().slice(-4)}`,
      address,
      phone: asCleanString(body?.phone, 40),
      managerName: asCleanString(body?.managerName, 80),
      seatingCapacity: asPositiveNumber(body?.seatingCapacity, 40),
      isFlagship: Boolean(body?.isFlagship),
      status: 'Open',
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Branch',
      resourceId: String(branch._id),
      summary: `Created branch ${branch.name} (${branch.code})`,
    });
    return branch;
  }

  @Patch('branches/:id')
  @RequirePermissions('branch:manage')
  async updateBranch(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid branch id');
    const update: Record<string, unknown> = {};
    if (body.status) update.status = asCleanString(body.status, 30);
    if (body.name) update.name = asCleanString(body.name, 100);
    if (body.managerName !== undefined) update.managerName = asCleanString(body.managerName, 80);
    if (body.seatingCapacity !== undefined) update.seatingCapacity = asPositiveNumber(body.seatingCapacity, 40);
    return this.branchModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: update },
      { new: true },
    ).lean().exec();
  }

  @Delete('branches/:id')
  @RequirePermissions('branch:manage')
  async deleteBranch(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid branch id');
    await this.branchModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  @Get('subscriptions')
  async getSubscriptions(@CurrentUser() auth: AuthenticatedContext) {
    const filter = auth.permissions.includes('platform:manage')
      ? {}
      : { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const [subscriptions, tenants, branchCount, userCount] = await Promise.all([
      this.subModel.find(filter).lean().exec(),
      this.tenantModel.find().lean().exec(),
      this.branchModel.countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) }).exec(),
      this.userModel.countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) }).exec(),
    ]);
    return {
      items: subscriptions,
      tenants,
      usage: { branchesUsed: branchCount, usersUsed: userCount },
    };
  }

  @Patch('subscriptions/:id')
  @RequirePermissions('subscriptions:manage')
  async updateSubscription(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { planName?: string; billingCycle?: 'Monthly' | 'Annual'; monthlyPrice?: number; maxBranches?: number; maxUsers?: number; status?: string },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid subscription id');
    const sub = await this.subModel.findByIdAndUpdate(
      id,
      {
        $set: {
          ...(body.planName ? { planName: asCleanString(body.planName, 60) } : {}),
          ...(body.billingCycle ? { billingCycle: body.billingCycle === 'Annual' ? 'Annual' : 'Monthly' } : {}),
          ...(body.monthlyPrice !== undefined ? { monthlyPrice: asPositiveNumber(body.monthlyPrice, 179) } : {}),
          ...(body.maxBranches !== undefined ? { maxBranches: asPositiveNumber(body.maxBranches, 10) } : {}),
          ...(body.maxUsers !== undefined ? { maxUsers: asPositiveNumber(body.maxUsers, 100) } : {}),
          ...(body.status ? { status: asCleanString(body.status, 30) } : {}),
        },
      },
      { new: true },
    ).lean().exec();

    if (sub && body.planName) {
      await this.tenantModel.findByIdAndUpdate(sub.tenantId, { $set: { subscriptionPlan: sub.planName } }).exec();
    }
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'Subscription',
      resourceId: id,
      summary: `Updated subscription plan to ${body.planName ?? 'existing'}`,
    });
    return sub;
  }

  @Get('integrations')
  async listIntegrations(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['displayName', 'category', 'isEnabled', 'createdAt']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ displayName: rx }, { category: rx }, { providerKey: rx }];
    }
    const [items, total] = await Promise.all([
      this.intModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.intModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('integrations')
  @RequirePermissions('integrations:manage')
  async createIntegration(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { providerKey?: string; displayName?: string; category?: string; webhookUrl?: string; accountIdentifier?: string },
  ) {
    const displayName = asCleanString(body?.displayName, 80);
    if (!displayName) throw new BadRequestException('Integration display name required.');
    const webhookUrl = asCleanString(body?.webhookUrl, 300);
    if (webhookUrl && !isSafePublicWebhookUrl(webhookUrl)) {
      throw new BadRequestException('Webhook URL must be a valid public http(s) endpoint.');
    }
    return this.intModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      providerKey: asCleanString(body?.providerKey, 50) || displayName.toLowerCase().replace(/\s+/g, '_'),
      displayName,
      category: asCleanString(body?.category, 50) || 'Operations',
      webhookUrl,
      accountIdentifier: asCleanString(body?.accountIdentifier, 100),
      isEnabled: true,
      syncStatus: 'Connected',
      lastSyncedAt: new Date(),
    });
  }

  @Patch('integrations/:id')
  @RequirePermissions('integrations:manage')
  async toggleIntegration(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { isEnabled?: boolean; webhookUrl?: string; accountIdentifier?: string },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid integration id');
    const webhookUrl = body.webhookUrl !== undefined ? asCleanString(body.webhookUrl, 300) : undefined;
    if (webhookUrl && !isSafePublicWebhookUrl(webhookUrl)) {
      throw new BadRequestException('Webhook URL must be a valid public http(s) endpoint.');
    }

    const updated = await this.intModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      {
        $set: {
          ...(body.isEnabled !== undefined ? { isEnabled: Boolean(body.isEnabled), syncStatus: body.isEnabled ? 'Connected' : 'Paused' } : {}),
          ...(webhookUrl !== undefined ? { webhookUrl } : {}),
          ...(body.accountIdentifier !== undefined ? { accountIdentifier: asCleanString(body.accountIdentifier, 100) } : {}),
          lastSyncedAt: new Date(),
        },
      },
      { new: true },
    ).lean().exec();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'Integration',
      resourceId: id,
      summary: `Updated integration ${updated?.displayName ?? id}`,
    });
    return updated;
  }

  @Get('health')
  async getApplicationHealth(@CurrentUser() auth: AuthenticatedContext) {
    const mem = process.memoryUsage();
    const [tenantCount, branchCount, userCount, orderCount] = await Promise.all([
      this.tenantModel.countDocuments().exec(),
      this.branchModel.countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) }).exec(),
      this.userModel.countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) }).exec(),
      this.orderModel.countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) }).exec(),
    ]);

    const readyStateMap: Record<number, string> = {
      0: 'Disconnected',
      1: 'Connected',
      2: 'Connecting',
      3: 'Disconnecting',
    };

    return {
      status: this.mongoConnection.readyState === 1 ? 'Healthy' : 'Degraded',
      uptimeSeconds: Math.floor(process.uptime()),
      nodeVersion: process.version,
      database: {
        engine: 'MongoDB + Mongoose',
        state: readyStateMap[this.mongoConnection.readyState] ?? 'Unknown',
        host: this.mongoConnection.host || 'embedded-local',
      },
      storageProvider: process.env.STORAGE_PROVIDER || 'local',
      memoryMb: {
        rss: Math.round(mem.rss / 1024 / 1024),
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
      },
      counts: {
        tenants: tenantCount,
        branches: branchCount,
        users: userCount,
        orders: orderCount,
      },
      checkedAt: new Date().toISOString(),
    };
  }
}

@Module({
  controllers: [PlatformController],
})
export class PlatformModule {}
