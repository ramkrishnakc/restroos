import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import {
  KPI_CATALOG,
  RESERVED_ROLE_KEYS,
  RoleKey,
  type CustomTargetKpi,
  type DashboardPreference,
} from '@restro/shared';
import { Connection, Model, Types } from 'mongoose';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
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
  Branch,
  CateringEvent,
  Customer,
  DeliveryJob,
  DiningTable,
  Employee,
  FinancialAccount,
  IntegrationConfig,
  InventoryItem,
  KitchenTicket,
  LeaveRequest,
  MarketingCampaign,
  MenuItem,
  PaymentRecord,
  PayrollRun,
  PlatformBroadcast,
  PlatformGlobalSettings,
  PosOrder,
  ProductionBatch,
  PurchaseOrder,
  ReconciliationRecord,
  Reservation,
  Role,
  SubscriptionRecord,
  Tenant,
  TenantSupportTicket,
  User,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import { AccountingController } from './accounting.controller.ts';

@Controller('api/finance')
@UseGuards(AuthGuard)
export class FinanceController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(ReconciliationRecord.name))
    private readonly reconModel: Model<ReconciliationRecord>,
    @Inject(getModelToken(Customer.name)) private readonly customerModel: Model<Customer>,
    @Inject(getModelToken(MarketingCampaign.name))
    private readonly campaignModel: Model<MarketingCampaign>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(DiningTable.name)) private readonly tableModel: Model<DiningTable>,
    @Inject(getModelToken(KitchenTicket.name)) private readonly ticketModel: Model<KitchenTicket>,
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(PurchaseOrder.name)) private readonly poModel: Model<PurchaseOrder>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(LeaveRequest.name)) private readonly leaveModel: Model<LeaveRequest>,
    @Inject(getModelToken(PayrollRun.name)) private readonly payrollModel: Model<PayrollRun>,
    @Inject(getModelToken(DeliveryJob.name)) private readonly deliveryModel: Model<DeliveryJob>,
    @Inject(getModelToken(ProductionBatch.name))
    private readonly batchModel: Model<ProductionBatch>,
    @Inject(getModelToken(Reservation.name)) private readonly resModel: Model<Reservation>,
    @Inject(getModelToken(CateringEvent.name))
    private readonly cateringModel: Model<CateringEvent>,
    @Inject(getModelToken(MenuItem.name)) private readonly menuModel: Model<MenuItem>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(IntegrationConfig.name))
    private readonly intModel: Model<IntegrationConfig>,
    @Inject(getModelToken(SubscriptionRecord.name))
    private readonly subModel: Model<SubscriptionRecord>,
    @Inject(getModelToken(TenantSupportTicket.name))
    private readonly supportTicketModel: Model<TenantSupportTicket>,
    @Inject(getModelToken(PlatformBroadcast.name))
    private readonly broadcastModel: Model<PlatformBroadcast>,
    @Inject(getModelToken(PlatformGlobalSettings.name))
    private readonly globalSettingsModel: Model<PlatformGlobalSettings>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private requireTenantId(auth: AuthenticatedContext): Types.ObjectId {
    if (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId)) {
      throw new BadRequestException(
        'Select a tenant workspace before accessing tenant financial records.'
      );
    }
    return new Types.ObjectId(auth.activeTenantId);
  }

  private branchScope(auth: AuthenticatedContext, requestedBranchId?: unknown): string | undefined {
    const clean = asCleanString(requestedBranchId, 64);
    if (!auth.hasAllBranchAccess && auth.enforcedBranchId) {
      if (clean && Types.ObjectId.isValid(clean) && clean !== auth.enforcedBranchId) {
        throw new ForbiddenException('Access is restricted to your assigned branch.');
      }
      return auth.enforcedBranchId;
    }
    return clean && Types.ObjectId.isValid(clean) ? clean : undefined;
  }

  private resolveDashboardPerspective(auth: AuthenticatedContext, requested?: unknown): string {
    const clean = asCleanString(requested, 40);
    const ownPerspective = RESERVED_ROLE_KEYS.includes(auth.roleKey) ? auth.roleKey : 'CUSTOM';

    if (!auth.hasAllBranchAccess) {
      if (clean && clean !== ownPerspective && clean !== auth.roleKey) {
        throw new ForbiddenException(
          'Your role cannot switch to another role dashboard perspective.'
        );
      }
      return ownPerspective;
    }

    if (!clean) return ownPerspective;
    if (clean === RoleKey.SUPER_ADMIN && !auth.isSuperAdmin) {
      throw new ForbiddenException('Only Platform Super Admin can access the Super Admin dashboard.');
    }
    if (RESERVED_ROLE_KEYS.includes(clean) || clean === 'CUSTOM') {
      return clean;
    }
    return ownPerspective;
  }

  private getAvailableKpisForPerspective(auth: AuthenticatedContext, perspective: string) {
    if (perspective === RoleKey.SUPER_ADMIN) {
      return KPI_CATALOG.filter((k) => k.roles.includes(RoleKey.SUPER_ADMIN));
    }
    if (RESERVED_ROLE_KEYS.includes(perspective)) {
      return KPI_CATALOG.filter((k) => {
        if (!k.roles.includes(perspective)) return false;
        if (!auth.hasAllBranchAccess && k.requiredPermission) {
          return auth.permissions.includes(k.requiredPermission);
        }
        return true;
      });
    }
    return KPI_CATALOG.filter((k) => {
      if (k.metricKey.startsWith('platform.')) return false;
      if (
        ['branch_count', 'tenant_users', 'tenant_roles', 'enabled_integrations'].includes(k.id)
      ) {
        return false;
      }
      return !k.requiredPermission || auth.permissions.includes(k.requiredPermission);
    });
  }

  private normalizePreference(
    raw: Partial<DashboardPreference> | undefined,
    availableIds: string[]
  ): DashboardPreference {
    const validSet = new Set(availableIds);
    const hiddenKpis = Array.isArray(raw?.hiddenKpis)
      ? Array.from(new Set(raw.hiddenKpis.filter((id) => validSet.has(id))))
      : [];
    const savedOrder = Array.isArray(raw?.kpiOrder)
      ? raw.kpiOrder.filter((id) => validSet.has(id))
      : [];
    const kpiOrder = Array.from(new Set([...savedOrder, ...availableIds]));
    const hiddenWidgets = Array.isArray(raw?.hiddenWidgets)
      ? raw.hiddenWidgets.map((w) => asCleanString(w, 60)).filter(Boolean)
      : [];
    const customKpis = Array.isArray(raw?.customKpis) ? raw.customKpis : [];
    return { hiddenKpis, kpiOrder, hiddenWidgets, customKpis };
  }

  @Get('dashboard')
  async getRoleDashboard(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') branchId?: string,
    @Query('perspective') perspective?: string
  ) {
    const isPlatformMode = auth.isSuperAdmin && !auth.activeTenantId;
    const effectivePerspective = isPlatformMode
      ? RoleKey.SUPER_ADMIN
      : this.resolveDashboardPerspective(auth, perspective);

    if (isPlatformMode) {
      const [
        userDoc,
        allTenants,
        allSubs,
        allTickets,
        activeBroadcasts,
        platformUsersCount,
        globalSettings,
        allBranches,
        allUsers,
        allOrdersCount,
      ] = await Promise.all([
        this.userModel.findById(auth.userId).select('dashboardConfigs').lean().exec(),
        this.tenantModel.find().sort({ createdAt: -1 }).lean().exec(),
        this.subModel.find().lean().exec(),
        this.supportTicketModel.find().sort({ createdAt: -1 }).lean().exec(),
        this.broadcastModel.find({ isActive: true }).sort({ createdAt: -1 }).lean().exec(),
        this.userModel.countDocuments().exec(),
        this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec(),
        this.branchModel.find().select('tenantId').lean().exec(),
        this.userModel.find().select('tenantId').lean().exec(),
        this.orderModel.countDocuments().exec(),
      ]);

      const subByTenant = new Map(allSubs.map((s) => [String(s.tenantId), s]));
      const branchCountMap = new Map<string, number>();
      for (const b of allBranches) {
        const k = String(b.tenantId);
        branchCountMap.set(k, (branchCountMap.get(k) ?? 0) + 1);
      }
      const userCountMap = new Map<string, number>();
      for (const u of allUsers) {
        if (!u.tenantId) continue;
        const k = String(u.tenantId);
        userCountMap.set(k, (userCountMap.get(k) ?? 0) + 1);
      }
      const mrr = Number(
        allSubs
          .filter((s) => s.status === 'Active' || s.status === 'Trial')
          .reduce((sum, s) => sum + (s.monthlyPrice || 0), 0)
          .toFixed(2)
      );
      const openTickets = allTickets.filter(
        (t) => t.status !== 'Resolved' && t.status !== 'Closed'
      );

      const availableKpis = this.getAvailableKpisForPerspective(auth, RoleKey.SUPER_ADMIN);
      const savedConfig = userDoc?.dashboardConfigs?.[RoleKey.SUPER_ADMIN];
      const preferences = this.normalizePreference(
        savedConfig,
        availableKpis.map((k) => k.id)
      );

      return {
        platformMode: true,
        perspective: RoleKey.SUPER_ADMIN,
        branchScoped: false,
        scopedBranchId: null,
        availableKpis,
        preferences,
        platform: {
          totalTenants: allTenants.length,
          activeTenants: allTenants.filter((t) => t.status === 'Active').length,
          suspendedTenants: allTenants.filter((t) => t.status === 'Suspended').length,
          trialTenants: allTenants.filter((t) => t.status === 'Trial').length,
          mrr,
          openTickets: openTickets.length,
          urgentTickets: openTickets.filter((t) => t.priority === 'Urgent').length,
          activeBroadcasts: activeBroadcasts.length,
          totalUsers: platformUsersCount,
          totalBranches: allBranches.length,
          totalOrders: allOrdersCount,
          systemHealth: this.mongoConnection.readyState === 1 ? 'Healthy' : 'Degraded',
          maintenanceMode: Boolean(globalSettings?.maintenanceMode),
          recentTickets: allTickets.slice(0, 6),
          activeBroadcastList: activeBroadcasts.slice(0, 5),
          tenantHealthList: allTenants.slice(0, 12).map((t) => {
            const tid = String(t._id);
            const sub = subByTenant.get(tid);
            return {
              _id: tid,
              name: t.name,
              slug: t.slug,
              venueType: t.venueType,
              currency: t.currency,
              status: t.status,
              subscriptionPlan: t.subscriptionPlan,
              monthlyPrice: sub?.monthlyPrice ?? 0,
              branchCount: branchCountMap.get(tid) ?? 0,
              userCount: userCountMap.get(tid) ?? 0,
            };
          }),
        },
        summary: {
          totalRevenue: mrr,
          orderCount: allOrdersCount,
          avgTicket: 0,
          branchCount: allBranches.length,
          userCount: platformUsersCount,
          roleCount: 0,
          enabledIntegrations: 0,
          occupiedTables: 0,
          totalTables: 0,
          upcomingReservations: 0,
          activeKdsTickets: 0,
          productionBatchCount: 0,
          cateringEventCount: 0,
          lowStockCount: 0,
          pendingPoCount: 0,
          retailItemCount: 0,
          activeStaffCount: 0,
          pendingLeaveCount: 0,
          totalPayrollPending: 0,
          flaggedReconciliations: 0,
          capturedPaymentsTotal: 0,
          activeDeliveries: 0,
          deliveredCount: 0,
          onlineOrderCount: 0,
          customerCount: 0,
        },
        branchBreakdown: [],
        channelBreakdown: [],
        paymentSplit: [],
        topItems: [],
        recentOrders: [],
        kdsQueue: [],
        lowStockAlerts: [],
        activeBatches: [],
        pendingLeaves: [],
        activeDeliveryList: [],
        accountHighlights: [],
      };
    }

    const scopedBranchId = this.branchScope(auth, branchId);
    const tenantObj = this.requireTenantId(auth);
    const branchMatch = scopedBranchId ? { branchId: new Types.ObjectId(scopedBranchId) } : {};

    const [
      userDoc,
      orders,
      payments,
      tables,
      tickets,
      lowStockItems,
      pendingPOs,
      employees,
      pendingLeaves,
      pendingPayroll,
      deliveries,
      batches,
      reservations,
      cateringEvents,
      reconciliations,
      retailItemCount,
      customerCount,
      userCount,
      roleCount,
      enabledIntegrations,
      branches,
      accounts,
    ] = await Promise.all([
      this.userModel.findById(auth.userId).select('dashboardConfigs').lean().exec(),
      this.orderModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
        .exec(),
      this.paymentModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
        .exec(),
      this.tableModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .lean()
        .exec(),
      this.ticketModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
        .exec(),
      this.invModel
        .find({ tenantId: tenantObj, ...branchMatch, status: 'Low Stock' })
        .lean()
        .exec(),
      this.poModel.find({ tenantId: tenantObj, status: 'Ordered' }).lean().exec(),
      this.empModel
        .find({ tenantId: tenantObj, ...branchMatch, status: 'Active' })
        .lean()
        .exec(),
      this.leaveModel
        .find({ tenantId: tenantObj, ...branchMatch, status: 'Pending' })
        .lean()
        .exec(),
      this.payrollModel
        .find({ tenantId: tenantObj, ...branchMatch, status: 'Pending' })
        .lean()
        .exec(),
      this.deliveryModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
        .exec(),
      this.batchModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .lean()
        .exec(),
      this.resModel
        .find({ tenantId: tenantObj, ...branchMatch, status: { $in: ['Confirmed', 'Seated'] } })
        .lean()
        .exec(),
      this.cateringModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .lean()
        .exec(),
      this.reconModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .lean()
        .exec(),
      this.menuModel.countDocuments({ tenantId: tenantObj, itemType: 'retail' }).exec(),
      this.customerModel.countDocuments({ tenantId: tenantObj }).exec(),
      this.userModel.countDocuments({ tenantId: tenantObj }).exec(),
      this.roleModel.countDocuments({ tenantId: tenantObj }).exec(),
      this.intModel
        .countDocuments({
          isEnabled: true,
          $or: [{ tenantId: tenantObj }, { scope: 'platform' }],
        })
        .exec(),
      this.branchModel.find({ tenantId: tenantObj }).lean().exec(),
      this.accountModel.find({ tenantId: tenantObj }).lean().exec(),
    ]);

    const totalRevenue = Number(orders.reduce((acc, o) => acc + o.totalAmount, 0).toFixed(2));
    const avgTicket = orders.length ? Number((totalRevenue / orders.length).toFixed(2)) : 0;
    const occupiedTables = tables.filter((t) => t.status === 'Occupied').length;
    const activeKdsTickets = tickets.filter((t) => t.status !== 'Served').length;
    const activeDeliveries = deliveries.filter(
      (d) => d.status !== 'Delivered' && d.status !== 'Cancelled'
    ).length;
    const deliveredCount = deliveries.filter((d) => d.status === 'Delivered').length;
    const onlineOrderCount = orders.filter((o) => o.channel !== 'POS').length;
    const totalPayrollPending = Number(
      pendingPayroll.reduce((acc, p) => acc + p.netPay, 0).toFixed(2)
    );
    const flaggedReconciliations = reconciliations.filter((r) => r.status === 'Flagged').length;
    const capturedPaymentsTotal = Number(
      payments
        .filter((p) => p.status !== 'Refunded')
        .reduce((acc, p) => acc + p.amount, 0)
        .toFixed(2)
    );

    const channelTotals = new Map<string, number>();
    const itemStats = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const order of orders) {
      channelTotals.set(
        order.channel,
        Number(((channelTotals.get(order.channel) ?? 0) + order.totalAmount).toFixed(2))
      );
      for (const line of order.items) {
        const cur = itemStats.get(line.name) ?? { name: line.name, qty: 0, revenue: 0 };
        cur.qty += line.qty;
        cur.revenue = Number((cur.revenue + line.qty * line.unitPrice).toFixed(2));
        itemStats.set(line.name, cur);
      }
    }

    const paymentMethodSplit = new Map<string, number>();
    for (const p of payments) {
      paymentMethodSplit.set(
        p.method,
        Number(((paymentMethodSplit.get(p.method) ?? 0) + p.amount).toFixed(2))
      );
    }

    let platform: Record<string, unknown> | undefined;
    if (auth.isSuperAdmin) {
      const [
        allTenants,
        allSubs,
        allTickets,
        activeBroadcasts,
        platformUsersCount,
        globalSettings,
        allBranches,
        allUsers,
      ] = await Promise.all([
        this.tenantModel.find().sort({ createdAt: -1 }).lean().exec(),
        this.subModel.find().lean().exec(),
        this.supportTicketModel.find().sort({ createdAt: -1 }).lean().exec(),
        this.broadcastModel.find({ isActive: true }).sort({ createdAt: -1 }).lean().exec(),
        this.userModel.countDocuments().exec(),
        this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec(),
        this.branchModel.find().select('tenantId').lean().exec(),
        this.userModel.find().select('tenantId').lean().exec(),
      ]);

      const subByTenant = new Map(allSubs.map((s) => [String(s.tenantId), s]));
      const branchCountMap = new Map<string, number>();
      for (const b of allBranches) {
        const k = String(b.tenantId);
        branchCountMap.set(k, (branchCountMap.get(k) ?? 0) + 1);
      }
      const userCountMap = new Map<string, number>();
      for (const u of allUsers) {
        if (!u.tenantId) continue;
        const k = String(u.tenantId);
        userCountMap.set(k, (userCountMap.get(k) ?? 0) + 1);
      }

      const mrr = Number(
        allSubs
          .filter((s) => s.status === 'Active' || s.status === 'Trial')
          .reduce((sum, s) => sum + (s.monthlyPrice || 0), 0)
          .toFixed(2)
      );
      const openTickets = allTickets.filter(
        (t) => t.status !== 'Resolved' && t.status !== 'Closed'
      );

      platform = {
        totalTenants: allTenants.length,
        activeTenants: allTenants.filter((t) => t.status === 'Active').length,
        suspendedTenants: allTenants.filter((t) => t.status === 'Suspended').length,
        trialTenants: allTenants.filter((t) => t.status === 'Trial').length,
        mrr,
        openTickets: openTickets.length,
        urgentTickets: openTickets.filter((t) => t.priority === 'Urgent').length,
        activeBroadcasts: activeBroadcasts.length,
        totalUsers: platformUsersCount,
        systemHealth: this.mongoConnection.readyState === 1 ? 'Healthy' : 'Degraded',
        maintenanceMode: Boolean(globalSettings?.maintenanceMode),
        recentTickets: allTickets.slice(0, 6),
        activeBroadcastList: activeBroadcasts.slice(0, 5),
        tenantHealthList: allTenants.slice(0, 10).map((t) => {
          const tid = String(t._id);
          const sub = subByTenant.get(tid);
          return {
            _id: tid,
            name: t.name,
            venueType: t.venueType,
            status: t.status,
            subscriptionPlan: t.subscriptionPlan,
            monthlyPrice: sub?.monthlyPrice ?? 0,
            branchCount: branchCountMap.get(tid) ?? 0,
            userCount: userCountMap.get(tid) ?? 0,
          };
        }),
      };
    }

    const branchOrderStats = new Map<string, { orderCount: number; revenue: number }>();
    for (const o of orders) {
      const bid = String(o.branchId);
      const cur = branchOrderStats.get(bid) ?? { orderCount: 0, revenue: 0 };
      cur.orderCount += 1;
      cur.revenue = Number((cur.revenue + (o.totalAmount || 0)).toFixed(2));
      branchOrderStats.set(bid, cur);
    }
    const branchTableStats = new Map<string, { totalTables: number; occupiedTables: number }>();
    for (const t of tables) {
      const bid = String(t.branchId);
      const cur = branchTableStats.get(bid) ?? { totalTables: 0, occupiedTables: 0 };
      cur.totalTables += 1;
      if (t.status === 'Occupied') cur.occupiedTables += 1;
      branchTableStats.set(bid, cur);
    }

    const branchBreakdown = branches.map((b) => {
      const bid = String(b._id);
      const oStats = branchOrderStats.get(bid) ?? { orderCount: 0, revenue: 0 };
      const tStats = branchTableStats.get(bid) ?? { totalTables: 0, occupiedTables: 0 };
      return {
        _id: bid,
        name: b.name,
        code: b.code,
        status: b.status,
        managerName: b.managerName,
        seatingCapacity: b.seatingCapacity,
        isFlagship: Boolean(b.isFlagship),
        orderCount: oStats.orderCount,
        revenue: oStats.revenue,
        totalTables: tStats.totalTables,
        occupiedTables: tStats.occupiedTables,
        isSelected: scopedBranchId === bid,
      };
    });

    const availableKpis = this.getAvailableKpisForPerspective(auth, effectivePerspective);
    const savedConfig = userDoc?.dashboardConfigs?.[effectivePerspective];
    const preferences = this.normalizePreference(
      savedConfig,
      availableKpis.map((k) => k.id)
    );

    return {
      platformMode: false,
      perspective: effectivePerspective,
      branchScoped: Boolean(scopedBranchId),
      scopedBranchId: scopedBranchId ?? null,
      availableKpis,
      preferences,
      platform,
      summary: {
        totalRevenue,
        orderCount: orders.length,
        avgTicket,
        branchCount: branches.length,
        userCount,
        roleCount,
        enabledIntegrations,
        occupiedTables,
        totalTables: tables.length,
        upcomingReservations: reservations.length,
        activeKdsTickets,
        productionBatchCount: batches.length,
        cateringEventCount: cateringEvents.length,
        lowStockCount: lowStockItems.length,
        pendingPoCount: pendingPOs.length,
        retailItemCount,
        activeStaffCount: employees.length,
        pendingLeaveCount: pendingLeaves.length,
        totalPayrollPending,
        flaggedReconciliations,
        capturedPaymentsTotal,
        activeDeliveries,
        deliveredCount,
        onlineOrderCount,
        customerCount,
      },
      branchBreakdown,
      channelBreakdown: Array.from(channelTotals.entries()).map(([channel, amount]) => ({
        channel,
        amount,
      })),
      paymentSplit: Array.from(paymentMethodSplit.entries()).map(([method, amount]) => ({
        method,
        amount,
      })),
      topItems: Array.from(itemStats.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 6),
      recentOrders: orders.slice(0, 6),
      kdsQueue: tickets.filter((t) => t.status !== 'Served').slice(0, 6),
      lowStockAlerts: lowStockItems.slice(0, 5),
      activeBatches: batches.slice(0, 5),
      pendingLeaves: pendingLeaves.slice(0, 5),
      activeDeliveryList: deliveries.slice(0, 5),
      accountHighlights: accounts.slice(0, 5),
    };
  }

  @Get('dashboard/preferences')
  async getDashboardPreferences(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('perspective') perspective?: string
  ) {
    const effectivePerspective = this.resolveDashboardPerspective(auth, perspective);
    const availableKpis = this.getAvailableKpisForPerspective(auth, effectivePerspective);
    const userDoc = await this.userModel
      .findById(auth.userId)
      .select('dashboardConfigs')
      .lean()
      .exec();
    const preferences = this.normalizePreference(
      userDoc?.dashboardConfigs?.[effectivePerspective],
      availableKpis.map((k) => k.id)
    );
    return { perspective: effectivePerspective, availableKpis, preferences };
  }

  @Put('dashboard/preferences')
  async updateDashboardPreferences(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      perspective?: string;
      hiddenKpis?: string[];
      kpiOrder?: string[];
      hiddenWidgets?: string[];
      customKpis?: Array<{
        id?: string;
        label?: string;
        metricKey?: string;
        targetValue?: number;
        targetDirection?: string;
      }>;
    }
  ) {
    const effectivePerspective = this.resolveDashboardPerspective(auth, body?.perspective);
    const availableKpis = this.getAvailableKpisForPerspective(auth, effectivePerspective);
    const availableIds = availableKpis.map((k) => k.id);
    const allowedMetrics = new Set(
      KPI_CATALOG.filter(
        (k) => auth.isSuperAdmin || !k.metricKey.startsWith('platform.')
      ).map((k) => k.metricKey)
    );

    const cleanCustomKpis: CustomTargetKpi[] = [];
    if (Array.isArray(body?.customKpis)) {
      for (const item of body.customKpis.slice(0, 12)) {
        const label = asCleanString(item?.label, 80);
        const metricKey = asCleanString(item?.metricKey, 80);
        if (!label || !metricKey || !allowedMetrics.has(metricKey)) continue;
        const targetValue = Number(item?.targetValue);
        cleanCustomKpis.push({
          id: asCleanString(item?.id, 64) || `custom-${Date.now()}-${cleanCustomKpis.length}`,
          label,
          metricKey,
          targetValue: Number.isFinite(targetValue) && targetValue >= 0 ? targetValue : 0,
          targetDirection: item?.targetDirection === 'lte' ? 'lte' : 'gte',
        });
      }
    }

    const cleanPref = this.normalizePreference(
      {
        hiddenKpis: Array.isArray(body?.hiddenKpis) ? body.hiddenKpis : [],
        kpiOrder: Array.isArray(body?.kpiOrder) ? body.kpiOrder : availableIds,
        hiddenWidgets: Array.isArray(body?.hiddenWidgets) ? body.hiddenWidgets : [],
        customKpis: cleanCustomKpis,
      },
      availableIds
    );

    await this.userModel
      .updateOne(
        { _id: new Types.ObjectId(auth.userId) },
        { $set: { [`dashboardConfigs.${effectivePerspective}`]: cleanPref } }
      )
      .exec();

    return {
      ok: true,
      perspective: effectivePerspective,
      preferences: cleanPref,
      availableKpis,
    };
  }

  @Get('payments')
  @RequirePermissions('finance:read')
  async listPayments(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'referenceNumber',
      'orderNumber',
      'amount',
      'tipAmount',
      'method',
      'gateway',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: this.requireTenantId(auth) };
    const scopedBranchId = this.branchScope(auth, query.branchId);
    if (scopedBranchId) filter.branchId = new Types.ObjectId(scopedBranchId);
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ referenceNumber: rx }, { orderNumber: rx }, { method: rx }, { gateway: rx }];
    }
    const [items, total] = await Promise.all([
      this.paymentModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.paymentModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Patch('payments/:id/refund')
  @RequirePermissions('finance:write')
  async refundPayment(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid payment id');
    const scopedBranchId = this.branchScope(auth);
    const tenantId = this.requireTenantId(auth);
    const filter: Record<string, unknown> = {
      _id: new Types.ObjectId(id),
      tenantId,
    };
    if (scopedBranchId) filter.branchId = new Types.ObjectId(scopedBranchId);

    const payment = await runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const existing = await this.paymentModel.findOne(filter, null, sOpts).exec();
      if (!existing) throw new NotFoundException('Payment record not found.');
      if (existing.status === 'Refunded') {
        throw new BadRequestException('Payment has already been refunded.');
      }

      const wasCaptured = existing.status === 'Captured';
      existing.status = 'Refunded';
      await existing.save(sOpts);

      if (wasCaptured) {
        await this.accountModel
          .findOneAndUpdate(
            { tenantId, code: '4000' },
            { $inc: { balance: -existing.amount } },
            sOpts
          )
          .exec();

        if (existing.orderNumber) {
          const order = await this.orderModel
            .findOne({ tenantId, orderNumber: existing.orderNumber }, null, sOpts)
            .exec();
          if (order) {
            const currentPaid = Number(order.paidAmount ?? 0);
            const nextPaid = Math.max(0, Number((currentPaid - existing.amount).toFixed(2)));
            order.paidAmount = nextPaid;
            order.paymentStatus =
              nextPaid <= 0
                ? 'Refunded'
                : nextPaid + 0.005 >= order.totalAmount
                  ? 'Paid'
                  : 'Partial';

            if (existing.splitId && Array.isArray(order.billSplits) && order.billSplits.length > 0) {
              order.billSplits = order.billSplits.map((split) => {
                if (split.splitId !== existing.splitId) return split;
                const splitPaid = Math.max(
                  0,
                  Number(((split.paidAmount ?? 0) - existing.amount).toFixed(2))
                );
                return {
                  ...split,
                  paidAmount: splitPaid,
                  paymentStatus: splitPaid <= 0 ? 'Refunded' : 'Pending',
                };
              });
            }
            await order.save(sOpts);
          }
        }
      }

      return existing.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'REFUND',
      resource: 'Payment',
      resourceId: payment.referenceNumber,
      summary: `Refunded payment ${payment.referenceNumber} ($${payment.amount.toFixed(2)})`,
    });
    return payment;
  }

  @Get('accounts')
  @RequirePermissions('finance:read')
  async listAccounts(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['code', 'name', 'accountType', 'balance', 'status', 'createdAt'],
      'code'
    );
    const filter: Record<string, unknown> = { tenantId: this.requireTenantId(auth) };
    const accountType = asCleanString(query.category, 30);
    if (accountType && accountType !== 'All') filter.accountType = accountType;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ code: rx }, { name: rx }, { accountType: rx }];
    }
    const [items, total] = await Promise.all([
      this.accountModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.accountModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('accounts')
  @RequirePermissions('finance:write')
  async createAccount(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    const code = asCleanString(body?.code, 20);
    if (!name || !code) throw new BadRequestException('Account code and name are required.');
    const allowed = ['Asset', 'Liability', 'Revenue', 'Expense', 'Equity'] as const;
    type AccountKind = (typeof allowed)[number];
    const rawType = String(body?.accountType);
    const accountType: AccountKind = (allowed as readonly string[]).includes(rawType)
      ? (rawType as AccountKind)
      : 'Asset';
    return this.accountModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      code,
      name,
      accountType,
      balance: Number(body?.balance) || 0,
      status: 'Active',
    });
  }

  @Get('reconciliations')
  @RequirePermissions('reconciliation:manage')
  async listReconciliations(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'shiftDate',
      'branchName',
      'expectedCash',
      'countedCash',
      'expectedCard',
      'settledCard',
      'variance',
      'status',
      'reconciledBy',
      'createdAt',
    ]);
    const filter: Record<string, unknown> = { tenantId: this.requireTenantId(auth) };
    const scopedBranchId = this.branchScope(auth, query.branchId);
    if (scopedBranchId) filter.branchId = new Types.ObjectId(scopedBranchId);
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ branchName: rx }, { shiftDate: rx }, { notes: rx }];
    }
    const [items, total] = await Promise.all([
      this.reconModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.reconModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('reconciliations')
  @RequirePermissions('reconciliation:manage')
  async createReconciliation(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const scopedBranchId = this.branchScope(auth, body?.branchId);
    const branch =
      scopedBranchId && Types.ObjectId.isValid(scopedBranchId)
        ? await this.branchModel
            .findOne({ _id: new Types.ObjectId(scopedBranchId), tenantId: new Types.ObjectId(auth.activeTenantId) })
            .lean()
            .exec()
        : null;

    const expectedCash = asPositiveNumber(body?.expectedCash, 0);
    const countedCash = asPositiveNumber(body?.countedCash, 0);
    const expectedCard = asPositiveNumber(body?.expectedCard, 0);
    const settledCard = asPositiveNumber(body?.settledCard, 0);
    const variance = Number((countedCash - expectedCash + (settledCard - expectedCard)).toFixed(2));
    const status = Math.abs(variance) > 25 ? 'Flagged' : 'Reconciled';

    const created = await this.reconModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: branch?._id,
      branchName: branch?.name ?? asCleanString(body?.branchName, 80) ?? 'Main Branch',
      shiftDate: asCleanString(body?.shiftDate, 20) || new Date().toISOString().slice(0, 10),
      expectedCash,
      countedCash,
      expectedCard,
      settledCard,
      variance,
      notes: asCleanString(body?.notes, 200),
      status,
      reconciledBy: auth.name,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'RECONCILE',
      resource: 'Reconciliation',
      resourceId: String(created._id),
      summary: `Submitted shift reconciliation (${created.branchName}) with variance $${variance.toFixed(2)}`,
    });
    return created;
  }

  @Patch('reconciliations/:id/approve')
  @RequirePermissions('reconciliation:manage')
  async approveReconciliation(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid reconciliation id');
    const scopedBranchId = this.branchScope(auth);
    const filter: Record<string, unknown> = {
      _id: new Types.ObjectId(id),
      tenantId: new Types.ObjectId(auth.activeTenantId),
    };
    if (scopedBranchId) filter.branchId = new Types.ObjectId(scopedBranchId);
    const updated = await this.reconModel
      .findOneAndUpdate(
        filter,
        { $set: { status: 'Reconciled', reconciledBy: auth.name } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Reconciliation record not found.');
    return updated;
  }

  @Get('customers')
  @RequirePermissions('customers:read')
  async listCustomers(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'name',
      'email',
      'phone',
      'tier',
      'lifetimeSpend',
      'loyaltyPoints',
      'visitsCount',
      'createdAt',
    ]);
    const filter: Record<string, unknown> = { tenantId: this.requireTenantId(auth) };
    const tier = asCleanString(query.status, 30);
    if (tier && tier !== 'All') filter.tier = tier;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
    }
    const [items, total] = await Promise.all([
      this.customerModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.customerModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('customers')
  @RequirePermissions('customers:write')
  async createCustomer(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Customer name is required.');
    return this.customerModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      email: asCleanString(body?.email, 120),
      phone: asCleanString(body?.phone, 40),
      tier:
        body?.tier === 'VIP' || body?.tier === 'Gold' || body?.tier === 'Silver'
          ? body.tier
          : 'Regular',
      loyaltyPoints: asPositiveNumber(body?.loyaltyPoints, 100),
      visitsCount: asPositiveNumber(body?.visitsCount, 1),
      lifetimeSpend: asPositiveNumber(body?.lifetimeSpend, 0),
      dietaryPreferences: asCleanString(body?.dietaryPreferences, 150),
    });
  }

  @Get('campaigns')
  @RequirePermissions('marketing:read')
  async listCampaigns(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'name',
      'promoCode',
      'discountValue',
      'targetSegment',
      'channel',
      'redemptions',
      'revenueAttributed',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: this.requireTenantId(auth) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { promoCode: rx }, { targetSegment: rx }];
    }
    const [items, total] = await Promise.all([
      this.campaignModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.campaignModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('campaigns')
  @RequirePermissions('marketing:write')
  async createCampaign(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    const promoCode = asCleanString(body?.promoCode, 30).toUpperCase();
    if (!name || !promoCode)
      throw new BadRequestException('Campaign name and promo code are required.');
    return this.campaignModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      promoCode,
      discountType: body?.discountType === 'Fixed' ? 'Fixed' : 'Percentage',
      discountValue: asPositiveNumber(body?.discountValue, 10),
      targetSegment: asCleanString(body?.targetSegment, 60) || 'All Guests',
      channel: asCleanString(body?.channel, 60) || 'Email & SMS',
      status: 'Active',
    });
  }

  @Patch('campaigns/:id')
  @RequirePermissions('marketing:write')
  async toggleCampaign(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Active' | 'Paused' | 'Ended' }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid campaign id');
    return this.campaignModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: { status: body?.status ?? 'Paused' } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }
}

@Module({
  controllers: [FinanceController, AccountingController],
})
export class FinanceModule {}
