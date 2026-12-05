import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
  CateringContract,
  CateringEquipment,
  CateringEvent,
  CateringInquiry,
  CateringMenu,
  CateringPackage,
  CateringQuote,
  Employee,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/operations/catering')
@UseGuards(AuthGuard)
export class CateringController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(CateringEvent.name)) private readonly eventModel: Model<CateringEvent>,
    @Inject(getModelToken(CateringInquiry.name)) private readonly inquiryModel: Model<CateringInquiry>,
    @Inject(getModelToken(CateringPackage.name)) private readonly packageModel: Model<CateringPackage>,
    @Inject(getModelToken(CateringMenu.name)) private readonly menuModel: Model<CateringMenu>,
    @Inject(getModelToken(CateringQuote.name)) private readonly quoteModel: Model<CateringQuote>,
    @Inject(getModelToken(CateringContract.name))
    private readonly contractModel: Model<CateringContract>,
    @Inject(getModelToken(CateringEquipment.name))
    private readonly equipmentModel: Model<CateringEquipment>,
    @Inject(getModelToken(Employee.name)) private readonly employeeModel: Model<Employee>,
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
  @RequirePermissions('catering:read')
  async getDashboard(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') queryBranchId?: string
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const scope = this.branchScope(auth, queryBranchId);

    const [events, inquiries, quotes, contracts, equipment, packages, menus] = await Promise.all([
      this.eventModel.find({ tenantId: tenantObj, ...scope }).sort({ eventDate: 1 }).lean().exec(),
      this.inquiryModel.find({ tenantId: tenantObj, ...scope }).sort({ createdAt: -1 }).lean().exec(),
      this.quoteModel.find({ tenantId: tenantObj, ...scope }).sort({ createdAt: -1 }).lean().exec(),
      this.contractModel.find({ tenantId: tenantObj }).sort({ createdAt: -1 }).lean().exec(),
      this.equipmentModel.find({ tenantId: tenantObj }).lean().exec(),
      this.packageModel.find({ tenantId: tenantObj }).lean().exec(),
      this.menuModel.find({ tenantId: tenantObj }).lean().exec(),
    ]);

    const activeEvents = events.filter((e) => e.status !== 'Cancelled');
    const pipelineValue = activeEvents.reduce((s, e) => s + Number(e.totalValue || 0), 0);
    const depositsCollected = activeEvents.reduce((s, e) => s + Number(e.depositPaid || 0), 0);

    let totalBudgetedCost = 0;
    let totalActualCost = 0;
    let openPrepTasks = 0;
    let staffShiftsCount = 0;
    for (const ev of activeEvents) {
      for (const c of ev.costs ?? []) {
        totalBudgetedCost += Number(c.budgetedAmount || 0);
        totalActualCost += Number(c.actualAmount || 0);
      }
      openPrepTasks += (ev.productionTasks ?? []).filter((t) => t.status !== 'Packed').length;
      staffShiftsCount += (ev.staffAssignments ?? []).length;
    }

    const totalEquipUnits = equipment.reduce((s, eq) => s + Number(eq.totalQty || 0), 0);
    const allocatedEquipUnits = equipment.reduce((s, eq) => s + Number(eq.allocatedQty || 0), 0);
    const equipUtilPct =
      totalEquipUnits > 0 ? Number(((allocatedEquipUnits / totalEquipUnits) * 100).toFixed(1)) : 0;

    const grossMarginPct =
      pipelineValue > 0
        ? Number((((pipelineValue - (totalActualCost || totalBudgetedCost)) / pipelineValue) * 100).toFixed(1))
        : 0;

    return {
      summary: {
        totalEvents: events.length,
        upcomingEventsCount: activeEvents.filter((e) => e.status !== 'Completed').length,
        pipelineValue: Number(pipelineValue.toFixed(2)),
        depositsCollected: Number(depositsCollected.toFixed(2)),
        balanceOutstanding: Number(Math.max(0, pipelineValue - depositsCollected).toFixed(2)),
        totalBudgetedCost: Number(totalBudgetedCost.toFixed(2)),
        totalActualCost: Number(totalActualCost.toFixed(2)),
        grossMarginPct,
        openInquiries: inquiries.filter((i) => i.status === 'New' || i.status === 'Qualified').length,
        activeQuotes: quotes.filter((q) => q.status === 'Draft' || q.status === 'Sent' || q.status === 'Accepted').length,
        signedContracts: contracts.filter((c) => c.status === 'Signed' || c.status === 'Completed').length,
        equipmentUtilizationPct: equipUtilPct,
        allocatedEquipUnits,
        totalEquipUnits,
        openPrepTasks,
        staffShiftsCount,
        packagesCount: packages.length,
        menusCount: menus.length,
      },
      upcomingEvents: activeEvents.slice(0, 6),
      recentInquiries: inquiries.slice(0, 5),
      pendingContracts: contracts.filter((c) => c.status !== 'Completed' && c.status !== 'Cancelled').slice(0, 5),
    };
  }

  @Get('modules')
  @RequirePermissions('catering:read')
  async getModulesWorkspace(
    @CurrentUser() auth: AuthenticatedContext,
    @Query('branchId') queryBranchId?: string
  ) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const scope = this.branchScope(auth, queryBranchId);

    const [events, employees, equipment, packages, menus, contracts, inquiries, quotes] =
      await Promise.all([
        this.eventModel.find({ tenantId: tenantObj, ...scope }).sort({ eventDate: 1 }).lean().exec(),
        this.employeeModel
          .find({ tenantId: tenantObj, status: 'Active' })
          .select('fullName departmentName designationTitle')
          .lean()
          .exec(),
        this.equipmentModel.find({ tenantId: tenantObj }).lean().exec(),
        this.packageModel.find({ tenantId: tenantObj }).lean().exec(),
        this.menuModel.find({ tenantId: tenantObj }).lean().exec(),
        this.contractModel.find({ tenantId: tenantObj }).lean().exec(),
        this.inquiryModel.find({ tenantId: tenantObj, ...scope }).lean().exec(),
        this.quoteModel.find({ tenantId: tenantObj, ...scope }).lean().exec(),
      ]);

    const activeEvents = events.filter((e) => e.status !== 'Cancelled');

    const costs: Array<{
      eventId: string;
      eventNumber: string;
      eventName: string;
      eventDate: string;
      eventStatus: string;
      index: number;
      category: string;
      description: string;
      budgetedAmount: number;
      actualAmount: number;
    }> = [];

    const staff: Array<{
      eventId: string;
      eventNumber: string;
      eventName: string;
      eventDate: string;
      index: number;
      employeeId: string;
      staffName: string;
      role: string;
      shiftStart: string;
      shiftEnd: string;
      payRate: number;
      status: string;
    }> = [];

    const production: Array<{
      eventId: string;
      eventNumber: string;
      eventName: string;
      eventDate: string;
      taskCode: string;
      dishOrPrepName: string;
      department: string;
      targetQty: number;
      unit: string;
      dueTime: string;
      assignedChef: string;
      status: string;
    }> = [];

    const logistics: Array<{
      eventId: string;
      eventNumber: string;
      eventName: string;
      clientName: string;
      eventDate: string;
      venueAddress: string;
      guestCount: number;
      eventStatus: string;
      logistics: {
        dispatchVehicle: string;
        driverName: string;
        loadTime: string;
        departureTime: string;
        setupTime: string;
        teardownTime: string;
        routeNotes: string;
        dispatchStatus: string;
      };
    }> = [];

    const equipmentAllocations: Array<{
      eventId: string;
      eventNumber: string;
      eventName: string;
      eventDate: string;
      equipmentId: string;
      itemName: string;
      qty: number;
      status: string;
      rentalFee: number;
    }> = [];

    let budgetedCost = 0;
    let actualCost = 0;
    let totalStaffPayroll = 0;
    let checkedInStaff = 0;
    let prodPacked = 0;

    for (const ev of activeEvents) {
      const evId = String(ev._id);
      (ev.costs ?? []).forEach((c, idx) => {
        budgetedCost += Number(c.budgetedAmount || 0);
        actualCost += Number(c.actualAmount || 0);
        costs.push({
          eventId: evId,
          eventNumber: ev.eventNumber,
          eventName: ev.eventName,
          eventDate: ev.eventDate,
          eventStatus: ev.status,
          index: idx,
          category: c.category,
          description: c.description,
          budgetedAmount: Number(c.budgetedAmount || 0),
          actualAmount: Number(c.actualAmount || 0),
        });
      });

      (ev.staffAssignments ?? []).forEach((st, idx) => {
        totalStaffPayroll += Number(st.payRate || 0);
        if (st.status === 'Checked In') checkedInStaff += 1;
        staff.push({
          eventId: evId,
          eventNumber: ev.eventNumber,
          eventName: ev.eventName,
          eventDate: ev.eventDate,
          index: idx,
          employeeId: st.employeeId || '',
          staffName: st.staffName,
          role: st.role,
          shiftStart: st.shiftStart,
          shiftEnd: st.shiftEnd,
          payRate: Number(st.payRate || 0),
          status: st.status,
        });
      });

      (ev.productionTasks ?? []).forEach((t) => {
        if (t.status === 'Packed') prodPacked += 1;
        production.push({
          eventId: evId,
          eventNumber: ev.eventNumber,
          eventName: ev.eventName,
          eventDate: ev.eventDate,
          taskCode: t.taskCode,
          dishOrPrepName: t.dishOrPrepName,
          department: t.department,
          targetQty: Number(t.targetQty || 0),
          unit: t.unit,
          dueTime: t.dueTime,
          assignedChef: t.assignedChef,
          status: t.status,
        });
      });

      (ev.equipmentAllocations ?? []).forEach((a) => {
        equipmentAllocations.push({
          eventId: evId,
          eventNumber: ev.eventNumber,
          eventName: ev.eventName,
          eventDate: ev.eventDate,
          equipmentId: a.equipmentId,
          itemName: a.itemName,
          qty: Number(a.qty || 0),
          status: a.status,
          rentalFee: Number(a.rentalFee || 0),
        });
      });

      logistics.push({
        eventId: evId,
        eventNumber: ev.eventNumber,
        eventName: ev.eventName,
        clientName: ev.clientName,
        eventDate: ev.eventDate,
        venueAddress: ev.venueAddress || 'Client Venue TBD',
        guestCount: Number(ev.guestCount || 0),
        eventStatus: ev.status,
        logistics: ev.logistics ?? {
          dispatchVehicle: '',
          driverName: '',
          loadTime: '',
          departureTime: '',
          setupTime: '',
          teardownTime: '',
          routeNotes: '',
          dispatchStatus: 'Pending',
        },
      });
    }

    return {
      summary: {
        activeEvents: activeEvents.length,
        budgetedCost: Number(budgetedCost.toFixed(2)),
        actualCost: Number(actualCost.toFixed(2)),
        costVariance: Number((budgetedCost - actualCost).toFixed(2)),
        staffCount: staff.length,
        checkedInStaff,
        totalStaffPayroll: Number(totalStaffPayroll.toFixed(2)),
        prodTotal: production.length,
        prodPacked,
        logisticsTotal: logistics.length,
        logisticsEnRouteOrOnSite: logistics.filter(
          (l) => l.logistics.dispatchStatus === 'En Route' || l.logistics.dispatchStatus === 'On Site'
        ).length,
        equipmentAllocatedUnits: equipment.reduce((s, e) => s + Number(e.allocatedQty || 0), 0),
        equipmentTotalUnits: equipment.reduce((s, e) => s + Number(e.totalQty || 0), 0),
        packagesActive: packages.filter((p) => p.isActive !== false).length,
        menusActive: menus.filter((m) => m.isActive !== false).length,
        contractsSigned: contracts.filter((c) => c.status === 'Signed' || c.status === 'Completed').length,
        openInquiries: inquiries.filter((i) => i.status === 'New' || i.status === 'Qualified').length,
        activeQuotes: quotes.filter((q) => q.status !== 'Declined' && q.status !== 'Converted').length,
      },
      costs,
      staff,
      production,
      logistics,
      equipmentAllocations,
      employees,
    };
  }

  // --- EVENTS LIST & EVENT DETAILS ---

  @Get('events')
  @RequirePermissions('catering:read')
  async listEvents(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'eventDate',
      'eventNumber',
      'eventName',
      'clientName',
      'guestCount',
      'packageName',
      'totalValue',
      'depositPaid',
      'status',
      'createdAt',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { eventNumber: rx },
        { eventName: rx },
        { clientName: rx },
        { packageName: rx },
        { venueAddress: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.eventModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.eventModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  // Backward-compatible alias GET /api/operations/catering
  @Get()
  @RequirePermissions('catering:read')
  listEventsRoot(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    return this.listEvents(auth, query);
  }

  @Post('events')
  @RequirePermissions('catering:write')
  async createEvent(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const eventName = asCleanString(body?.eventName, 140);
    const clientName = asCleanString(body?.clientName, 120);
    if (!eventName || !clientName) {
      throw new BadRequestException('Event and client names are required.');
    }
    const effectiveBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(body?.branchId, 64);

    const created = await this.eventModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId:
        effectiveBranchId && Types.ObjectId.isValid(effectiveBranchId)
          ? new Types.ObjectId(effectiveBranchId)
          : undefined,
      eventNumber: `EVT-${Date.now().toString().slice(-6)}`,
      eventName,
      clientName,
      clientContact: asCleanString(body?.clientContact, 120),
      eventDate: asCleanString(body?.eventDate, 30) || new Date().toISOString().slice(0, 10),
      eventStartTime: asCleanString(body?.eventStartTime, 20) || '18:00',
      eventEndTime: asCleanString(body?.eventEndTime, 20) || '22:00',
      venueAddress: asCleanString(body?.venueAddress, 220),
      guestCount: Math.max(10, asPositiveNumber(body?.guestCount, 50)),
      packageName: asCleanString(body?.packageName, 100) || 'Signature Heritage Banquet',
      menuName: asCleanString(body?.menuName, 100) || '',
      serviceStyle: asCleanString(body?.serviceStyle, 40) || 'Plated',
      coordinatorName: asCleanString(body?.coordinatorName, 80) || auth.name,
      totalValue: asPositiveNumber(body?.totalValue, 3500),
      depositPaid: asPositiveNumber(body?.depositPaid, 0),
      status: asCleanString(body?.status, 30) || 'Confirmed',
      notes: asCleanString(body?.notes, 300),
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'CateringEvent',
      resourceId: created.eventNumber,
      summary: `Scheduled catering event ${created.eventName} for ${created.clientName} (${created.guestCount} guests)`,
    });

    return created;
  }

  @Post()
  @RequirePermissions('catering:write')
  createEventRoot(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    return this.createEvent(auth, body);
  }

  @Get('events/:id')
  @RequirePermissions('catering:read')
  async getEventDetail(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid catering event id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const event = await this.eventModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) })
      .lean()
      .exec();
    if (!event) throw new NotFoundException('Catering event not found');

    const [contract, quote, equipmentCatalog, employees] = await Promise.all([
      event.contractId && Types.ObjectId.isValid(event.contractId)
        ? this.contractModel.findOne({ _id: new Types.ObjectId(event.contractId), tenantId: tenantObj }).lean().exec()
        : this.contractModel.findOne({ tenantId: tenantObj, eventId: String(event._id) }).lean().exec(),
      event.quoteId && Types.ObjectId.isValid(event.quoteId)
        ? this.quoteModel.findOne({ _id: new Types.ObjectId(event.quoteId), tenantId: tenantObj }).lean().exec()
        : Promise.resolve(null),
      this.equipmentModel.find({ tenantId: tenantObj }).lean().exec(),
      this.employeeModel
        .find({ tenantId: tenantObj, status: 'Active' })
        .select('fullName departmentName designationTitle baseMonthlySalary')
        .lean()
        .exec(),
    ]);

    const budgetedCost = (event.costs ?? []).reduce((s, c) => s + Number(c.budgetedAmount || 0), 0);
    const actualCost = (event.costs ?? []).reduce((s, c) => s + Number(c.actualAmount || 0), 0);
    const projectedProfit = Number(event.totalValue || 0) - (actualCost || budgetedCost);
    const marginPct =
      event.totalValue > 0 ? Number(((projectedProfit / event.totalValue) * 100).toFixed(1)) : 0;

    return {
      event,
      contract,
      quote,
      financials: {
        totalValue: event.totalValue,
        depositPaid: event.depositPaid,
        balanceDue: Math.max(0, Number(event.totalValue || 0) - Number(event.depositPaid || 0)),
        budgetedCost: Number(budgetedCost.toFixed(2)),
        actualCost: Number(actualCost.toFixed(2)),
        projectedProfit: Number(projectedProfit.toFixed(2)),
        marginPct,
      },
      equipmentCatalog,
      employees,
    };
  }

  @Patch('events/:id')
  @RequirePermissions('catering:write')
  async updateEvent(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid catering event id');
    const updates: Record<string, unknown> = {};
    if (body.eventName !== undefined) {
      const name = asCleanString(body.eventName, 140);
      if (name) updates.eventName = name;
    }
    if (body.clientName !== undefined) {
      const client = asCleanString(body.clientName, 120);
      if (client) updates.clientName = client;
    }
    if (body.clientContact !== undefined)
      updates.clientContact = asCleanString(body.clientContact, 120);
    if (body.eventDate !== undefined) {
      const dt = asCleanString(body.eventDate, 30);
      if (dt) updates.eventDate = dt;
    }
    if (body.eventStartTime !== undefined)
      updates.eventStartTime = asCleanString(body.eventStartTime, 20);
    if (body.eventEndTime !== undefined)
      updates.eventEndTime = asCleanString(body.eventEndTime, 20);
    if (body.packageName !== undefined)
      updates.packageName = asCleanString(body.packageName, 100);
    if (body.status !== undefined) updates.status = asCleanString(body.status, 30);
    if (body.depositPaid !== undefined)
      updates.depositPaid = Math.max(0, Number(body.depositPaid || 0));
    if (body.guestCount !== undefined)
      updates.guestCount = Math.max(1, asPositiveNumber(body.guestCount, 50));
    if (body.totalValue !== undefined)
      updates.totalValue = Math.max(0, Number(body.totalValue || 0));
    if (body.venueAddress !== undefined) updates.venueAddress = asCleanString(body.venueAddress, 220);
    if (body.menuName !== undefined) updates.menuName = asCleanString(body.menuName, 100);
    if (body.serviceStyle !== undefined) updates.serviceStyle = asCleanString(body.serviceStyle, 40);
    if (body.coordinatorName !== undefined)
      updates.coordinatorName = asCleanString(body.coordinatorName, 80);
    if (body.notes !== undefined) updates.notes = asCleanString(body.notes, 300);

    const updated = await this.eventModel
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
    if (!updated) throw new NotFoundException('Catering event not found');
    return updated;
  }

  @Patch(':id')
  @RequirePermissions('catering:write')
  updateEventRoot(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    return this.updateEvent(auth, id, body);
  }

  // --- EVENT SUB-MODULES: COSTS, EQUIPMENT, STAFF, PRODUCTION, LOGISTICS ---

  @Post('events/:id/costs')
  @RequirePermissions('catering:write')
  async upsertEventCost(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      category: 'Food & Ingredients' | 'Beverage' | 'Labor' | 'Equipment' | 'Logistics' | 'Other';
      description: string;
      budgetedAmount: number;
      actualAmount: number;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');

    event.costs.push({
      category: body.category || 'Other',
      description: asCleanString(body.description, 160) || 'Event expense item',
      budgetedAmount: Math.max(0, Number(body.budgetedAmount || 0)),
      actualAmount: Math.max(0, Number(body.actualAmount || 0)),
    });
    await event.save();
    return event.toObject();
  }

  @Patch('events/:id/costs/:index')
  @RequirePermissions('catering:write')
  async updateEventCost(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('index') indexStr: string,
    @Body()
    body: {
      category?: 'Food & Ingredients' | 'Beverage' | 'Labor' | 'Equipment' | 'Logistics' | 'Other';
      description?: string;
      budgetedAmount?: number;
      actualAmount?: number;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const idx = Number(indexStr);
    if (!Number.isInteger(idx) || idx < 0) throw new BadRequestException('Invalid cost line index');
    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');
    const cost = event.costs[idx];
    if (!cost) throw new NotFoundException('Cost item not found');

    if (body.category) cost.category = body.category;
    if (body.description !== undefined) {
      cost.description = asCleanString(body.description, 160) || cost.description;
    }
    if (body.budgetedAmount !== undefined) {
      cost.budgetedAmount = Math.max(0, Number(body.budgetedAmount || 0));
    }
    if (body.actualAmount !== undefined) {
      cost.actualAmount = Math.max(0, Number(body.actualAmount || 0));
    }
    await event.save();
    return event.toObject();
  }

  @Delete('events/:id/costs/:index')
  @RequirePermissions('catering:write')
  async deleteEventCost(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('index') indexStr: string
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const idx = Number(indexStr);
    if (!Number.isInteger(idx) || idx < 0) throw new BadRequestException('Invalid cost line index');
    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');
    if (!event.costs[idx]) throw new NotFoundException('Cost item not found');
    event.costs.splice(idx, 1);
    await event.save();
    return event.toObject();
  }

  @Post('events/:id/equipment')
  @RequirePermissions('catering:write')
  async allocateEventEquipment(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      equipmentId: string;
      qty: number;
      action?: 'Reserve' | 'Dispatch' | 'Return';
    }
  ) {
    if (!Types.ObjectId.isValid(id) || !Types.ObjectId.isValid(body?.equipmentId)) {
      throw new BadRequestException('Valid event id and equipment id are required.');
    }
    const qty = Math.max(1, Math.round(Number(body.qty || 1)));
    const action = body.action ?? 'Reserve';
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    return runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const event = await this.eventModel
        .findOne(
          { _id: new Types.ObjectId(id), tenantId: tenantObj, ...this.branchScope(auth) },
          null,
          sOpts
        )
        .exec();
      if (!event) throw new NotFoundException('Catering event not found');

      const eq = await this.equipmentModel
        .findOne({ _id: new Types.ObjectId(body.equipmentId), tenantId: tenantObj }, null, sOpts)
        .exec();
      if (!eq) throw new NotFoundException('Catering equipment item not found');

      const existingIdx = event.equipmentAllocations.findIndex(
        (a) => a.equipmentId === String(eq._id) && a.status !== 'Returned'
      );

      if (action === 'Return') {
        if (existingIdx === -1) {
          throw new BadRequestException('No active allocation of this equipment exists on the event.');
        }
        const alloc = event.equipmentAllocations[existingIdx]!;
        const releaseQty = Math.min(alloc.qty, qty);
        eq.allocatedQty = Math.max(0, Number(eq.allocatedQty || 0) - releaseQty);
        alloc.status = 'Returned';
        await eq.save(sOpts);
        await event.save(sOpts);
        return event.toObject();
      }

      const available = Number(eq.totalQty || 0) - Number(eq.allocatedQty || 0);
      if (action === 'Reserve' && qty > available) {
        throw new BadRequestException(
          `Only ${available} units of ${eq.name} are currently available.`
        );
      }

      if (action === 'Dispatch' && existingIdx >= 0) {
        event.equipmentAllocations[existingIdx]!.status = 'Dispatched';
      } else {
        eq.allocatedQty = Number(eq.allocatedQty || 0) + qty;
        event.equipmentAllocations.push({
          equipmentId: String(eq._id),
          itemName: eq.name,
          qty,
          status: action === 'Dispatch' ? 'Dispatched' : 'Reserved',
          rentalFee: Number((qty * Number(eq.unitRentalRate || 0)).toFixed(2)),
        });
      }

      await eq.save(sOpts);
      await event.save(sOpts);
      return event.toObject();
    });
  }

  @Post('events/:id/staff')
  @RequirePermissions('catering:write')
  async assignEventStaff(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      employeeId?: string;
      staffName: string;
      role: string;
      shiftStart: string;
      shiftEnd: string;
      payRate: number;
      status?: 'Scheduled' | 'Confirmed' | 'Checked In';
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const staffName = asCleanString(body?.staffName, 100);
    if (!staffName) throw new BadRequestException('Staff member name is required.');
    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');

    event.staffAssignments.push({
      employeeId: asCleanString(body.employeeId, 64),
      staffName,
      role: asCleanString(body.role, 60) || 'Banquet Server',
      shiftStart: asCleanString(body.shiftStart, 20) || '16:00',
      shiftEnd: asCleanString(body.shiftEnd, 20) || '23:00',
      payRate: Math.max(0, Number(body.payRate || 0)),
      status: body.status || 'Scheduled',
    });
    await event.save();
    return event.toObject();
  }

  @Patch('events/:id/staff/:index')
  @RequirePermissions('catering:write')
  async updateEventStaff(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('index') indexStr: string,
    @Body()
    body: {
      role?: string;
      shiftStart?: string;
      shiftEnd?: string;
      payRate?: number;
      status?: 'Scheduled' | 'Confirmed' | 'Checked In';
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const idx = Number(indexStr);
    if (!Number.isInteger(idx) || idx < 0) throw new BadRequestException('Invalid staff index');
    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');
    const st = event.staffAssignments[idx];
    if (!st) throw new NotFoundException('Staff assignment not found');

    if (body.status && ['Scheduled', 'Confirmed', 'Checked In'].includes(body.status)) {
      st.status = body.status;
    }
    if (body.role !== undefined) st.role = asCleanString(body.role, 60) || st.role;
    if (body.shiftStart !== undefined) st.shiftStart = asCleanString(body.shiftStart, 20) || st.shiftStart;
    if (body.shiftEnd !== undefined) st.shiftEnd = asCleanString(body.shiftEnd, 20) || st.shiftEnd;
    if (body.payRate !== undefined) st.payRate = Math.max(0, Number(body.payRate || 0));

    await event.save();
    return event.toObject();
  }

  @Delete('events/:id/staff/:index')
  @RequirePermissions('catering:write')
  async deleteEventStaff(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('index') indexStr: string
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const idx = Number(indexStr);
    if (!Number.isInteger(idx) || idx < 0) throw new BadRequestException('Invalid staff index');
    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');
    if (!event.staffAssignments[idx]) throw new NotFoundException('Staff assignment not found');
    event.staffAssignments.splice(idx, 1);
    await event.save();
    return event.toObject();
  }

  @Post('events/:id/production')
  @RequirePermissions('catering:write')
  async upsertEventProductionTask(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      taskCode?: string;
      dishOrPrepName: string;
      department?: string;
      targetQty: number;
      unit?: string;
      dueTime?: string;
      assignedChef?: string;
      status?: 'Pending' | 'In Prep' | 'Ready' | 'Packed';
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const dishOrPrepName = asCleanString(body?.dishOrPrepName, 120);
    if (!dishOrPrepName) throw new BadRequestException('Dish or prep task name is required.');

    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');

    const code = asCleanString(body.taskCode, 24);
    const existing = code
      ? event.productionTasks.find((t) => t.taskCode === code)
      : undefined;

    if (existing) {
      if (body.status) existing.status = body.status;
      if (body.assignedChef) existing.assignedChef = asCleanString(body.assignedChef, 80);
      if (body.targetQty) existing.targetQty = asPositiveNumber(body.targetQty, existing.targetQty);
    } else {
      event.productionTasks.push({
        taskCode: code || `PREP-${Date.now().toString().slice(-4)}`,
        dishOrPrepName,
        department: asCleanString(body.department, 60) || 'Banquet Kitchen',
        targetQty: Math.max(1, asPositiveNumber(body.targetQty, event.guestCount || 50)),
        unit: asCleanString(body.unit, 20) || 'portions',
        dueTime: asCleanString(body.dueTime, 40) || `${event.eventDate} 14:00`,
        assignedChef: asCleanString(body.assignedChef, 80) || 'Executive Chef',
        status: body.status || 'Pending',
      });
    }
    await event.save();
    return event.toObject();
  }

  @Delete('events/:id/production/:taskCode')
  @RequirePermissions('catering:write')
  async deleteEventProductionTask(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Param('taskCode') taskCode: string
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');
    const idx = event.productionTasks.findIndex((t) => t.taskCode === taskCode);
    if (idx === -1) throw new NotFoundException('Production task not found');
    event.productionTasks.splice(idx, 1);
    await event.save();
    return event.toObject();
  }

  @Patch('events/:id/logistics')
  @RequirePermissions('catering:write')
  async updateEventLogistics(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      dispatchVehicle?: string;
      driverName?: string;
      loadTime?: string;
      departureTime?: string;
      setupTime?: string;
      teardownTime?: string;
      routeNotes?: string;
      dispatchStatus?: 'Pending' | 'Loading' | 'En Route' | 'On Site' | 'Returned';
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid event id');
    const event = await this.eventModel
      .findOne({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(auth.activeTenantId),
        ...this.branchScope(auth),
      })
      .exec();
    if (!event) throw new NotFoundException('Event not found');

    const cur = event.logistics ?? {
      dispatchVehicle: '',
      driverName: '',
      loadTime: '',
      departureTime: '',
      setupTime: '',
      teardownTime: '',
      routeNotes: '',
      dispatchStatus: 'Pending' as const,
    };

    event.logistics = {
      dispatchVehicle:
        body.dispatchVehicle !== undefined
          ? asCleanString(body.dispatchVehicle, 100)
          : cur.dispatchVehicle,
      driverName:
        body.driverName !== undefined ? asCleanString(body.driverName, 80) : cur.driverName,
      loadTime: body.loadTime !== undefined ? asCleanString(body.loadTime, 20) : cur.loadTime,
      departureTime:
        body.departureTime !== undefined
          ? asCleanString(body.departureTime, 20)
          : cur.departureTime,
      setupTime: body.setupTime !== undefined ? asCleanString(body.setupTime, 20) : cur.setupTime,
      teardownTime:
        body.teardownTime !== undefined ? asCleanString(body.teardownTime, 20) : cur.teardownTime,
      routeNotes:
        body.routeNotes !== undefined ? asCleanString(body.routeNotes, 220) : cur.routeNotes,
      dispatchStatus: body.dispatchStatus || cur.dispatchStatus || 'Pending',
    };

    await event.save();
    return event.toObject();
  }

  // --- INQUIRIES ---

  @Get('inquiries')
  @RequirePermissions('catering:read')
  async listInquiries(@CurrentUser() auth: AuthenticatedContext) {
    const items = await this.inquiryModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId), ...this.branchScope(auth) })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return { items };
  }

  @Post('inquiries')
  @RequirePermissions('catering:write')
  async createInquiry(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const clientName = asCleanString(body?.clientName, 120);
    if (!clientName) throw new BadRequestException('Client name is required.');
    return this.inquiryModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      inquiryNumber: `INQ-${Date.now().toString().slice(-6)}`,
      clientName,
      organization: asCleanString(body?.organization, 120),
      contactEmail: asCleanString(body?.contactEmail, 120),
      contactPhone: asCleanString(body?.contactPhone, 40),
      eventType: asCleanString(body?.eventType, 80) || 'Corporate Banquet',
      eventDate: asCleanString(body?.eventDate, 30) || new Date().toISOString().slice(0, 10),
      venuePreference: asCleanString(body?.venuePreference, 160),
      estimatedGuests: Math.max(10, asPositiveNumber(body?.estimatedGuests, 60)),
      estimatedBudget: asPositiveNumber(body?.estimatedBudget, 4000),
      dietaryNotes: asCleanString(body?.dietaryNotes, 220),
      assignedCoordinator: asCleanString(body?.assignedCoordinator, 80) || auth.name,
      status: 'New',
      notes: asCleanString(body?.notes, 240),
    });
  }

  @Patch('inquiries/:id')
  @RequirePermissions('catering:write')
  async updateInquiry(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid inquiry id');
    const updates: Record<string, unknown> = {};
    if (body.clientName !== undefined) {
      const val = asCleanString(body.clientName, 120);
      if (val) updates.clientName = val;
    }
    if (body.organization !== undefined) updates.organization = asCleanString(body.organization, 120);
    if (body.contactEmail !== undefined) updates.contactEmail = asCleanString(body.contactEmail, 120);
    if (body.contactPhone !== undefined) updates.contactPhone = asCleanString(body.contactPhone, 40);
    if (body.eventType !== undefined) updates.eventType = asCleanString(body.eventType, 80);
    if (body.eventDate !== undefined) updates.eventDate = asCleanString(body.eventDate, 30);
    if (body.venuePreference !== undefined)
      updates.venuePreference = asCleanString(body.venuePreference, 160);
    if (body.estimatedGuests !== undefined)
      updates.estimatedGuests = Math.max(10, asPositiveNumber(body.estimatedGuests, 50));
    if (body.estimatedBudget !== undefined)
      updates.estimatedBudget = Math.max(0, Number(body.estimatedBudget || 0));
    if (body.dietaryNotes !== undefined) updates.dietaryNotes = asCleanString(body.dietaryNotes, 220);
    if (body.assignedCoordinator !== undefined)
      updates.assignedCoordinator = asCleanString(body.assignedCoordinator, 80);
    if (
      body.status &&
      ['New', 'Qualified', 'Quoted', 'Converted', 'Archived'].includes(
        asCleanString(body.status, 30)
      )
    ) {
      updates.status = asCleanString(body.status, 30);
    }
    if (body.notes !== undefined) updates.notes = asCleanString(body.notes, 240);

    const updated = await this.inquiryModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: updates },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Inquiry not found');
    return updated;
  }

  @Post('inquiries/:id/convert-quote')
  @RequirePermissions('catering:write')
  async convertInquiryToQuote(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { packageId?: string; menuId?: string; taxRate?: number }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid inquiry id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    return runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const inquiry = await this.inquiryModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, null, sOpts)
        .exec();
      if (!inquiry) throw new NotFoundException('Inquiry not found');

      const pkg =
        body?.packageId && Types.ObjectId.isValid(body.packageId)
          ? await this.packageModel.findOne({ _id: new Types.ObjectId(body.packageId), tenantId: tenantObj }, null, sOpts).exec()
          : await this.packageModel.findOne({ tenantId: tenantObj, isActive: true }, null, sOpts).exec();

      const menu =
        body?.menuId && Types.ObjectId.isValid(body.menuId)
          ? await this.menuModel.findOne({ _id: new Types.ObjectId(body.menuId), tenantId: tenantObj }, null, sOpts).exec()
          : await this.menuModel.findOne({ tenantId: tenantObj, isActive: true }, null, sOpts).exec();

      const guests = Math.max(10, inquiry.estimatedGuests || 50);
      const unitPrice = pkg?.pricePerGuest ?? 55;
      const unitCost = pkg?.costPerGuest ?? 20;
      const subtotal = Number((guests * unitPrice).toFixed(2));
      const estimatedCost = Number((guests * unitCost).toFixed(2));
      const taxRate = body?.taxRate !== undefined ? Number(body.taxRate) : 13;
      const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
      const totalQuoteValue = Number((subtotal + taxAmount).toFixed(2));
      const projectedMarginPct =
        subtotal > 0 ? Number((((subtotal - estimatedCost) / subtotal) * 100).toFixed(1)) : 0;

      const [quote] = await this.quoteModel.create(
        [
          {
            tenantId: tenantObj,
            branchId: inquiry.branchId,
            quoteNumber: `QT-${Date.now().toString().slice(-6)}`,
            inquiryId: String(inquiry._id),
            clientName: inquiry.organization
              ? `${inquiry.clientName} — ${inquiry.organization}`
              : inquiry.clientName,
            contactEmail: inquiry.contactEmail,
            eventName: `${inquiry.eventType} (${inquiry.clientName})`,
            eventDate: inquiry.eventDate,
            venueAddress: inquiry.venuePreference || 'Client Venue TBD',
            guestCount: guests,
            packageId: pkg ? String(pkg._id) : '',
            packageName: pkg?.name ?? 'Signature Banquet',
            menuId: menu ? String(menu._id) : '',
            menuName: menu?.name ?? '',
            lineItems: [
              {
                category: 'Package & Menu',
                description: `${pkg?.name ?? 'Catering Package'} (${guests} guests)`,
                qty: guests,
                unitPrice,
                unitCost,
                totalPrice: subtotal,
                totalCost: estimatedCost,
              },
            ],
            subtotal,
            taxRate,
            taxAmount,
            totalQuoteValue,
            estimatedCost,
            projectedMarginPct,
            validUntil: inquiry.eventDate,
            status: 'Draft',
            notes: inquiry.dietaryNotes || inquiry.notes,
          },
        ],
        sOpts
      );

      inquiry.status = 'Quoted';
      await inquiry.save(sOpts);
      return quote!.toObject();
    });
  }

  // --- QUOTES ---

  @Get('quotes')
  @RequirePermissions('catering:read')
  async listQuotes(@CurrentUser() auth: AuthenticatedContext) {
    const items = await this.quoteModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId), ...this.branchScope(auth) })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return { items };
  }

  @Post('quotes')
  @RequirePermissions('catering:write')
  async createQuote(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const clientName = asCleanString(body?.clientName, 120);
    const eventName = asCleanString(body?.eventName, 140);
    if (!clientName || !eventName) {
      throw new BadRequestException('Client name and event name are required.');
    }

    const rawLines = Array.isArray(body?.lineItems) ? body.lineItems : [];
    const lineItems = rawLines.map((l: Record<string, unknown>) => {
      const qty = Math.max(1, Number(l.qty || 1));
      const unitPrice = Math.max(0, Number(l.unitPrice || 0));
      const unitCost = Math.max(0, Number(l.unitCost || 0));
      return {
        category: asCleanString(l.category, 50) || 'Package & Menu',
        description: asCleanString(l.description, 160) || 'Catering service item',
        qty,
        unitPrice,
        unitCost,
        totalPrice: Number((qty * unitPrice).toFixed(2)),
        totalCost: Number((qty * unitCost).toFixed(2)),
      };
    });

    const subtotal =
      lineItems.length > 0
        ? lineItems.reduce((s, l) => s + l.totalPrice, 0)
        : asPositiveNumber(body?.subtotal, 4000);
    const estimatedCost =
      lineItems.length > 0
        ? lineItems.reduce((s, l) => s + l.totalCost, 0)
        : Number((subtotal * 0.38).toFixed(2));
    const taxRate = body?.taxRate !== undefined ? Number(body.taxRate) : 13;
    const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
    const totalQuoteValue = Number((subtotal + taxAmount).toFixed(2));
    const projectedMarginPct =
      subtotal > 0 ? Number((((subtotal - estimatedCost) / subtotal) * 100).toFixed(1)) : 0;

    return this.quoteModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      quoteNumber: `QT-${Date.now().toString().slice(-6)}`,
      clientName,
      contactEmail: asCleanString(body?.contactEmail, 120),
      eventName,
      eventDate: asCleanString(body?.eventDate, 30) || new Date().toISOString().slice(0, 10),
      venueAddress: asCleanString(body?.venueAddress, 200),
      guestCount: Math.max(10, asPositiveNumber(body?.guestCount, 50)),
      packageName: asCleanString(body?.packageName, 100) || 'Signature Heritage Banquet',
      menuName: asCleanString(body?.menuName, 100),
      lineItems,
      subtotal: Number(subtotal.toFixed(2)),
      taxRate,
      taxAmount,
      totalQuoteValue,
      estimatedCost: Number(estimatedCost.toFixed(2)),
      projectedMarginPct,
      validUntil: asCleanString(body?.validUntil, 30) || new Date().toISOString().slice(0, 10),
      status: (['Draft', 'Sent', 'Accepted', 'Declined', 'Converted'].includes(
        asCleanString(body?.status, 30),
      )
        ? asCleanString(body?.status, 30)
        : 'Draft') as 'Draft' | 'Sent' | 'Accepted' | 'Declined' | 'Converted',
      notes: asCleanString(body?.notes, 240),
    });
  }

  @Patch('quotes/:id')
  @RequirePermissions('catering:write')
  async updateQuote(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid quote id');
    const existing = await this.quoteModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    if (!existing) throw new NotFoundException('Quote not found');

    if (body.clientName !== undefined) {
      const c = asCleanString(body.clientName, 120);
      if (c) existing.clientName = c;
    }
    if (body.contactEmail !== undefined) existing.contactEmail = asCleanString(body.contactEmail, 120);
    if (body.eventName !== undefined) {
      const e = asCleanString(body.eventName, 140);
      if (e) existing.eventName = e;
    }
    if (body.eventDate !== undefined) existing.eventDate = asCleanString(body.eventDate, 30);
    if (body.venueAddress !== undefined) existing.venueAddress = asCleanString(body.venueAddress, 200);
    if (body.guestCount !== undefined) {
      existing.guestCount = Math.max(10, asPositiveNumber(body.guestCount, existing.guestCount));
    }
    if (body.packageName !== undefined) existing.packageName = asCleanString(body.packageName, 100);
    if (body.menuName !== undefined) existing.menuName = asCleanString(body.menuName, 100);
    if (body.validUntil !== undefined) existing.validUntil = asCleanString(body.validUntil, 30);
    if (
      body.status &&
      ['Draft', 'Sent', 'Accepted', 'Declined', 'Converted'].includes(
        asCleanString(body.status, 30)
      )
    ) {
      existing.status = asCleanString(body.status, 30) as
        | 'Draft'
        | 'Sent'
        | 'Accepted'
        | 'Declined'
        | 'Converted';
    }
    if (body.notes !== undefined) existing.notes = asCleanString(body.notes, 240);

    let recalc = false;
    if (Array.isArray(body.lineItems)) {
      existing.lineItems = body.lineItems.map((l: Record<string, unknown>) => {
        const qty = Math.max(1, Number(l.qty || 1));
        const unitPrice = Math.max(0, Number(l.unitPrice || 0));
        const unitCost = Math.max(0, Number(l.unitCost || 0));
        return {
          category: asCleanString(l.category, 50) || 'Package & Menu',
          description: asCleanString(l.description, 160) || 'Catering service item',
          qty,
          unitPrice,
          unitCost,
          totalPrice: Number((qty * unitPrice).toFixed(2)),
          totalCost: Number((qty * unitCost).toFixed(2)),
        };
      });
      recalc = true;
    }
    if (body.taxRate !== undefined) {
      existing.taxRate = Math.max(0, Number(body.taxRate || 0));
      recalc = true;
    }
    if (recalc) {
      const subtotal = existing.lineItems.reduce((s, l) => s + Number(l.totalPrice || 0), 0);
      const estimatedCost = existing.lineItems.reduce((s, l) => s + Number(l.totalCost || 0), 0);
      const taxAmount = Number(((subtotal * existing.taxRate) / 100).toFixed(2));
      existing.subtotal = Number(subtotal.toFixed(2));
      existing.taxAmount = taxAmount;
      existing.totalQuoteValue = Number((subtotal + taxAmount).toFixed(2));
      existing.estimatedCost = Number(estimatedCost.toFixed(2));
      existing.projectedMarginPct =
        subtotal > 0 ? Number((((subtotal - estimatedCost) / subtotal) * 100).toFixed(1)) : 0;
    }

    await existing.save();
    return existing.toObject();
  }

  @Post('quotes/:id/convert-event')
  @RequirePermissions('catering:write')
  async convertQuoteToEvent(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid quote id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const result = await runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const quote = await this.quoteModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, null, sOpts)
        .exec();
      if (!quote) throw new NotFoundException('Catering quote not found');
      if (quote.status === 'Converted' && quote.convertedEventId) {
        throw new BadRequestException('This quote has already been converted to an event.');
      }

      const [eventDoc] = await this.eventModel.create(
        [
          {
            tenantId: tenantObj,
            branchId: quote.branchId,
            eventNumber: `EVT-${Date.now().toString().slice(-6)}`,
            eventName: quote.eventName,
            clientName: quote.clientName,
            clientContact: quote.contactEmail,
            eventDate: quote.eventDate,
            eventStartTime: '18:00',
            eventEndTime: '22:30',
            venueAddress: quote.venueAddress,
            guestCount: quote.guestCount,
            packageName: quote.packageName,
            menuName: quote.menuName,
            serviceStyle: 'Plated',
            coordinatorName: auth.name,
            quoteId: String(quote._id),
            totalValue: quote.totalQuoteValue,
            depositPaid: 0,
            status: 'Confirmed',
            costs: [
              {
                category: 'Food & Ingredients',
                description: `Estimated cost from quote ${quote.quoteNumber}`,
                budgetedAmount: quote.estimatedCost,
                actualAmount: 0,
              },
            ],
            notes: quote.notes,
          },
        ],
        sOpts
      );

      const depositReq = Number((quote.totalQuoteValue * 0.3).toFixed(2));
      const [contractDoc] = await this.contractModel.create(
        [
          {
            tenantId: tenantObj,
            contractNumber: `CTR-${Date.now().toString().slice(-6)}`,
            eventId: String(eventDoc!._id),
            quoteId: String(quote._id),
            eventName: quote.eventName,
            clientName: quote.clientName,
            eventDate: quote.eventDate,
            contractValue: quote.totalQuoteValue,
            depositRequired: depositReq,
            depositPaid: 0,
            status: 'Sent for Signature',
          },
        ],
        sOpts
      );

      eventDoc!.contractId = String(contractDoc!._id);
      await eventDoc!.save(sOpts);

      quote.status = 'Converted';
      quote.convertedEventId = String(eventDoc!._id);
      await quote.save(sOpts);

      if (quote.inquiryId && Types.ObjectId.isValid(quote.inquiryId)) {
        const inq = await this.inquiryModel
          .findOne({ _id: new Types.ObjectId(quote.inquiryId), tenantId: tenantObj }, null, sOpts)
          .exec();
        if (inq) {
          inq.status = 'Converted';
          await inq.save(sOpts);
        }
      }

      return { event: eventDoc!.toObject(), contract: contractDoc!.toObject() };
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CONVERT',
      resource: 'CateringQuote',
      resourceId: result.event.eventNumber,
      summary: `Converted quote to event ${result.event.eventName} and draft contract ${result.contract.contractNumber}`,
    });

    return result;
  }

  // --- CONTRACTS ---

  @Get('contracts')
  @RequirePermissions('catering:read')
  async listContracts(@CurrentUser() auth: AuthenticatedContext) {
    const items = await this.contractModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return { items };
  }

  @Post('contracts')
  @RequirePermissions('catering:write')
  async createContract(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const eventName = asCleanString(body?.eventName, 140);
    const clientName = asCleanString(body?.clientName, 120);
    if (!eventName || !clientName) {
      throw new BadRequestException('Event name and client name are required.');
    }
    const contractValue = asPositiveNumber(body?.contractValue, 5000);
    return this.contractModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      contractNumber: `CTR-${Date.now().toString().slice(-6)}`,
      eventId: asCleanString(body?.eventId, 64),
      eventName,
      clientName,
      eventDate: asCleanString(body?.eventDate, 30) || new Date().toISOString().slice(0, 10),
      contractValue,
      depositRequired: asPositiveNumber(body?.depositRequired, Math.round(contractValue * 0.3)),
      depositPaid: asPositiveNumber(body?.depositPaid, 0),
      termsSummary: asCleanString(body?.termsSummary, 240),
      cancellationPolicy: asCleanString(body?.cancellationPolicy, 240),
      status: 'Draft',
    });
  }

  @Patch('contracts/:id')
  @RequirePermissions('catering:write')
  async updateContract(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      status?: 'Draft' | 'Sent for Signature' | 'Signed' | 'Completed' | 'Cancelled';
      signedByClient?: string;
      depositPaid?: number;
      termsSummary?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid contract id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    return runInTransaction(this.mongoConnection, async (dbSession) => {
      const sOpts = sessionOpts(dbSession);
      const contract = await this.contractModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, null, sOpts)
        .exec();
      if (!contract) throw new NotFoundException('Contract not found');

      if (body.status) contract.status = body.status;
      if (body.signedByClient !== undefined) {
        contract.signedByClient = asCleanString(body.signedByClient, 120);
        if (contract.signedByClient && !contract.signedAt) {
          contract.signedAt = new Date();
          if (contract.status === 'Draft' || contract.status === 'Sent for Signature') {
            contract.status = 'Signed';
          }
        }
      }
      if (body.depositPaid !== undefined) {
        contract.depositPaid = Math.max(0, Number(body.depositPaid || 0));
      }
      if (body.termsSummary !== undefined) {
        contract.termsSummary = asCleanString(body.termsSummary, 240);
      }
      await contract.save(sOpts);

      if (contract.eventId && Types.ObjectId.isValid(contract.eventId)) {
        const linkedEvent = await this.eventModel
          .findOne({ _id: new Types.ObjectId(contract.eventId), tenantId: tenantObj }, null, sOpts)
          .exec();
        if (linkedEvent && body.depositPaid !== undefined) {
          linkedEvent.depositPaid = contract.depositPaid;
          await linkedEvent.save(sOpts);
        }
      }

      return contract.toObject();
    });
  }

  // --- PACKAGES ---

  @Get('packages')
  @RequirePermissions('catering:read')
  async listPackages(@CurrentUser() auth: AuthenticatedContext) {
    const items = await this.packageModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
      .sort({ pricePerGuest: 1 })
      .lean()
      .exec();
    return { items };
  }

  @Post('packages')
  @RequirePermissions('catering:write')
  async createPackage(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Package name is required.');
    return this.packageModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      packageCode:
        asCleanString(body?.packageCode, 20) || `PKG-${Date.now().toString().slice(-4)}`,
      name,
      tier: (['Essential', 'Executive', 'Royal', 'Signature'].includes(
        asCleanString(body?.tier, 30),
      )
        ? asCleanString(body?.tier, 30)
        : 'Signature') as 'Essential' | 'Executive' | 'Royal' | 'Signature',
      pricePerGuest: asPositiveNumber(body?.pricePerGuest, 55),
      costPerGuest: asPositiveNumber(body?.costPerGuest, 20),
      minGuests: Math.max(10, asPositiveNumber(body?.minGuests, 25)),
      serviceStyle: (['Buffet', 'Cocktail & Canapés', 'Family Style', 'Plated'].includes(
        asCleanString(body?.serviceStyle, 40),
      )
        ? asCleanString(body?.serviceStyle, 40)
        : 'Plated') as 'Buffet' | 'Cocktail & Canapés' | 'Family Style' | 'Plated',
      includedCourses: Array.isArray(body?.includedCourses)
        ? body.includedCourses.map((c) => asCleanString(c, 80)).filter(Boolean)
        : [],
      includedEquipment: Array.isArray(body?.includedEquipment)
        ? body.includedEquipment.map((c) => asCleanString(c, 80)).filter(Boolean)
        : [],
      staffRatioGuestsPerServer: Math.max(5, asPositiveNumber(body?.staffRatioGuestsPerServer, 15)),
      description: asCleanString(body?.description, 240),
      isActive: true,
    });
  }

  @Patch('packages/:id')
  @RequirePermissions('catering:write')
  async updatePackage(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid package id');
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const name = asCleanString(body.name, 100);
      if (name) updates.name = name;
    }
    if (
      body.tier &&
      ['Essential', 'Executive', 'Royal', 'Signature'].includes(asCleanString(body.tier, 30))
    ) {
      updates.tier = asCleanString(body.tier, 30);
    }
    if (body.pricePerGuest !== undefined)
      updates.pricePerGuest = Math.max(0, Number(body.pricePerGuest || 0));
    if (body.costPerGuest !== undefined)
      updates.costPerGuest = Math.max(0, Number(body.costPerGuest || 0));
    if (body.minGuests !== undefined)
      updates.minGuests = Math.max(5, asPositiveNumber(body.minGuests, 25));
    if (
      body.serviceStyle &&
      ['Buffet', 'Cocktail & Canapés', 'Family Style', 'Plated'].includes(
        asCleanString(body.serviceStyle, 40)
      )
    ) {
      updates.serviceStyle = asCleanString(body.serviceStyle, 40);
    }
    if (Array.isArray(body.includedCourses)) {
      updates.includedCourses = body.includedCourses.map((c) => asCleanString(c, 80)).filter(Boolean);
    }
    if (Array.isArray(body.includedEquipment)) {
      updates.includedEquipment = body.includedEquipment
        .map((c) => asCleanString(c, 80))
        .filter(Boolean);
    }
    if (body.staffRatioGuestsPerServer !== undefined) {
      updates.staffRatioGuestsPerServer = Math.max(
        5,
        asPositiveNumber(body.staffRatioGuestsPerServer, 15)
      );
    }
    if (body.description !== undefined) updates.description = asCleanString(body.description, 240);
    if (typeof body.isActive === 'boolean') updates.isActive = body.isActive;

    const updated = await this.packageModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: updates },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Catering package not found');
    return updated;
  }

  // --- CATERING MENUS ---

  @Get('menus')
  @RequirePermissions('catering:read')
  async listMenus(@CurrentUser() auth: AuthenticatedContext) {
    const items = await this.menuModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
      .sort({ name: 1 })
      .lean()
      .exec();
    return { items };
  }

  @Post('menus')
  @RequirePermissions('catering:write')
  async createMenu(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Catering menu name is required.');
    const items = Array.isArray(body?.items)
      ? body.items.map((it: Record<string, unknown>) => ({
          name: asCleanString(it.name, 100) || 'Banquet Course',
          course: asCleanString(it.course, 40) || 'Main',
          dietaryTag: asCleanString(it.dietaryTag, 40),
          allergens: asCleanString(it.allergens, 80),
          portionNote: asCleanString(it.portionNote, 40),
        }))
      : [];

    return this.menuModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      menuCode: asCleanString(body?.menuCode, 20) || `CMN-${Date.now().toString().slice(-4)}`,
      name,
      cuisineStyle: asCleanString(body?.cuisineStyle, 80) || 'Contemporary Fusion',
      courseType: asCleanString(body?.courseType, 60) || '3-Course Banquet',
      pricePerGuest: asPositiveNumber(body?.pricePerGuest, 60),
      foodCostPerGuest: asPositiveNumber(body?.foodCostPerGuest, 21),
      items,
      isActive: true,
    });
  }

  @Patch('menus/:id')
  @RequirePermissions('catering:write')
  async updateMenu(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid menu id');
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const name = asCleanString(body.name, 100);
      if (name) updates.name = name;
    }
    if (body.cuisineStyle !== undefined) updates.cuisineStyle = asCleanString(body.cuisineStyle, 80);
    if (body.courseType !== undefined) updates.courseType = asCleanString(body.courseType, 60);
    if (body.pricePerGuest !== undefined)
      updates.pricePerGuest = Math.max(0, Number(body.pricePerGuest || 0));
    if (body.foodCostPerGuest !== undefined)
      updates.foodCostPerGuest = Math.max(0, Number(body.foodCostPerGuest || 0));
    if (Array.isArray(body.items)) {
      updates.items = body.items.map((it: Record<string, unknown>) => ({
        name: asCleanString(it.name, 100) || 'Banquet Course',
        course: asCleanString(it.course, 40) || 'Main',
        dietaryTag: asCleanString(it.dietaryTag, 40),
        allergens: asCleanString(it.allergens, 80),
        portionNote: asCleanString(it.portionNote, 40),
      }));
    }
    if (typeof body.isActive === 'boolean') updates.isActive = body.isActive;

    const updated = await this.menuModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: updates },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Catering menu not found');
    return updated;
  }

  // --- EQUIPMENT ---

  @Get('equipment')
  @RequirePermissions('catering:read')
  async listEquipment(@CurrentUser() auth: AuthenticatedContext) {
    const items = await this.equipmentModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
      .sort({ category: 1, name: 1 })
      .lean()
      .exec();
    return { items };
  }

  @Post('equipment')
  @RequirePermissions('catering:write')
  async createEquipment(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 120);
    if (!name) throw new BadRequestException('Equipment name is required.');
    return this.equipmentModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      itemCode: asCleanString(body?.itemCode, 20) || `EQP-${Date.now().toString().slice(-4)}`,
      name,
      category: ([
        'Bar & Beverage',
        'Chafing & Heating',
        'Linen & Decor',
        'Tableware & Glass',
        'Transport & Warmers',
      ].includes(asCleanString(body?.category, 60))
        ? asCleanString(body?.category, 60)
        : 'Chafing & Heating') as
        | 'Bar & Beverage'
        | 'Chafing & Heating'
        | 'Linen & Decor'
        | 'Tableware & Glass'
        | 'Transport & Warmers',
      totalQty: Math.max(1, asPositiveNumber(body?.totalQty, 10)),
      allocatedQty: 0,
      unitRentalRate: asPositiveNumber(body?.unitRentalRate, 15),
      replacementCost: asPositiveNumber(body?.replacementCost, 100),
      condition: (['Excellent', 'Good', 'Maintenance'].includes(asCleanString(body?.condition, 30))
        ? asCleanString(body?.condition, 30)
        : 'Excellent') as 'Excellent' | 'Good' | 'Maintenance',
      notes: asCleanString(body?.notes, 200),
    });
  }

  @Patch('equipment/:id')
  @RequirePermissions('catering:write')
  async updateEquipment(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid equipment id');
    const eq = await this.equipmentModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    if (!eq) throw new NotFoundException('Equipment item not found');

    if (body.name !== undefined) {
      const name = asCleanString(body.name, 120);
      if (name) eq.name = name;
    }
    if (
      body.category &&
      [
        'Bar & Beverage',
        'Chafing & Heating',
        'Linen & Decor',
        'Tableware & Glass',
        'Transport & Warmers',
      ].includes(asCleanString(body.category, 60))
    ) {
      eq.category = asCleanString(body.category, 60) as typeof eq.category;
    }
    if (body.totalQty !== undefined) {
      const nextTotal = Math.max(1, asPositiveNumber(body.totalQty, eq.totalQty));
      if (nextTotal < Number(eq.allocatedQty || 0)) {
        throw new BadRequestException(
          `Total stock cannot be lower than currently allocated quantity (${eq.allocatedQty}).`
        );
      }
      eq.totalQty = nextTotal;
    }
    if (body.unitRentalRate !== undefined) {
      eq.unitRentalRate = Math.max(0, Number(body.unitRentalRate || 0));
    }
    if (body.replacementCost !== undefined) {
      eq.replacementCost = Math.max(0, Number(body.replacementCost || 0));
    }
    if (
      body.condition &&
      ['Excellent', 'Good', 'Maintenance'].includes(asCleanString(body.condition, 30))
    ) {
      eq.condition = asCleanString(body.condition, 30) as 'Excellent' | 'Good' | 'Maintenance';
    }
    if (body.notes !== undefined) {
      eq.notes = asCleanString(body.notes, 200);
    }

    await eq.save();
    return eq.toObject();
  }
}
