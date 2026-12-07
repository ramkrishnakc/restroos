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
  Optional,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import {
  ALL_PERMISSIONS,
  DEFAULT_TENANT_FEATURES,
  PRIVILEGED_ADMIN_PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  RoleKey,
  SUBSCRIPTION_PLANS,
  TENANT_FEATURE_DEFINITIONS,
  TENANT_THEME_PRESETS,
  type TenantThemeConfig,
  resolveCurrencySymbol,
} from '@restro/shared';
import { Connection, Model, Types } from 'mongoose';
import {
  AuthGuard,
  type AuthenticatedContext,
  CurrentUser,
  RequireAnyPermissions,
  RequirePermissions,
} from '../../common/auth.guard.ts';
import { RedisService } from '../../common/redis.module.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  hashPassword,
  isSafePublicWebhookUrl,
  parsePaginationAndSort,
  validatePasswordAgainstPolicy,
} from '../../common/security.ts';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  Branch,
  IntegrationConfig,
  PlatformBroadcast,
  PlatformGlobalSettings,
  PosOrder,
  Role,
  SubscriptionPlan,
  SubscriptionRecord,
  Tenant,
  TenantSupportTicket,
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
    @Inject(getModelToken(SubscriptionPlan.name))
    private readonly planModel: Model<SubscriptionPlan>,
    @Inject(getModelToken(IntegrationConfig.name))
    private readonly intModel: Model<IntegrationConfig>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(TenantSupportTicket.name))
    private readonly supportTicketModel: Model<TenantSupportTicket>,
    @Inject(getModelToken(PlatformBroadcast.name))
    private readonly broadcastModel: Model<PlatformBroadcast>,
    @Inject(getModelToken(PlatformGlobalSettings.name))
    private readonly globalSettingsModel: Model<PlatformGlobalSettings>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
    @Optional() @Inject(RedisService) private readonly redisService?: RedisService
  ) {}

  private sanitizeFeatureMatrix(
    input?: Record<string, unknown>,
    base: Record<string, boolean> = DEFAULT_TENANT_FEATURES
  ): Record<string, boolean> {
    const next: Record<string, boolean> = { ...DEFAULT_TENANT_FEATURES, ...base };
    if (input && typeof input === 'object') {
      for (const def of TENANT_FEATURE_DEFINITIONS) {
        if (def.key in input) {
          next[def.key] = Boolean(input[def.key]);
        }
      }
    }
    return next;
  }

  private async getDbPlans(includeInactive = false) {
    const cacheKey = includeInactive
      ? 'cache:subscription_plans:all'
      : 'cache:subscription_plans:active';
    const cached = await this.redisService?.getJson<Array<Record<string, unknown>>>(cacheKey);
    if (cached && cached.length > 0) return cached;

    const filter = includeInactive ? {} : { isActive: true };
    let plans = await this.planModel
      .find(filter)
      .sort({ sortOrder: 1, monthlyPrice: 1 })
      .lean()
      .exec();
    if (plans.length === 0 && !includeInactive) {
      plans = await this.planModel.find().sort({ sortOrder: 1, monthlyPrice: 1 }).lean().exec();
    }
    if (plans.length > 0) {
      await this.redisService?.setJson(cacheKey, plans, 120);
      return plans;
    }
    return SUBSCRIPTION_PLANS.map((p, idx) => ({
      _id: p.id,
      id: p.id,
      code: p.id,
      name: p.name,
      tagline: p.tagline,
      monthlyPrice: p.monthlyPrice,
      annualPrice: p.annualPrice,
      maxBranches: p.maxBranches,
      maxUsers: p.maxUsers,
      features: p.features,
      featureMatrix: { ...DEFAULT_TENANT_FEATURES },
      isActive: true,
      sortOrder: idx + 1,
    }));
  }

  private async invalidatePlanCache() {
    await Promise.all([
      this.redisService?.del('cache:subscription_plans:all'),
      this.redisService?.del('cache:subscription_plans:active'),
    ]);
  }

  private async invalidateTenantCache(tenantId?: string) {
    if (tenantId) {
      await this.redisService?.del(`cache:tenant:${tenantId}`);
    }
  }

  @Get('overview')
  @RequireAnyPermissions(
    'platform:manage',
    'tenant:manage',
    'branch:manage',
    'subscriptions:manage',
    'theme:manage'
  )
  async getPlatformOverview(@CurrentUser() auth: AuthenticatedContext) {
    const isPlatformAdmin = auth.permissions.includes('platform:manage');
    const tenantScopeFilter = isPlatformAdmin
      ? {}
      : { _id: new Types.ObjectId(auth.activeTenantId) };
    const childScopeFilter = isPlatformAdmin
      ? {}
      : { tenantId: new Types.ObjectId(auth.activeTenantId) };

    const [tenants, branches, users, subscriptions, tickets, broadcasts, settings, dbPlans] =
      await Promise.all([
        this.tenantModel.find(tenantScopeFilter).lean().exec(),
        this.branchModel.find(childScopeFilter).lean().exec(),
        this.userModel.find(childScopeFilter).select('tenantId isActive roleKey').lean().exec(),
        this.subModel.find(childScopeFilter).lean().exec(),
        this.supportTicketModel.find(childScopeFilter).select('status priority').lean().exec(),
        this.broadcastModel.find({ isActive: true }).select('_id').lean().exec(),
        this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec(),
        this.getDbPlans(isPlatformAdmin),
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
        openSupportTickets: tickets.filter(t => t.status !== 'Resolved' && t.status !== 'Closed')
          .length,
        urgentSupportTickets: tickets.filter(
          t => t.priority === 'Urgent' && t.status !== 'Resolved' && t.status !== 'Closed'
        ).length,
        activeBroadcasts: broadcasts.length,
        maintenanceMode: Boolean(settings?.maintenanceMode),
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
      plans: dbPlans,
      featureDefinitions: TENANT_FEATURE_DEFINITIONS,
    };
  }

  // =========================================================================
  // SUBSCRIPTION PLANS CATALOG (DATABASE-BACKED, MANAGED BY SUPER_ADMIN)
  // =========================================================================

  @Get('plans')
  @RequireAnyPermissions('platform:manage', 'subscriptions:manage', 'tenant:manage')
  async listPlans(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('includeInactive') includeInactive?: string
  ) {
    const isPlatformAdmin = auth.isSuperAdmin || auth.permissions.includes('platform:manage');
    const items = await this.getDbPlans(isPlatformAdmin && includeInactive === 'true');
    return { items, featureDefinitions: TENANT_FEATURE_DEFINITIONS };
  }

  @Post('plans')
  @RequirePermissions('platform:manage')
  async createPlan(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      code?: string;
      name?: string;
      tagline?: string;
      monthlyPrice?: number;
      annualPrice?: number;
      maxBranches?: number;
      maxUsers?: number;
      features?: string[];
      featureMatrix?: Record<string, boolean>;
      isActive?: boolean;
      sortOrder?: number;
    }
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Plan name is required.');
    const rawCode =
      asCleanString(body?.code, 60) ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    const code = rawCode || `plan-${Date.now().toString().slice(-4)}`;

    const existing = await this.planModel
      .findOne({ $or: [{ code }, { name }] })
      .lean()
      .exec();
    if (existing) {
      throw new BadRequestException(
        `Subscription plan "${name}" or code "${code}" already exists.`
      );
    }

    const monthlyPrice = asPositiveNumber(body?.monthlyPrice, 99);
    const annualPrice =
      body?.annualPrice !== undefined
        ? asPositiveNumber(body.annualPrice, monthlyPrice * 10)
        : monthlyPrice * 10;
    const count = await this.planModel.countDocuments().exec();

    const created = await this.planModel.create({
      code,
      name,
      tagline: asCleanString(body?.tagline, 180),
      monthlyPrice,
      annualPrice,
      maxBranches: Math.max(1, asPositiveNumber(body?.maxBranches, 5)),
      maxUsers: Math.max(1, asPositiveNumber(body?.maxUsers, 25)),
      features: Array.isArray(body?.features)
        ? body.features.map(f => asCleanString(f, 100)).filter(Boolean)
        : [],
      featureMatrix: this.sanitizeFeatureMatrix(body?.featureMatrix),
      isActive: body?.isActive !== false,
      sortOrder: body?.sortOrder !== undefined ? Number(body.sortOrder) || 0 : count + 1,
    });

    await this.invalidatePlanCache();
    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'CREATE',
        resource: 'SubscriptionPlan',
        resourceId: String(created._id),
        summary: `Created database subscription plan ${created.name} ($${created.monthlyPrice}/mo)`,
      });
    }
    return created;
  }

  @Patch('plans/:id')
  @RequirePermissions('platform:manage')
  async updatePlan(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      tagline?: string;
      monthlyPrice?: number;
      annualPrice?: number;
      maxBranches?: number;
      maxUsers?: number;
      features?: string[];
      featureMatrix?: Record<string, boolean>;
      isActive?: boolean;
      sortOrder?: number;
      syncTenantsOnPlan?: boolean;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid subscription plan id.');
    const plan = await this.planModel.findById(id).exec();
    if (!plan) throw new NotFoundException('Subscription plan not found.');

    const prevName = plan.name;
    if (body?.name !== undefined) {
      const cleanName = asCleanString(body.name, 80);
      if (!cleanName) throw new BadRequestException('Plan name cannot be empty.');
      plan.name = cleanName;
    }
    if (body?.tagline !== undefined) plan.tagline = asCleanString(body.tagline, 180);
    if (body?.monthlyPrice !== undefined)
      plan.monthlyPrice = asPositiveNumber(body.monthlyPrice, plan.monthlyPrice);
    if (body?.annualPrice !== undefined)
      plan.annualPrice = asPositiveNumber(body.annualPrice, plan.annualPrice);
    if (body?.maxBranches !== undefined)
      plan.maxBranches = Math.max(1, asPositiveNumber(body.maxBranches, plan.maxBranches));
    if (body?.maxUsers !== undefined)
      plan.maxUsers = Math.max(1, asPositiveNumber(body.maxUsers, plan.maxUsers));
    if (Array.isArray(body?.features)) {
      plan.features = body.features.map(f => asCleanString(f, 100)).filter(Boolean);
    }
    if (body?.featureMatrix && typeof body.featureMatrix === 'object') {
      plan.featureMatrix = this.sanitizeFeatureMatrix(body.featureMatrix, plan.featureMatrix);
      plan.markModified('featureMatrix');
    }
    if (body?.isActive !== undefined) plan.isActive = Boolean(body.isActive);
    if (body?.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))) {
      plan.sortOrder = Number(body.sortOrder);
    }

    await plan.save();
    await this.invalidatePlanCache();

    if (prevName !== plan.name) {
      await Promise.all([
        this.subModel.updateMany({ planName: prevName }, { $set: { planName: plan.name } }).exec(),
        this.tenantModel
          .updateMany({ subscriptionPlan: prevName }, { $set: { subscriptionPlan: plan.name } })
          .exec(),
      ]);
    }

    if (body?.syncTenantsOnPlan) {
      const affectedTenants = await this.tenantModel
        .find({ subscriptionPlan: plan.name })
        .select('_id')
        .lean()
        .exec();
      await this.tenantModel
        .updateMany(
          { subscriptionPlan: plan.name },
          { $set: { featureMatrix: plan.featureMatrix } }
        )
        .exec();
      await Promise.all(affectedTenants.map(t => this.invalidateTenantCache(String(t._id))));
    }

    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'UPDATE',
        resource: 'SubscriptionPlan',
        resourceId: id,
        summary: `Updated database subscription plan ${plan.name}`,
      });
    }
    return plan.toObject();
  }

  @Delete('plans/:id')
  @RequirePermissions('platform:manage')
  async deletePlan(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid subscription plan id.');
    const totalPlans = await this.planModel.countDocuments().exec();
    if (totalPlans <= 1) {
      throw new BadRequestException('At least one subscription plan must remain in the database.');
    }
    const plan = await this.planModel.findById(id).lean().exec();
    if (!plan) throw new NotFoundException('Subscription plan not found.');

    const inUse = await this.subModel.countDocuments({ planName: plan.name }).exec();
    if (inUse > 0) {
      throw new BadRequestException(
        `Plan "${plan.name}" is assigned to ${inUse} tenant subscription(s). Reassign them or archive the plan instead.`
      );
    }

    await this.planModel.deleteOne({ _id: new Types.ObjectId(id) }).exec();
    await this.invalidatePlanCache();
    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'DELETE',
        resource: 'SubscriptionPlan',
        resourceId: id,
        summary: `Deleted database subscription plan ${plan.name}`,
      });
    }
    return { ok: true };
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
      : { _id: new Types.ObjectId(auth.activeTenantId) };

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
      this.userModel.find().select('tenantId roleKey email name').lean().exec(),
      this.subModel.find().lean().exec(),
    ]);

    const branchCountByTenant = new Map<string, number>();
    for (const b of branches) {
      const k = String(b.tenantId);
      branchCountByTenant.set(k, (branchCountByTenant.get(k) ?? 0) + 1);
    }
    const userCountByTenant = new Map<string, number>();
    const ownerByTenant = new Map<string, { name: string; email: string }>();
    const adminByTenant = new Map<string, { name: string; email: string }>();
    for (const u of users) {
      if (!u.tenantId) continue;
      const k = String(u.tenantId);
      userCountByTenant.set(k, (userCountByTenant.get(k) ?? 0) + 1);
      if (u.roleKey === RoleKey.TENANT_OWNER) {
        ownerByTenant.set(k, { name: u.name, email: u.email });
      } else if (u.roleKey === RoleKey.TENANT_ADMIN) {
        adminByTenant.set(k, { name: u.name, email: u.email });
      }
    }
    const subByTenant = new Map(subs.map(s => [String(s.tenantId), s]));

    const enriched = items.map(t => {
      const tid = String(t._id);
      const sub = subByTenant.get(tid);
      return {
        ...t,
        featureMatrix: t.featureMatrix ?? { ...DEFAULT_TENANT_FEATURES },
        branchCount: branchCountByTenant.get(tid) ?? 0,
        userCount: userCountByTenant.get(tid) ?? 0,
        ownerContact: ownerByTenant.get(tid) ?? null,
        adminContact: adminByTenant.get(tid) ?? null,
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
      ownerName?: string;
      ownerEmail?: string;
      ownerPassword?: string;
      adminName?: string;
      adminEmail?: string;
      adminPassword?: string;
      featureMatrix?: Record<string, boolean>;
    }
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Tenant name is required.');

    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    const slug = `${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`;

    const ownerName = asCleanString(body?.ownerName, 80) || `${name} Owner`;
    const ownerEmail =
      asCleanString(body?.ownerEmail, 120).toLowerCase() || `owner@${slug}.restroos.com`;
    const adminName = asCleanString(body?.adminName, 80) || `${name} Admin`;
    const adminEmail =
      asCleanString(body?.adminEmail, 120).toLowerCase() || `admin@${slug}.restroos.com`;

    if (ownerEmail === adminEmail) {
      throw new BadRequestException(
        'Tenant Owner and Tenant Admin must have distinct email addresses.'
      );
    }

    const ownerPassword = body?.ownerPassword?.trim() || 'RestroOwner#2026'; // NOSONAR
    const adminPassword = body?.adminPassword?.trim() || 'RestroAdmin#2026'; // NOSONAR

    const ownerPwErr = validatePasswordAgainstPolicy(ownerPassword, settings?.securityPolicy);
    if (ownerPwErr) {
      throw new BadRequestException(`Tenant Owner password invalid: ${ownerPwErr}`);
    }
    const adminPwErr = validatePasswordAgainstPolicy(adminPassword, settings?.securityPolicy);
    if (adminPwErr) {
      throw new BadRequestException(`Tenant Admin password invalid: ${adminPwErr}`);
    }

    const existingUsers = await this.userModel
      .find({ email: { $in: [ownerEmail, adminEmail] } })
      .select('email')
      .lean()
      .exec();
    if (existingUsers.length > 0) {
      throw new BadRequestException(
        `Email already in use: ${existingUsers.map(u => u.email).join(', ')}`
      );
    }

    const currencyCode = (
      asCleanString(body?.currency, 10) ||
      settings?.defaultCurrency ||
      'NPR'
    ).toUpperCase();
    const currencySymbol = resolveCurrencySymbol(
      currencyCode,
      asCleanString(body?.currencySymbol, 10)
    );
    const dbPlans = await this.getDbPlans(true);
    const planPreset =
      (dbPlans.find(
        p =>
          String(p.name) === body?.subscriptionPlan ||
          String(p.code ?? '') === body?.subscriptionPlan ||
          String(p._id ?? '') === body?.subscriptionPlan
      ) as
        | {
            name: string;
            monthlyPrice: number;
            maxBranches: number;
            maxUsers: number;
            features?: string[];
            featureMatrix?: Record<string, boolean>;
          }
        | undefined) ??
      (dbPlans[0] as {
        name: string;
        monthlyPrice: number;
        maxBranches: number;
        maxUsers: number;
        features?: string[];
        featureMatrix?: Record<string, boolean>;
      });

    const tenantStatus = body?.status === 'Trial' ? 'Trial' : 'Active';
    const billingCycle: 'Monthly' | 'Annual' =
      body?.billingCycle === 'Annual' ? 'Annual' : 'Monthly';
    const nextRenewal = new Date();
    if (billingCycle === 'Annual') nextRenewal.setFullYear(nextRenewal.getFullYear() + 1);
    else nextRenewal.setMonth(nextRenewal.getMonth() + 1);

    const baseFeatures = this.sanitizeFeatureMatrix(
      body?.featureMatrix,
      planPreset.featureMatrix ?? settings?.defaultFeatureMatrix ?? DEFAULT_TENANT_FEATURES
    );

    const { tenant, ownerUser, adminUser } = await runInTransaction(
      this.mongoConnection,
      async dbSession => {
        const opts = sessionOpts(dbSession);
        const [createdTenant] = await this.tenantModel.create(
          [
            {
              name,
              slug,
              venueType: asCleanString(body?.venueType, 60) || 'Restaurant',
              currency: currencyCode,
              currencySymbol,
              timezone:
                asCleanString(body?.timezone, 60) || settings?.defaultTimezone || 'Asia/Kathmandu',
              taxRate: asPositiveNumber(body?.taxRate, settings?.defaultTaxRate ?? 13),
              vatRate: asPositiveNumber(body?.taxRate, settings?.defaultTaxRate ?? 13),
              status: tenantStatus,
              subscriptionPlan: planPreset.name,
              isClaimed: true,
              featureMatrix: baseFeatures,
            },
          ],
          opts
        );

        const [flagshipBranch] = await this.branchModel.create(
          [
            {
              tenantId: createdTenant!._id,
              name: `${name} — Main Flagship`,
              code: `${slug.slice(0, 4).toUpperCase()}-01`,
              address: '100 Main Hospitality Blvd',
              seatingCapacity: 60,
              isFlagship: true,
              status: 'Open',
            },
          ],
          opts
        );

        await this.roleModel.insertMany(
          [
            {
              tenantId: createdTenant!._id,
              key: RoleKey.TENANT_OWNER,
              name: 'Hospitality Owner',
              description:
                'Complete tenant operations, finance, theme, payroll, and all-branch control.',
              permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.TENANT_OWNER]],
              isSystem: true,
            },
            {
              tenantId: createdTenant!._id,
              key: RoleKey.TENANT_ADMIN,
              name: 'Tenant Administrator',
              description:
                'Manages tenant settings, branches, users, roles, and operational settings.',
              permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.TENANT_ADMIN]],
              isSystem: true,
            },
            {
              tenantId: createdTenant!._id,
              key: RoleKey.GENERAL_MANAGER,
              name: 'General Manager',
              description:
                'Branch operations, staff scheduling, inventory, reservations, and reconciliation.',
              permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.GENERAL_MANAGER]],
              isSystem: true,
            },
            {
              tenantId: createdTenant!._id,
              key: RoleKey.CHEF_KITCHEN,
              name: 'Executive Chef / KDS Lead',
              description:
                'Kitchen display queue, production batches, catering, procurement, and inventory.',
              permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.CHEF_KITCHEN]],
              isSystem: true,
            },
            {
              tenantId: createdTenant!._id,
              key: RoleKey.CASHIER_POS,
              name: 'Cashier & POS Specialist',
              description:
                'Front-of-house POS terminal, retail, tables, payments, and customer loyalty.',
              permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.CASHIER_POS]],
              isSystem: true,
            },
            {
              tenantId: createdTenant!._id,
              key: RoleKey.HR_PAYROLL,
              name: 'HR & Payroll Director',
              description: 'Employees, departments, leave approvals, finance, and payroll runs.',
              permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.HR_PAYROLL]],
              isSystem: true,
            },
            {
              tenantId: createdTenant!._id,
              key: RoleKey.DELIVERY_LEAD,
              name: 'Online & Delivery Dispatcher',
              description: 'Online aggregator orders, rider dispatch, and delivery tracking.',
              permissions: [...ROLE_DEFAULT_PERMISSIONS[RoleKey.DELIVERY_LEAD]],
              isSystem: true,
            },
          ],
          opts
        );

        const [createdOwner, createdAdmin] = await this.userModel.insertMany(
          [
            {
              tenantId: createdTenant!._id,
              branchId: flagshipBranch!._id,
              name: ownerName,
              email: ownerEmail,
              passwordHash: hashPassword(ownerPassword),
              roleKey: RoleKey.TENANT_OWNER,
              isActive: true,
              isOwner: true,
              isEmailVerified: true,
            },
            {
              tenantId: createdTenant!._id,
              branchId: flagshipBranch!._id,
              name: adminName,
              email: adminEmail,
              passwordHash: hashPassword(adminPassword),
              roleKey: RoleKey.TENANT_ADMIN,
              isActive: true,
              isOwner: false,
              isEmailVerified: true,
            },
          ],
          opts
        );

        await this.subModel.create(
          [
            {
              tenantId: createdTenant!._id,
              planName: planPreset.name,
              billingCycle,
              monthlyPrice: planPreset.monthlyPrice,
              maxBranches: planPreset.maxBranches,
              maxUsers: planPreset.maxUsers,
              status: tenantStatus === 'Trial' ? 'Trial' : 'Active',
              renewalDate: nextRenewal.toISOString().slice(0, 10),
              billingEmail: asCleanString(body?.billingEmail, 120) || ownerEmail,
              autoRenew: true,
              features: planPreset.features,
            },
          ],
          opts
        );

        return {
          tenant: createdTenant!.toObject(),
          ownerUser: createdOwner!,
          adminUser: createdAdmin!,
        };
      }
    );

    await this.governanceService.recordAudit({
      tenantId: String(tenant._id),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Tenant',
      resourceId: String(tenant._id),
      summary: `Provisioned tenant ${tenant.name} with Owner (${ownerUser.email}) & Admin (${adminUser.email})`,
    });

    return {
      ...tenant,
      ownerUser: {
        id: String(ownerUser._id),
        name: ownerUser.name,
        email: ownerUser.email,
        roleKey: ownerUser.roleKey,
      },
      adminUser: {
        id: String(adminUser._id),
        name: adminUser.name,
        email: adminUser.email,
        roleKey: adminUser.roleKey,
      },
    };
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

    if (existing.status === 'Suspended' && !body.status) {
      throw new ForbiddenException(
        'Suspended tenant data is frozen. Reactivate the tenant before making modifications.'
      );
    }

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
          'Only Platform Super Admin can suspend or reactivate a tenant.'
        );
      }
      if (['Active', 'Trial', 'Suspended'].includes(body.status)) {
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
    await this.invalidateTenantCache(id);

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

  @Patch('tenants/:id/features')
  @RequirePermissions('platform:manage')
  async updateTenantFeatures(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { featureMatrix?: Record<string, boolean> }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tenant id');
    const tenant = await this.tenantModel.findById(id).exec();
    if (!tenant) throw new NotFoundException('Tenant not found.');

    const nextMatrix = this.sanitizeFeatureMatrix(
      body?.featureMatrix,
      tenant.featureMatrix ?? DEFAULT_TENANT_FEATURES
    );
    tenant.featureMatrix = nextMatrix;
    tenant.markModified('featureMatrix');
    await tenant.save();
    await this.invalidateTenantCache(id);

    await this.governanceService.recordAudit({
      tenantId: id,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'TenantFeatureMatrix',
      resourceId: id,
      summary: `Updated module feature matrix for ${tenant.name}`,
    });
    return tenant.toObject();
  }

  @Delete('tenants/:id')
  @RequirePermissions('platform:manage')
  async deleteTenant(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid tenant id');
    const totalTenants = await this.tenantModel.countDocuments().exec();
    if (totalTenants <= 1) {
      throw new BadRequestException('Cannot delete the only remaining tenant on the platform.');
    }
    const tenant = await this.tenantModel.findById(id).lean().exec();
    if (!tenant) throw new NotFoundException('Tenant not found.');

    const tenantObj = new Types.ObjectId(id);
    await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      await this.tenantModel.deleteOne({ _id: tenantObj }, opts).exec();
      await this.branchModel.deleteMany({ tenantId: tenantObj }, opts).exec();
      await this.subModel.deleteMany({ tenantId: tenantObj }, opts).exec();
      await this.roleModel.deleteMany({ tenantId: tenantObj }, opts).exec();
      await this.userModel
        .deleteMany({ tenantId: tenantObj, roleKey: { $ne: RoleKey.SUPER_ADMIN } }, opts)
        .exec();
      await this.supportTicketModel.deleteMany({ tenantId: tenantObj }, opts).exec();
    });
    await this.invalidateTenantCache(id);

    const fallbackTenant = await this.tenantModel.findOne().select('_id').lean().exec();
    if (fallbackTenant) {
      await this.governanceService.recordAudit({
        tenantId: String(fallbackTenant._id),
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'DELETE',
        resource: 'Tenant',
        resourceId: id,
        summary: `Deprovisioned tenant ${tenant.name} (${tenant.slug})`,
      });
    }
    return { ok: true };
  }

  @Patch('theme')
  @RequirePermissions('theme:manage')
  async updateTenantTheme(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Partial<TenantThemeConfig>
  ) {
    if (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId)) {
      throw new BadRequestException('Select a tenant workspace first to update its theme.');
    }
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

    await this.invalidateTenantCache(auth.activeTenantId);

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
      bankName?: string;
      bankAccountNumber?: string;
      bankAccountTitle?: string;
      qrMerchantCode?: string;
      mobileBankingProvider?: string;
      mobileBankingNumber?: string;
    }
  ) {
    if (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId)) {
      throw new BadRequestException('Select a tenant workspace first to update IRD & tax config.');
    }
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
    if (body.bankName !== undefined) update.bankName = asCleanString(body.bankName, 100);
    if (body.bankAccountNumber !== undefined)
      update.bankAccountNumber = asCleanString(body.bankAccountNumber, 60);
    if (body.bankAccountTitle !== undefined)
      update.bankAccountTitle = asCleanString(body.bankAccountTitle, 120);
    if (body.qrMerchantCode !== undefined)
      update.qrMerchantCode = asCleanString(body.qrMerchantCode, 80);
    if (body.mobileBankingProvider !== undefined)
      update.mobileBankingProvider = asCleanString(body.mobileBankingProvider, 80);
    if (body.mobileBankingNumber !== undefined)
      update.mobileBankingNumber = asCleanString(body.mobileBankingNumber, 60);

    const updated = await this.tenantModel
      .findByIdAndUpdate(auth.activeTenantId, { $set: update }, { returnDocument: 'after' })
      .lean()
      .exec();

    await this.invalidateTenantCache(auth.activeTenantId);

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'IrdTaxConfig',
      resourceId: auth.activeTenantId,
      summary: `Updated IRD PAN/VAT, Currency & Settlement config (PAN: ${updated?.panNumber ?? ''}, VAT: ${updated?.vatRate ?? 13}%)`,
    });

    return updated;
  }

  @Patch('currency')
  @RequirePermissions('tenant:manage')
  async updateCurrency(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { currency?: string; currencySymbol?: string }
  ) {
    if (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId)) {
      throw new BadRequestException(
        'Select a tenant workspace first to update workspace currency.'
      );
    }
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

    await this.invalidateTenantCache(auth.activeTenantId);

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
    const isPlatformAdmin = auth.isSuperAdmin || auth.permissions.includes('platform:manage');
    const requestedTenantId = asCleanString(query.tenantId, 64);
    const hasTenant = Boolean(auth.activeTenantId && Types.ObjectId.isValid(auth.activeTenantId));
    if (!hasTenant && !auth.isSuperAdmin) {
      throw new ForbiddenException('Active tenant workspace required.');
    }
    const filter: Record<string, unknown> =
      isPlatformAdmin && requestedTenantId === 'ALL'
        ? {}
        : isPlatformAdmin && requestedTenantId && Types.ObjectId.isValid(requestedTenantId)
          ? { tenantId: new Types.ObjectId(requestedTenantId) }
          : hasTenant
            ? { tenantId: new Types.ObjectId(auth.activeTenantId) }
            : {};
    if (!auth.hasAllBranchAccess && auth.enforcedBranchId) {
      filter._id = new Types.ObjectId(auth.enforcedBranchId);
    }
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
    if (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId)) {
      throw new BadRequestException('Select a tenant workspace first before creating a branch.');
    }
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
  @RequireAnyPermissions('platform:manage', 'subscriptions:manage', 'tenant:manage')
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

    const hasActiveTenant = Boolean(
      auth.activeTenantId && Types.ObjectId.isValid(auth.activeTenantId)
    );
    const tenantScope = isPlatformAdmin
      ? {}
      : hasActiveTenant
        ? { _id: new Types.ObjectId(auth.activeTenantId) }
        : { _id: null };
    const [allSubs, tenants, branches, users, activeBranchCount, activeUserCount, dbPlans] =
      await Promise.all([
        this.subModel.find(baseFilter).lean().exec(),
        this.tenantModel.find(tenantScope).lean().exec(),
        this.branchModel.find().select('tenantId').lean().exec(),
        this.userModel.find().select('tenantId').lean().exec(),
        hasActiveTenant
          ? this.branchModel
              .countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) })
              .exec()
          : this.branchModel.countDocuments().exec(),
        hasActiveTenant
          ? this.userModel
              .countDocuments({ tenantId: new Types.ObjectId(auth.activeTenantId) })
              .exec()
          : this.userModel.countDocuments().exec(),
        this.getDbPlans(isPlatformAdmin),
      ]);

    const tenantMap = new Map(tenants.map(t => [String(t._id), t]));
    const branchCountMap = new Map<string, number>();
    for (const b of branches) {
      const k = String(b.tenantId);
      branchCountMap.set(k, (branchCountMap.get(k) ?? 0) + 1);
    }
    const userCountMap = new Map<string, number>();
    for (const u of users) {
      if (!u.tenantId) continue;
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
        featureMatrix: t?.featureMatrix ?? { ...DEFAULT_TENANT_FEATURES },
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
      plans: dbPlans,
      usage: { branchesUsed: activeBranchCount, usersUsed: activeUserCount },
      canManageSubscriptions: isPlatformAdmin,
    };
  }

  @Post('subscriptions')
  @RequirePermissions('platform:manage')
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
      featureMatrix?: Record<string, boolean>;
      applyPlanFeatureMatrix?: boolean;
    }
  ) {
    const targetTenantId =
      body?.tenantId && Types.ObjectId.isValid(body.tenantId) ? body.tenantId : auth.activeTenantId;
    if (!targetTenantId || !Types.ObjectId.isValid(targetTenantId)) {
      throw new BadRequestException('Select a valid target tenant workspace.');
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

    const dbPlans = await this.getDbPlans(true);
    const preset =
      (dbPlans.find(
        p =>
          String(p.name) === body?.planName ||
          String(p.code ?? '') === body?.planName ||
          String(p._id ?? '') === body?.planName
      ) as
        | {
            name: string;
            monthlyPrice: number;
            maxBranches: number;
            maxUsers: number;
            features?: string[];
            featureMatrix?: Record<string, boolean>;
          }
        | undefined) ??
      (dbPlans[0] as {
        name: string;
        monthlyPrice: number;
        maxBranches: number;
        maxUsers: number;
        features?: string[];
        featureMatrix?: Record<string, boolean>;
      });

    const billingCycle: 'Monthly' | 'Annual' =
      body?.billingCycle === 'Annual' ? 'Annual' : 'Monthly';
    const nextRenewal = new Date();
    if (billingCycle === 'Annual') nextRenewal.setFullYear(nextRenewal.getFullYear() + 1);
    else nextRenewal.setMonth(nextRenewal.getMonth() + 1);

    const allowedStatuses = ['Active', 'Trial', 'Past Due', 'Cancelled'];
    const subStatus =
      body?.status && allowedStatuses.includes(body.status) ? body.status : 'Active';

    const created = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const [subDoc] = await this.subModel.create(
        [
          {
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
            renewalDate:
              asCleanString(body?.renewalDate, 20) || nextRenewal.toISOString().slice(0, 10),
            billingEmail: asCleanString(body?.billingEmail, 120),
            paymentMethodLast4: asCleanString(body?.paymentMethodLast4, 10) || '4242',
            autoRenew: body?.autoRenew !== false,
            features: preset.features ?? [],
            notes: asCleanString(body?.notes, 240),
          },
        ],
        opts
      );

      const tenantUpdate: Record<string, unknown> = { subscriptionPlan: subDoc!.planName };
      if (body?.featureMatrix && typeof body.featureMatrix === 'object') {
        tenantUpdate.featureMatrix = this.sanitizeFeatureMatrix(
          body.featureMatrix,
          tenant.featureMatrix ?? DEFAULT_TENANT_FEATURES
        );
      } else if (body?.applyPlanFeatureMatrix !== false && preset.featureMatrix) {
        tenantUpdate.featureMatrix = this.sanitizeFeatureMatrix(preset.featureMatrix);
      }

      await this.tenantModel.findByIdAndUpdate(tenantObj, { $set: tenantUpdate }, opts).exec();
      return subDoc!.toObject();
    });
    await this.invalidateTenantCache(targetTenantId);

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
  @RequirePermissions('platform:manage')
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
      featureMatrix?: Record<string, boolean>;
      applyPlanFeatureMatrix?: boolean;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid subscription id');
    const existing = await this.subModel.findById(id).lean().exec();
    if (!existing) throw new NotFoundException('Subscription record not found.');

    const dbPlans = await this.getDbPlans(true);
    const allowedStatuses = ['Active', 'Trial', 'Past Due', 'Cancelled'];
    const setFields: Record<string, unknown> = {};
    let matchedPlanFeatures: Record<string, boolean> | undefined;

    if (body.planName) {
      setFields.planName = asCleanString(body.planName, 60);
      const matchedPreset = dbPlans.find(p => String(p.name) === setFields.planName) as
        { features?: string[]; featureMatrix?: Record<string, boolean> } | undefined;
      if (matchedPreset) {
        if (!Array.isArray(body.features) && Array.isArray(matchedPreset.features)) {
          setFields.features = matchedPreset.features;
        }
        matchedPlanFeatures = matchedPreset.featureMatrix;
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

    const tenantUpdate: Record<string, unknown> = {};
    if (sub && body.planName) {
      tenantUpdate.subscriptionPlan = sub.planName;
    }
    if (body.featureMatrix && typeof body.featureMatrix === 'object') {
      const currentTenant = await this.tenantModel.findById(existing.tenantId).lean().exec();
      tenantUpdate.featureMatrix = this.sanitizeFeatureMatrix(
        body.featureMatrix,
        currentTenant?.featureMatrix ?? DEFAULT_TENANT_FEATURES
      );
    } else if (body.applyPlanFeatureMatrix && matchedPlanFeatures) {
      tenantUpdate.featureMatrix = this.sanitizeFeatureMatrix(matchedPlanFeatures);
    }

    if (Object.keys(tenantUpdate).length > 0) {
      await this.tenantModel.findByIdAndUpdate(existing.tenantId, { $set: tenantUpdate }).exec();
      await this.invalidateTenantCache(String(existing.tenantId));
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
  @RequirePermissions('platform:manage')
  async renewSubscription(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid subscription id');
    const sub = await this.subModel.findById(id).exec();
    if (!sub) throw new NotFoundException('Subscription not found.');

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
    await this.invalidateTenantCache(String(sub.tenantId));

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

  @Delete('subscriptions/:id')
  @RequirePermissions('platform:manage')
  async deleteSubscription(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid subscription id');
    const existing = await this.subModel.findById(id).lean().exec();
    if (!existing) throw new NotFoundException('Subscription record not found.');

    await this.subModel.deleteOne({ _id: new Types.ObjectId(id) }).exec();
    await this.governanceService.recordAudit({
      tenantId: String(existing.tenantId),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'Subscription',
      resourceId: id,
      summary: `Removed ${existing.planName} subscription record`,
    });
    return { ok: true };
  }

  // =========================================================================
  // TENANT SUPPORT HELP DESK (TENANT & BRANCH SCOPED)
  // =========================================================================

  @Get('support-tickets')
  @RequireAnyPermissions('support:read', 'platform:manage')
  async listSupportTickets(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'ticketNumber',
        'subject',
        'category',
        'priority',
        'status',
        'tenantName',
        'branchName',
        'createdAt',
      ],
      'createdAt',
      'desc'
    );
    const isPlatformAdmin = auth.isSuperAdmin || auth.permissions.includes('platform:manage');
    const summaryBaseFilter: Record<string, unknown> = isPlatformAdmin
      ? {}
      : { tenantId: new Types.ObjectId(auth.activeTenantId) };

    const reqTenantId = asCleanString(query.tenantId, 64);
    if (
      isPlatformAdmin &&
      reqTenantId &&
      reqTenantId !== 'ALL' &&
      Types.ObjectId.isValid(reqTenantId)
    ) {
      summaryBaseFilter.tenantId = new Types.ObjectId(reqTenantId);
    }

    if (!isPlatformAdmin && !auth.hasAllBranchAccess && auth.enforcedBranchId) {
      summaryBaseFilter.branchId = new Types.ObjectId(auth.enforcedBranchId);
    } else {
      const reqBranchId = asCleanString(query.branchId, 64);
      if (reqBranchId && reqBranchId !== 'ALL' && Types.ObjectId.isValid(reqBranchId)) {
        summaryBaseFilter.branchId = new Types.ObjectId(reqBranchId);
      }
    }

    const filter: Record<string, unknown> = { ...summaryBaseFilter };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const priority = asCleanString(query.priority, 20);
    if (priority && priority !== 'All') filter.priority = priority;
    const category = asCleanString(query.category, 40);
    if (category && category !== 'All') filter.category = category;

    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { ticketNumber: rx },
        { subject: rx },
        { description: rx },
        { tenantName: rx },
        { branchName: rx },
        { branchCode: rx },
        { createdByName: rx },
      ];
    }

    const [items, total, allScoped] = await Promise.all([
      this.supportTicketModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.supportTicketModel.countDocuments(filter).exec(),
      this.supportTicketModel.find(summaryBaseFilter).select('status priority').lean().exec(),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      summary: {
        total: allScoped.length,
        open: allScoped.filter(t => t.status === 'Open').length,
        inProgress: allScoped.filter(t => t.status === 'In Progress').length,
        resolved: allScoped.filter(t => t.status === 'Resolved' || t.status === 'Closed').length,
        urgent: allScoped.filter(
          t => t.priority === 'Urgent' && t.status !== 'Resolved' && t.status !== 'Closed'
        ).length,
      },
    };
  }

  @Post('support-tickets')
  @RequireAnyPermissions('support:write', 'platform:manage')
  async createSupportTicket(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      tenantId?: string;
      branchId?: string;
      subject?: string;
      description?: string;
      category?: string;
      priority?: string;
    }
  ) {
    const subject = asCleanString(body?.subject, 160);
    const description = asCleanString(body?.description, 2000);
    if (!subject || !description) {
      throw new BadRequestException('Support ticket subject and description are required.');
    }

    const targetTenantId =
      auth.isSuperAdmin && body?.tenantId && Types.ObjectId.isValid(body.tenantId)
        ? body.tenantId
        : auth.activeTenantId;
    if (!targetTenantId || !Types.ObjectId.isValid(targetTenantId)) {
      throw new BadRequestException('Select a target tenant workspace for this support ticket.');
    }
    const tenant = await this.tenantModel.findById(targetTenantId).lean().exec();
    if (!tenant) throw new NotFoundException('Target tenant not found.');

    const requestedBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64) || auth.branchId || '';

    let branch =
      requestedBranchId && requestedBranchId !== 'ALL' && Types.ObjectId.isValid(requestedBranchId)
        ? await this.branchModel
            .findOne({ _id: new Types.ObjectId(requestedBranchId), tenantId: tenant._id })
            .lean()
            .exec()
        : null;

    if (!branch) {
      branch = await this.branchModel
        .findOne({ tenantId: tenant._id })
        .sort({ isFlagship: -1, createdAt: 1 })
        .lean()
        .exec();
    }

    const allowedCategories = [
      'Billing',
      'Technical',
      'Access & Roles',
      'Integrations',
      'Security',
      'Feature Request',
      'Account',
      'Operations',
      'Other',
    ] as const;
    const allowedPriorities = ['Low', 'Medium', 'High', 'Urgent'] as const;

    const category = (allowedCategories as readonly string[]).includes(String(body?.category))
      ? (String(body.category) as (typeof allowedCategories)[number])
      : 'Technical';
    const priority = (allowedPriorities as readonly string[]).includes(String(body?.priority))
      ? (String(body.priority) as (typeof allowedPriorities)[number])
      : 'Medium';

    const ticketCount = await this.supportTicketModel.countDocuments().exec();
    const ticket = await this.supportTicketModel.create({
      tenantId: tenant._id,
      tenantName: tenant.name,
      branchId: branch?._id,
      branchName: branch?.name ?? '',
      branchCode: branch?.code ?? '',
      ticketNumber: `SUP-${new Date().getFullYear()}-${101 + ticketCount}`,
      subject,
      description,
      category,
      priority,
      status: 'Open',
      createdByUserId: auth.userId,
      createdByName: auth.name,
      createdByEmail: auth.email,
      assignedToName: 'Platform Support',
    });

    await this.governanceService.recordAudit({
      tenantId: String(tenant._id),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'TenantSupportTicket',
      resourceId: String(ticket._id),
      summary: `Opened support ticket ${ticket.ticketNumber}${branch ? ` (${branch.name})` : ''}: ${ticket.subject}`,
    });

    return ticket;
  }

  @Patch('support-tickets/:id')
  @RequireAnyPermissions('support:write', 'platform:manage')
  async updateSupportTicket(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      status?: string;
      priority?: string;
      assignedToName?: string;
      resolutionSummary?: string;
      comment?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid ticket id');
    const isPlatformAdmin = auth.isSuperAdmin || auth.permissions.includes('platform:manage');
    const ticket = await this.supportTicketModel.findById(id).exec();
    if (!ticket) throw new NotFoundException('Support ticket not found.');
    if (!isPlatformAdmin && String(ticket.tenantId) !== auth.activeTenantId) {
      throw new ForbiddenException('You can only access support tickets for your workspace.');
    }
    if (
      !isPlatformAdmin &&
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      ticket.branchId &&
      String(ticket.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('You can only access support tickets for your assigned branch.');
    }

    if (body.comment !== undefined) {
      const msg = asCleanString(body.comment, 1000);
      if (msg) {
        ticket.comments.push({
          authorName: auth.name,
          authorRole: auth.roleName,
          isPlatformStaff: isPlatformAdmin,
          message: msg,
          createdAt: new Date(),
        });
      }
    }

    if (body.status !== undefined) {
      const allowedStatuses = ['Open', 'In Progress', 'Waiting on Tenant', 'Resolved', 'Closed'];
      if (allowedStatuses.includes(body.status)) {
        if (!isPlatformAdmin && !['Closed', 'Open'].includes(body.status)) {
          throw new ForbiddenException(
            'Only Platform Super Admin can change ticket triage status.'
          );
        }
        ticket.status = body.status as typeof ticket.status;
      }
    }

    if (body.priority !== undefined && isPlatformAdmin) {
      const allowedPriorities = ['Low', 'Medium', 'High', 'Urgent'];
      if (allowedPriorities.includes(body.priority)) {
        ticket.priority = body.priority as typeof ticket.priority;
      }
    }
    if (body.assignedToName !== undefined && isPlatformAdmin) {
      ticket.assignedToName = asCleanString(body.assignedToName, 80);
    }
    if (body.resolutionSummary !== undefined && isPlatformAdmin) {
      ticket.resolutionSummary = asCleanString(body.resolutionSummary, 1000);
    }

    await ticket.save();

    await this.governanceService.recordAudit({
      tenantId: String(ticket.tenantId),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'TenantSupportTicket',
      resourceId: id,
      summary: `Updated ticket ${ticket.ticketNumber} (status: ${ticket.status})`,
    });

    return ticket.toObject();
  }

  @Delete('support-tickets/:id')
  @RequirePermissions('platform:manage')
  async deleteSupportTicket(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid ticket id');
    const ticket = await this.supportTicketModel.findById(id).lean().exec();
    if (!ticket) throw new NotFoundException('Support ticket not found.');
    await this.supportTicketModel.deleteOne({ _id: new Types.ObjectId(id) }).exec();
    await this.governanceService.recordAudit({
      tenantId: String(ticket.tenantId),
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'TenantSupportTicket',
      resourceId: id,
      summary: `Deleted support ticket ${ticket.ticketNumber}`,
    });
    return { ok: true };
  }

  // =========================================================================
  // PLATFORM BROADCASTS
  // =========================================================================

  @Get('broadcasts')
  async listBroadcasts(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const isPlatformAdmin = auth.isSuperAdmin || auth.permissions.includes('platform:manage');
    const manageMode = isPlatformAdmin && query.scope !== 'active';

    if (!manageMode) {
      const now = new Date();
      const andClauses: Array<Record<string, unknown>> = [
        {
          $or: [
            { expiresAt: null },
            { expiresAt: { $exists: false } },
            { expiresAt: { $gt: now } },
          ],
        },
      ];
      if (auth.activeTenantId) {
        andClauses.push({
          $or: [{ targetScope: 'ALL_TENANTS' }, { targetTenantIds: auth.activeTenantId }],
        });
      }
      const activeFilter: Record<string, unknown> = {
        isActive: true,
        $and: andClauses,
      };
      const active = await this.broadcastModel
        .find(activeFilter)
        .sort({ createdAt: -1 })
        .limit(10)
        .lean()
        .exec();
      return { items: active, meta: buildPaginationMeta(1, 10, active.length) };
    }

    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['title', 'severity', 'targetScope', 'isActive', 'createdAt'],
      'createdAt',
      'desc'
    );
    const filter: Record<string, unknown> = {};
    const status = asCleanString(query.status, 20);
    if (status === 'Active') filter.isActive = true;
    if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ title: rx }, { message: rx }];
    }
    const [items, total] = await Promise.all([
      this.broadcastModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.broadcastModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('broadcasts')
  @RequirePermissions('platform:manage')
  async createBroadcast(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      title?: string;
      message?: string;
      severity?: string;
      targetScope?: string;
      targetTenantIds?: string[];
      expiresAt?: string;
    }
  ) {
    const title = asCleanString(body?.title, 120);
    const message = asCleanString(body?.message, 1000);
    if (!title || !message) {
      throw new BadRequestException('Broadcast title and message are required.');
    }
    const severity = ['info', 'warning', 'critical', 'success'].includes(String(body?.severity))
      ? (String(body.severity) as 'info' | 'warning' | 'critical' | 'success')
      : 'info';
    const targetScope =
      body?.targetScope === 'SPECIFIC_TENANTS' ? 'SPECIFIC_TENANTS' : 'ALL_TENANTS';
    const targetTenantIds = Array.isArray(body?.targetTenantIds)
      ? body.targetTenantIds.filter(id => Types.ObjectId.isValid(id))
      : [];

    const created = await this.broadcastModel.create({
      title,
      message,
      severity,
      targetScope,
      targetTenantIds,
      isActive: true,
      expiresAt: body?.expiresAt ? new Date(body.expiresAt) : undefined,
      createdByName: auth.name,
    });

    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'CREATE',
        resource: 'PlatformBroadcast',
        resourceId: String(created._id),
        summary: `Published platform broadcast "${created.title}" (${created.targetScope})`,
      });
    }
    return created;
  }

  @Patch('broadcasts/:id')
  @RequirePermissions('platform:manage')
  async updateBroadcast(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { isActive?: boolean; title?: string; message?: string; severity?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid broadcast id');
    const update: Record<string, unknown> = {};
    if (body.isActive !== undefined) update.isActive = Boolean(body.isActive);
    if (body.title) update.title = asCleanString(body.title, 120);
    if (body.message) update.message = asCleanString(body.message, 1000);
    if (body.severity && ['info', 'warning', 'critical', 'success'].includes(body.severity)) {
      update.severity = body.severity;
    }
    const updated = await this.broadcastModel
      .findByIdAndUpdate(id, { $set: update }, { returnDocument: 'after' })
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Broadcast not found.');
    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'UPDATE',
        resource: 'PlatformBroadcast',
        resourceId: id,
        summary: `Updated platform broadcast "${updated.title}"`,
      });
    }
    return updated;
  }

  @Delete('broadcasts/:id')
  @RequirePermissions('platform:manage')
  async deleteBroadcast(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid broadcast id');
    await this.broadcastModel.deleteOne({ _id: new Types.ObjectId(id) }).exec();
    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'DELETE',
        resource: 'PlatformBroadcast',
        resourceId: id,
        summary: `Deleted platform broadcast ${id}`,
      });
    }
    return { ok: true };
  }

  // =========================================================================
  // GLOBAL PLATFORM SETTINGS & PLATFORM SECURITY POLICY
  // =========================================================================

  @Get('settings')
  @RequirePermissions('platform:manage')
  async getGlobalSettings() {
    let settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    if (!settings) {
      settings = (
        await this.globalSettingsModel.create({
          key: 'GLOBAL',
          defaultFeatureMatrix: { ...DEFAULT_TENANT_FEATURES },
        })
      ).toObject();
    }
    return settings;
  }

  @Patch('settings')
  @RequirePermissions('platform:manage')
  async updateGlobalSettings(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      appName?: string;
      supportEmail?: string;
      maintenanceMode?: boolean;
      maintenanceMessage?: string;
      defaultCurrency?: string;
      defaultTimezone?: string;
      defaultTaxRate?: number;
      securityPolicy?: {
        minPasswordLength?: number;
        requireUppercaseAndNumber?: boolean;
        enforceTwoFactorForAdmins?: boolean;
        sessionTimeoutMinutes?: number;
        maxFailedLogins?: number;
        allowCustomRoles?: boolean;
      };
      defaultFeatureMatrix?: Record<string, boolean>;
    }
  ) {
    let settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).exec();
    if (!settings) {
      settings = await this.globalSettingsModel.create({ key: 'GLOBAL' });
    }

    if (body.appName !== undefined)
      settings.appName = asCleanString(body.appName, 80) || 'RestroOS';
    if (body.supportEmail !== undefined)
      settings.supportEmail = asCleanString(body.supportEmail, 120) || 'support@restroos.com';
    if (body.maintenanceMode !== undefined)
      settings.maintenanceMode = Boolean(body.maintenanceMode);
    if (body.maintenanceMessage !== undefined)
      settings.maintenanceMessage = asCleanString(body.maintenanceMessage, 300);
    if (body.defaultCurrency !== undefined)
      settings.defaultCurrency = (asCleanString(body.defaultCurrency, 10) || 'NPR').toUpperCase();
    if (body.defaultTimezone !== undefined)
      settings.defaultTimezone = asCleanString(body.defaultTimezone, 60) || 'Asia/Kathmandu';
    if (body.defaultTaxRate !== undefined)
      settings.defaultTaxRate = asPositiveNumber(body.defaultTaxRate, 13);

    if (body.securityPolicy && typeof body.securityPolicy === 'object') {
      settings.securityPolicy = {
        minPasswordLength: Math.min(
          32,
          Math.max(
            6,
            Number(body.securityPolicy.minPasswordLength) ||
              settings.securityPolicy?.minPasswordLength ||
              8
          )
        ),
        requireUppercaseAndNumber:
          body.securityPolicy.requireUppercaseAndNumber ??
          Boolean(settings.securityPolicy?.requireUppercaseAndNumber),
        enforceTwoFactorForAdmins:
          body.securityPolicy.enforceTwoFactorForAdmins ??
          Boolean(settings.securityPolicy?.enforceTwoFactorForAdmins),
        sessionTimeoutMinutes: Math.max(
          15,
          Number(body.securityPolicy.sessionTimeoutMinutes) ||
            settings.securityPolicy?.sessionTimeoutMinutes ||
            480
        ),
        maxFailedLogins: Math.max(
          3,
          Number(body.securityPolicy.maxFailedLogins) ||
            settings.securityPolicy?.maxFailedLogins ||
            5
        ),
        allowCustomRoles:
          body.securityPolicy.allowCustomRoles ??
          settings.securityPolicy?.allowCustomRoles !== false,
      };
      settings.markModified('securityPolicy');
    }

    if (body.defaultFeatureMatrix && typeof body.defaultFeatureMatrix === 'object') {
      const next = { ...DEFAULT_TENANT_FEATURES, ...(settings.defaultFeatureMatrix ?? {}) };
      for (const def of TENANT_FEATURE_DEFINITIONS) {
        if (def.key in body.defaultFeatureMatrix) {
          next[def.key] = Boolean(body.defaultFeatureMatrix[def.key]);
        }
      }
      settings.defaultFeatureMatrix = next;
      settings.markModified('defaultFeatureMatrix');
    }

    await settings.save();
    await this.redisService?.del('cache:global_settings');

    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'UPDATE',
        resource: 'PlatformGlobalSettings',
        summary: `Updated global platform & security settings (maintenanceMode: ${settings.maintenanceMode})`,
      });
    }
    return settings.toObject();
  }

  // =========================================================================
  // PLATFORM-WIDE ROLES & ACCESS GOVERNANCE (SUPER_ADMIN)
  // =========================================================================

  @Get('roles')
  @RequirePermissions('platform:manage')
  async listPlatformRoles(@Query() query: Record<string, unknown>) {
    const filter: Record<string, unknown> = {};
    const tenantId = asCleanString(query.tenantId, 64);
    if (tenantId === 'GLOBAL') {
      filter.$or = [{ tenantId: null }, { tenantId: { $exists: false } }];
    } else if (tenantId && Types.ObjectId.isValid(tenantId)) {
      filter.tenantId = new Types.ObjectId(tenantId);
    }

    const [roles, tenants, users] = await Promise.all([
      this.roleModel.find(filter).sort({ isSystem: -1, key: 1 }).lean().exec(),
      this.tenantModel.find().select('name status').lean().exec(),
      this.userModel.find().select('tenantId roleKey').lean().exec(),
    ]);
    const tenantMap = new Map(tenants.map(t => [String(t._id), t]));
    const countMap = new Map<string, number>();
    for (const u of users) {
      const k = `${u.tenantId ? String(u.tenantId) : 'GLOBAL'}::${u.roleKey}`;
      countMap.set(k, (countMap.get(k) ?? 0) + 1);
    }

    const search = asCleanString(query.search, 100).toLowerCase();
    let items = roles.map(r => {
      const tid = r.tenantId ? String(r.tenantId) : 'GLOBAL';
      const tenant = r.tenantId ? tenantMap.get(tid) : null;
      return {
        ...r,
        tenantName: tenant ? tenant.name : 'Global Platform',
        tenantStatus: tenant ? tenant.status : 'Active',
        userCount: countMap.get(`${tid}::${r.key}`) ?? 0,
        permissionsCount: (r.permissions || []).length,
      };
    });

    if (search) {
      items = items.filter(
        r =>
          r.name.toLowerCase().includes(search) ||
          r.key.toLowerCase().includes(search) ||
          r.tenantName.toLowerCase().includes(search)
      );
    }

    return { items, total: items.length };
  }

  @Patch('roles/:id')
  @RequirePermissions('platform:manage')
  async updatePlatformRole(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { permissions?: string[]; description?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid role id');
    const role = await this.roleModel.findById(id).exec();
    if (!role) throw new NotFoundException('Role not found.');

    if (role.key === RoleKey.SUPER_ADMIN) {
      role.permissions = [...ALL_PERMISSIONS];
    } else if (Array.isArray(body?.permissions)) {
      const validSet = new Set<string>(ALL_PERMISSIONS);
      let nextPerms = Array.from(new Set(body.permissions)).filter(
        p => validSet.has(p) && p !== 'platform:manage'
      );
      if (!role.isSystem) {
        const blocked = new Set<string>(PRIVILEGED_ADMIN_PERMISSIONS);
        nextPerms = nextPerms.filter(p => !blocked.has(p));
      }
      role.permissions = nextPerms;
    }

    if (body?.description !== undefined) {
      role.description = asCleanString(body.description, 200);
    }
    await role.save();

    if (this.redisService) {
      const affectedUsers = await this.userModel
        .find({
          roleKey: role.key,
          ...(role.tenantId ? { tenantId: role.tenantId } : {}),
        })
        .select('_id')
        .lean()
        .exec();
      const cutoff = String(Math.floor(Date.now() / 1000));
      await Promise.all(
        affectedUsers.map(u =>
          this.redisService!.set(`revoked:user_before:${String(u._id)}`, cutoff, 7 * 86400)
        )
      );
    }

    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: role.tenantId ? String(role.tenantId) : auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'UPDATE',
        resource: 'PlatformRole',
        resourceId: id,
        summary: `Platform governance updated permissions for ${role.name} (${role.key})`,
      });
    }
    return role.toObject();
  }

  // =========================================================================
  // EXTERNAL 3RD-PARTY INTEGRATIONS (PLATFORM & TENANT SCOPED)
  // =========================================================================

  @Get('integrations')
  @RequireAnyPermissions('integrations:manage', 'platform:manage')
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
    const isPlatformAdmin = auth.isSuperAdmin || auth.permissions.includes('platform:manage');
    const requestedScope = asCleanString(query.scope, 20);
    const hasActiveTenant = Boolean(
      auth.activeTenantId && Types.ObjectId.isValid(auth.activeTenantId)
    );
    const filter: Record<string, unknown> =
      isPlatformAdmin && (requestedScope === 'platform' || !hasActiveTenant)
        ? { scope: 'platform' }
        : isPlatformAdmin && requestedScope === 'all'
          ? {
              $or: [{ scope: 'platform' }, { tenantId: new Types.ObjectId(auth.activeTenantId) }],
            }
          : { tenantId: new Types.ObjectId(auth.activeTenantId), scope: { $ne: 'platform' } };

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
      scope?: 'platform' | 'tenant';
    }
  ) {
    const displayName = asCleanString(body?.displayName, 80);
    if (!displayName) throw new BadRequestException('Integration display name required.');
    const webhookUrl = asCleanString(body?.webhookUrl, 300);
    if (webhookUrl && !isSafePublicWebhookUrl(webhookUrl)) {
      throw new BadRequestException('Webhook URL must be a valid public http(s) endpoint.');
    }

    const isPlatformScope = body?.scope === 'platform';
    if (isPlatformScope && !auth.permissions.includes('platform:manage')) {
      throw new ForbiddenException(
        'Only Platform Super Admin can configure platform-wide 3rd party integrations.'
      );
    }
    if (
      !isPlatformScope &&
      (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId))
    ) {
      throw new BadRequestException(
        'Select a tenant workspace first or choose Global Platform scope.'
      );
    }

    return this.intModel.create({
      tenantId: isPlatformScope ? undefined : new Types.ObjectId(auth.activeTenantId),
      scope: isPlatformScope ? 'platform' : 'tenant',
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
    const existing = await this.intModel.findById(id).lean().exec();
    if (!existing) throw new NotFoundException('Integration not found.');
    if (existing.scope === 'platform' && !auth.permissions.includes('platform:manage')) {
      throw new ForbiddenException('Only Platform Super Admin can update platform integrations.');
    }
    if (
      existing.scope !== 'platform' &&
      !auth.permissions.includes('platform:manage') &&
      String(existing.tenantId) !== auth.activeTenantId
    ) {
      throw new ForbiddenException('Cannot modify another tenant integration.');
    }

    const webhookUrl =
      body.webhookUrl !== undefined ? asCleanString(body.webhookUrl, 300) : undefined;
    if (webhookUrl && !isSafePublicWebhookUrl(webhookUrl)) {
      throw new BadRequestException('Webhook URL must be a valid public http(s) endpoint.');
    }

    const updated = await this.intModel
      .findByIdAndUpdate(
        id,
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

    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: existing.tenantId ? String(existing.tenantId) : auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'UPDATE',
        resource: 'Integration',
        resourceId: id,
        summary: `Updated integration ${updated?.displayName ?? id}`,
      });
    }
    return updated;
  }

  @Delete('integrations/:id')
  @RequirePermissions('integrations:manage')
  async deleteIntegration(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid integration id');
    const existing = await this.intModel.findById(id).lean().exec();
    if (!existing) throw new NotFoundException('Integration not found.');
    if (existing.scope === 'platform' && !auth.permissions.includes('platform:manage')) {
      throw new ForbiddenException('Only Platform Super Admin can remove platform integrations.');
    }
    if (
      existing.scope !== 'platform' &&
      !auth.permissions.includes('platform:manage') &&
      String(existing.tenantId) !== auth.activeTenantId
    ) {
      throw new ForbiddenException('Cannot remove another tenant integration.');
    }

    await this.intModel.deleteOne({ _id: new Types.ObjectId(id) }).exec();
    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: existing.tenantId ? String(existing.tenantId) : auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'DELETE',
        resource: 'Integration',
        resourceId: id,
        summary: `Removed integration ${existing.displayName}`,
      });
    }
    return { ok: true };
  }

  @Get('health')
  @RequireAnyPermissions(
    'platform:manage',
    'tenant:manage',
    'branch:manage',
    'subscriptions:manage',
    'theme:manage'
  )
  async getApplicationHealth(@CurrentUser() auth: AuthenticatedContext) {
    const mem = process.memoryUsage();
    const tenantFilter = auth.activeTenantId
      ? { tenantId: new Types.ObjectId(auth.activeTenantId) }
      : {};
    const [tenantCount, branchCount, userCount, orderCount, openTickets, redisHealth] =
      await Promise.all([
        this.tenantModel.countDocuments().exec(),
        this.branchModel.countDocuments(tenantFilter).exec(),
        this.userModel.countDocuments(tenantFilter).exec(),
        this.orderModel.countDocuments(tenantFilter).exec(),
        this.supportTicketModel.countDocuments({ status: { $nin: ['Resolved', 'Closed'] } }).exec(),
        this.redisService ? this.redisService.getHealthInfo() : Promise.resolve(null),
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
      redis: redisHealth ?? { mode: 'memory-fallback', connected: true },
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
        openTickets,
      },
      checkedAt: new Date().toISOString(),
    };
  }
}

@Module({
  controllers: [PlatformController],
})
export class PlatformModule {}
