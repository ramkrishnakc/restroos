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
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthGuard, type AuthenticatedContext, CurrentUser, RequirePermissions } from '../../common/auth.guard.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  parsePaginationAndSort,
} from '../../common/security.ts';
import {
  CateringEvent,
  DeliveryJob,
  DiningTable,
  FinancialAccount,
  KitchenTicket,
  MarketingCampaign,
  MenuItem,
  PaymentRecord,
  PosOrder,
  ProductionBatch,
  Reservation,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/operations')
@UseGuards(AuthGuard)
export class OperationsController {
  constructor(
    @Inject(getModelToken(MenuItem.name)) private readonly menuModel: Model<MenuItem>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(KitchenTicket.name)) private readonly ticketModel: Model<KitchenTicket>,
    @Inject(getModelToken(DiningTable.name)) private readonly tableModel: Model<DiningTable>,
    @Inject(getModelToken(Reservation.name)) private readonly resModel: Model<Reservation>,
    @Inject(getModelToken(CateringEvent.name)) private readonly cateringModel: Model<CateringEvent>,
    @Inject(getModelToken(ProductionBatch.name)) private readonly batchModel: Model<ProductionBatch>,
    @Inject(getModelToken(DeliveryJob.name)) private readonly deliveryModel: Model<DeliveryJob>,
    @Inject(getModelToken(PaymentRecord.name)) private readonly paymentModel: Model<PaymentRecord>,
    @Inject(getModelToken(FinancialAccount.name)) private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(MarketingCampaign.name)) private readonly campaignModel: Model<MarketingCampaign>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
  ) {}

  @Get('menu')
  async listMenuItems(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['name', 'price', 'stockQty', 'category', 'createdAt']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const itemType = asCleanString(query.itemType, 20);
    if (itemType === 'menu' || itemType === 'retail') filter.itemType = itemType;
    const category = asCleanString(query.category, 60);
    if (category && category !== 'All') filter.category = category;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { sku: rx }, { category: rx }];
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
    return this.menuModel.create({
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
    });
  }

  @Patch('menu/:id')
  @RequirePermissions('pos:write')
  async updateMenuItem(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid item id');
    return this.menuModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      {
        $set: {
          ...(body.price !== undefined ? { price: asPositiveNumber(body.price, 10) } : {}),
          ...(body.stockQty !== undefined ? { stockQty: asPositiveNumber(body.stockQty, 0) } : {}),
          ...(body.isAvailable !== undefined ? { isAvailable: Boolean(body.isAvailable) } : {}),
        },
      },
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

  @Get('orders')
  async listOrders(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['createdAt', 'orderNumber', 'totalAmount', 'status']);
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
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.kitchenStatus = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ orderNumber: rx }, { customerName: rx }, { tableNumber: rx }, { channel: rx }];
    }
    const [items, total] = await Promise.all([
      this.orderModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.orderModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('orders')
  @RequirePermissions('pos:write')
  async createPosOrder(@CurrentUser() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    const branchIdStr = asCleanString(body?.branchId, 64) || auth.branchId;
    if (!branchIdStr || !Types.ObjectId.isValid(branchIdStr)) {
      throw new BadRequestException('Select an active branch before placing an order.');
    }
    const branchObj = new Types.ObjectId(branchIdStr);
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) throw new BadRequestException('Order must include at least one item.');

    const parsedItems = rawItems.map((raw) => {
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

    const subtotal = Number(parsedItems.reduce((acc, i) => acc + i.qty * i.unitPrice, 0).toFixed(2));
    let discountAmount = asPositiveNumber(body?.discountAmount, 0);
    const promoCode = asCleanString(body?.promoCode, 40).toUpperCase();
    if (promoCode) {
      const campaign = await this.campaignModel.findOne({
        tenantId: new Types.ObjectId(auth.activeTenantId),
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

    const taxRate = asPositiveNumber(body?.taxRate, 8.5);
    const taxable = Math.max(0, subtotal - discountAmount);
    const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
    const tipAmount = asPositiveNumber(body?.tipAmount, 0);
    const totalAmount = Number((taxable + taxAmount + tipAmount).toFixed(2));
    const orderNumber = `ORD-${Math.floor(10000 + Math.random() * 89999)}`;
    const serviceType = asCleanString(body?.serviceType, 40) || 'Dine-In';
    const tableNumber = asCleanString(body?.tableNumber, 24);
    const channel = asCleanString(body?.channel, 40) || 'POS';
    const paymentMethod = asCleanString(body?.paymentMethod, 40) || 'Card';

    const order = await this.orderModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: branchObj,
      orderNumber,
      channel,
      serviceType,
      tableNumber,
      customerName: asCleanString(body?.customerName, 80) || 'Walk-In Guest',
      items: parsedItems,
      subtotal,
      discountAmount,
      taxAmount,
      tipAmount,
      totalAmount,
      paymentMethod,
      status: 'Completed',
      kitchenStatus: 'Queued',
      cashierName: auth.name,
    });

    // Deduct stock on menu/retail items
    for (const item of parsedItems) {
      if (Types.ObjectId.isValid(item.menuItemId)) {
        await this.menuModel.findByIdAndUpdate(item.menuItemId, { $inc: { stockQty: -item.qty } }).exec();
      }
    }

    // Create KDS Kitchen Ticket grouped by primary station
    await this.ticketModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: branchObj,
      orderNumber,
      station: parsedItems[0]?.kitchenStation || 'Hot Line',
      serviceType,
      tableNumber,
      items: parsedItems.map((i) => ({ name: i.name, qty: i.qty, notes: i.notes })),
      priority: body?.priority === 'Rush' ? 'Rush' : 'Normal',
      status: 'Queued',
    });

    // Record Payment & Accounting Entry
    await this.paymentModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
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
      { tenantId: new Types.ObjectId(auth.activeTenantId), code: '4000' },
      { $inc: { balance: totalAmount } },
    ).exec();

    if (serviceType === 'Dine-In' && tableNumber) {
      await this.tableModel.findOneAndUpdate(
        { tenantId: new Types.ObjectId(auth.activeTenantId), branchId: branchObj, tableNumber },
        { $set: { status: 'Occupied', currentOrderNumber: orderNumber, currentBillTotal: totalAmount } },
      ).exec();
    }

    if (serviceType === 'Delivery') {
      await this.deliveryModel.create({
        tenantId: new Types.ObjectId(auth.activeTenantId),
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
      summary: `Placed ${channel} ${serviceType} order ${orderNumber} ($${totalAmount.toFixed(2)})`,
    });

    return order;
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

  @Get('kitchen-tickets')
  async listKitchenTickets(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['createdAt', 'priority', 'status', 'station']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const branchId = asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = new Types.ObjectId(branchId);
    const station = asCleanString(query.category, 40);
    if (station && station !== 'All') filter.station = station;
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ orderNumber: rx }, { tableNumber: rx }, { station: rx }];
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
    @Body() body: { status?: 'Queued' | 'Preparing' | 'Ready' | 'Served' },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid ticket id');
    const nextStatus = body?.status ?? 'Preparing';
    const ticket = await this.ticketModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: { status: nextStatus } },
      { new: true },
    ).lean().exec();

    if (ticket) {
      await this.orderModel.updateOne(
        { tenantId: new Types.ObjectId(auth.activeTenantId), orderNumber: ticket.orderNumber },
        { $set: { kitchenStatus: nextStatus } },
      ).exec();
    }
    return ticket;
  }

  @Get('tables')
  async listTables(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['tableNumber', 'zone', 'seats', 'status'], 'tableNumber');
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
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['reservationTime', 'guestName', 'partySize', 'status']);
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
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['eventDate', 'eventName', 'totalValue', 'status']);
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
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['createdAt', 'batchCode', 'productName', 'status']);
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
    });
  }

  @Patch('production/:id')
  @RequirePermissions('production:write')
  async updateProduction(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Planned' | 'In Progress' | 'Completed'; producedQty?: number; wasteQty?: number },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid batch id');
    return this.batchModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      {
        $set: {
          ...(body.status ? { status: body.status } : {}),
          ...(body.producedQty !== undefined ? { producedQty: asPositiveNumber(body.producedQty, 0) } : {}),
          ...(body.wasteQty !== undefined ? { wasteQty: asPositiveNumber(body.wasteQty, 0) } : {}),
        },
      },
      { new: true },
    ).lean().exec();
  }

  @Get('deliveries')
  async listDeliveries(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['createdAt', 'orderNumber', 'etaMinutes', 'status']);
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
  controllers: [OperationsController],
})
export class OperationsModule {}
