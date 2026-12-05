import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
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
import { type ClientSession, Connection, Model, Types } from 'mongoose';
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
  Employee,
  LeaveBalance,
  LeaveHoliday,
  LeavePolicy,
  LeaveRequest,
  LeaveType,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

function computeInclusiveDays(startDate: string, endDate: string, isHalfDay: boolean): number {
  if (isHalfDay) return 0.5;
  const s = new Date(`${startDate}T00:00:00Z`);
  const e = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 1;
  const diffDays = Math.floor((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.min(365, diffDays));
}

@Controller('api/organization/leave')
@UseGuards(AuthGuard)
export class LeaveController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(LeaveRequest.name)) private readonly leaveModel: Model<LeaveRequest>,
    @Inject(getModelToken(LeaveType.name)) private readonly leaveTypeModel: Model<LeaveType>,
    @Inject(getModelToken(LeavePolicy.name)) private readonly leavePolicyModel: Model<LeavePolicy>,
    @Inject(getModelToken(LeaveBalance.name))
    private readonly leaveBalanceModel: Model<LeaveBalance>,
    @Inject(getModelToken(LeaveHoliday.name))
    private readonly leaveHolidayModel: Model<LeaveHoliday>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private async recalcBalance(bal: LeaveBalance, dbSession?: ClientSession) {
    bal.remainingDays = Math.max(
      0,
      Number(
        (
          (bal.allocatedDays || 0) +
          (bal.carriedForwardDays || 0) -
          (bal.usedDays || 0) -
          (bal.pendingDays || 0)
        ).toFixed(2)
      )
    );
    await bal.save(sessionOpts(dbSession));
  }

  private async adjustEmployeeLeaveBalance(
    tenantObjectId: Types.ObjectId,
    employeeId: string,
    employeeName: string,
    leaveTypeName: string,
    deltaPending: number,
    deltaUsed: number,
    dbSession?: ClientSession
  ) {
    const opts = sessionOpts(dbSession);
    const year = new Date().getFullYear();
    let bal = await this.leaveBalanceModel
      .findOne(
        {
          tenantId: tenantObjectId,
          year,
          leaveTypeName,
          ...(employeeId ? { employeeId } : { employeeName }),
        },
        undefined,
        opts
      )
      .exec();

    if (!bal && employeeId) {
      const emp = await this.empModel
        .findOne({ _id: employeeId, tenantId: tenantObjectId }, undefined, opts)
        .lean()
        .exec()
        .catch(() => null);
      const lt = await this.leaveTypeModel
        .findOne({ tenantId: tenantObjectId, name: leaveTypeName }, undefined, opts)
        .lean()
        .exec();
      if (emp && lt) {
        const [createdBal] = await this.leaveBalanceModel.create(
          [
            {
              tenantId: tenantObjectId,
              employeeId: String(emp._id),
              employeeName: emp.fullName,
              employeeCode: emp.employeeCode,
              departmentName: emp.departmentName,
              leaveTypeId: String(lt._id),
              leaveTypeName: lt.name,
              leaveTypeCode: lt.code,
              year,
              allocatedDays: lt.annualAllowanceDays,
              carriedForwardDays: 0,
              usedDays: 0,
              pendingDays: 0,
              remainingDays: lt.annualAllowanceDays,
            },
          ],
          opts
        );
        bal = createdBal ?? null;
      }
    }

    if (!bal) return;
    bal.pendingDays = Math.max(0, Number(((bal.pendingDays || 0) + deltaPending).toFixed(2)));
    bal.usedDays = Math.max(0, Number(((bal.usedDays || 0) + deltaUsed).toFixed(2)));
    await this.recalcBalance(bal, dbSession);
  }

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown): Record<string, unknown> {
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(queryBranchId, 64);
    return bId && Types.ObjectId.isValid(bId) ? { branchId: new Types.ObjectId(bId) } : {};
  }

  @Get('dashboard')
  @RequirePermissions('hr:read')
  async getDashboard(@CurrentUser() auth: AuthenticatedContext, @Query('branchId') branchId?: string) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth, branchId);
    const todayStr = new Date().toISOString().slice(0, 10);
    const branchEmployees = Object.keys(branchMatch).length > 0
      ? await this.empModel.find({ tenantId, ...branchMatch }).select({ _id: 1 }).lean().exec()
      : null;
    const empIds = branchEmployees ? branchEmployees.map(e => String(e._id)) : null;

    const [requests, types, policies, balances, holidays] = await Promise.all([
      this.leaveModel.find({ tenantId, ...branchMatch }).sort({ createdAt: -1 }).lean().exec(),
      this.leaveTypeModel.find({ tenantId }).sort({ name: 1 }).lean().exec(),
      this.leavePolicyModel.find({ tenantId }).lean().exec(),
      this.leaveBalanceModel
        .find({ tenantId, ...(empIds ? { employeeId: { $in: empIds } } : {}) })
        .lean()
        .exec(),
      this.leaveHolidayModel.find({ tenantId, isActive: true }).sort({ date: 1 }).lean().exec(),
    ]);

    const pendingRequests = requests.filter(r => r.status === 'Pending');
    const approvedRequests = requests.filter(r => r.status === 'Approved');
    const onLeaveToday = approvedRequests.filter(
      r => r.startDate <= todayStr && r.endDate >= todayStr
    );
    const upcomingHolidays = holidays.filter(h => h.date >= todayStr).slice(0, 5);

    const utilizationByType = types.map(t => {
      const typeReqs = requests.filter(r => r.leaveType === t.name);
      const approvedDays = typeReqs
        .filter(r => r.status === 'Approved')
        .reduce((s, r) => s + r.daysCount, 0);
      const pendingDays = typeReqs
        .filter(r => r.status === 'Pending')
        .reduce((s, r) => s + r.daysCount, 0);
      return {
        _id: t._id,
        name: t.name,
        code: t.code,
        colorHex: t.colorHex,
        paidLeave: t.paidLeave,
        annualAllowanceDays: t.annualAllowanceDays,
        requestsCount: typeReqs.length,
        approvedDays,
        pendingDays,
      };
    });

    const totalRemainingDays = balances.reduce((s, b) => s + (b.remainingDays || 0), 0);
    const totalUsedDays = balances.reduce((s, b) => s + (b.usedDays || 0), 0);

    return {
      summary: {
        totalRequests: requests.length,
        pendingApprovals: pendingRequests.length,
        approvedCount: approvedRequests.length,
        rejectedCount: requests.filter(r => r.status === 'Rejected').length,
        approvedDaysTotal: approvedRequests.reduce((s, r) => s + r.daysCount, 0),
        onLeaveTodayCount: onLeaveToday.length,
        activeLeaveTypes: types.filter(t => t.isActive).length,
        activePolicies: policies.filter(p => p.isActive).length,
        upcomingHolidaysCount: upcomingHolidays.length,
        totalRemainingDays: Number(totalRemainingDays.toFixed(1)),
        totalUsedDays: Number(totalUsedDays.toFixed(1)),
      },
      pendingQueue: pendingRequests.slice(0, 8),
      onLeaveToday,
      upcomingHolidays,
      utilizationByType,
    };
  }

  // --- LEAVE TYPES ---
  @Get('types')
  @RequirePermissions('hr:read')
  async listLeaveTypes(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'code',
        'annualAllowanceDays',
        'paidLeave',
        'accrualRatePerMonth',
        'carryForwardMaxDays',
        'isActive',
        'createdAt',
      ],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { description: rx }];
    }
    const [items, total] = await Promise.all([
      this.leaveTypeModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.leaveTypeModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('types')
  @RequirePermissions('hr:write')
  async createLeaveType(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    const code = asCleanString(body?.code, 16).toUpperCase() || name.slice(0, 3).toUpperCase();
    if (!name) throw new BadRequestException('Leave type name is required.');

    const created = await this.leaveTypeModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code,
      annualAllowanceDays: asPositiveNumber(body?.annualAllowanceDays, 12),
      paidLeave: body?.paidLeave !== false,
      accrualRatePerMonth: asPositiveNumber(body?.accrualRatePerMonth, 1),
      carryForwardMaxDays: asPositiveNumber(body?.carryForwardMaxDays, 5),
      requiresDocument: Boolean(body?.requiresDocument),
      minNoticeDays: asPositiveNumber(body?.minNoticeDays, 1),
      colorHex: asCleanString(body?.colorHex, 20) || '#059669',
      description: asCleanString(body?.description, 240),
      isActive: body?.isActive !== false,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'LeaveType',
      resourceId: String(created._id),
      summary: `Created leave type ${created.name} (${created.code})`,
    });
    return created;
  }

  @Patch('types/:id')
  @RequirePermissions('hr:write')
  async updateLeaveType(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid leave type id');
    return this.leaveTypeModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        {
          $set: {
            ...(body.name ? { name: asCleanString(body.name, 80) } : {}),
            ...(body.code ? { code: asCleanString(body.code, 16).toUpperCase() } : {}),
            ...(body.annualAllowanceDays !== undefined
              ? { annualAllowanceDays: asPositiveNumber(body.annualAllowanceDays, 12) }
              : {}),
            ...(body.paidLeave !== undefined ? { paidLeave: Boolean(body.paidLeave) } : {}),
            ...(body.accrualRatePerMonth !== undefined
              ? { accrualRatePerMonth: asPositiveNumber(body.accrualRatePerMonth, 1) }
              : {}),
            ...(body.carryForwardMaxDays !== undefined
              ? { carryForwardMaxDays: asPositiveNumber(body.carryForwardMaxDays, 0) }
              : {}),
            ...(body.requiresDocument !== undefined
              ? { requiresDocument: Boolean(body.requiresDocument) }
              : {}),
            ...(body.minNoticeDays !== undefined
              ? { minNoticeDays: asPositiveNumber(body.minNoticeDays, 0) }
              : {}),
            ...(body.colorHex ? { colorHex: asCleanString(body.colorHex, 20) } : {}),
            ...(body.description !== undefined
              ? { description: asCleanString(body.description, 240) }
              : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('types/:id')
  @RequirePermissions('hr:write')
  async deleteLeaveType(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid leave type id');
    await this.leaveTypeModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- LEAVE POLICIES ---
  @Get('policies')
  @RequirePermissions('hr:read')
  async listPolicies(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'policyCode',
        'appliesToEmploymentTypes',
        'maxCarryForwardDays',
        'approvalLevels',
        'isDefault',
        'isActive',
        'createdAt',
      ],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status === 'Active') filter.isActive = true;
    else if (status === 'Inactive') filter.isActive = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { name: rx },
        { policyCode: rx },
        { appliesToEmploymentTypes: rx },
        { notes: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.leavePolicyModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.leavePolicyModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('policies')
  @RequirePermissions('hr:write')
  async createPolicy(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Leave policy name is required.');
    const tenantObjectId = new Types.ObjectId(auth.activeTenantId);
    const isDefault = Boolean(body?.isDefault);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      if (isDefault) {
        await this.leavePolicyModel
          .updateMany({ tenantId: tenantObjectId }, { $set: { isDefault: false } }, opts)
          .exec();
      }
      const [created] = await this.leavePolicyModel.create(
        [
          {
            tenantId: tenantObjectId,
            name,
            policyCode: asCleanString(body?.policyCode, 24) || `LP-${Date.now().toString().slice(-4)}`,
            appliesToEmploymentTypes: asCleanString(body?.appliesToEmploymentTypes, 80) || 'Full-Time',
            carryForwardEnabled: body?.carryForwardEnabled !== false,
            maxCarryForwardDays: asPositiveNumber(body?.maxCarryForwardDays, 10),
            encashmentAllowed: Boolean(body?.encashmentAllowed),
            probationEligibleDays: asPositiveNumber(body?.probationEligibleDays, 90),
            approvalLevels: Math.max(1, Math.min(3, asPositiveNumber(body?.approvalLevels, 1))),
            sandwichRuleEnabled: Boolean(body?.sandwichRuleEnabled),
            autoApproveWithinDays: asPositiveNumber(body?.autoApproveWithinDays, 0),
            notes: asCleanString(body?.notes, 300),
            isDefault,
            isActive: body?.isActive !== false,
          },
        ],
        opts
      );
      return created!.toObject();
    });
  }

  @Patch('policies/:id')
  @RequirePermissions('hr:write')
  async updatePolicy(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid policy id');
    const tenantObjectId = new Types.ObjectId(auth.activeTenantId);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      if (body.isDefault === true) {
        await this.leavePolicyModel
          .updateMany({ tenantId: tenantObjectId }, { $set: { isDefault: false } }, opts)
          .exec();
      }
      return this.leavePolicyModel
        .findOneAndUpdate(
          { _id: new Types.ObjectId(id), tenantId: tenantObjectId },
          {
            $set: {
              ...(body.name ? { name: asCleanString(body.name, 100) } : {}),
              ...(body.appliesToEmploymentTypes !== undefined
                ? { appliesToEmploymentTypes: asCleanString(body.appliesToEmploymentTypes, 80) }
                : {}),
              ...(body.carryForwardEnabled !== undefined
                ? { carryForwardEnabled: Boolean(body.carryForwardEnabled) }
                : {}),
              ...(body.maxCarryForwardDays !== undefined
                ? { maxCarryForwardDays: asPositiveNumber(body.maxCarryForwardDays, 0) }
                : {}),
              ...(body.encashmentAllowed !== undefined
                ? { encashmentAllowed: Boolean(body.encashmentAllowed) }
                : {}),
              ...(body.probationEligibleDays !== undefined
                ? { probationEligibleDays: asPositiveNumber(body.probationEligibleDays, 0) }
                : {}),
              ...(body.approvalLevels !== undefined
                ? {
                    approvalLevels: Math.max(
                      1,
                      Math.min(3, asPositiveNumber(body.approvalLevels, 1))
                    ),
                  }
                : {}),
              ...(body.sandwichRuleEnabled !== undefined
                ? { sandwichRuleEnabled: Boolean(body.sandwichRuleEnabled) }
                : {}),
              ...(body.notes !== undefined ? { notes: asCleanString(body.notes, 300) } : {}),
              ...(body.isDefault !== undefined ? { isDefault: Boolean(body.isDefault) } : {}),
              ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
            },
          },
          { ...opts, returnDocument: 'after' }
        )
        .lean()
        .exec();
    });
  }

  @Delete('policies/:id')
  @RequirePermissions('hr:write')
  async deletePolicy(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid policy id');
    await this.leavePolicyModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- LEAVE HOLIDAYS ---
  @Get('holidays')
  @RequirePermissions('hr:read')
  async listHolidays(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['date', 'name', 'holidayType', 'isPaid', 'recurringAnnual', 'isActive', 'createdAt'],
      'date',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const type = asCleanString(query.holidayType, 40) || asCleanString(query.category, 40);
    if (type && type !== 'All') filter.holidayType = type;
    const status = asCleanString(query.status, 30);
    if (status === 'Paid') filter.isPaid = true;
    else if (status === 'Unpaid') filter.isPaid = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { description: rx }, { holidayType: rx }];
    }
    const [items, total] = await Promise.all([
      this.leaveHolidayModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.leaveHolidayModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('holidays')
  @RequirePermissions('hr:write')
  async createHoliday(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    const date = asCleanString(body?.date, 20);
    if (!name || !date) throw new BadRequestException('Holiday name and date are required.');
    const allowedTypes = ['Public Holiday', 'Festival', 'Company Off', 'Optional'] as const;
    const rawType = String(body?.holidayType);
    const holidayType = allowedTypes.includes(rawType as (typeof allowedTypes)[number])
      ? (rawType as (typeof allowedTypes)[number])
      : 'Public Holiday';
    return this.leaveHolidayModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      date,
      endDate: asCleanString(body?.endDate, 20) || date,
      holidayType,
      isPaid: body?.isPaid !== false,
      recurringAnnual: Boolean(body?.recurringAnnual),
      description: asCleanString(body?.description, 240),
      isActive: true,
    });
  }

  @Patch('holidays/:id')
  @RequirePermissions('hr:write')
  async updateHoliday(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid holiday id');
    return this.leaveHolidayModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        {
          $set: {
            ...(body.name ? { name: asCleanString(body.name, 100) } : {}),
            ...(body.date ? { date: asCleanString(body.date, 20) } : {}),
            ...(body.endDate !== undefined ? { endDate: asCleanString(body.endDate, 20) } : {}),
            ...(body.holidayType ? { holidayType: asCleanString(body.holidayType, 40) } : {}),
            ...(body.isPaid !== undefined ? { isPaid: Boolean(body.isPaid) } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
            ...(body.description !== undefined
              ? { description: asCleanString(body.description, 240) }
              : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('holidays/:id')
  @RequirePermissions('hr:write')
  async deleteHoliday(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid holiday id');
    await this.leaveHolidayModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- LEAVE BALANCES ---
  @Get('balances')
  @RequirePermissions('hr:read')
  async listBalances(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'employeeName',
        'employeeCode',
        'departmentName',
        'leaveTypeName',
        'allocatedDays',
        'carriedForwardDays',
        'usedDays',
        'pendingDays',
        'remainingDays',
        'createdAt',
      ],
      'employeeName',
      'asc'
    );
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const filter: Record<string, unknown> = { tenantId: tenantObj };
    const branchMatch = this.branchScope(auth, query.branchId);
    if (Object.keys(branchMatch).length > 0) {
      const branchEmps = await this.empModel.find({ tenantId: tenantObj, ...branchMatch }).select({ _id: 1 }).lean().exec();
      const allowedIds = new Set(branchEmps.map(e => String(e._id)));
      const requestedEmpId = asCleanString(query.employeeId, 64);
      if (requestedEmpId) {
        if (!allowedIds.has(requestedEmpId)) throw new ForbiddenException('Employee belongs to another branch.');
        filter.employeeId = requestedEmpId;
      } else {
        filter.employeeId = { $in: Array.from(allowedIds) };
      }
    } else {
      const empId = asCleanString(query.employeeId, 64);
      if (empId) filter.employeeId = empId;
    }
    const leaveTypeId = asCleanString(query.leaveTypeId, 64);
    if (leaveTypeId && leaveTypeId !== 'All') filter.leaveTypeId = leaveTypeId;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { employeeName: rx },
        { employeeCode: rx },
        { leaveTypeName: rx },
        { departmentName: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.leaveBalanceModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.leaveBalanceModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('balances/sync')
  @RequirePermissions('hr:write')
  async syncBalances(@CurrentUser() auth: AuthenticatedContext, @Body() body: { year?: number }) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const year = Number(body?.year) || new Date().getFullYear();
    const branchMatch = this.branchScope(auth);
    const [employees, leaveTypes, existing] = await Promise.all([
      this.empModel
        .find({ tenantId, status: { $ne: 'Terminated' }, ...branchMatch })
        .lean()
        .exec(),
      this.leaveTypeModel.find({ tenantId, isActive: true }).lean().exec(),
      this.leaveBalanceModel.find({ tenantId, year }).lean().exec(),
    ]);

    const existingKeys = new Set(existing.map(b => `${b.employeeId}:${b.leaveTypeId}`));
    const toCreate: Array<Record<string, unknown>> = [];
    for (const emp of employees) {
      for (const lt of leaveTypes) {
        const key = `${String(emp._id)}:${String(lt._id)}`;
        if (!existingKeys.has(key)) {
          toCreate.push({
            tenantId,
            employeeId: String(emp._id),
            employeeName: emp.fullName,
            employeeCode: emp.employeeCode,
            departmentName: emp.departmentName,
            leaveTypeId: String(lt._id),
            leaveTypeName: lt.name,
            leaveTypeCode: lt.code,
            year,
            allocatedDays: lt.annualAllowanceDays,
            carriedForwardDays: 0,
            usedDays: 0,
            pendingDays: 0,
            remainingDays: lt.annualAllowanceDays,
          });
        }
      }
    }
    if (toCreate.length > 0) {
      await this.leaveBalanceModel.create(toCreate);
    }
    return { createdCount: toCreate.length, year };
  }

  @Patch('balances/:id')
  @RequirePermissions('hr:write')
  async adjustBalance(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid balance id');
    const bal = await this.leaveBalanceModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    if (!bal) throw new NotFoundException('Leave balance record not found.');
    if (body.allocatedDays !== undefined)
      bal.allocatedDays = asPositiveNumber(body.allocatedDays, bal.allocatedDays);
    if (body.carriedForwardDays !== undefined)
      bal.carriedForwardDays = asPositiveNumber(body.carriedForwardDays, bal.carriedForwardDays);
    if (body.usedDays !== undefined) bal.usedDays = asPositiveNumber(body.usedDays, bal.usedDays);
    await this.recalcBalance(bal);
    return bal;
  }

  // --- LEAVE REQUESTS & APPROVALS ---
  @Get('requests')
  @RequirePermissions('hr:read')
  async listRequests(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'startDate',
      'endDate',
      'employeeName',
      'departmentName',
      'leaveType',
      'daysCount',
      'status',
      'reviewedAt',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const leaveType = asCleanString(query.leaveType, 60);
    if (leaveType && leaveType !== 'All') filter.leaveType = leaveType;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { employeeName: rx },
        { employeeCode: rx },
        { leaveType: rx },
        { reason: rx },
        { departmentName: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.leaveModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.leaveModel.countDocuments(filter).exec(),
    ]);

    // Attach current remaining balance snapshot for approval visibility
    const balances = await this.leaveBalanceModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
      .lean()
      .exec();
    const balMap = new Map(
      balances.map(b => [`${b.employeeName}:${b.leaveTypeName}`, b.remainingDays])
    );
    const enriched = items.map(item => ({
      ...item,
      remainingBalance: balMap.get(`${item.employeeName}:${item.leaveType}`) ?? null,
    }));
    return { items: enriched, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('requests')
  @RequireAnyPermissions('hr:write', 'hr:read', 'attendance:read')
  async createRequest(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const empIdStr = asCleanString(body?.employeeId, 64);
    const emp =
      empIdStr && Types.ObjectId.isValid(empIdStr)
        ? await this.empModel
            .findOne({ _id: new Types.ObjectId(empIdStr), tenantId })
            .lean()
            .exec()
        : await this.empModel
            .findOne({ tenantId, fullName: asCleanString(body?.employeeName, 100) || auth.name })
            .lean()
            .exec();

    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      emp?.branchId &&
      String(emp.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Cannot submit leave requests for employees in another branch.');
    }

    const employeeName = emp?.fullName || asCleanString(body?.employeeName, 100) || auth.name;
    const leaveTypeIdStr = asCleanString(body?.leaveTypeId, 64);
    const lt =
      leaveTypeIdStr && Types.ObjectId.isValid(leaveTypeIdStr)
        ? await this.leaveTypeModel
            .findOne({ _id: new Types.ObjectId(leaveTypeIdStr), tenantId })
            .lean()
            .exec()
        : await this.leaveTypeModel
            .findOne({ tenantId, name: asCleanString(body?.leaveType, 60) })
            .lean()
            .exec();

    const leaveTypeName = lt?.name || asCleanString(body?.leaveType, 60) || 'Annual Leave';
    const startDate = asCleanString(body?.startDate, 20) || new Date().toISOString().slice(0, 10);
    const endDate = asCleanString(body?.endDate, 20) || startDate;
    const isHalfDay = Boolean(body?.isHalfDay);
    const computedDays =
      body?.daysCount !== undefined
        ? Math.max(0.5, asPositiveNumber(body.daysCount, 1))
        : computeInclusiveDays(startDate, endDate, isHalfDay);

    const resolvedBranchId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? new Types.ObjectId(auth.enforcedBranchId)
        : emp?.branchId;

    const created = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const [doc] = await this.leaveModel.create(
        [
          {
            tenantId,
            branchId: resolvedBranchId,
            employeeId: emp ? String(emp._id) : '',
            employeeCode: emp?.employeeCode ?? '',
            departmentName: emp?.departmentName ?? '',
            employeeName,
            leaveTypeId: lt ? String(lt._id) : '',
            leaveType: leaveTypeName,
            startDate,
            endDate: isHalfDay ? startDate : endDate,
            daysCount: computedDays,
            isHalfDay,
            halfDaySession: isHalfDay
              ? body?.halfDaySession === 'Second Half'
                ? 'Second Half'
                : 'First Half'
              : '',
            reason: asCleanString(body?.reason, 240),
            status: 'Pending',
          },
        ],
        opts
      );

      await this.adjustEmployeeLeaveBalance(
        tenantId,
        emp ? String(emp._id) : '',
        employeeName,
        leaveTypeName,
        computedDays,
        0,
        dbSession
      );

      return doc!.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'LeaveRequest',
      resourceId: String(created._id),
      summary: `Submitted ${created.daysCount}d ${created.leaveType} request for ${created.employeeName}`,
    });
    return created;
  }

  @Patch('requests/:id/review')
  @RequirePermissions('hr:write')
  async reviewRequest(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Approved' | 'Rejected'; reviewNotes?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid leave request id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const nextStatus = body?.status === 'Rejected' ? 'Rejected' : 'Approved';
    const branchMatch = this.branchScope(auth);

    const existing = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const doc = await this.leaveModel
        .findOne({ _id: new Types.ObjectId(id), tenantId, ...branchMatch }, undefined, opts)
        .exec();
      if (!doc) throw new NotFoundException('Leave request not found.');

      const prevStatus = doc.status;
      doc.status = nextStatus;
      doc.reviewedBy = auth.name;
      doc.reviewNotes = asCleanString(body?.reviewNotes, 240);
      doc.reviewedAt = new Date();
      await doc.save(opts);

      if (prevStatus === 'Pending') {
        if (nextStatus === 'Approved') {
          await this.adjustEmployeeLeaveBalance(
            tenantId,
            doc.employeeId,
            doc.employeeName,
            doc.leaveType,
            -doc.daysCount,
            doc.daysCount,
            dbSession
          );
        } else {
          await this.adjustEmployeeLeaveBalance(
            tenantId,
            doc.employeeId,
            doc.employeeName,
            doc.leaveType,
            -doc.daysCount,
            0,
            dbSession
          );
        }
      } else if (prevStatus === 'Approved' && nextStatus === 'Rejected') {
        await this.adjustEmployeeLeaveBalance(
          tenantId,
          doc.employeeId,
          doc.employeeName,
          doc.leaveType,
          0,
          -doc.daysCount,
          dbSession
        );
      } else if (prevStatus === 'Rejected' && nextStatus === 'Approved') {
        await this.adjustEmployeeLeaveBalance(
          tenantId,
          doc.employeeId,
          doc.employeeName,
          doc.leaveType,
          0,
          doc.daysCount,
          dbSession
        );
      }
      return doc.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'LeaveApproval',
      resourceId: String(existing._id),
      summary: `${nextStatus} ${existing.daysCount}d ${existing.leaveType} for ${existing.employeeName}`,
    });
    return existing;
  }

  @Patch('requests/:id/cancel')
  @RequireAnyPermissions('hr:write', 'hr:read', 'attendance:read')
  async cancelRequest(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid leave request id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const existing = await this.leaveModel
        .findOne({ _id: new Types.ObjectId(id), tenantId, ...branchMatch }, undefined, opts)
        .exec();
      if (!existing) throw new NotFoundException('Leave request not found.');
      if (existing.status === 'Cancelled') return existing.toObject();

      const prevStatus = existing.status;
      existing.status = 'Cancelled';
      await existing.save(opts);

      if (prevStatus === 'Pending') {
        await this.adjustEmployeeLeaveBalance(
          tenantId,
          existing.employeeId,
          existing.employeeName,
          existing.leaveType,
          -existing.daysCount,
          0,
          dbSession
        );
      } else if (prevStatus === 'Approved') {
        await this.adjustEmployeeLeaveBalance(
          tenantId,
          existing.employeeId,
          existing.employeeName,
          existing.leaveType,
          0,
          -existing.daysCount,
          dbSession
        );
      }
      return existing.toObject();
    });
  }
}
