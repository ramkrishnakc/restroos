import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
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
  Customer,
  DeliveryJob,
  DiningTable,
  Employee,
  FinancialAccount,
  InventoryItem,
  KitchenTicket,
  LeaveRequest,
  MarketingCampaign,
  PaymentRecord,
  PayrollRun,
  PosOrder,
  ProductionBatch,
  PurchaseOrder,
  ReconciliationRecord,
  Reservation,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/finance')
@UseGuards(AuthGuard)
export class FinanceController {
  constructor(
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
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  @Get('dashboard')
  async getRoleDashboard(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') branchId?: string,
    @Query('perspective') perspective?: string
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const branchMatch =
      branchId && Types.ObjectId.isValid(branchId)
        ? { branchId: new Types.ObjectId(branchId) }
        : {};

    const [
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
      branches,
      accounts,
    ] = await Promise.all([
      this.orderModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
        .exec(),
      this.paymentModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
        .exec(),
      this.tableModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .lean()
        .exec(),
      this.ticketModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(25)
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
      this.leaveModel.find({ tenantId: tenantObj, status: 'Pending' }).lean().exec(),
      this.payrollModel.find({ tenantId: tenantObj, status: 'Pending' }).lean().exec(),
      this.deliveryModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .limit(20)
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
      this.branchModel.find({ tenantId: tenantObj }).lean().exec(),
      this.accountModel.find({ tenantId: tenantObj }).lean().exec(),
    ]);

    const totalRevenue = Number(orders.reduce((acc, o) => acc + o.totalAmount, 0).toFixed(2));
    const avgTicket = orders.length ? Number((totalRevenue / orders.length).toFixed(2)) : 0;
    const occupiedTables = tables.filter(t => t.status === 'Occupied').length;
    const activeKdsTickets = tickets.filter(t => t.status !== 'Served').length;
    const activeDeliveries = deliveries.filter(
      d => d.status !== 'Delivered' && d.status !== 'Cancelled'
    ).length;
    const totalPayrollPending = Number(
      pendingPayroll.reduce((acc, p) => acc + p.netPay, 0).toFixed(2)
    );

    // Aggregate channel split and top items from real orders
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

    return {
      perspective: asCleanString(perspective, 40) || auth.roleKey,
      summary: {
        totalRevenue,
        orderCount: orders.length,
        avgTicket,
        occupiedTables,
        totalTables: tables.length,
        activeKdsTickets,
        lowStockCount: lowStockItems.length,
        pendingPoCount: pendingPOs.length,
        activeStaffCount: employees.length,
        pendingLeaveCount: pendingLeaves.length,
        totalPayrollPending,
        activeDeliveries,
        upcomingReservations: reservations.length,
        branchCount: branches.length,
      },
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
      kdsQueue: tickets.filter(t => t.status !== 'Served').slice(0, 6),
      lowStockAlerts: lowStockItems.slice(0, 5),
      activeBatches: batches.slice(0, 5),
      pendingLeaves: pendingLeaves.slice(0, 5),
      activeDeliveryList: deliveries.slice(0, 5),
      accountHighlights: accounts.slice(0, 5),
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
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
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
    const payment = await this.paymentModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: { status: 'Refunded' } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();

    if (payment) {
      await this.accountModel
        .findOneAndUpdate(
          { tenantId: new Types.ObjectId(auth.activeTenantId), code: '4000' },
          { $inc: { balance: -payment.amount } }
        )
        .exec();
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: auth.name,
        actorRole: auth.roleName,
        action: 'REFUND',
        resource: 'Payment',
        resourceId: payment.referenceNumber,
        summary: `Refunded payment ${payment.referenceNumber} ($${payment.amount.toFixed(2)})`,
      });
    }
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
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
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
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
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
    const branchIdStr = asCleanString(body?.branchId, 64);
    const branch =
      branchIdStr && Types.ObjectId.isValid(branchIdStr)
        ? await this.branchModel.findById(branchIdStr).lean().exec()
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
    return this.reconModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: { status: 'Reconciled', reconciledBy: auth.name } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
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
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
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
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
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
  controllers: [FinanceController],
})
export class FinanceModule {}
