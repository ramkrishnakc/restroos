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
  UseGuards,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import {
  ALL_PERMISSIONS,
  RoleKey,
  SUBSCRIPTION_PLANS,
  TENANT_THEME_PRESETS,
  type TenantThemeConfig,
  resolveCurrencySymbol,
} from '@restro/shared';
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
    @Inject(getModelToken(SubscriptionRecord.name))
    private readonly subModel: Model<SubscriptionRecord>,
    @Inject(getModelToken(IntegrationConfig.name))
    private readonly intModel: Model<IntegrationConfig>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  @Get('overview')
  async getPlatformOverview(@CurrentUser() auth: AuthenticatedContext) {
    const isPlatformAdmin = auth.permissions.includes('platform:manage');
    const tenantScopeFilter = isPlatformAdmin
      ? {}
      : { _id: new Types.ObjectId(auth.activeTenantId) };
    const childScopeFilter = isPlatformAdmin
      ? {}
      : { tenantId: new Types.ObjectId(auth.activeTenantId) };

    const [tenants, branches, users, subscriptions] = await Promise.all([
      this.tenantModel.find(tenantScopeFilter).lean().exec(),
      this.branchModel.find(childScopeFilter).lean().exec(),
      this.userModel.find(childScopeFilter).select('tenantId isActive').lean().exec(),
      this.subModel.find(childScopeFilter).lean().exec(),
    ]);

    const mrr = subscriptions
      .filter(s => s.status === 'Active' || s.status === 'Trial')
      .reduce((sum, s) => sum + (s.monthlyPrice || 0), 0);

    const planDistributionMap = new Map<string, number>();
    for (const s of subscriptions) {
      planDistributionMap.set(s.planName, (planDistributionMap.get(s.planName) ?? 0) + 1);
    }

    const venueMap = new Map<string, number>();
    for (const t of tenants) {
      venueMap.set(t.venueType, (venueMap.get(t.venueType) ?? 0) + 1);
    }

    return {
      isPlatformAdmin,
      summary: {
        totalTenants: tenants.length,
        activeTenants: tenants.filter(t => t.status === 'Active').length,
        trialTenants: tenants.filter(t => t.status === 'Trial').length,
        suspendedTenants: tenants.filter(t => t.status === 'Suspended').length,
        totalBranches: branches.length,
        openBranches: branches.filter(b => b.status === 'Open').length,
        totalUsers: users.length,
        activeUsers: users.filter(u => u.isActive).length,
        activeSubscriptions: subscriptions.filter(s => s.status === 'Active').length,
        pastDueSubscriptions: subscriptions.filter(s => s.status === 'Past Due').length,
        mrr: Number(mrr.toFixed(2)),
        arr: Number((mrr * 12).toFixed(2)),
      },
      planDistribution: Array.from(planDistributionMap.entries()).map(([planName, count]) => ({
        planName,
        count,
      })),
      venueBreakdown: Array.from(venueMap.entries()).map(([venueType, count]) => ({
        venueType,
        count,
      })),
      plans: SUBSCRIPTION_PLANS,
    };
  }

  @Get('tenants')
  async listTenants(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'venueType', 'status', 'subscriptionPlan', 'currency', 'createdAt'],
      'createdAt',
      'desc'
    );
    const filter: Record<string, unknown> = auth.permissions.includes('platform:manage')
      ? {}
      : { _id: new Types.ObjectId(auth.tenantId) };

    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const venueType = asCleanString(query.category, 60) || asCleanString(query.venueType, 60);
    if (venueType && venueType !== 'All') filter.venueType = venueType;

    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { name: rx },
        { venueType: rx },
        { slug: rx },
        { subscriptionPlan: rx },
        { legalName: rx },
      ];
    }
    const [items, total, branches, users, subs] = await Promise.all([
      this.tenantModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.tenantModel.countDocuments(filter).exec(),
      this.branchModel.find().select('tenantId').lean().exec(),
      this.userModel.find().select('tenantId').lean().exec(),
      this.subModel.find().lean().exec(),
    ]);

    const branchCountByTenant = new Map<string, number>();
    for (const b of branches) {
      const k = String(b.tenantId);
      branchCountByTenant.set(k, (branchCountByTenant.get(k) ?? 0) + 1);
    }
    const userCountByTenant = new Map<string, number>();
    for (const u of users) {
      const k = String(u.tenantId);
      userCountByTenant.set(k, (userCountByTenant.get(k) ?? 0) + 1);
    }
    const subByTenant = new Map(subs.map(s => [String(s.tenantId), s]));

    const enriched = items.map(t => {
      const tid = String(t._id);
      const sub = subByTenant.get(tid);
      return {
        ...t,
        branchCount: branchCountByTenant.get(tid) ?? 0,
        userCount: userCountByTenant.get(tid) ?? 0,
        subscriptionStatus: sub?.status ?? 'Active',
        maxBranches: sub?.maxBranches ?? 5,
        maxUsers: sub?.maxUsers ?? 60,
        monthlyPrice: sub?.monthlyPrice ?? 179,
      };
    });

    return { items: enriched, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('tenants')
  @RequirePermissions('platform:manage')
  async createTenant(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      name?: string;
      venueType?: string;
      currency?: string;
      currencySymbol?: string;
      timezone?: string;
      taxRate?: number;
      subscriptionPlan?: string;
      billingCycle?: 'Monthly' | 'Annual';
      billingEmail?: string;
      status?: string;
    }
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Tenant name is required.');
    const slug = `${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`;
    const currencyCode = (asCleanString(body?.currency, 10) || 'NPR').toUpperCase();
    const currencySymbol = resolveCurrencySymbol(
      currencyCode,
      asCleanString(body?.currencySymbol, 10)
    );
    const planPreset =
      SUBSCRIPTION_PLANS.find(
        p => p.name === body?.subscriptionPlan || p.id === body?.subscriptionPlan
      ) ?? SUBSCRIPTION_PLANS[1]!;

    const tenantStatus = body?.status === 'Trial' ? 'Trial' : 'Active';
    const billingCycle: 'Monthly' | 'Annual' =
      body?.billingCycle === 'Annual' ? 'Annual' : 'Monthly';
    const nextRenewal = new Date();
    if (billingCycle === 'Annual') nextRenewal.setFullYear(nextRenewal.getFullYear() + 1);
    else nextRenewal.setMonth(nextRenewal.getMonth() + 1);

    const tenant = await this.tenantModel.create({
      name,
      slug,
      venueType: asCleanString(body?.venueType, 60) || 'Restaurant',
      currency: currencyCode,
      currencySymbol,
      timezone: asCleanString(body?.timezone, 60) || 'Asia/Kathmandu',
      taxRate: asPositiveNumber(body?.taxRate, 13),
      vatRate: asPositiveNumber(body?.taxRate, 13),
      status: tenantStatus,
      subscriptionPlan: planPreset.name,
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
      permissions: ALL_PERMISSIONS.filter(p => p !== 'platform:manage'),
      isSystem: true,
    });

    await this.subModel.create({
      tenantId: tenant._id,
      planName: planPreset.name,
      billingCycle,
      monthlyPrice: planPreset.monthlyPrice,
      maxBranches: planPreset.maxBranches,
      maxUsers: planPreset.maxUsers,
      status: tenantStatus === 'Trial' ? 'Trial' : 'Active',
      renewalDate: nextRenewal.toISOString().slice(0, 10),
      billingEmail: asCleanString(body?.billingEmail, 120),
      autoRenew: true,
      features: planPreset.features,
    });

    await this.governanceService.recordAudit({
      tenantId: String(tenant._id),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Tenant',
      resourceId: String(tenant._id),
      summary: `Provisioned new hospitality tenant ${tenant.name} on ${planPreset.name}`,
    });

    return tenant;
  }

  @Patch('tenants/:id')
  @RequirePermissions('tenant:manage')
  async updateTenant(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      venueType?: string;
      currency?: string;
      currencySymbol?: string;
      timezone?: string;
      taxRate?: number;
      status?: string;
      subscriptionPlan?: string;
      legalName?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tenant id');
    const isPlatformAdmin = auth.permissions.includes('platform:manage');
    if (!isPlatformAdmin && id !== auth.activeTenantId) {
      throw new ForbiddenException('You can only edit your own active workspace.');
    }
    const existing = await this.tenantModel.findById(id).lean().exec();
    if (!existing) throw new NotFoundException('Tenant not found.');

    const update: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const cleanName = asCleanString(body.name, 100);
      if (!cleanName) throw new BadRequestException('Tenant name cannot be empty.');
      update.name = cleanName;
    }
    if (body.venueType !== undefined) update.venueType = asCleanString(body.venueType, 60);
    if (body.timezone !== undefined) update.timezone = asCleanString(body.timezone, 60);
    if (body.legalName !== undefined) update.legalName = asCleanString(body.legalName, 140);
    if (body.taxRate !== undefined) {
      const rate = asPositiveNumber(body.taxRate, 13);
      update.taxRate = rate;
      update.vatRate = rate;
    }
    if (body.currency !== undefined) {
      const code = (asCleanString(body.currency, 10) || 'NPR').toUpperCase();
      update.currency = code;
      update.currencySymbol = resolveCurrencySymbol(code, asCleanString(body.currencySymbol, 10));
    } else if (body.currencySymbol !== undefined) {
      const sym = asCleanString(body.currencySymbol, 10);
      if (sym) update.currencySymbol = sym;
    }

    if (body.status !== undefined) {
      if (!isPlatformAdmin) {
        throw new ForbiddenException(
          'Only a Platform Super Admin can change tenant lifecycle status.'
        );
      }
      if (['Active', 'Trial', 'Suspended'].includes(body.status)) {
        if (existing.slug === 'saffron-hearth' && body.status === 'Suspended') {
          throw new BadRequestException('Primary platform flagship tenant cannot be suspended.');
        }
        update.status = body.status;
      }
    }

    if (body.subscriptionPlan !== undefined && isPlatformAdmin) {
      update.subscriptionPlan = asCleanString(body.subscriptionPlan, 60);
    }

    const updated = await this.tenantModel
      .findByIdAndUpdate(id, { $set: update }, { returnDocument: 'after' })
      .lean()
      .exec();

    await this.governanceService.recordAudit({
      tenantId: id,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'Tenant',
      resourceId: id,
      summary: `Updated tenant ${updated?.name ?? id}${update.status ? ` (status: ${String(update.status)})` : ''}`,
    });
    return updated;
  }

  @Delete('tenants/:id')
  @RequirePermissions('platform:manage')
  async deleteTenant(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tenant id');
    if (id === auth.activeTenantId || id === auth.tenantId) {
      throw new BadRequestException('Cannot delete your currently active workspace.');
    }
    const tenant = await this.tenantModel.findById(id).lean().exec();
    if (!tenant) throw new NotFoundException('Tenant not found.');
    if (tenant.slug === 'saffron-hearth') {
      throw new BadRequestException('Primary platform flagship tenant cannot be deleted.');
    }

    const tenantObj = new Types.ObjectId(id);
    await Promise.all([
      this.tenantModel.deleteOne({ _id: tenantObj }).exec(),
      this.branchModel.deleteMany({ tenantId: tenantObj }).exec(),
      this.subModel.deleteMany({ tenantId: tenantObj }).exec(),
      this.roleModel.deleteMany({ tenantId: tenantObj }).exec(),
      this.userModel.deleteMany({ tenantId: tenantObj }).exec(),
    ]);

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'Tenant',
      resourceId: id,
      summary: `Deprovisioned tenant ${tenant.name} (${tenant.slug})`,
    });
    return { ok: true };
  }

  @Patch('theme')
  @RequirePermissions('theme:manage')
  async updateTenantTheme(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Partial<TenantThemeConfig>
  ) {
    const presetKey =
      body?.presetName && body.presetName in TENANT_THEME_PRESETS
        ? body.presetName
        : 'atelier-emerald';
    const preset = TENANT_THEME_PRESETS[presetKey];
    const themeConfig: TenantThemeConfig = {
      presetName: presetKey,
      accentPrimary: preset.accentPrimary,
      accentHover: preset.accentHover,
      mode: body?.mode === 'dark' ? 'dark' : 'light',
      density: body?.density === 'compact' ? 'compact' : 'comfortable',
      brandTagline: asCleanString(body?.brandTagline, 120) || 'Hospitality Operations Suite',
    };

    const updated = await this.tenantModel
      .findByIdAndUpdate(
        auth.activeTenantId,
        { $set: { themeConfig } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();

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
    @Body()
    body: {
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
    }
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
    if (body.serviceChargeRate !== undefined)
      update.serviceChargeRate = asPositiveNumber(body.serviceChargeRate, 0);
    if (body.irdInvoicePrefix !== undefined)
      update.irdInvoicePrefix = asCleanString(body.irdInvoicePrefix, 20) || 'IRD-INV';
    if (body.irdCbmsEnabled !== undefined) update.irdCbmsEnabled = Boolean(body.irdCbmsEnabled);
    if (body.currency !== undefined) {
      const code = (asCleanString(body.currency, 10) || 'NPR').toUpperCase();
      update.currency = code;
      update.currencySymbol = resolveCurrencySymbol(code, asCleanString(body.currencySymbol, 10));
    } else if (body.currencySymbol !== undefined) {
      const customSym = asCleanString(body.currencySymbol, 10);
      if (customSym) update.currencySymbol = customSym;
    }

    const updated = await this.tenantModel
      .findByIdAndUpdate(auth.activeTenantId, { $set: update }, { returnDocument: 'after' })
      .lean()
      .exec();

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
    @Body() body: { currency?: string; currencySymbol?: string }
  ) {
    const code = (asCleanString(body?.currency, 10) || 'NPR').toUpperCase();
    const symbol = resolveCurrencySymbol(code, asCleanString(body?.currencySymbol, 10));
    const updated = await this.tenantModel
      .findByIdAndUpdate(
        auth.activeTenantId,
        { $set: { currency: code, currencySymbol: symbol } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();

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
  async listBranches(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'code',
        'address',
        'managerName',
        'seatingCapacity',
        'status',
        'isFlagship',
        'createdAt',
      ],
      'isFlagship',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { name: rx },
        { code: rx },
        { address: rx },
        { managerName: rx },
        { phone: rx },
      ];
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
    @Body()
    body: {
      name?: string;
      code?: string;
      address?: string;
      phone?: string;
      managerName?: string;
      seatingCapacity?: number;
      isFlagship?: boolean;
    }
  ) {
    const name = asCleanString(body?.name, 100);
    const address = asCleanString(body?.address, 200);
    if (!name || !address) throw new BadRequestException('Branch name and address are required.');

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const [sub, branchCount] = await Promise.all([
      this.subModel.findOne({ tenantId: tenantObj }).lean().exec(),
      this.branchModel.countDocuments({ tenantId: tenantObj }).exec(),
    ]);
    if (sub && branchCount >= (sub.maxBranches || 10)) {
      throw new BadRequestException(
        `Subscription branch quota reached (${sub.maxBranches} max branches). Upgrade plan to add more branches.`
      );
    }

    const branch = await this.branchModel.create({
      tenantId: tenantObj,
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
  async updateBranch(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid branch id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};
    if (body.status && ['Open', 'Closed', 'Maintenance'].includes(String(body.status))) {
      update.status = String(body.status);
    }
    if (body.name !== undefined) {
      const cleanName = asCleanString(body.name, 100);
      if (!cleanName) throw new BadRequestException('Branch name cannot be empty.');
      update.name = cleanName;
    }
    if (body.code !== undefined) update.code = asCleanString(body.code, 20);
    if (body.address !== undefined) update.address = asCleanString(body.address, 200);
    if (body.phone !== undefined) update.phone = asCleanString(body.phone, 40);
    if (body.managerName !== undefined) update.managerName = asCleanString(body.managerName, 80);
    if (body.seatingCapacity !== undefined)
      update.seatingCapacity = asPositiveNumber(body.seatingCapacity, 40);
    if (body.isFlagship !== undefined) update.isFlagship = Boolean(body.isFlagship);

    const updated = await this.branchModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: tenantObj },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Branch not found.');

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'Branch',
      resourceId: id,
      summary: `Updated branch ${updated.name}`,
    });
    return updated;
  }

  @Delete('branches/:id')
  @RequirePermissions('branch:manage')
  async deleteBranch(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid branch id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const count = await this.branchModel.countDocuments({ tenantId: tenantObj }).exec();
    if (count <= 1) {
      throw new BadRequestException('Cannot delete the only remaining branch in a workspace.');
    }
    const existing = await this.branchModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Branch not found.');
    await this.branchModel.deleteOne({ _id: existing._id, tenantId: tenantObj }).exec();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'Branch',
      resourceId: id,
      summary: `Deleted branch ${existing.name} (${existing.code})`,
    });
    return { ok: true };
  }

  @Get('subscriptions')
  async getSubscriptions(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search } = parsePaginationAndSort(
      query,
      [
        'planName',
        'billingCycle',
        'monthlyPrice',
        'maxBranches',
        'maxUsers',
        'status',
        'renewalDate',
        'tenantName',
        'createdAt',
      ],
      'createdAt',
      'desc'
    );
    const isPlatformAdmin = auth.permissions.includes('platform:manage');
    const baseFilter: Record<string, unknown> = isPlatformAdmin
      ? {}
      : { tenantId: new Types.ObjectId(auth.activeTenantId) };

    const statusFilter = asCleanString(query.status, 30);
    if (statusFilter && statusFilter !== 'All') baseFilter.status = statusFilter;
    const cycleFilter = asCleanString(query.category, 20) || asCleanString(query.billingCycle, 20);
    if (cycleFilter && cycleFilter !== 'All') baseFilter.billingCycle = cycleFilter;

    const tenantScope = isPlatformAdmin ? {} : { _id: new Types.ObjectId(auth.activeTenantId) };
    const [allSubs, tenants, branches, users, activeBranchCount, activeUserCount] =
      await Promise.all([
        this.subModel.find(baseFilter).lean().exec(),
        this.tenantModel.find(tenantScope).lean().exec(),
        this.branchModel.find().select('tenantId').lean().exec(),
        this.userModel.find().select('tenantId').lean().exec(),
        this.branchModel
          .countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) })
          .exec(),
        this.userModel.countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) }).exec(),
      ]);

    const tenantMap = new Map(tenants.map(t => [String(t._id), t]));
    const branchCountMap = new Map<string, number>();
    for (const b of branches) {
      const k = String(b.tenantId);
      branchCountMap.set(k, (branchCountMap.get(k) ?? 0) + 1);
    }
    const userCountMap = new Map<string, number>();
    for (const u of users) {
      const k = String(u.tenantId);
      userCountMap.set(k, (userCountMap.get(k) ?? 0) + 1);
    }

    let enriched = allSubs.map(s => {
      const tid = String(s.tenantId);
      const t = tenantMap.get(tid);
      return {
        ...s,
        tenantName: t?.name ?? 'Hospitality Workspace',
        tenantSlug: t?.slug ?? '',
        venueType: t?.venueType ?? 'Restaurant',
        branchesUsed: branchCountMap.get(tid) ?? 0,
        usersUsed: userCountMap.get(tid) ?? 0,
      };
    });

    if (search) {
      const q = search.toLowerCase();
      enriched = enriched.filter(
        s =>
          s.planName.toLowerCase().includes(q) ||
          s.tenantName.toLowerCase().includes(q) ||
          s.status.toLowerCase().includes(q) ||
          (s.billingEmail || '').toLowerCase().includes(q)
      );
    }

    const sortBy = asCleanString(query.sortBy, 40) || 'createdAt';
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    enriched.sort((a, b) => {
      if (sortBy === 'monthlyPrice')
        return ((a.monthlyPrice || 0) - (b.monthlyPrice || 0)) * sortDir;
      if (sortBy === 'maxBranches') return ((a.maxBranches || 0) - (b.maxBranches || 0)) * sortDir;
      if (sortBy === 'maxUsers') return ((a.maxUsers || 0) - (b.maxUsers || 0)) * sortDir;
      if (sortBy === 'planName') return a.planName.localeCompare(b.planName) * sortDir;
      if (sortBy === 'billingCycle') return a.billingCycle.localeCompare(b.billingCycle) * sortDir;
      if (sortBy === 'status') return a.status.localeCompare(b.status) * sortDir;
      if (sortBy === 'renewalDate')
        return (a.renewalDate || '').localeCompare(b.renewalDate || '') * sortDir;
      if (sortBy === 'tenantName') return a.tenantName.localeCompare(b.tenantName) * sortDir;
      return 0;
    });

    const total = enriched.length;
    const paged = enriched.slice(skip, skip + limit);

    return {
      items: paged,
      meta: buildPaginationMeta(page, limit, total),
      tenants,
      plans: SUBSCRIPTION_PLANS,
      usage: { branchesUsed: activeBranchCount, usersUsed: activeUserCount },
    };
  }

  @Post('subscriptions')
  @RequirePermissions('subscriptions:manage')
  async createSubscription(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      tenantId?: string;
      planName?: string;
      billingCycle?: 'Monthly' | 'Annual';
      monthlyPrice?: number;
      maxBranches?: number;
      maxUsers?: number;
      status?: string;
      renewalDate?: string;
      billingEmail?: string;
      paymentMethodLast4?: string;
      autoRenew?: boolean;
      notes?: string;
    }
  ) {
    const isPlatformAdmin = auth.permissions.includes('platform:manage');
    const targetTenantId =
      body?.tenantId && Types.ObjectId.isValid(body.tenantId) ? body.tenantId : auth.activeTenantId;
    if (!isPlatformAdmin && targetTenantId !== auth.activeTenantId) {
      throw new ForbiddenException('You can only provision subscriptions for your active tenant.');
    }

    const tenantObj = new Types.ObjectId(targetTenantId);
    const tenant = await this.tenantModel.findById(tenantObj).lean().exec();
    if (!tenant) throw new NotFoundException('Target tenant not found.');

    const existing = await this.subModel.findOne({ tenantId: tenantObj }).lean().exec();
    if (existing) {
      throw new BadRequestException(
        `A subscription record already exists for ${tenant.name}. Edit the existing subscription instead.`
      );
    }

    const preset =
      SUBSCRIPTION_PLANS.find(p => p.name === body?.planName) ?? SUBSCRIPTION_PLANS[1]!;
    const billingCycle: 'Monthly' | 'Annual' =
      body?.billingCycle === 'Annual' ? 'Annual' : 'Monthly';
    const nextRenewal = new Date();
    if (billingCycle === 'Annual') nextRenewal.setFullYear(nextRenewal.getFullYear() + 1);
    else nextRenewal.setMonth(nextRenewal.getMonth() + 1);

    const allowedStatuses = ['Active', 'Trial', 'Past Due', 'Cancelled'];
    const subStatus =
      body?.status && allowedStatuses.includes(body.status) ? body.status : 'Active';

    const created = await this.subModel.create({
      tenantId: tenantObj,
      planName: asCleanString(body?.planName, 60) || preset.name,
      billingCycle,
      monthlyPrice:
        body?.monthlyPrice !== undefined
          ? asPositiveNumber(body.monthlyPrice, preset.monthlyPrice)
          : preset.monthlyPrice,
      maxBranches:
        body?.maxBranches !== undefined
          ? Math.max(1, asPositiveNumber(body.maxBranches, preset.maxBranches))
          : preset.maxBranches,
      maxUsers:
        body?.maxUsers !== undefined
          ? Math.max(1, asPositiveNumber(body.maxUsers, preset.maxUsers))
          : preset.maxUsers,
      status: subStatus,
      renewalDate: asCleanString(body?.renewalDate, 20) || nextRenewal.toISOString().slice(0, 10),
      billingEmail: asCleanString(body?.billingEmail, 120),
      paymentMethodLast4: asCleanString(body?.paymentMethodLast4, 10) || '4242',
      autoRenew: body?.autoRenew !== false,
      features: preset.features,
      notes: asCleanString(body?.notes, 240),
    });

    await this.tenantModel
      .findByIdAndUpdate(tenantObj, { $set: { subscriptionPlan: created.planName } })
      .exec();

    await this.governanceService.recordAudit({
      tenantId: targetTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Subscription',
      resourceId: String(created._id),
      summary: `Provisioned ${created.planName} (${created.billingCycle}) for ${tenant.name}`,
    });
    return created;
  }

  @Patch('subscriptions/:id')
  @RequirePermissions('subscriptions:manage')
  async updateSubscription(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      planName?: string;
      billingCycle?: 'Monthly' | 'Annual';
      monthlyPrice?: number;
      maxBranches?: number;
      maxUsers?: number;
      status?: string;
      renewalDate?: string;
      billingEmail?: string;
      paymentMethodLast4?: string;
      autoRenew?: boolean;
      trialEndsAt?: string;
      features?: string[];
      notes?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid subscription id');
    const existing = await this.subModel.findById(id).lean().exec();
    if (!existing) throw new NotFoundException('Subscription record not found.');

    const isPlatformAdmin = auth.permissions.includes('platform:manage');
    if (!isPlatformAdmin && String(existing.tenantId) !== auth.activeTenantId) {
      throw new ForbiddenException(
        'You can only modify subscriptions belonging to your active workspace.'
      );
    }

    const allowedStatuses = ['Active', 'Trial', 'Past Due', 'Cancelled'];
    const setFields: Record<string, unknown> = {};
    if (body.planName) {
      setFields.planName = asCleanString(body.planName, 60);
      const matchedPreset = SUBSCRIPTION_PLANS.find(p => p.name === setFields.planName);
      if (matchedPreset && !Array.isArray(body.features)) {
        setFields.features = matchedPreset.features;
      }
    }
    if (body.billingCycle)
      setFields.billingCycle = body.billingCycle === 'Annual' ? 'Annual' : 'Monthly';
    if (body.monthlyPrice !== undefined)
      setFields.monthlyPrice = asPositiveNumber(body.monthlyPrice, 179);
    if (body.maxBranches !== undefined)
      setFields.maxBranches = Math.max(1, asPositiveNumber(body.maxBranches, 10));
    if (body.maxUsers !== undefined)
      setFields.maxUsers = Math.max(1, asPositiveNumber(body.maxUsers, 100));
    if (body.status && allowedStatuses.includes(body.status)) setFields.status = body.status;
    if (body.renewalDate !== undefined) setFields.renewalDate = asCleanString(body.renewalDate, 20);
    if (body.billingEmail !== undefined)
      setFields.billingEmail = asCleanString(body.billingEmail, 120);
    if (body.paymentMethodLast4 !== undefined)
      setFields.paymentMethodLast4 = asCleanString(body.paymentMethodLast4, 10);
    if (body.autoRenew !== undefined) setFields.autoRenew = Boolean(body.autoRenew);
    if (body.trialEndsAt !== undefined) setFields.trialEndsAt = asCleanString(body.trialEndsAt, 20);
    if (body.notes !== undefined) setFields.notes = asCleanString(body.notes, 240);
    if (Array.isArray(body.features))
      setFields.features = body.features.map(f => asCleanString(f, 80)).filter(Boolean);

    const sub = await this.subModel
      .findByIdAndUpdate(id, { $set: setFields }, { returnDocument: 'after' })
      .lean()
      .exec();

    if (sub && body.planName) {
      await this.tenantModel
        .findByIdAndUpdate(sub.tenantId, { $set: { subscriptionPlan: sub.planName } })
        .exec();
    }
    await this.governanceService.recordAudit({
      tenantId: String(existing.tenantId),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'Subscription',
      resourceId: id,
      summary: `Updated subscription to ${sub?.planName ?? 'existing'} (${sub?.billingCycle ?? 'Monthly'}, ${sub?.status ?? 'Active'})`,
    });
    return sub;
  }

  @Post('subscriptions/:id/renew')
  @RequirePermissions('subscriptions:manage')
  async renewSubscription(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid subscription id');
    const sub = await this.subModel.findById(id).exec();
    if (!sub) throw new NotFoundException('Subscription not found.');

    const isPlatformAdmin = auth.permissions.includes('platform:manage');
    if (!isPlatformAdmin && String(sub.tenantId) !== auth.activeTenantId) {
      throw new ForbiddenException(
        'You can only renew subscriptions belonging to your active workspace.'
      );
    }

    const baseDate =
      sub.renewalDate && !Number.isNaN(Date.parse(sub.renewalDate))
        ? new Date(sub.renewalDate)
        : new Date();
    const today = new Date();
    const anchor = baseDate > today ? baseDate : today;
    if (sub.billingCycle === 'Annual') {
      anchor.setFullYear(anchor.getFullYear() + 1);
    } else {
      anchor.setMonth(anchor.getMonth() + 1);
    }

    sub.status = 'Active';
    sub.renewalDate = anchor.toISOString().slice(0, 10);
    sub.lastBilledAt = today.toISOString().slice(0, 10);
    await sub.save();

    await this.tenantModel.findByIdAndUpdate(sub.tenantId, { $set: { status: 'Active' } }).exec();

    await this.governanceService.recordAudit({
      tenantId: String(sub.tenantId),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'SubscriptionRenewal',
      resourceId: id,
      summary: `Renewed ${sub.planName} subscription through ${sub.renewalDate}`,
    });

    return sub.toObject();
  }

  @Get('integrations')
  async listIntegrations(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'displayName',
        'category',
        'providerKey',
        'syncStatus',
        'isEnabled',
        'lastSyncedAt',
        'createdAt',
      ],
      'createdAt',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const statusFilter = asCleanString(query.status, 30);
    if (statusFilter && statusFilter !== 'All') filter.syncStatus = statusFilter;
    const categoryFilter = asCleanString(query.category, 50);
    if (categoryFilter && categoryFilter !== 'All') filter.category = categoryFilter;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { displayName: rx },
        { category: rx },
        { providerKey: rx },
        { accountIdentifier: rx },
      ];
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
    @Body()
    body: {
      providerKey?: string;
      displayName?: string;
      category?: string;
      webhookUrl?: string;
      accountIdentifier?: string;
    }
  ) {
    const displayName = asCleanString(body?.displayName, 80);
    if (!displayName) throw new BadRequestException('Integration display name required.');
    const webhookUrl = asCleanString(body?.webhookUrl, 300);
    if (webhookUrl && !isSafePublicWebhookUrl(webhookUrl)) {
      throw new BadRequestException('Webhook URL must be a valid public http(s) endpoint.');
    }
    return this.intModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      providerKey:
        asCleanString(body?.providerKey, 50) || displayName.toLowerCase().replace(/\s+/g, '_'),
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
    @Body()
    body: {
      isEnabled?: boolean;
      webhookUrl?: string;
      accountIdentifier?: string;
      displayName?: string;
      category?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid integration id');
    const webhookUrl =
      body.webhookUrl !== undefined ? asCleanString(body.webhookUrl, 300) : undefined;
    if (webhookUrl && !isSafePublicWebhookUrl(webhookUrl)) {
      throw new BadRequestException('Webhook URL must be a valid public http(s) endpoint.');
    }

    const updated = await this.intModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        {
          $set: {
            ...(body.displayName ? { displayName: asCleanString(body.displayName, 80) } : {}),
            ...(body.category ? { category: asCleanString(body.category, 50) } : {}),
            ...(body.isEnabled !== undefined
              ? {
                  isEnabled: Boolean(body.isEnabled),
                  syncStatus: body.isEnabled ? 'Connected' : 'Paused',
                }
              : {}),
            ...(webhookUrl !== undefined ? { webhookUrl } : {}),
            ...(body.accountIdentifier !== undefined
              ? { accountIdentifier: asCleanString(body.accountIdentifier, 100) }
              : {}),
            lastSyncedAt: new Date(),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();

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

  @Delete('integrations/:id')
  @RequirePermissions('integrations:manage')
  async deleteIntegration(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid integration id');
    await this.intModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'Integration',
      resourceId: id,
      summary: `Removed integration ${id}`,
    });
    return { ok: true };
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
