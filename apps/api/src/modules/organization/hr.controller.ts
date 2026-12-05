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
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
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
import {
  Department,
  Employee,
  HrBenefit,
  HrGoal,
  HrPerformanceReview,
  HrPolicy,
  LeaveBalance,
  LeaveRequest,
  PayrollRun,
  SalaryStructure,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/organization/hr')
@UseGuards(AuthGuard)
export class HrController {
  constructor(
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(Department.name)) private readonly deptModel: Model<Department>,
    @Inject(getModelToken(HrBenefit.name)) private readonly benefitModel: Model<HrBenefit>,
    @Inject(getModelToken(HrGoal.name)) private readonly goalModel: Model<HrGoal>,
    @Inject(getModelToken(HrPerformanceReview.name))
    private readonly reviewModel: Model<HrPerformanceReview>,
    @Inject(getModelToken(HrPolicy.name)) private readonly policyModel: Model<HrPolicy>,
    @Inject(getModelToken(LeaveBalance.name))
    private readonly leaveBalanceModel: Model<LeaveBalance>,
    @Inject(getModelToken(LeaveRequest.name))
    private readonly leaveRequestModel: Model<LeaveRequest>,
    @Inject(getModelToken(PayrollRun.name)) private readonly slipModel: Model<PayrollRun>,
    @Inject(getModelToken(SalaryStructure.name))
    private readonly salaryStructModel: Model<SalaryStructure>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown): Record<string, unknown> {
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(queryBranchId, 64);
    return bId && Types.ObjectId.isValid(bId) ? { branchId: new Types.ObjectId(bId) } : {};
  }

  private async getBranchEmployeeIds(
    auth: AuthenticatedContext,
    queryBranchId?: unknown
  ): Promise<Set<string> | null> {
    const branchMatch = this.branchScope(auth, queryBranchId);
    if (Object.keys(branchMatch).length === 0) return null;
    const emps = await this.empModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId), ...branchMatch })
      .select({ _id: 1 })
      .lean()
      .exec();
    return new Set(emps.map(e => String(e._id)));
  }

  @Get('dashboard')
  @RequirePermissions('hr:read')
  async getDashboard(@CurrentUser() auth: AuthenticatedContext, @Query('branchId') branchId?: string) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth, branchId);
    const employees = await this.empModel.find({ tenantId, ...branchMatch }).sort({ hiredAt: -1 }).lean().exec();
    const empIdFilter =
      Object.keys(branchMatch).length > 0 ? { employeeId: { $in: employees.map(e => String(e._id)) } } : {};

    const [departments, benefits, goals, reviews, policies] = await Promise.all([
      this.deptModel.find({ tenantId }).lean().exec(),
      this.benefitModel.find({ tenantId }).lean().exec(),
      this.goalModel.find({ tenantId, ...empIdFilter }).sort({ dueDate: 1 }).lean().exec(),
      this.reviewModel.find({ tenantId, ...empIdFilter }).sort({ reviewedAt: -1 }).lean().exec(),
      this.policyModel.find({ tenantId }).lean().exec(),
    ]);

    const activeEmployees = employees.filter(e => e.status === 'Active');
    const onLeaveEmployees = employees.filter(e => e.status === 'On Leave');
    const avgGoalProgress =
      goals.length > 0
        ? Number((goals.reduce((s, g) => s + (g.progressPct || 0), 0) / goals.length).toFixed(1))
        : 0;
    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((s, r) => s + (r.rating || 0), 0) / reviews.length).toFixed(2))
        : 0;

    const activePolicies = policies.filter(p => p.status === 'Active');
    const totalAckSlots = Math.max(1, activePolicies.length * Math.max(1, employees.length));
    const totalAcks = activePolicies.reduce(
      (s, p) => s + (p.acknowledgedByEmployeeIds?.length || 0),
      0
    );
    const policyCompliancePct = Math.min(100, Math.round((totalAcks / totalAckSlots) * 100));

    const deptBreakdownMap = new Map<
      string,
      { department: string; headcount: number; monthlyPayroll: number }
    >();
    for (const d of departments) {
      deptBreakdownMap.set(d.name, { department: d.name, headcount: 0, monthlyPayroll: 0 });
    }
    for (const e of employees) {
      const entry = deptBreakdownMap.get(e.departmentName) ?? {
        department: e.departmentName,
        headcount: 0,
        monthlyPayroll: 0,
      };
      entry.headcount += 1;
      entry.monthlyPayroll += e.baseMonthlySalary || 0;
      deptBreakdownMap.set(e.departmentName, entry);
    }

    return {
      summary: {
        totalEmployees: employees.length,
        activeCount: activeEmployees.length,
        onLeaveCount: onLeaveEmployees.length,
        fullTimeCount: employees.filter(e => e.employmentType === 'Full-Time').length,
        partTimeCount: employees.filter(e => e.employmentType !== 'Full-Time').length,
        totalMonthlyPayroll: employees.reduce((s, e) => s + (e.baseMonthlySalary || 0), 0),
        activeBenefitsCount: benefits.filter(b => b.isActive).length,
        totalBenefitEnrollments: benefits.reduce(
          (s, b) => s + (b.enrolledEmployeeIds?.length || 0),
          0
        ),
        activeGoalsCount: goals.filter(g => g.status !== 'Completed').length,
        avgGoalProgress,
        reviewsCount: reviews.length,
        avgRating,
        activePoliciesCount: activePolicies.length,
        policyCompliancePct,
      },
      departmentBreakdown: Array.from(deptBreakdownMap.values()),
      recentHires: employees.slice(0, 5),
      goalsHighlights: goals.slice(0, 5),
      recentReviews: reviews.slice(0, 5),
    };
  }

  // --- EMPLOYEE 360 PROFILE ---
  @Get('employees/:id/profile')
  @RequirePermissions('hr:read')
  async getEmployeeProfile(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid employee id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const employee = await this.empModel
      .findOne({ _id: new Types.ObjectId(id), tenantId })
      .lean()
      .exec();
    if (!employee) throw new NotFoundException('Employee not found.');
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      employee.branchId &&
      String(employee.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Employee belongs to another branch.');
    }

    const empIdStr = String(employee._id);
    const [
      benefits,
      goals,
      reviews,
      leaveBalances,
      leaveRequests,
      payslips,
      policies,
      salaryStructure,
    ] = await Promise.all([
      this.benefitModel.find({ tenantId, enrolledEmployeeIds: empIdStr }).lean().exec(),
      this.goalModel
        .find({ tenantId, $or: [{ employeeId: empIdStr }, { employeeName: employee.fullName }] })
        .lean()
        .exec(),
      this.reviewModel
        .find({ tenantId, $or: [{ employeeId: empIdStr }, { employeeName: employee.fullName }] })
        .sort({ reviewedAt: -1 })
        .lean()
        .exec(),
      this.leaveBalanceModel
        .find({ tenantId, $or: [{ employeeId: empIdStr }, { employeeName: employee.fullName }] })
        .lean()
        .exec(),
      this.leaveRequestModel
        .find({ tenantId, $or: [{ employeeId: empIdStr }, { employeeName: employee.fullName }] })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean()
        .exec(),
      this.slipModel
        .find({
          tenantId,
          $or: [{ employeeId: empIdStr }, { employeeCode: employee.employeeCode }],
        })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean()
        .exec(),
      this.policyModel.find({ tenantId, status: 'Active' }).lean().exec(),
      employee.salaryStructureId && Types.ObjectId.isValid(employee.salaryStructureId)
        ? this.salaryStructModel
            .findOne({ _id: new Types.ObjectId(employee.salaryStructureId), tenantId })
            .lean()
            .exec()
        : Promise.resolve(null),
    ]);

    return {
      employee,
      salaryStructure,
      benefits,
      goals,
      reviews,
      leaveBalances,
      leaveRequests,
      payslips,
      policiesStatus: policies.map(p => ({
        _id: p._id,
        title: p.title,
        policyCode: p.policyCode,
        category: p.category,
        acknowledged: (p.acknowledgedByEmployeeIds || []).includes(empIdStr),
      })),
    };
  }

  // --- BENEFITS ---
  @Get('benefits')
  @RequirePermissions('hr:read')
  async listBenefits(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'code',
        'category',
        'provider',
        'employerContribution',
        'employeeContribution',
        'frequency',
        'isActive',
        'createdAt',
      ],
      'name',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const statusFilter = asCleanString(query.status, 30);
    if (statusFilter === 'Active') filter.isActive = true;
    else if (statusFilter === 'Inactive') filter.isActive = false;
    const categoryFilter = asCleanString(query.category, 60);
    if (categoryFilter && categoryFilter !== 'All') filter.category = categoryFilter;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { name: rx },
        { code: rx },
        { category: rx },
        { provider: rx },
        { eligibility: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.benefitModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.benefitModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('benefits')
  @RequirePermissions('hr:write')
  async createBenefit(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Benefit plan name is required.');
    const enrolledEmployeeIds = Array.isArray(body?.enrolledEmployeeIds)
      ? body.enrolledEmployeeIds.map(id => asCleanString(id, 64)).filter(Boolean)
      : [];
    const allowedCategories = [
      'Health & Medical',
      'Insurance',
      'Meal & Hospitality',
      'Retirement & PF',
      'Transport & Housing',
      'Wellness',
    ] as const;
    const rawCategory = asCleanString(body?.category, 40);
    const category = allowedCategories.includes(rawCategory as (typeof allowedCategories)[number])
      ? (rawCategory as (typeof allowedCategories)[number])
      : 'Health & Medical';
    const allowedFreqs = ['Annual', 'Monthly', 'Per Shift'] as const;
    const rawFreq = asCleanString(body?.frequency, 20);
    const frequency = allowedFreqs.includes(rawFreq as (typeof allowedFreqs)[number])
      ? (rawFreq as (typeof allowedFreqs)[number])
      : 'Monthly';
    return this.benefitModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 24).toUpperCase() || `BEN-${Date.now().toString().slice(-3)}`,
      category,
      provider: asCleanString(body?.provider, 80),
      employerContribution: asPositiveNumber(body?.employerContribution, 0),
      employeeContribution: asPositiveNumber(body?.employeeContribution, 0),
      frequency,
      eligibility: asCleanString(body?.eligibility, 100) || 'All Full-Time Staff',
      description: asCleanString(body?.description, 280),
      enrolledEmployeeIds,
      isActive: body?.isActive !== false,
    });
  }

  @Patch('benefits/:id')
  @RequirePermissions('hr:write')
  async updateBenefit(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid benefit id');
    return this.benefitModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        {
          $set: {
            ...(body.name ? { name: asCleanString(body.name, 100) } : {}),
            ...(body.category ? { category: asCleanString(body.category, 40) } : {}),
            ...(body.provider !== undefined ? { provider: asCleanString(body.provider, 80) } : {}),
            ...(body.employerContribution !== undefined
              ? { employerContribution: asPositiveNumber(body.employerContribution, 0) }
              : {}),
            ...(body.employeeContribution !== undefined
              ? { employeeContribution: asPositiveNumber(body.employeeContribution, 0) }
              : {}),
            ...(body.frequency ? { frequency: asCleanString(body.frequency, 20) } : {}),
            ...(body.eligibility !== undefined
              ? { eligibility: asCleanString(body.eligibility, 100) }
              : {}),
            ...(body.description !== undefined
              ? { description: asCleanString(body.description, 280) }
              : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Patch('benefits/:id/enrollment')
  @RequirePermissions('hr:write')
  async updateBenefitEnrollment(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { enrolledEmployeeIds?: string[] }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid benefit id');
    const cleanIds = Array.isArray(body?.enrolledEmployeeIds)
      ? Array.from(
          new Set(body.enrolledEmployeeIds.map(eid => asCleanString(eid, 64)).filter(Boolean))
        )
      : [];
    return this.benefitModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: { enrolledEmployeeIds: cleanIds } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('benefits/:id')
  @RequirePermissions('hr:write')
  async deleteBenefit(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid benefit id');
    await this.benefitModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- GOALS (OKRs / KPIs) ---
  @Get('goals')
  @RequirePermissions('hr:read')
  async listGoals(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'dueDate',
        'title',
        'employeeName',
        'departmentName',
        'category',
        'progressPct',
        'weightPct',
        'status',
        'createdAt',
      ],
      'dueDate',
      'asc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const allowedEmpIds = await this.getBranchEmployeeIds(auth, query.branchId);
    const empId = asCleanString(query.employeeId, 64);
    if (allowedEmpIds) {
      if (empId) {
        if (!allowedEmpIds.has(empId)) throw new ForbiddenException('Employee belongs to another branch.');
        filter.employeeId = empId;
      } else {
        filter.employeeId = { $in: Array.from(allowedEmpIds) };
      }
    } else if (empId) {
      filter.employeeId = empId;
    }
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ title: rx }, { employeeName: rx }, { departmentName: rx }, { category: rx }];
    }
    const [items, total] = await Promise.all([
      this.goalModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.goalModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('goals')
  @RequirePermissions('hr:write')
  async createGoal(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const title = asCleanString(body?.title, 140);
    const empId = asCleanString(body?.employeeId, 64);
    if (!title || !Types.ObjectId.isValid(empId))
      throw new BadRequestException('Goal title and valid employee are required.');
    const emp = await this.empModel
      .findOne({ _id: new Types.ObjectId(empId), tenantId })
      .lean()
      .exec();
    if (!emp) throw new NotFoundException('Employee not found.');
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      emp.branchId &&
      String(emp.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Cannot create goal for employee in another branch.');
    }

    const targetValue = Math.max(1, asPositiveNumber(body?.targetValue, 100));
    const currentValue = asPositiveNumber(body?.currentValue, 0);
    const progressPct =
      body?.progressPct !== undefined
        ? Math.min(100, Math.max(0, asPositiveNumber(body.progressPct, 0)))
        : Math.min(100, Math.round((currentValue / targetValue) * 100));

    const allowedGoalCategories = [
      'Cost & Waste',
      'Culinary & Kitchen',
      'Leadership',
      'Revenue & Upsell',
      'Service Quality',
    ] as const;
    const rawGoalCategory = asCleanString(body?.category, 40);
    const category = allowedGoalCategories.includes(
      rawGoalCategory as (typeof allowedGoalCategories)[number]
    )
      ? (rawGoalCategory as (typeof allowedGoalCategories)[number])
      : 'Service Quality';
    const allowedGoalStatuses = ['At Risk', 'Completed', 'Not Started', 'On Track'] as const;
    const rawGoalStatus = asCleanString(body?.status, 30);
    const goalStatus =
      progressPct >= 100
        ? ('Completed' as const)
        : allowedGoalStatuses.includes(rawGoalStatus as (typeof allowedGoalStatuses)[number])
          ? (rawGoalStatus as (typeof allowedGoalStatuses)[number])
          : ('On Track' as const);

    return this.goalModel.create({
      tenantId,
      employeeId: String(emp._id),
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
      departmentName: emp.departmentName,
      title,
      category,
      metricTarget: asCleanString(body?.metricTarget, 100),
      currentValue,
      targetValue,
      unit: asCleanString(body?.unit, 20) || '%',
      progressPct,
      dueDate: asCleanString(body?.dueDate, 20) || '2026-12-31',
      weightPct: Math.min(100, asPositiveNumber(body?.weightPct, 25)),
      status: goalStatus,
      notes: asCleanString(body?.notes, 240),
    });
  }

  @Patch('goals/:id')
  @RequirePermissions('hr:write')
  async updateGoal(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid goal id');
    const allowedEmpIds = await this.getBranchEmployeeIds(auth);
    if (allowedEmpIds) {
      const target = await this.goalModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
        .lean()
        .exec();
      if (target?.employeeId && !allowedEmpIds.has(target.employeeId)) {
        throw new ForbiddenException('Goal belongs to another branch.');
      }
    }
    const updates: Record<string, unknown> = {};
    if (body.title) updates.title = asCleanString(body.title, 140);
    if (body.currentValue !== undefined)
      updates.currentValue = asPositiveNumber(body.currentValue, 0);
    if (body.targetValue !== undefined)
      updates.targetValue = Math.max(1, asPositiveNumber(body.targetValue, 100));
    if (body.progressPct !== undefined)
      updates.progressPct = Math.min(100, Math.max(0, asPositiveNumber(body.progressPct, 0)));
    if (body.status) updates.status = asCleanString(body.status, 30);
    if (body.notes !== undefined) updates.notes = asCleanString(body.notes, 240);
    if (updates.progressPct === 100 && !body.status) updates.status = 'Completed';

    return this.goalModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: updates },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('goals/:id')
  @RequirePermissions('hr:write')
  async deleteGoal(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid goal id');
    const allowedEmpIds = await this.getBranchEmployeeIds(auth);
    if (allowedEmpIds) {
      const target = await this.goalModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
        .lean()
        .exec();
      if (target?.employeeId && !allowedEmpIds.has(target.employeeId)) {
        throw new ForbiddenException('Goal belongs to another branch.');
      }
    }
    await this.goalModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- PERFORMANCE REVIEWS ---
  @Get('reviews')
  @RequirePermissions('hr:read')
  async listReviews(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'reviewedAt',
        'employeeName',
        'departmentName',
        'reviewPeriod',
        'reviewType',
        'reviewerName',
        'rating',
        'kpiScore',
        'recommendation',
        'status',
        'createdAt',
      ],
      'reviewedAt',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const allowedEmpIds = await this.getBranchEmployeeIds(auth, query.branchId);
    const empId = asCleanString(query.employeeId, 64);
    if (allowedEmpIds) {
      if (empId) {
        if (!allowedEmpIds.has(empId)) throw new ForbiddenException('Employee belongs to another branch.');
        filter.employeeId = empId;
      } else {
        filter.employeeId = { $in: Array.from(allowedEmpIds) };
      }
    } else if (empId) {
      filter.employeeId = empId;
    }
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { employeeName: rx },
        { reviewPeriod: rx },
        { departmentName: rx },
        { reviewerName: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.reviewModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.reviewModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('reviews')
  @RequirePermissions('hr:write')
  async createReview(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const empId = asCleanString(body?.employeeId, 64);
    if (!Types.ObjectId.isValid(empId))
      throw new BadRequestException('Select an employee for performance review.');
    const emp = await this.empModel
      .findOne({ _id: new Types.ObjectId(empId), tenantId })
      .lean()
      .exec();
    if (!emp) throw new NotFoundException('Employee not found.');
    if (
      !auth.hasAllBranchAccess &&
      auth.enforcedBranchId &&
      emp.branchId &&
      String(emp.branchId) !== auth.enforcedBranchId
    ) {
      throw new ForbiddenException('Cannot create review for employee in another branch.');
    }

    const rating = Math.min(5, Math.max(1, asPositiveNumber(body?.rating, 4)));
    const kpiScore = Math.min(100, Math.max(0, asPositiveNumber(body?.kpiScore, 85)));

    const allowedReviewTypes = ['360 Review', 'Annual', 'Probation', 'Quarterly'] as const;
    const rawRevType = asCleanString(body?.reviewType, 30);
    const reviewType = allowedReviewTypes.includes(
      rawRevType as (typeof allowedReviewTypes)[number]
    )
      ? (rawRevType as (typeof allowedReviewTypes)[number])
      : 'Quarterly';
    const allowedRecommendations = ['Coaching Plan', 'Merit Raise', 'Promote', 'Retain'] as const;
    const rawRec = asCleanString(body?.recommendation, 40);
    const recommendation = allowedRecommendations.includes(
      rawRec as (typeof allowedRecommendations)[number]
    )
      ? (rawRec as (typeof allowedRecommendations)[number])
      : 'Retain';
    const allowedReviewStatuses = ['Acknowledged', 'Draft', 'Submitted'] as const;
    const rawRevStatus = asCleanString(body?.status, 30);
    const revStatus = allowedReviewStatuses.includes(
      rawRevStatus as (typeof allowedReviewStatuses)[number]
    )
      ? (rawRevStatus as (typeof allowedReviewStatuses)[number])
      : 'Submitted';

    const created = await this.reviewModel.create({
      tenantId,
      employeeId: String(emp._id),
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
      departmentName: emp.departmentName,
      reviewerName: asCleanString(body?.reviewerName, 80) || auth.name,
      reviewPeriod: asCleanString(body?.reviewPeriod, 40) || 'Q4 2026',
      reviewType,
      rating,
      kpiScore,
      strengths: asCleanString(body?.strengths, 400),
      improvements: asCleanString(body?.improvements, 400),
      goalsSummary: asCleanString(body?.goalsSummary, 300),
      recommendation,
      status: revStatus,
      reviewedAt: new Date(),
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'PerformanceReview',
      resourceId: String(created._id),
      summary: `Logged ${created.reviewPeriod} review (${created.rating}/5) for ${emp.fullName}`,
    });
    return created;
  }

  @Patch('reviews/:id')
  @RequirePermissions('hr:write')
  async updateReview(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid review id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const allowedEmpIds = await this.getBranchEmployeeIds(auth);
    const existing = await this.reviewModel
      .findOne({ _id: new Types.ObjectId(id), tenantId })
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Performance review not found.');
    if (allowedEmpIds && !allowedEmpIds.has(String(existing.employeeId))) {
      throw new ForbiddenException('Performance review belongs to another branch.');
    }
    return this.reviewModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId },
        {
          $set: {
            ...(body.rating !== undefined
              ? { rating: Math.min(5, Math.max(1, asPositiveNumber(body.rating, 4))) }
              : {}),
            ...(body.kpiScore !== undefined
              ? { kpiScore: Math.min(100, Math.max(0, asPositiveNumber(body.kpiScore, 85))) }
              : {}),
            ...(body.strengths !== undefined
              ? { strengths: asCleanString(body.strengths, 400) }
              : {}),
            ...(body.improvements !== undefined
              ? { improvements: asCleanString(body.improvements, 400) }
              : {}),
            ...(body.recommendation
              ? { recommendation: asCleanString(body.recommendation, 40) }
              : {}),
            ...(body.status ? { status: asCleanString(body.status, 30) } : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('reviews/:id')
  @RequirePermissions('hr:write')
  async deleteReview(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid review id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const allowedEmpIds = await this.getBranchEmployeeIds(auth);
    const existing = await this.reviewModel
      .findOne({ _id: new Types.ObjectId(id), tenantId })
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Performance review not found.');
    if (allowedEmpIds && !allowedEmpIds.has(String(existing.employeeId))) {
      throw new ForbiddenException('Performance review belongs to another branch.');
    }
    await this.reviewModel.deleteOne({ _id: new Types.ObjectId(id), tenantId }).exec();
    return { ok: true };
  }

  // --- HR POLICIES ---
  @Get('policies')
  @RequirePermissions('hr:read')
  async listPolicies(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['createdAt', 'policyCode', 'title', 'category', 'version', 'effectiveDate', 'status'],
      'createdAt',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const category = asCleanString(query.category, 60);
    if (category && category !== 'All') filter.category = category;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ title: rx }, { policyCode: rx }, { category: rx }, { summary: rx }];
    }
    const [items, total] = await Promise.all([
      this.policyModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.policyModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('policies')
  @RequirePermissions('hr:write')
  async createPolicy(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const title = asCleanString(body?.title, 120);
    if (!title) throw new BadRequestException('Policy title is required.');
    const allowedPolicyCategories = [
      'Attendance & Leave',
      'Code of Conduct',
      'Compensation & Tips',
      'Data Privacy',
      'Food Safety & Hygiene',
      'Uniform & Grooming',
    ] as const;
    const rawPolCat = asCleanString(body?.category, 50);
    const category = allowedPolicyCategories.includes(
      rawPolCat as (typeof allowedPolicyCategories)[number]
    )
      ? (rawPolCat as (typeof allowedPolicyCategories)[number])
      : 'Code of Conduct';
    const allowedPolStatuses = ['Active', 'Archived', 'Draft'] as const;
    const rawPolStatus = asCleanString(body?.status, 24);
    const polStatus = allowedPolStatuses.includes(
      rawPolStatus as (typeof allowedPolStatuses)[number]
    )
      ? (rawPolStatus as (typeof allowedPolStatuses)[number])
      : 'Active';

    return this.policyModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      title,
      policyCode:
        asCleanString(body?.policyCode, 24).toUpperCase() ||
        `POL-${Date.now().toString().slice(-4)}`,
      category,
      version: asCleanString(body?.version, 16) || '1.0',
      effectiveDate:
        asCleanString(body?.effectiveDate, 20) || new Date().toISOString().slice(0, 10),
      mandatoryAck: body?.mandatoryAck !== false,
      summary: asCleanString(body?.summary, 300),
      content: asCleanString(body?.content, 3000),
      acknowledgedByEmployeeIds: [],
      status: polStatus,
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
    return this.policyModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        {
          $set: {
            ...(body.title ? { title: asCleanString(body.title, 120) } : {}),
            ...(body.category ? { category: asCleanString(body.category, 50) } : {}),
            ...(body.version ? { version: asCleanString(body.version, 16) } : {}),
            ...(body.effectiveDate ? { effectiveDate: asCleanString(body.effectiveDate, 20) } : {}),
            ...(body.mandatoryAck !== undefined
              ? { mandatoryAck: Boolean(body.mandatoryAck) }
              : {}),
            ...(body.summary !== undefined ? { summary: asCleanString(body.summary, 300) } : {}),
            ...(body.content !== undefined ? { content: asCleanString(body.content, 3000) } : {}),
            ...(body.status ? { status: asCleanString(body.status, 24) } : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Post('policies/:id/acknowledge')
  @RequireAnyPermissions('hr:write', 'hr:read')
  async acknowledgePolicy(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { employeeId?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid policy id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const empId = asCleanString(body?.employeeId, 64);
    let targetId = empId;
    if (!targetId) {
      const emp = await this.empModel.findOne({ tenantId, fullName: auth.name }).lean().exec();
      targetId = emp ? String(emp._id) : auth.userId;
    }
    return this.policyModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId },
        { $addToSet: { acknowledgedByEmployeeIds: targetId } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('policies/:id')
  @RequirePermissions('hr:write')
  async deletePolicy(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid policy id');
    await this.policyModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }
}
