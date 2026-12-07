import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Inject,
  Injectable,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { Response } from 'express';
import { Connection, Model, Types } from 'mongoose';
import {
  AuthGuard,
  type AuthenticatedContext,
  CurrentUser,
  RequireAnyPermissions,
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
  AppNotification,
  AuditLog,
  InventoryItem,
  KitchenTicket,
  PaymentRecord,
  PosOrder,
  SystemLog,
  DiningTable,
} from '../../database/schemas.ts';
import { AnalyticsController } from './analytics.controller.ts';

@Injectable()
export class GovernanceService {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(AuditLog.name)) private readonly auditModel: Model<AuditLog>,
    @Inject(getModelToken(SystemLog.name)) private readonly logModel: Model<SystemLog>,
    @Inject(getModelToken(AppNotification.name))
    private readonly notifModel: Model<AppNotification>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(KitchenTicket.name)) private readonly ticketModel: Model<KitchenTicket>,
    @Inject(getModelToken(InventoryItem.name)) private readonly invModel: Model<InventoryItem>,
    @Inject(getModelToken(DiningTable.name)) private readonly tableModel: Model<DiningTable>
  ) {}

  async recordAudit(params: {
    tenantId: string;
    actorName: string;
    actorRole: string;
    action: string;
    resource: string;
    resourceId?: string;
    summary: string;
  }): Promise<void> {
    if (!params.tenantId || !Types.ObjectId.isValid(params.tenantId)) return;
    await this.auditModel.create({
      tenantId: new Types.ObjectId(params.tenantId),
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId ?? '',
      summary: params.summary,
    });
  }

  async recordLog(params: {
    tenantId?: string;
    level?: 'INFO' | 'WARN' | 'ERROR';
    module: string;
    message: string;
    latencyMs?: number;
    route?: string;
  }): Promise<void> {
    await this.logModel.create({
      tenantId:
        params.tenantId && Types.ObjectId.isValid(params.tenantId)
          ? new Types.ObjectId(params.tenantId)
          : undefined,
      level: params.level ?? 'INFO',
      module: params.module,
      message: params.message,
      latencyMs: params.latencyMs ?? 8,
      route: params.route ?? '',
    });
  }

  async createNotification(params: {
    tenantId: string;
    title: string;
    message: string;
    severity?: 'info' | 'warning' | 'critical' | 'success';
    module?: string;
  }): Promise<void> {
    await this.notifModel.create({
      tenantId: new Types.ObjectId(params.tenantId),
      title: params.title,
      message: params.message,
      severity: params.severity ?? 'info',
      module: params.module ?? 'System',
      isRead: false,
    });
  }

  async listNotifications(tenantId: string, query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'title',
      'module',
      'severity',
      'isRead',
    ]);
    const hasTenant = Boolean(tenantId && Types.ObjectId.isValid(tenantId));
    const filter: Record<string, unknown> = hasTenant
      ? { tenantId: new Types.ObjectId(tenantId) }
      : {};
    if (query.unreadOnly === 'true') filter.isRead = false;
    const statusFilter = asCleanString(query.status, 30);
    if (statusFilter === 'Unread') filter.isRead = false;
    else if (statusFilter === 'Read') filter.isRead = true;
    else if (statusFilter && statusFilter !== 'All') filter.severity = statusFilter.toLowerCase();
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ title: rx }, { message: rx }, { module: rx }];
    }
    const unreadFilter = hasTenant
      ? { tenantId: new Types.ObjectId(tenantId), isRead: false }
      : { isRead: false };
    const [items, total, unreadCount] = await Promise.all([
      this.notifModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.notifModel.countDocuments(filter).exec(),
      this.notifModel.countDocuments(unreadFilter).exec(),
    ]);
    return { items, unreadCount, meta: buildPaginationMeta(page, limit, total) };
  }

  async markNotificationRead(tenantId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) return null;
    const filter: Record<string, unknown> = { _id: new Types.ObjectId(id) };
    if (tenantId && Types.ObjectId.isValid(tenantId)) {
      filter.tenantId = new Types.ObjectId(tenantId);
    }
    return this.notifModel
      .findOneAndUpdate(filter, { $set: { isRead: true } }, { returnDocument: 'after' })
      .lean()
      .exec();
  }

  async markAllNotificationsRead(tenantId: string) {
    const filter: Record<string, unknown> = { isRead: false };
    if (tenantId && Types.ObjectId.isValid(tenantId)) {
      filter.tenantId = new Types.ObjectId(tenantId);
    }
    await this.notifModel.updateMany(filter, { $set: { isRead: true } }).exec();
    return { ok: true };
  }

  async listAuditLogs(tenantId: string, query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'actorName',
      'actorRole',
      'action',
      'resource',
      'summary',
    ]);
    const hasTenant = Boolean(tenantId && Types.ObjectId.isValid(tenantId));
    const filter: Record<string, unknown> = hasTenant
      ? { tenantId: new Types.ObjectId(tenantId) }
      : {};
    const actionFilter = asCleanString(query.status, 40);
    if (actionFilter && actionFilter !== 'All') filter.action = actionFilter;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { actorName: rx },
        { actorRole: rx },
        { action: rx },
        { resource: rx },
        { summary: rx },
        { resourceId: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.auditModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.auditModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async listSystemLogs(tenantId: string, query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'level',
      'module',
      'route',
      'latencyMs',
    ]);
    const hasTenant = Boolean(tenantId && Types.ObjectId.isValid(tenantId));
    const filter: Record<string, unknown> = hasTenant
      ? { $or: [{ tenantId: new Types.ObjectId(tenantId) }, { tenantId: { $exists: false } }] }
      : {};
    const level = asCleanString(query.status, 20);
    if (level && level !== 'All') filter.level = level;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$and = [{ $or: [{ module: rx }, { message: rx }, { route: rx }] }];
    }
    const [items, total] = await Promise.all([
      this.logModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.logModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async generateReport(
    tenantId: string,
    reportType: string,
    branchId?: string,
    query: Record<string, unknown> = {},
    paginate = true
  ) {
    const tenantObj = new Types.ObjectId(tenantId);
    const branchMatch =
      branchId && Types.ObjectId.isValid(branchId)
        ? { branchId: new Types.ObjectId(branchId) }
        : {};

    let summary: Record<string, unknown> = {};
    let rows: Array<Record<string, unknown>> = [];
    let resolvedType = reportType;

    if (reportType === 'inventory_valuation') {
      const items = await this.invModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .lean()
        .exec();
      rows = items.map(i => ({
        sku: i.sku,
        name: i.name,
        category: i.category,
        currentStock: i.currentStock,
        unit: i.unit,
        unitCost: i.unitCost,
        valuation: Number((i.currentStock * i.unitCost).toFixed(2)),
        status: i.status,
      }));
      const totalValuation = rows.reduce((acc, r) => acc + Number(r.valuation || 0), 0);
      summary = { totalValuation: Number(totalValuation.toFixed(2)), skuCount: rows.length };
    } else if (reportType === 'payments_settlement') {
      const payments = await this.paymentModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .lean()
        .exec();
      const totalCaptured = payments
        .filter(p => p.status === 'Captured')
        .reduce((acc, p) => acc + p.amount, 0);
      const totalTips = payments
        .filter(p => p.status === 'Captured')
        .reduce((acc, p) => acc + p.tipAmount, 0);
      summary = {
        totalCaptured: Number(totalCaptured.toFixed(2)),
        totalTips: Number(totalTips.toFixed(2)),
        transactionCount: payments.length,
      };
      rows = payments.map(p => ({
        reference: p.referenceNumber,
        orderNumber: p.orderNumber,
        method: p.method,
        gateway: p.gateway,
        amount: p.amount,
        tip: p.tipAmount,
        status: p.status,
      }));
    } else {
      resolvedType = 'sales_summary';
      const orders = await this.orderModel
        .find({ tenantId: tenantObj, ...branchMatch })
        .sort({ createdAt: -1 })
        .lean()
        .exec();
      const grossSales = orders.reduce((acc, o) => acc + o.totalAmount, 0);
      const taxTotal = orders.reduce((acc, o) => acc + o.taxAmount, 0);
      const tipTotal = orders.reduce((acc, o) => acc + o.tipAmount, 0);
      summary = {
        orderCount: orders.length,
        grossSales: Number(grossSales.toFixed(2)),
        taxTotal: Number(taxTotal.toFixed(2)),
        tipTotal: Number(tipTotal.toFixed(2)),
        avgTicket: orders.length ? Number((grossSales / orders.length).toFixed(2)) : 0,
      };
      rows = orders.map(o => ({
        orderNumber: o.orderNumber,
        channel: o.channel,
        serviceType: o.serviceType,
        customerName: o.customerName,
        subtotal: o.subtotal,
        taxAmount: o.taxAmount,
        tipAmount: o.tipAmount,
        totalAmount: o.totalAmount,
        paymentMethod: o.paymentMethod,
        status: o.status,
      }));
    }

    const search = asCleanString(query.search, 120).toLowerCase();
    const statusFilter = asCleanString(query.status, 40);
    if (statusFilter && statusFilter !== 'All') {
      rows = rows.filter(r => String(r.status ?? '') === statusFilter);
    }
    if (search) {
      rows = rows.filter(r =>
        Object.values(r).some(val =>
          String(val ?? '')
            .toLowerCase()
            .includes(search)
        )
      );
    }

    const sortBy = asCleanString(query.sortBy, 40);
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    if (sortBy && rows.some(r => sortBy in r)) {
      rows.sort((a, b) => {
        const av = a[sortBy];
        const bv = b[sortBy];
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortDir;
        return String(av ?? '').localeCompare(String(bv ?? '')) * sortDir;
      });
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 12));
    const total = rows.length;
    const pagedRows = paginate ? rows.slice((page - 1) * limit, page * limit) : rows;

    return {
      reportType: resolvedType,
      generatedAt: new Date().toISOString(),
      summary,
      rows: pagedRows,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async processOfflineSync(
    auth: AuthenticatedContext,
    mutations: Array<{
      id: string;
      entity: string;
      action: string;
      payload: Record<string, unknown>;
      createdAt: string;
    }>
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const results = await Promise.all(
      mutations.map(async mut => {
        try {
          const canPerform = (perm: string) =>
            auth.isSuperAdmin ||
            auth.permissions.includes('platform:manage') ||
            auth.permissions.includes(perm);
          if (mut.entity === 'pos_order') {
            if (!canPerform('pos:write')) {
              return { id: mut.id, status: 'failed', detail: 'Missing pos:write permission' };
            }
            const clientId = asCleanString(mut.id, 80);
            const duplicate = await this.orderModel
              .findOne({ tenantId: tenantObj, offlineClientId: clientId })
              .lean()
              .exec();
            if (duplicate) {
              return {
                id: mut.id,
                status: 'skipped',
                detail: `Already synced as ${duplicate.orderNumber}`,
              };
            }
            const branchIdStr =
              !auth.hasAllBranchAccess && auth.enforcedBranchId
                ? auth.enforcedBranchId
                : asCleanString(mut.payload.branchId, 64) || auth.branchId;
            if (!branchIdStr || !Types.ObjectId.isValid(branchIdStr)) {
              return { id: mut.id, status: 'failed', detail: 'Missing valid branchId' };
            }
            const branchObj = new Types.ObjectId(branchIdStr);
            const orderNumber = `ORD-${Math.floor(10000 + Math.random() * 89999)}`;
            const rawItems = Array.isArray(mut.payload.items) ? mut.payload.items : [];
            const items = rawItems.map(raw => {
              const r = raw as Record<string, unknown>;
              return {
                menuItemId: asCleanString(r.menuItemId, 64),
                name: asCleanString(r.name, 120),
                sku: asCleanString(r.sku, 40),
                qty: Math.max(1, asPositiveNumber(r.qty, 1)),
                unitPrice: asPositiveNumber(r.unitPrice, 0),
                kitchenStation: asCleanString(r.kitchenStation, 40) || 'Hot Line',
                notes: asCleanString(r.notes, 120),
              };
            });
            const subtotal = asPositiveNumber(mut.payload.subtotal, 0);
            const taxAmount = asPositiveNumber(mut.payload.taxAmount, 0);
            const tipAmount = asPositiveNumber(mut.payload.tipAmount, 0);
            const discountAmount = asPositiveNumber(mut.payload.discountAmount, 0);
            const totalAmount = asPositiveNumber(
              mut.payload.totalAmount,
              subtotal + taxAmount + tipAmount - discountAmount
            );

            const paymentMethod = asCleanString(mut.payload.paymentMethod, 40) || 'Card';
            const serviceType = asCleanString(mut.payload.serviceType, 40) || 'Dine-In';
            const tableNumber = asCleanString(mut.payload.tableNumber, 24);
            const customerName = asCleanString(mut.payload.customerName, 80) || 'Walk-In Guest';
            const buyerPan =
              asCleanString(mut.payload.buyerPan, 30) ||
              asCleanString(mut.payload.companyPanVat, 40);
            const buyerAddress =
              asCleanString(mut.payload.buyerAddress, 140) ||
              asCleanString(mut.payload.companyAddress, 180);

            await runInTransaction(this.mongoConnection, async dbSession => {
              const opts = sessionOpts(dbSession);
              await this.orderModel.create(
                [
                  {
                    tenantId: tenantObj,
                    branchId: branchObj,
                    orderNumber,
                    channel: 'POS (Offline Sync)',
                    serviceType,
                    tableNumber,
                    customerName,
                    buyerPan,
                    buyerAddress,
                    companyName: asCleanString(mut.payload.companyName, 140),
                    companyNumber: asCleanString(mut.payload.companyNumber, 60),
                    companyAddress:
                      asCleanString(mut.payload.companyAddress, 180) || buyerAddress,
                    companyDetailAddress: asCleanString(mut.payload.companyDetailAddress, 260),
                    companyPanVat:
                      asCleanString(mut.payload.companyPanVat, 40) || buyerPan,
                    companyContactPerson: asCleanString(mut.payload.companyContactPerson, 100),
                    companyContactPhone: asCleanString(mut.payload.companyContactPhone, 40),
                    invoiceType:
                      mut.payload.invoiceType === 'ABBREVIATED TAX INVOICE'
                        ? 'ABBREVIATED TAX INVOICE'
                        : 'TAX INVOICE',
                    items,
                    subtotal,
                    discountAmount,
                    taxAmount,
                    tipAmount,
                    totalAmount,
                    paidAmount: totalAmount,
                    paymentMethod,
                    paymentStatus: 'Paid',
                    status: 'Completed',
                    orderStatus: 'Completed',
                    kitchenStatus: 'Queued',
                    isSyncedFromOffline: true,
                    offlineClientId: clientId,
                    cashierName: auth.name,
                  },
                ],
                opts
              );

              await this.paymentModel.create(
                [
                  {
                    tenantId: tenantObj,
                    branchId: branchObj,
                    referenceNumber: `PAY-${Date.now().toString().slice(-6)}`,
                    orderNumber,
                    amount: totalAmount,
                    tipAmount,
                    method: paymentMethod,
                    gateway: 'Offline Terminal Batch',
                    status: 'Captured',
                  },
                ],
                opts
              );

              if (items.length > 0) {
                await this.ticketModel.create(
                  [
                    {
                      tenantId: tenantObj,
                      branchId: branchObj,
                      orderNumber,
                      station: items[0]?.kitchenStation || 'Hot Line',
                      serviceType,
                      tableNumber,
                      items: items.map(i => ({ name: i.name, qty: i.qty, notes: i.notes })),
                      priority: 'Normal',
                      status: 'Queued',
                    },
                  ],
                  opts
                );
              }
            });

            return { id: mut.id, status: 'synced', detail: `Created order ${orderNumber}` };
          } else if (mut.entity === 'table_status') {
            if (!canPerform('tables:write')) {
              return { id: mut.id, status: 'failed', detail: 'Missing tables:write permission' };
            }
            const tableId = asCleanString(mut.payload.tableId, 64);
            const nextStatus = asCleanString(mut.payload.status, 32);
            const branchGuard =
              !auth.hasAllBranchAccess && auth.enforcedBranchId
                ? { branchId: new Types.ObjectId(auth.enforcedBranchId) }
                : {};
            if (Types.ObjectId.isValid(tableId)) {
              const updatedTable = await this.tableModel
                .findOneAndUpdate(
                  { _id: new Types.ObjectId(tableId), tenantId: tenantObj, ...branchGuard },
                  { $set: { status: nextStatus } }
                )
                .exec();
              if (!updatedTable) {
                return { id: mut.id, status: 'failed', detail: 'Table not found in allowed branch' };
              }
            }
            return {
              id: mut.id,
              status: 'synced',
              detail: `Updated table status to ${nextStatus}`,
            };
          } else if (mut.entity === 'inventory_adjust') {
            if (!canPerform('inventory:write')) {
              return { id: mut.id, status: 'failed', detail: 'Missing inventory:write permission' };
            }
            const itemId = asCleanString(mut.payload.itemId, 64);
            const delta = Number(mut.payload.delta) || 0;
            const branchGuard =
              !auth.hasAllBranchAccess && auth.enforcedBranchId
                ? { branchId: new Types.ObjectId(auth.enforcedBranchId) }
                : {};
            if (Types.ObjectId.isValid(itemId)) {
              const item = await this.invModel
                .findOne({ _id: new Types.ObjectId(itemId), tenantId: tenantObj, ...branchGuard })
                .exec();
              if (!item) {
                return { id: mut.id, status: 'failed', detail: 'Inventory item not found in allowed branch' };
              }
              item.currentStock = Math.max(0, Number((item.currentStock + delta).toFixed(2)));
              item.status = item.currentStock <= item.reorderLevel ? 'Low Stock' : 'In Stock';
              await item.save();
            }
            return { id: mut.id, status: 'synced', detail: 'Adjusted inventory stock' };
          } else {
            return { id: mut.id, status: 'skipped', detail: 'Unknown sync entity' };
          }
        } catch (err) {
          return { id: mut.id, status: 'failed', detail: (err as Error).message };
        }
      })
    );

    await this.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'SYNC',
      resource: 'OfflineQueue',
      summary: `Replayed ${mutations.length} offline queued operations (${results.filter(r => r.status === 'synced').length} synced)`,
    });

    return { results, syncedAt: new Date().toISOString() };
  }
}

@Controller('api/governance')
@UseGuards(AuthGuard)
export class GovernanceController {
  constructor(@Inject(GovernanceService) private readonly governanceService: GovernanceService) {}

  @Get('notifications')
  listNotifications(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    return this.governanceService.listNotifications(auth.activeTenantId, query);
  }

  @Patch('notifications/:id/read')
  markRead(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.governanceService.markNotificationRead(auth.activeTenantId, id);
  }

  @Post('notifications/read-all')
  markAllRead(@CurrentUser() auth: AuthenticatedContext) {
    return this.governanceService.markAllNotificationsRead(auth.activeTenantId);
  }

  @Get('audit')
  @RequirePermissions('audit:read')
  listAudit(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    return this.governanceService.listAuditLogs(auth.activeTenantId, query);
  }

  @Get('logs')
  @RequirePermissions('audit:read')
  listLogs(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    return this.governanceService.listSystemLogs(auth.activeTenantId, query);
  }

  @Get('reports')
  @RequirePermissions('reports:read')
  getReport(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const type = asCleanString(query?.type, 50) || 'sales_summary';
    const branchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(query?.branchId, 64);
    return this.governanceService.generateReport(
      auth.activeTenantId,
      type,
      branchId || undefined,
      query,
      true
    );
  }

  @Get('reports/export')
  @RequirePermissions('reports:read')
  async exportCsv(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>,
    @Res() res: Response
  ) {
    const type = asCleanString(query?.type, 50) || 'sales_summary';
    const branchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(query?.branchId, 64);
    const report = await this.governanceService.generateReport(
      auth.activeTenantId,
      type,
      branchId || undefined,
      query,
      false
    );
    const rows = report.rows as Array<Record<string, unknown>>;
    const headers = rows.length > 0 ? Object.keys(rows[0]!) : ['message'];
    const csvLines = [
      headers.join(','),
      ...rows.map(row =>
        headers
          .map(h => {
            const val = String(row[h] ?? '').replaceAll(/"/, '""');
            return `"${val}"`;
          })
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="restroos-${report.reportType}.csv"`
    );
    res.send(csvLines.join('\n'));
  }

  @Post('sync')
  @RequireAnyPermissions('pos:write', 'kitchen:write', 'inventory:write', 'tables:write')
  syncOfflineQueue(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      mutations?: Array<{
        id: string;
        entity: string;
        action: string;
        payload: Record<string, unknown>;
        createdAt: string;
      }>;
    }
  ) {
    const mutations = Array.isArray(body?.mutations) ? body.mutations : [];
    const perms = new Set(auth.permissions ?? []);
    const hasPlatform = auth.isSuperAdmin || perms.has('platform:manage');
    if (
      !hasPlatform &&
      !perms.has('pos:write') &&
      !perms.has('kitchen:write') &&
      !perms.has('inventory:write') &&
      !perms.has('tables:write')
    ) {
      throw new ForbiddenException('Missing offline sync write permissions.');
    }
    return this.governanceService.processOfflineSync(auth, mutations);
  }
}

@Global()
@Module({
  controllers: [GovernanceController, AnalyticsController],
  providers: [GovernanceService],
  exports: [GovernanceService],
})
export class GovernanceModule {}
