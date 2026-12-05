import {
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Query,
  UseGuards,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { RoleKey } from '@restro/shared';
import { Model, Types } from 'mongoose';
import {
  AuthGuard,
  type AuthenticatedContext,
  CurrentUser,
} from '../../common/auth.guard.ts';
import { asCleanString } from '../../common/security.ts';
import {
  AccountingInvoice,
  AttendanceRecord,
  Branch,
  CateringEvent,
  DeliveryDriver,
  DeliveryJob,
  DeliveryPartner,
  DiningTable,
  Employee,
  FinancialAccount,
  InventoryItem,
  KitchenTicket,
  LeaveRequest,
  PaymentRecord,
  PayrollRun,
  PosOrder,
  ProductionBatch,
  ReconciliationRecord,
  Reservation,
  SubscriptionRecord,
  TaxFiling,
  Tenant,
  TenantSupportTicket,
  User,
} from '../../database/schemas.ts';

@Controller('api/governance/analytics')
@UseGuards(AuthGuard)
export class AnalyticsController {
  constructor(
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(SubscriptionRecord.name))
    private readonly subModel: Model<SubscriptionRecord>,
    @Inject(getModelToken(TenantSupportTicket.name))
    private readonly supportModel: Model<TenantSupportTicket>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(AccountingInvoice.name))
    private readonly invoiceModel: Model<AccountingInvoice>,
    @Inject(getModelToken(TaxFiling.name)) private readonly taxFilingModel: Model<TaxFiling>,
    @Inject(getModelToken(ReconciliationRecord.name))
    private readonly reconModel: Model<ReconciliationRecord>,
    @Inject(getModelToken(KitchenTicket.name)) private readonly ticketModel: Model<KitchenTicket>,
    @Inject(getModelToken(ProductionBatch.name)) private readonly batchModel: Model<ProductionBatch>,
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(AttendanceRecord.name))
    private readonly attendanceModel: Model<AttendanceRecord>,
    @Inject(getModelToken(LeaveRequest.name)) private readonly leaveModel: Model<LeaveRequest>,
    @Inject(getModelToken(PayrollRun.name)) private readonly payrollModel: Model<PayrollRun>,
    @Inject(getModelToken(DeliveryJob.name)) private readonly deliveryModel: Model<DeliveryJob>,
    @Inject(getModelToken(DeliveryDriver.name)) private readonly driverModel: Model<DeliveryDriver>,
    @Inject(getModelToken(DeliveryPartner.name))
    private readonly partnerModel: Model<DeliveryPartner>,
    @Inject(getModelToken(CateringEvent.name)) private readonly cateringModel: Model<CateringEvent>,
    @Inject(getModelToken(Reservation.name)) private readonly resModel: Model<Reservation>,
    @Inject(getModelToken(DiningTable.name)) private readonly tableModel: Model<DiningTable>
  ) {}

  @Get('role')
  async getRoleAnalytics(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('perspective') requestedPerspective?: string,
    @Query('branchId') requestedBranchId?: string,
    @Query('range') rangeParam?: string
  ) {
    const requested = asCleanString(requestedPerspective, 40);
    const range = ['7d', '30d', '90d'].includes(asCleanString(rangeParam, 10))
      ? asCleanString(rangeParam, 10)
      : '30d';
    const rangeDays = range === '7d' ? 7 : range === '90d' ? 90 : 30;
    const sinceDate = new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000);

    const isExecutiveSwitcher =
      auth.isSuperAdmin ||
      auth.roleKey === RoleKey.TENANT_OWNER ||
      auth.roleKey === RoleKey.TENANT_ADMIN;

    let effectiveRole: string = auth.roleKey;
    if (requested && requested !== auth.roleKey) {
      if (!isExecutiveSwitcher) {
        throw new ForbiddenException(
          'Your assigned role is strictly scoped and cannot view other role analytics.'
        );
      }
      if (requested === RoleKey.SUPER_ADMIN && !auth.isSuperAdmin) {
        throw new ForbiddenException('Only Platform Super Admins can access platform-wide analytics.');
      }
      const validPerspectives: string[] = Object.values(RoleKey);
      if (!validPerspectives.includes(requested)) {
        throw new ForbiddenException('Invalid analytics role perspective.');
      }
      effectiveRole = requested;
    }

    const availablePerspectives: string[] = isExecutiveSwitcher
      ? auth.isSuperAdmin
        ? [
            RoleKey.SUPER_ADMIN,
            RoleKey.TENANT_OWNER,
            RoleKey.GENERAL_MANAGER,
            RoleKey.CHEF_KITCHEN,
            RoleKey.CASHIER_POS,
            RoleKey.HR_PAYROLL,
            RoleKey.DELIVERY_LEAD,
          ]
        : [
            RoleKey.TENANT_OWNER,
            RoleKey.TENANT_ADMIN,
            RoleKey.GENERAL_MANAGER,
            RoleKey.CHEF_KITCHEN,
            RoleKey.CASHIER_POS,
            RoleKey.HR_PAYROLL,
            RoleKey.DELIVERY_LEAD,
          ]
      : [auth.roleKey];

    // 1. Platform Super Admin Analytics
    if (effectiveRole === RoleKey.SUPER_ADMIN) {
      const [tenants, branches, users, subs, tickets] = await Promise.all([
        this.tenantModel.find().lean().exec(),
        this.branchModel.find().lean().exec(),
        this.userModel.find().select('tenantId isActive roleKey').lean().exec(),
        this.subModel.find().lean().exec(),
        this.supportModel.find().lean().exec(),
      ]);

      const mrr = subs
        .filter((s) => s.status === 'Active')
        .reduce((sum, s) => sum + Number(s.monthlyPrice || 0), 0);
      const activeTenants = tenants.filter((t) => t.status === 'Active').length;
      const openTickets = tickets.filter(
        (t) => t.status === 'Open' || t.status === 'In Progress'
      ).length;

      const planCounts = new Map<string, { count: number; mrr: number }>();
      for (const s of subs) {
        const key = s.planName || 'Standard';
        const cur = planCounts.get(key) ?? { count: 0, mrr: 0 };
        cur.count += 1;
        cur.mrr += s.status === 'Active' ? Number(s.monthlyPrice || 0) : 0;
        planCounts.set(key, cur);
      }

      const ticketStatusMap = new Map<string, number>();
      for (const tk of tickets) {
        ticketStatusMap.set(tk.status, (ticketStatusMap.get(tk.status) ?? 0) + 1);
      }

      const tenantBreakdown = tenants.map((t) => {
        const tid = String(t._id);
        const tBranches = branches.filter((b) => String(b.tenantId) === tid).length;
        const tUsers = users.filter((u) => String(u.tenantId) === tid && u.isActive).length;
        const tSub = subs.find((s) => String(s.tenantId) === tid);
        const tTickets = tickets.filter((tk) => String(tk.tenantId) === tid).length;
        return {
          name: t.name,
          venueType: t.venueType,
          status: t.status,
          plan: tSub?.planName ?? 'Enterprise',
          monthlyPrice: tSub?.monthlyPrice ?? 0,
          branches: tBranches,
          activeUsers: tUsers,
          supportTickets: tTickets,
        };
      });

      return {
        perspective: RoleKey.SUPER_ADMIN,
        title: 'Platform Governance & SaaS Portfolio Analytics',
        subtitle: 'Multi-tenant subscription health, branch footprint, and SLA support telemetry',
        range,
        canSwitchPerspective: isExecutiveSwitcher,
        availablePerspectives,
        kpis: [
          { label: 'Active Tenants', value: String(activeTenants), helper: `${tenants.length} total organizations`, tone: 'emerald' },
          { label: 'Platform MRR', value: `$${mrr.toFixed(0)}`, helper: 'Recurring active plans', tone: 'indigo' },
          { label: 'Managed Branches', value: String(branches.length), helper: `${users.filter((u) => u.isActive).length} active users`, tone: 'slate' },
          { label: 'Open Support SLAs', value: String(openTickets), helper: `${tickets.length} total tickets`, tone: openTickets > 0 ? 'amber' : 'emerald' },
        ],
        primaryChart: {
          title: 'Monthly Recurring Revenue by Plan',
          type: 'bar',
          items: Array.from(planCounts.entries()).map(([label, d]) => ({
            label,
            value: Number(d.mrr.toFixed(2)),
            secondaryValue: d.count,
            suffix: 'orgs',
          })),
        },
        secondaryChart: {
          title: 'Support Help Desk Pipeline',
          type: 'breakdown',
          items: Array.from(ticketStatusMap.entries()).map(([label, value]) => ({
            label,
            value,
          })),
        },
        table: {
          title: 'Tenant Organization Footprint',
          columns: ['Organization', 'Venue', 'Plan', 'Branches', 'Users', 'Tickets', 'MRR', 'Status'],
          rows: tenantBreakdown.map((t) => ({
            Organization: t.name,
            Venue: t.venueType,
            Plan: t.plan,
            Branches: t.branches,
            Users: t.activeUsers,
            Tickets: t.supportTickets,
            MRR: `$${Number(t.monthlyPrice).toFixed(0)}`,
            Status: t.status,
          })),
        },
      };
    }

    if (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId)) {
      throw new ForbiddenException('Active tenant workspace is required for tenant role analytics.');
    }

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(requestedBranchId, 64);
    const branchMatch =
      effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
        ? { branchId: new Types.ObjectId(effectiveBranchId) }
        : {};

    // 2. Owner / Tenant Admin Executive Financial & Multi-Branch Analytics
    if (effectiveRole === RoleKey.TENANT_OWNER || effectiveRole === RoleKey.TENANT_ADMIN) {
      const [orders, accounts, invoices, branches, cateringEvents, payrollRuns] = await Promise.all([
        this.orderModel
          .find({ tenantId: tenantObj, ...branchMatch, status: { $ne: 'Cancelled' } })
          .lean()
          .exec(),
        this.accountModel.find({ tenantId: tenantObj }).lean().exec(),
        this.invoiceModel.find({ tenantId: tenantObj }).lean().exec(),
        this.branchModel.find({ tenantId: tenantObj }).lean().exec(),
        this.cateringModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.payrollModel.find({ tenantId: tenantObj }).lean().exec(),
      ]);

      const posRevenue = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const glRevenue = accounts
        .filter((a) => a.accountType === 'Revenue')
        .reduce((s, a) => s + Number(a.balance || 0), 0);
      const glExpenses = accounts
        .filter((a) => a.accountType === 'Expense')
        .reduce((s, a) => s + Number(a.balance || 0), 0);
      const netProfit = glRevenue - glExpenses;
      const marginPct = glRevenue > 0 ? (netProfit / glRevenue) * 100 : 0;

      const openAr = invoices
        .filter((i) => i.invoiceDirection === 'Receivable' && i.status !== 'Voided' && i.status !== 'Paid')
        .reduce((s, i) => s + Number(i.balanceDue || 0), 0);
      const openAp = invoices
        .filter((i) => i.invoiceDirection === 'Payable' && i.status !== 'Voided' && i.status !== 'Paid')
        .reduce((s, i) => s + Number(i.balanceDue || 0), 0);

      const channelRevenue = new Map<string, number>();
      for (const o of orders) {
        const ch = o.channel || o.serviceType || 'POS';
        channelRevenue.set(ch, Number(((channelRevenue.get(ch) ?? 0) + Number(o.totalAmount || 0)).toFixed(2)));
      }

      const branchMap = new Map(branches.map((b) => [String(b._id), b.name]));
      const branchStats = new Map<string, { revenue: number; orders: number }>();
      for (const o of orders) {
        const bName = branchMap.get(String(o.branchId ?? '')) ?? 'Main Branch';
        const cur = branchStats.get(bName) ?? { revenue: 0, orders: 0 };
        cur.revenue += Number(o.totalAmount || 0);
        cur.orders += 1;
        branchStats.set(bName, cur);
      }

      const itemTotals = new Map<string, { qty: number; rev: number }>();
      for (const o of orders) {
        for (const it of o.items ?? []) {
          const cur = itemTotals.get(it.name) ?? { qty: 0, rev: 0 };
          cur.qty += Number(it.qty || 1);
          cur.rev += Number(it.qty || 1) * Number(it.unitPrice || 0);
          itemTotals.set(it.name, cur);
        }
      }
      const topItems = Array.from(itemTotals.entries())
        .sort((a, b) => b[1].rev - a[1].rev)
        .slice(0, 6);

      const totalPayroll = payrollRuns.reduce((s, p) => s + Number(p.netPay || 0), 0);
      const cateringPipeline = cateringEvents.reduce((s, e) => s + Number(e.totalValue || 0), 0);

      return {
        perspective: effectiveRole,
        title: 'Executive Financial & Portfolio Performance',
        subtitle: `Consolidated P&L, branch yield, catering pipeline, and AR/AP exposure (${range})`,
        range,
        canSwitchPerspective: isExecutiveSwitcher,
        availablePerspectives,
        kpis: [
          { label: 'GL Revenue YTD', value: glRevenue.toFixed(2), helper: `POS orders ${posRevenue.toFixed(2)}`, tone: 'emerald' },
          { label: 'Operating Net Margin', value: `${marginPct.toFixed(1)}%`, helper: `Net ${netProfit.toFixed(2)} vs Exp ${glExpenses.toFixed(2)}`, tone: netProfit >= 0 ? 'indigo' : 'rose' },
          { label: 'Open AR / AP', value: `${openAr.toFixed(0)} / ${openAp.toFixed(0)}`, helper: 'Receivable vs Payable', tone: 'amber' },
          { label: 'Catering & Payroll', value: `${cateringPipeline.toFixed(0)} / ${totalPayroll.toFixed(0)}`, helper: `${cateringEvents.length} events · ${payrollRuns.length} payroll runs`, tone: 'slate' },
        ],
        primaryChart: {
          title: 'Revenue by Sales Channel',
          type: 'bar',
          items: Array.from(channelRevenue.entries()).map(([label, value]) => ({
            label,
            value,
          })),
        },
        secondaryChart: {
          title: 'Branch Revenue Distribution',
          type: 'breakdown',
          items: Array.from(branchStats.entries()).map(([label, d]) => ({
            label,
            value: Number(d.revenue.toFixed(2)),
            secondaryValue: d.orders,
            suffix: 'orders',
          })),
        },
        table: {
          title: 'Top Performing Menu & Catering Items',
          columns: ['Item Name', 'Units Sold', 'Gross Sales', 'Avg Unit Value'],
          rows: topItems.map(([name, d]) => ({
            'Item Name': name,
            'Units Sold': d.qty,
            'Gross Sales': d.rev.toFixed(2),
            'Avg Unit Value': d.qty > 0 ? (d.rev / d.qty).toFixed(2) : '0.00',
          })),
        },
      };
    }

    // 3. General Manager Analytics
    if (effectiveRole === RoleKey.GENERAL_MANAGER) {
      const [orders, tables, reservations, tickets, lowStockItems, deliveries, recons] =
        await Promise.all([
          this.orderModel
            .find({ tenantId: tenantObj, ...branchMatch, createdAt: { $gte: sinceDate } })
            .lean()
            .exec(),
          this.tableModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
          this.resModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
          this.ticketModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
          this.invModel
            .find({ tenantId: tenantObj, ...branchMatch })
            .lean()
            .exec(),
          this.deliveryModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
          this.reconModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        ]);

      const occupiedTables = tables.filter((t) => t.status === 'Occupied').length;
      const tableOccPct = tables.length > 0 ? (occupiedTables / tables.length) * 100 : 0;
      const seatedRes = reservations.filter((r) => r.status === 'Seated' || r.status === 'Confirmed').length;
      const noShowRes = reservations.filter((r) => r.status === 'No-Show').length;
      const readyTickets = tickets.filter((t) => t.status === 'Ready' || t.status === 'Served').length;
      const kdsHitPct = tickets.length > 0 ? (readyTickets / tickets.length) * 100 : 100;
      const lowStock = lowStockItems.filter((i) => i.currentStock <= i.reorderLevel);
      const pendingRecon = recons.filter((r) => r.status !== 'Reconciled').length;

      const serviceMix = new Map<string, number>();
      for (const o of orders) {
        serviceMix.set(o.serviceType, (serviceMix.get(o.serviceType) ?? 0) + Number(o.totalAmount || 0));
      }

      const resBreakdown = new Map<string, number>();
      for (const r of reservations) {
        resBreakdown.set(r.status, (resBreakdown.get(r.status) ?? 0) + 1);
      }

      return {
        perspective: RoleKey.GENERAL_MANAGER,
        title: 'Branch Shift Operations & Service Control',
        subtitle: 'Floor table utilization, reservation conversion, kitchen SLA, and stock alerts',
        range,
        canSwitchPerspective: isExecutiveSwitcher,
        availablePerspectives,
        kpis: [
          { label: 'Floor Occupancy', value: `${tableOccPct.toFixed(0)}%`, helper: `${occupiedTables}/${tables.length} tables active`, tone: 'indigo' },
          { label: 'KDS Completion Rate', value: `${kdsHitPct.toFixed(0)}%`, helper: `${readyTickets}/${tickets.length} tickets ready/served`, tone: 'emerald' },
          { label: 'Reservation Flow', value: `${seatedRes} / ${noShowRes}`, helper: 'Confirmed+Seated vs No-Show', tone: 'slate' },
          { label: 'Low Stock & Recon Flags', value: `${lowStock.length} / ${pendingRecon}`, helper: `${deliveries.length} delivery dispatches`, tone: lowStock.length > 0 ? 'amber' : 'emerald' },
        ],
        primaryChart: {
          title: 'Service Mode Revenue Mix',
          type: 'bar',
          items: Array.from(serviceMix.entries()).map(([label, value]) => ({
            label,
            value: Number(value.toFixed(2)),
          })),
        },
        secondaryChart: {
          title: 'Reservation Status Breakdown',
          type: 'breakdown',
          items: Array.from(resBreakdown.entries()).map(([label, value]) => ({ label, value })),
        },
        table: {
          title: 'Critical Stock & Reorder Watchlist',
          columns: ['SKU', 'Ingredient / Item', 'On Hand', 'Reorder Level', 'Status'],
          rows: lowStock.slice(0, 8).map((item) => ({
            SKU: item.sku,
            'Ingredient / Item': item.name,
            'On Hand': `${item.currentStock} ${item.unit}`,
            'Reorder Level': `${item.reorderLevel} ${item.unit}`,
            Status: item.status,
          })),
        },
      };
    }

    // 4. Executive Chef / Kitchen Analytics (Zero payroll/finance leakage)
    if (effectiveRole === RoleKey.CHEF_KITCHEN) {
      const [tickets, batches, invItems, cateringEvents] = await Promise.all([
        this.ticketModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.batchModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.invModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.cateringModel
          .find({ tenantId: tenantObj, ...branchMatch, status: { $ne: 'Cancelled' } })
          .lean()
          .exec(),
      ]);

      const stationCounts = new Map<string, { total: number; rush: number; served: number }>();
      for (const t of tickets) {
        const st = t.station || 'Hot Line';
        const cur = stationCounts.get(st) ?? { total: 0, rush: 0, served: 0 };
        cur.total += 1;
        if (t.priority === 'Rush') cur.rush += 1;
        if (t.status === 'Ready' || t.status === 'Served') cur.served += 1;
        stationCounts.set(st, cur);
      }

      const totalPlanned = batches.reduce((s, b) => s + Number(b.plannedQty || 0), 0);
      const totalProduced = batches.reduce((s, b) => s + Number(b.producedQty || 0), 0);
      const totalWaste = batches.reduce((s, b) => s + Number(b.wasteQty || 0), 0);
      const yieldPct = totalPlanned > 0 ? (totalProduced / totalPlanned) * 100 : 100;
      const wastePct = totalProduced + totalWaste > 0 ? (totalWaste / (totalProduced + totalWaste)) * 100 : 0;

      const upcomingPrepTasks = cateringEvents.flatMap((e) =>
        (e.productionTasks ?? []).map((p) => ({
          eventName: e.eventName,
          taskCode: p.taskCode,
          dish: p.dishOrPrepName,
          qty: `${p.targetQty} ${p.unit}`,
          due: p.dueTime,
          status: p.status,
        }))
      );

      const lowKitchenStock = invItems.filter((i) => i.currentStock <= i.reorderLevel);

      return {
        perspective: RoleKey.CHEF_KITCHEN,
        title: 'Kitchen Display & Culinary Production Analytics',
        subtitle: 'Station throughput, rush ticket load, batch yield vs waste, and catering prep',
        range,
        canSwitchPerspective: isExecutiveSwitcher,
        availablePerspectives,
        kpis: [
          { label: 'Active KDS Tickets', value: String(tickets.filter((t) => t.status === 'Queued' || t.status === 'Preparing').length), helper: `${tickets.filter((t) => t.priority === 'Rush').length} rush tickets`, tone: 'amber' },
          { label: 'Batch Production Yield', value: `${yieldPct.toFixed(1)}%`, helper: `${totalProduced}/${totalPlanned} units produced`, tone: 'emerald' },
          { label: 'Kitchen Waste Ratio', value: `${wastePct.toFixed(1)}%`, helper: `${totalWaste} waste units logged`, tone: wastePct > 5 ? 'rose' : 'indigo' },
          { label: 'Low Stock Ingredients', value: String(lowKitchenStock.length), helper: `${upcomingPrepTasks.length} catering prep tasks`, tone: 'slate' },
        ],
        primaryChart: {
          title: 'Ticket Volume by Kitchen Station',
          type: 'bar',
          items: Array.from(stationCounts.entries()).map(([label, d]) => ({
            label,
            value: d.total,
            secondaryValue: d.rush,
            suffix: 'rush',
          })),
        },
        secondaryChart: {
          title: 'Production Batch Status Mix',
          type: 'breakdown',
          items: ['Planned', 'In Progress', 'Completed', 'Cancelled'].map((st) => ({
            label: st,
            value: batches.filter((b) => b.status === st).length,
          })),
        },
        table: {
          title: 'Upcoming Catering Banquet Prep Queue',
          columns: ['Task Code', 'Event', 'Dish / Prep', 'Target Qty', 'Due', 'Status'],
          rows: upcomingPrepTasks.slice(0, 8).map((p) => ({
            'Task Code': p.taskCode,
            Event: p.eventName,
            'Dish / Prep': p.dish,
            'Target Qty': p.qty,
            Due: p.due,
            Status: p.status,
          })),
        },
      };
    }

    // 5. Cashier & POS Specialist Analytics (Zero GL/Ledger/Payroll access)
    if (effectiveRole === RoleKey.CASHIER_POS) {
      const [orders, payments, recons] = await Promise.all([
        this.orderModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.paymentModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.reconModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
      ]);

      const capturedPayments = payments.filter((p) => p.status === 'Captured');
      const totalCollected = capturedPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const totalTips = capturedPayments.reduce((s, p) => s + Number(p.tipAmount || 0), 0);
      const avgCheck = orders.length > 0 ? orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0) / orders.length : 0;
      const splitBills = orders.filter((o) => o.isSplitBill || (o.billSplits && o.billSplits.length > 1)).length;
      const openTabs = orders.filter((o) => o.paymentStatus !== 'Paid' && o.status !== 'Cancelled');

      const tenderMix = new Map<string, number>();
      for (const p of capturedPayments) {
        const m = p.method || 'Cash';
        tenderMix.set(m, Number(((tenderMix.get(m) ?? 0) + Number(p.amount || 0)).toFixed(2)));
      }

      const reconSummary = recons.slice(0, 5).map((r) => ({
        label: `${r.shiftDate} (${r.status})`,
        value: Number(r.variance || 0),
      }));

      return {
        perspective: RoleKey.CASHIER_POS,
        title: 'POS Tender Mix & Register Settlement Analytics',
        subtitle: 'Cash, Card, QR, Bank Transfer, and Mobile Banking checkout metrics',
        range,
        canSwitchPerspective: isExecutiveSwitcher,
        availablePerspectives,
        kpis: [
          { label: 'Captured Tender Total', value: totalCollected.toFixed(2), helper: `${capturedPayments.length} transactions`, tone: 'emerald' },
          { label: 'Average Check Size', value: avgCheck.toFixed(2), helper: `${orders.length} POS tickets`, tone: 'indigo' },
          { label: 'Tips & Split Bills', value: `${totalTips.toFixed(2)} / ${splitBills}`, helper: 'Gratuities & multi-split bills', tone: 'slate' },
          { label: 'Open / Unpaid Tabs', value: String(openTabs.length), helper: `${recons.filter((r) => r.status !== 'Reconciled').length} pending shift closeouts`, tone: openTabs.length > 0 ? 'amber' : 'emerald' },
        ],
        primaryChart: {
          title: 'Collections by Payment Method',
          type: 'bar',
          items: Array.from(tenderMix.entries()).map(([label, value]) => ({ label, value })),
        },
        secondaryChart: {
          title: 'Recent Shift Register Variances',
          type: 'breakdown',
          items: reconSummary,
        },
        table: {
          title: 'Open / Partially Settled POS Bills',
          columns: ['Order #', 'Table', 'Guest', 'Total', 'Paid', 'Status'],
          rows: openTabs.slice(0, 8).map((o) => ({
            'Order #': o.orderNumber,
            Table: o.tableNumber || o.serviceType,
            Guest: o.customerName,
            Total: Number(o.totalAmount || 0).toFixed(2),
            Paid: Number(o.paidAmount || 0).toFixed(2),
            Status: o.paymentStatus,
          })),
        },
      };
    }

    // 6. HR & Payroll Analytics
    if (effectiveRole === RoleKey.HR_PAYROLL) {
      const [employees, attendance, leaves, payrolls] = await Promise.all([
        this.empModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.attendanceModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
        this.leaveModel.find({ tenantId: tenantObj }).lean().exec(),
        this.payrollModel.find({ tenantId: tenantObj }).lean().exec(),
      ]);

      const deptCounts = new Map<string, { count: number; monthlyCost: number }>();
      for (const e of employees) {
        const d = e.departmentName || 'General';
        const cur = deptCounts.get(d) ?? { count: 0, monthlyCost: 0 };
        cur.count += 1;
        cur.monthlyCost += Number(e.baseMonthlySalary || 0);
        deptCounts.set(d, cur);
      }

      const presentCount = attendance.filter((a) => a.status === 'Present' || a.status === 'Half-Day').length;
      const lateCount = attendance.filter((a) => a.status === 'Late').length;
      const pendingLeaves = leaves.filter((l) => l.status === 'Pending').length;
      const netPayroll = payrolls.reduce((s, p) => s + Number(p.netPay || 0), 0);

      const leaveTypes = new Map<string, number>();
      for (const l of leaves) {
        leaveTypes.set(l.leaveType, (leaveTypes.get(l.leaveType) ?? 0) + Number(l.daysCount || 1));
      }

      return {
        perspective: RoleKey.HR_PAYROLL,
        title: 'Workforce Attendance, Leave & Payroll Analytics',
        subtitle: 'Department headcount distribution, punctuality, leave utilization, and payroll cost',
        range,
        canSwitchPerspective: isExecutiveSwitcher,
        availablePerspectives,
        kpis: [
          { label: 'Active Workforce', value: String(employees.filter((e) => e.status === 'Active').length), helper: `${employees.length} total employees`, tone: 'indigo' },
          { label: 'Attendance Punctuality', value: `${attendance.length > 0 ? ((presentCount / attendance.length) * 100).toFixed(0) : 100}%`, helper: `${lateCount} late arrivals logged`, tone: 'emerald' },
          { label: 'Pending Leave Approvals', value: String(pendingLeaves), helper: `${leaves.length} total leave requests`, tone: pendingLeaves > 0 ? 'amber' : 'slate' },
          { label: 'Processed Payroll Total', value: netPayroll.toFixed(0), helper: `${payrolls.length} payroll records`, tone: 'slate' },
        ],
        primaryChart: {
          title: 'Monthly Base Compensation by Department',
          type: 'bar',
          items: Array.from(deptCounts.entries()).map(([label, d]) => ({
            label,
            value: Number(d.monthlyCost.toFixed(2)),
            secondaryValue: d.count,
            suffix: 'staff',
          })),
        },
        secondaryChart: {
          title: 'Leave Days by Category',
          type: 'breakdown',
          items: Array.from(leaveTypes.entries()).map(([label, value]) => ({ label, value })),
        },
        table: {
          title: 'Department Workforce Summary',
          columns: ['Department', 'Headcount', 'Monthly Base Cost', 'Avg Base Pay'],
          rows: Array.from(deptCounts.entries()).map(([dept, d]) => ({
            Department: dept,
            Headcount: d.count,
            'Monthly Base Cost': d.monthlyCost.toFixed(2),
            'Avg Base Pay': d.count > 0 ? (d.monthlyCost / d.count).toFixed(2) : '0.00',
          })),
        },
      };
    }

    // 7. Delivery Lead Analytics (Zero Accounting/HR PII)
    const [jobs, drivers, partners] = await Promise.all([
      this.deliveryModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
      this.driverModel.find({ tenantId: tenantObj, ...branchMatch }).lean().exec(),
      this.partnerModel.find({ tenantId: tenantObj }).lean().exec(),
    ]);

    const activeJobs = jobs.filter((j) =>
      ['Pending Pickup', 'Assigned', 'Picked Up', 'Out for Delivery'].includes(j.status)
    ).length;
    const deliveredJobs = jobs.filter((j) => j.status === 'Delivered');
    const failedJobs = jobs.filter((j) => j.status === 'Failed' || j.status === 'Cancelled').length;
    const availableDrivers = drivers.filter((d) => d.status === 'Available').length;
    const avgEta =
      jobs.filter((j) => j.status !== 'Delivered').length > 0
        ? jobs
            .filter((j) => j.status !== 'Delivered')
            .reduce((s, j) => s + Number(j.etaMinutes || 20), 0) /
          jobs.filter((j) => j.status !== 'Delivered').length
        : 0;

    const partnerCounts = new Map<string, number>();
    for (const j of jobs) {
      const p = j.provider || 'RestroOS Fleet';
      partnerCounts.set(p, (partnerCounts.get(p) ?? 0) + 1);
    }

    const statusMix = new Map<string, number>();
    for (const j of jobs) {
      statusMix.set(j.status, (statusMix.get(j.status) ?? 0) + 1);
    }

    return {
      perspective: RoleKey.DELIVERY_LEAD,
      title: 'Delivery Dispatch, Fleet SLA & Partner Analytics',
      subtitle: 'Live courier throughput, partner channel volume, ETA performance, and rider KPIs',
      range,
      canSwitchPerspective: isExecutiveSwitcher,
      availablePerspectives,
      kpis: [
        { label: 'Active Dispatch Queue', value: String(activeJobs), helper: `${deliveredJobs.length} completed · ${failedJobs} failed/cancelled`, tone: 'indigo' },
        { label: 'Available Fleet Riders', value: `${availableDrivers} / ${drivers.length}`, helper: `${partners.filter((p) => p.isActive).length} connected partners`, tone: 'emerald' },
        { label: 'Average Active ETA', value: `${avgEta.toFixed(0)} min`, helper: 'Target SLA <= 35 min', tone: avgEta > 35 ? 'amber' : 'slate' },
        { label: 'Delivery Fee Pool', value: jobs.reduce((s, j) => s + Number(j.deliveryFee || 0), 0).toFixed(2), helper: `${jobs.length} total dispatch jobs`, tone: 'slate' },
      ],
      primaryChart: {
        title: 'Dispatch Volume by Delivery Partner',
        type: 'bar',
        items: Array.from(partnerCounts.entries()).map(([label, value]) => ({ label, value })),
      },
      secondaryChart: {
        title: 'Order Pipeline by Stage',
        type: 'breakdown',
        items: Array.from(statusMix.entries()).map(([label, value]) => ({ label, value })),
      },
      table: {
        title: 'Courier Fleet Leaderboard',
        columns: ['Code', 'Driver Name', 'Vehicle', 'Active Jobs', 'Completed', 'On-Time %', 'Status'],
        rows: drivers.map((d) => ({
          Code: d.driverCode,
          'Driver Name': d.fullName,
          Vehicle: `${d.vehicleType} (${d.vehiclePlate || 'N/A'})`,
          'Active Jobs': d.activeJobCount,
          Completed: d.completedCount,
          'On-Time %': `${d.onTimeRate}%`,
          Status: d.status,
        })),
      },
    };
  }
}
