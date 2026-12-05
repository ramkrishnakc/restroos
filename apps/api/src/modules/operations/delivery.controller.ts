import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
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
  parsePaginationAndSort,
} from '../../common/security.ts';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  Branch,
  DeliveryDriver,
  DeliveryJob,
  DeliveryPartner,
  PosOrder,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/operations/deliveries')
@UseGuards(AuthGuard)
export class DeliveryController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(DeliveryJob.name)) private readonly deliveryModel: Model<DeliveryJob>,
    @Inject(getModelToken(DeliveryDriver.name)) private readonly driverModel: Model<DeliveryDriver>,
    @Inject(getModelToken(DeliveryPartner.name)) private readonly partnerModel: Model<DeliveryPartner>,
    @Inject(getModelToken(PosOrder.name)) private readonly orderModel: Model<PosOrder>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown) {
    const reqBranch = asCleanString(queryBranchId, 64);
    if (!auth.hasAllBranchAccess && auth.enforcedBranchId) {
      return { branchId: new Types.ObjectId(auth.enforcedBranchId) };
    }
    if (reqBranch && reqBranch !== 'All' && Types.ObjectId.isValid(reqBranch)) {
      return { branchId: new Types.ObjectId(reqBranch) };
    }
    return {};
  }

  @Get('dashboard')
  @RequirePermissions('delivery:read')
  async getDashboard(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') queryBranchId?: string
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const scope = this.branchScope(auth, queryBranchId);

    const [jobs, drivers, partners] = await Promise.all([
      this.deliveryModel.find({ tenantId: tenantObj, ...scope }).sort({ createdAt: -1 }).lean().exec(),
      this.driverModel.find({ tenantId: tenantObj, ...scope }).lean().exec(),
      this.partnerModel.find({ tenantId: tenantObj }).lean().exec(),
    ]);

    const unassigned = jobs.filter(
      (j) => j.status === 'Pending Pickup' || !j.driverId
    ).length;
    const active = jobs.filter((j) =>
      ['Pending Pickup', 'Assigned', 'Picked Up', 'Out for Delivery'].includes(j.status)
    );
    const delivered = jobs.filter((j) => j.status === 'Delivered');
    const failed = jobs.filter((j) => j.status === 'Failed' || j.status === 'Cancelled').length;
    const avgEta =
      active.length > 0
        ? active.reduce((s, j) => s + Number(j.etaMinutes || 20), 0) / active.length
        : 0;
    const deliveryFeeTotal = jobs.reduce((s, j) => s + Number(j.deliveryFee || 0), 0);
    const orderVolumeTotal = jobs.reduce((s, j) => s + Number(j.orderTotal || 0), 0);

    const byPartner = partners.map((p) => {
      const pJobs = jobs.filter((j) => j.provider === p.name || j.partnerId === String(p._id));
      const pDelivered = pJobs.filter((j) => j.status === 'Delivered').length;
      return {
        partnerId: String(p._id),
        name: p.name,
        partnerType: p.partnerType,
        commissionPct: p.commissionPct,
        totalOrders: pJobs.length,
        activeOrders: pJobs.filter((j) => !['Delivered', 'Failed', 'Cancelled'].includes(j.status)).length,
        deliveredOrders: pDelivered,
        status: p.status,
      };
    });

    const stageCounts = [
      'Pending Pickup',
      'Assigned',
      'Picked Up',
      'Out for Delivery',
      'Delivered',
      'Failed',
      'Cancelled',
    ].map((stage) => ({
      stage,
      count: jobs.filter((j) => j.status === stage).length,
    }));

    return {
      summary: {
        totalJobs: jobs.length,
        activeCount: active.length,
        unassignedCount: unassigned,
        deliveredCount: delivered.length,
        failedCount: failed,
        onTimeRate: jobs.length > 0 ? Number((((jobs.length - failed) / jobs.length) * 100).toFixed(1)) : 100,
        avgEtaMinutes: Number(avgEta.toFixed(0)),
        availableDrivers: drivers.filter((d) => d.status === 'Available').length,
        onDeliveryDrivers: drivers.filter((d) => d.status === 'On Delivery').length,
        totalDrivers: drivers.length,
        connectedPartners: partners.filter((p) => p.status === 'Connected' && p.isActive).length,
        deliveryFeeTotal: Number(deliveryFeeTotal.toFixed(2)),
        orderVolumeTotal: Number(orderVolumeTotal.toFixed(2)),
      },
      stageCounts,
      byPartner,
      activeDispatches: active.slice(0, 8),
      drivers,
    };
  }

  @Get('drivers')
  @RequirePermissions('delivery:read')
  async listDrivers(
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
      filter.$or = [{ fullName: rx }, { driverCode: rx }, { phone: rx }, { zone: rx }];
    }
    const items = await this.driverModel.find(filter).sort({ status: 1, fullName: 1 }).lean().exec();
    return { items };
  }

  @Post('drivers')
  @RequirePermissions('delivery:write')
  async createDriver(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const fullName = asCleanString(body?.fullName, 100);
    if (!fullName) throw new BadRequestException('Driver full name is required.');
    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64);
    const branchDoc =
      effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
        ? await this.branchModel.findById(effectiveBranchId).lean().exec()
        : null;

    const allowedVehicles = ['Car', 'E-Bike', 'Motorbike', 'Scooter', 'Van'] as const;
    const rawVehicle = asCleanString(body?.vehicleType, 30);
    const vehicleType = allowedVehicles.includes(rawVehicle as (typeof allowedVehicles)[number])
      ? (rawVehicle as (typeof allowedVehicles)[number])
      : 'Motorbike';

    const driver = await this.driverModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: branchDoc?._id,
      branchName: branchDoc?.name ?? 'Main Branch',
      driverCode:
        asCleanString(body?.driverCode, 20) || `DRV-${Date.now().toString().slice(-4)}`,
      fullName,
      phone: asCleanString(body?.phone, 40),
      email: asCleanString(body?.email, 100),
      vehicleType,
      vehiclePlate: asCleanString(body?.vehiclePlate, 30),
      zone: asCleanString(body?.zone, 80) || 'Central Zone',
      status: 'Available' as const,
      currentLocationLabel: branchDoc?.name ?? 'Main Dispatch Bay',
      isActive: true,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'DeliveryDriver',
      resourceId: driver.driverCode,
      summary: `Onboarded delivery driver ${driver.fullName} (${driver.vehicleType})`,
    });

    return driver;
  }

  @Patch('drivers/:id')
  @RequirePermissions('delivery:write')
  async updateDriver(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid driver id');
    const allowedVehicles = ['Car', 'E-Bike', 'Motorbike', 'Scooter', 'Van'];
    const allowedStatuses = ['Available', 'On Delivery', 'Break', 'Offline'];
    const updates: Record<string, unknown> = {};
    if (body.fullName !== undefined) {
      const n = asCleanString(body.fullName, 100);
      if (!n) throw new BadRequestException('Driver full name cannot be empty.');
      updates.fullName = n;
    }
    if (body.phone !== undefined) updates.phone = asCleanString(body.phone, 40);
    if (body.email !== undefined) updates.email = asCleanString(body.email, 100);
    if (body.vehicleType !== undefined) {
      const vt = asCleanString(body.vehicleType, 30);
      if (!allowedVehicles.includes(vt)) throw new BadRequestException('Invalid vehicle type.');
      updates.vehicleType = vt;
    }
    if (body.vehiclePlate !== undefined) updates.vehiclePlate = asCleanString(body.vehiclePlate, 30);
    if (body.zone !== undefined) updates.zone = asCleanString(body.zone, 80);
    if (body.status !== undefined) {
      const st = asCleanString(body.status, 30);
      if (!allowedStatuses.includes(st)) throw new BadRequestException('Invalid driver status.');
      updates.status = st;
    }
    if (body.currentLocationLabel !== undefined)
      updates.currentLocationLabel = asCleanString(body.currentLocationLabel, 120);
    if (body.isActive !== undefined) updates.isActive = Boolean(body.isActive);

    const updated = await this.driverModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(auth.activeTenantId),
          ...this.branchScope(auth),
        },
        { $set: updates },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Driver not found');
    return updated;
  }

  @Get('partners')
  @RequirePermissions('delivery:read')
  async listPartners(@CurrentUser() auth: AuthenticatedContext) {
    const items = await this.partnerModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
      .sort({ partnerType: 1, name: 1 })
      .lean()
      .exec();
    return { items };
  }

  @Post('partners')
  @RequirePermissions('delivery:write')
  async createPartner(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Partner name is required.');
    const allowedPartnerTypes = ['3P Courier', 'Aggregator', 'Internal Fleet'] as const;
    const rawPartnerType = asCleanString(body?.partnerType, 40);
    const partnerType = allowedPartnerTypes.includes(
      rawPartnerType as (typeof allowedPartnerTypes)[number],
    )
      ? (rawPartnerType as (typeof allowedPartnerTypes)[number])
      : 'Aggregator';

    const partner = await this.partnerModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      partnerCode:
        asCleanString(body?.partnerCode, 20) || `PRT-${Date.now().toString().slice(-4)}`,
      name,
      partnerType,
      commissionPct: Math.min(45, Math.max(0, Number(body?.commissionPct ?? 15))),
      avgPickupMinutes: Math.max(3, asPositiveNumber(body?.avgPickupMinutes, 12)),
      slaMinutes: Math.max(10, asPositiveNumber(body?.slaMinutes, 35)),
      webhookEndpoint: asCleanString(body?.webhookEndpoint, 200),
      supportPhone: asCleanString(body?.supportPhone, 40),
      status: 'Connected' as const,
      isActive: true,
    });
    return partner;
  }

  @Patch('partners/:id')
  @RequirePermissions('delivery:write')
  async updatePartner(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid partner id');
    const allowedPartnerTypes = ['3P Courier', 'Aggregator', 'Internal Fleet'];
    const allowedStatuses = ['Connected', 'Paused', 'Maintenance'];
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const n = asCleanString(body.name, 80);
      if (!n) throw new BadRequestException('Partner name cannot be empty.');
      updates.name = n;
    }
    if (body.partnerType !== undefined) {
      const pt = asCleanString(body.partnerType, 40);
      if (!allowedPartnerTypes.includes(pt)) throw new BadRequestException('Invalid partner type.');
      updates.partnerType = pt;
    }
    if (body.commissionPct !== undefined)
      updates.commissionPct = Math.min(45, Math.max(0, Number(body.commissionPct || 0)));
    if (body.avgPickupMinutes !== undefined)
      updates.avgPickupMinutes = Math.max(3, asPositiveNumber(body.avgPickupMinutes, 12));
    if (body.slaMinutes !== undefined)
      updates.slaMinutes = Math.max(10, asPositiveNumber(body.slaMinutes, 35));
    if (body.supportPhone !== undefined)
      updates.supportPhone = asCleanString(body.supportPhone, 40);
    if (body.status !== undefined) {
      const st = asCleanString(body.status, 30);
      if (!allowedStatuses.includes(st)) throw new BadRequestException('Invalid partner status.');
      updates.status = st;
    }
    if (body.isActive !== undefined) updates.isActive = Boolean(body.isActive);
    if (body.webhookEndpoint !== undefined)
      updates.webhookEndpoint = asCleanString(body.webhookEndpoint, 200);

    const updated = await this.partnerModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: updates },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Delivery partner not found');
    return updated;
  }

  @Get()
  @RequirePermissions('delivery:read')
  async listDeliveries(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'trackingCode',
      'orderNumber',
      'customerName',
      'provider',
      'riderName',
      'etaMinutes',
      'deliveryFee',
      'orderTotal',
      'priority',
      'status',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') {
      filter.status = { $in: ['Pending Pickup', 'Assigned', 'Picked Up', 'Out for Delivery'] };
    } else if (status && status !== 'All') {
      filter.status = status;
    }
    const provider = asCleanString(query.provider, 60);
    if (provider && provider !== 'All') filter.provider = provider;
    const driverId = asCleanString(query.driverId, 64);
    if (driverId && driverId !== 'All') filter.driverId = driverId;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { trackingCode: rx },
        { orderNumber: rx },
        { customerName: rx },
        { riderName: rx },
        { deliveryAddress: rx },
        { provider: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.deliveryModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.deliveryModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post()
  @RequirePermissions('delivery:write')
  async createDeliveryJob(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const customerName = asCleanString(body?.customerName, 100);
    const deliveryAddress = asCleanString(body?.deliveryAddress, 220);
    if (!customerName || !deliveryAddress) {
      throw new BadRequestException('Customer name and delivery address are required.');
    }

    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64);
    const branchDoc =
      effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
        ? await this.branchModel.findById(effectiveBranchId).lean().exec()
        : await this.branchModel
            .findOne({ tenantId: new Types.ObjectId(auth.activeTenantId) })
            .lean()
            .exec();

    const orderNumber =
      asCleanString(body?.orderNumber, 40) || `ORD-DLV-${Date.now().toString().slice(-5)}`;
    const trackingCode = `TRK-${Math.floor(10000 + Math.random() * 89999)}`;

    const job = await this.deliveryModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: branchDoc?._id,
      branchName: branchDoc?.name ?? 'Main Branch',
      trackingCode,
      orderNumber,
      customerName,
      customerPhone: asCleanString(body?.customerPhone, 40),
      pickupAddress:
        asCleanString(body?.pickupAddress, 200) || branchDoc?.address || 'Flagship Kitchen Pass',
      deliveryAddress,
      provider: asCleanString(body?.provider, 60) || 'RestroOS Fleet',
      partnerId: asCleanString(body?.partnerId, 64),
      riderName: 'Pending Assignment',
      etaMinutes: Math.max(5, asPositiveNumber(body?.etaMinutes, 25)),
      deliveryFee: asPositiveNumber(body?.deliveryFee, 4.5),
      orderTotal: asPositiveNumber(body?.orderTotal, 0),
      paymentStatus: asCleanString(body?.paymentStatus, 30) || 'Paid',
      priority: (['Priority', 'Standard', 'VIP'].includes(asCleanString(body?.priority, 20))
        ? asCleanString(body?.priority, 20)
        : 'Standard') as 'Priority' | 'Standard' | 'VIP',
      status: 'Pending Pickup' as const,
      trackingEvents: [
        {
          stage: 'Pending Pickup',
          label: 'Dispatch job created and queued for pickup',
          locationNote: branchDoc?.name ?? 'Main Kitchen',
          actor: auth.name,
          timestamp: new Date(),
        },
      ],
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'DeliveryJob',
      resourceId: job.trackingCode,
      summary: `Created delivery dispatch ${job.trackingCode} (${job.orderNumber}) for ${job.customerName}`,
    });

    return job;
  }

  @Get(':id')
  @RequirePermissions('delivery:read')
  async getDeliveryDetail(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid delivery id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const job = await this.deliveryModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) })
      .lean()
      .exec();
    if (!job) throw new NotFoundException('Delivery job not found');

    const [order, driver, partner] = await Promise.all([
      job.orderNumber
        ? this.orderModel
            .findOne({ tenantId: tenantObj, orderNumber: job.orderNumber })
            .lean()
            .exec()
        : Promise.resolve(null),
      job.driverId && Types.ObjectId.isValid(job.driverId)
        ? this.driverModel.findOne({ _id: new Types.ObjectId(job.driverId), tenantId: tenantObj }).lean().exec()
        : Promise.resolve(null),
      job.partnerId && Types.ObjectId.isValid(job.partnerId)
        ? this.partnerModel.findOne({ _id: new Types.ObjectId(job.partnerId), tenantId: tenantObj }).lean().exec()
        : this.partnerModel.findOne({ tenantId: tenantObj, name: job.provider }).lean().exec(),
    ]);

    return {
      job,
      order,
      driver,
      partner,
    };
  }

  @Post(':id/assign')
  @RequirePermissions('delivery:write')
  async assignDelivery(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      driverId?: string;
      partnerId?: string;
      provider?: string;
      riderName?: string;
      etaMinutes?: number;
      note?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid delivery id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const updated = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const job = await this.deliveryModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          null,
          sOpts
        )
        .exec();
      if (!job) throw new NotFoundException('Delivery job not found');
      if (job.status === 'Delivered' || job.status === 'Cancelled') {
        throw new BadRequestException(`Cannot reassign a ${job.status} delivery.`);
      }

      const previousDriverId = job.driverId;
      let nextDriverName = asCleanString(body?.riderName, 80) || job.riderName;
      let nextDriverPhone = job.riderPhone;
      let nextDriverId = '';

      if (body?.driverId && Types.ObjectId.isValid(body.driverId)) {
        const newDriver = await this.driverModel
          .findOne({ _id: new Types.ObjectId(body.driverId), tenantId: tenantObj }, null, sOpts)
          .exec();
        if (!newDriver) throw new NotFoundException('Selected delivery driver not found');

        if (previousDriverId && previousDriverId !== String(newDriver._id) && Types.ObjectId.isValid(previousDriverId)) {
          const prevDriver = await this.driverModel
            .findOne({ _id: new Types.ObjectId(previousDriverId), tenantId: tenantObj }, null, sOpts)
            .exec();
          if (prevDriver) {
            prevDriver.activeJobCount = Math.max(0, prevDriver.activeJobCount - 1);
            if (prevDriver.activeJobCount === 0 && prevDriver.status === 'On Delivery') {
              prevDriver.status = 'Available';
            }
            await prevDriver.save(sOpts);
          }
        }

        if (previousDriverId !== String(newDriver._id)) {
          newDriver.activeJobCount = Number(newDriver.activeJobCount || 0) + 1;
        }
        newDriver.status = 'On Delivery';
        await newDriver.save(sOpts);

        nextDriverId = String(newDriver._id);
        nextDriverName = newDriver.fullName;
        nextDriverPhone = newDriver.phone;
      }

      let nextPartnerId = job.partnerId;
      let nextProvider = asCleanString(body?.provider, 60) || job.provider;
      if (body?.partnerId && Types.ObjectId.isValid(body.partnerId)) {
        const partnerDoc = await this.partnerModel
          .findOne({ _id: new Types.ObjectId(body.partnerId), tenantId: tenantObj }, null, sOpts)
          .exec();
        if (partnerDoc) {
          nextPartnerId = String(partnerDoc._id);
          nextProvider = partnerDoc.name;
        }
      }

      job.driverId = nextDriverId || job.driverId;
      job.riderName = nextDriverName;
      job.riderPhone = nextDriverPhone;
      job.partnerId = nextPartnerId;
      job.provider = nextProvider;
      if (body?.etaMinutes !== undefined) {
        job.etaMinutes = Math.max(3, asPositiveNumber(body.etaMinutes, job.etaMinutes));
      }
      if (job.status === 'Pending Pickup') {
        job.status = 'Assigned';
      }
      job.assignedAt = new Date();
      job.trackingEvents.push({
        stage: 'Assigned',
        label: `Assigned to ${nextDriverName} via ${nextProvider}`,
        locationNote: asCleanString(body?.note, 140) || job.pickupAddress || 'Dispatch Desk',
        actor: auth.name,
        timestamp: new Date(),
      });

      await job.save(sOpts);
      return job.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'ASSIGN',
      resource: 'DeliveryJob',
      resourceId: updated.trackingCode || id,
      summary: `Assigned delivery ${updated.orderNumber} to ${updated.riderName} (${updated.provider})`,
    });

    return updated;
  }

  @Post(':id/track')
  @RequirePermissions('delivery:write')
  async updateTrackingStage(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      status:
        | 'Pending Pickup'
        | 'Assigned'
        | 'Picked Up'
        | 'Out for Delivery'
        | 'Delivered'
        | 'Failed'
        | 'Cancelled';
      locationNote?: string;
      etaMinutes?: number;
      recipientName?: string;
      proofMethod?: string;
      proofNote?: string;
      failureReason?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid delivery id');
    const allowedStatuses = new Set([
      'Pending Pickup',
      'Assigned',
      'Picked Up',
      'Out for Delivery',
      'Delivered',
      'Failed',
      'Cancelled',
    ]);
    if (!body?.status || !allowedStatuses.has(body.status)) {
      throw new BadRequestException('Valid tracking status is required.');
    }

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const updated = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const job = await this.deliveryModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          null,
          sOpts
        )
        .exec();
      if (!job) throw new NotFoundException('Delivery job not found');

      const wasTerminal = ['Delivered', 'Failed', 'Cancelled'].includes(job.status);
      const isTerminal = ['Delivered', 'Failed', 'Cancelled'].includes(body.status);

      job.status = body.status;
      if (body.etaMinutes !== undefined) {
        job.etaMinutes = Math.max(0, Number(body.etaMinutes || 0));
      }
      if (body.status === 'Picked Up') {
        job.pickedUpAt = job.pickedUpAt ?? new Date();
      }
      if (body.status === 'Out for Delivery') {
        job.pickedUpAt = job.pickedUpAt ?? new Date();
      }
      if (body.status === 'Delivered') {
        job.deliveredAt = new Date();
        job.etaMinutes = 0;
        job.proofOfDelivery = {
          recipientName: asCleanString(body.recipientName, 100) || job.customerName,
          method: asCleanString(body.proofMethod, 60) || 'Handed to Guest',
          note: asCleanString(body.proofNote, 180) || 'Delivered intact',
          timestamp: new Date(),
        };
      }
      if (body.status === 'Failed' || body.status === 'Cancelled') {
        job.failureReason = asCleanString(body.failureReason, 180) || `Marked ${body.status}`;
      }

      job.trackingEvents.push({
        stage: body.status,
        label:
          body.status === 'Delivered'
            ? `Delivered to ${job.proofOfDelivery?.recipientName || job.customerName}`
            : body.status === 'Failed' || body.status === 'Cancelled'
              ? `${body.status}: ${job.failureReason}`
              : `Status updated to ${body.status}`,
        locationNote: asCleanString(body.locationNote, 140) || job.deliveryAddress,
        actor: auth.name,
        timestamp: new Date(),
      });

      await job.save(sOpts);

      if (!wasTerminal && isTerminal && job.driverId && Types.ObjectId.isValid(job.driverId)) {
        const driverDoc = await this.driverModel
          .findOne({ _id: new Types.ObjectId(job.driverId), tenantId: tenantObj }, null, sOpts)
          .exec();
        if (driverDoc) {
          driverDoc.activeJobCount = Math.max(0, Number(driverDoc.activeJobCount || 1) - 1);
          if (body.status === 'Delivered') {
            driverDoc.completedCount = Number(driverDoc.completedCount || 0) + 1;
          }
          if (driverDoc.activeJobCount === 0 && driverDoc.status === 'On Delivery') {
            driverDoc.status = 'Available';
          }
          await driverDoc.save(sOpts);
        }
      }

      if (job.orderNumber) {
        const linkedOrder = await this.orderModel
          .findOne({ tenantId: tenantObj, orderNumber: job.orderNumber }, null, sOpts)
          .exec();
        if (linkedOrder) {
          if (body.status === 'Delivered' && linkedOrder.status !== 'Cancelled') {
            linkedOrder.status = 'Completed';
            linkedOrder.kitchenStatus = 'Served';
            await linkedOrder.save(sOpts);
          } else if (body.status === 'Cancelled') {
            linkedOrder.status = 'Cancelled';
            await linkedOrder.save(sOpts);
          }
        }
      }

      return job.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'TRACK',
      resource: 'DeliveryJob',
      resourceId: updated.trackingCode || id,
      summary: `Updated delivery ${updated.orderNumber} stage to ${updated.status}`,
    });

    return updated;
  }

  @Post(':id/unassign')
  @RequirePermissions('delivery:write')
  async unassignDelivery(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { note?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid delivery id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const updated = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const job = await this.deliveryModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          null,
          sOpts
        )
        .exec();
      if (!job) throw new NotFoundException('Delivery job not found');
      if (['Delivered', 'Cancelled', 'Failed'].includes(job.status)) {
        throw new BadRequestException(`Cannot unassign a ${job.status} delivery.`);
      }

      if (job.driverId && Types.ObjectId.isValid(job.driverId)) {
        const prevDriver = await this.driverModel
          .findOne({ _id: new Types.ObjectId(job.driverId), tenantId: tenantObj }, null, sOpts)
          .exec();
        if (prevDriver) {
          prevDriver.activeJobCount = Math.max(0, Number(prevDriver.activeJobCount || 1) - 1);
          if (prevDriver.activeJobCount === 0 && prevDriver.status === 'On Delivery') {
            prevDriver.status = 'Available';
          }
          await prevDriver.save(sOpts);
        }
      }

      const prevRider = job.riderName;
      job.driverId = '';
      job.riderName = 'Pending Assignment';
      job.riderPhone = '';
      if (job.status === 'Assigned') {
        job.status = 'Pending Pickup';
      }
      job.trackingEvents.push({
        stage: job.status,
        label: `Unassigned courier (${prevRider}) — returned to queue`,
        locationNote: asCleanString(body?.note, 140) || 'Dispatch Desk',
        actor: auth.name,
        timestamp: new Date(),
      });
      await job.save(sOpts);
      return job.toObject();
    });

    return updated;
  }

  @Patch(':id')
  @RequirePermissions('delivery:write')
  async updateDelivery(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      customerName?: string;
      customerPhone?: string;
      deliveryAddress?: string;
      pickupAddress?: string;
      riderName?: string;
      etaMinutes?: number;
      deliveryFee?: number;
      orderTotal?: number;
      priority?: 'Standard' | 'Priority' | 'VIP';
      status?: 'Pending Pickup' | 'Assigned' | 'Picked Up' | 'Out for Delivery' | 'Delivered' | 'Failed' | 'Cancelled';
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid delivery id');
    if (body.status) {
      return this.updateTrackingStage(auth, id, { status: body.status, etaMinutes: body.etaMinutes });
    }
    const updates: Record<string, unknown> = {};
    if (body.customerName !== undefined) {
      const cn = asCleanString(body.customerName, 100);
      if (!cn) throw new BadRequestException('Customer name cannot be empty.');
      updates.customerName = cn;
    }
    if (body.customerPhone !== undefined) updates.customerPhone = asCleanString(body.customerPhone, 40);
    if (body.deliveryAddress !== undefined) {
      const da = asCleanString(body.deliveryAddress, 220);
      if (!da) throw new BadRequestException('Delivery address cannot be empty.');
      updates.deliveryAddress = da;
    }
    if (body.pickupAddress !== undefined) updates.pickupAddress = asCleanString(body.pickupAddress, 200);
    if (body.riderName) updates.riderName = asCleanString(body.riderName, 80);
    if (body.etaMinutes !== undefined)
      updates.etaMinutes = Math.max(3, asPositiveNumber(body.etaMinutes, 20));
    if (body.deliveryFee !== undefined) updates.deliveryFee = Math.max(0, Number(body.deliveryFee || 0));
    if (body.orderTotal !== undefined) updates.orderTotal = Math.max(0, Number(body.orderTotal || 0));
    if (body.priority && ['Standard', 'Priority', 'VIP'].includes(body.priority)) {
      updates.priority = body.priority;
    }

    const updated = await this.deliveryModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          tenantId: new Types.ObjectId(auth.activeTenantId),
          ...this.branchScope(auth),
        },
        { $set: updates },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Delivery job not found');
    return updated;
  }
}
