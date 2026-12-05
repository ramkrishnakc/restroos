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
  Employee,
  FinancialAccount,
  LeaveRequest,
  PayrollBatchRun,
  PayrollPayment,
  PayrollPeriod,
  PayrollRun,
  SalaryStructure,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';

@Controller('api/organization/payroll')
@UseGuards(AuthGuard)
export class PayrollController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(PayrollRun.name)) private readonly slipModel: Model<PayrollRun>,
    @Inject(getModelToken(PayrollBatchRun.name))
    private readonly batchRunModel: Model<PayrollBatchRun>,
    @Inject(getModelToken(PayrollPeriod.name)) private readonly periodModel: Model<PayrollPeriod>,
    @Inject(getModelToken(SalaryStructure.name))
    private readonly structureModel: Model<SalaryStructure>,
    @Inject(getModelToken(PayrollPayment.name))
    private readonly paymentModel: Model<PayrollPayment>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(LeaveRequest.name)) private readonly leaveModel: Model<LeaveRequest>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  private branchScope(auth: AuthenticatedContext, queryBranchId?: unknown): Record<string, unknown> {
    const bId =
      !auth.hasAllBranchAccess && auth.enforcedBranchId
        ? auth.enforcedBranchId
        : asCleanString(queryBranchId, 64);
    return bId && Types.ObjectId.isValid(bId) ? { branchId: new Types.ObjectId(bId) } : {};
  }

  @Get('dashboard')
  @RequirePermissions('payroll:read')
  async getDashboard(@CurrentUser() auth: AuthenticatedContext, @Query('branchId') branchId?: string) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const branchMatch = this.branchScope(auth, branchId);
    const [slips, runs, periods, structures, payments, employees] = await Promise.all([
      this.slipModel.find({ tenantId, ...branchMatch }).sort({ createdAt: -1 }).lean().exec(),
      this.batchRunModel.find({ tenantId }).sort({ createdAt: -1 }).lean().exec(),
      this.periodModel.find({ tenantId }).sort({ startDate: -1 }).lean().exec(),
      this.structureModel.find({ tenantId }).sort({ name: 1 }).lean().exec(),
      this.paymentModel.find({ tenantId }).sort({ paidAt: -1 }).lean().exec(),
      this.empModel
        .find({ tenantId, status: { $ne: 'Terminated' }, ...branchMatch })
        .lean()
        .exec(),
    ]);

    const paidSlips = slips.filter(s => s.status === 'Paid');
    const pendingSlips = slips.filter(s => s.status !== 'Paid');
    const totalDisbursedNet = paidSlips.reduce((s, p) => s + p.netPay, 0);
    const pendingDisbursementNet = pendingSlips.reduce((s, p) => s + p.netPay, 0);
    const totalGrossYtd = slips.reduce(
      (s, p) => s + (p.grossPay || p.basePay + p.overtimeAndTips),
      0
    );
    const totalDeductionsYtd = slips.reduce((s, p) => s + (p.deductions || 0), 0);
    const monthlyBaseLiability = employees.reduce((s, e) => s + (e.baseMonthlySalary || 0), 0);

    const deptMap = new Map<
      string,
      { department: string; headcount: number; slipsCount: number; netTotal: number }
    >();
    for (const emp of employees) {
      const entry = deptMap.get(emp.departmentName) ?? {
        department: emp.departmentName,
        headcount: 0,
        slipsCount: 0,
        netTotal: 0,
      };
      entry.headcount += 1;
      deptMap.set(emp.departmentName, entry);
    }
    for (const s of slips) {
      const dept = s.departmentName || 'General';
      const entry = deptMap.get(dept) ?? {
        department: dept,
        headcount: 0,
        slipsCount: 0,
        netTotal: 0,
      };
      entry.slipsCount += 1;
      entry.netTotal = Number((entry.netTotal + s.netPay).toFixed(2));
      deptMap.set(dept, entry);
    }

    return {
      summary: {
        totalDisbursedNet: Number(totalDisbursedNet.toFixed(2)),
        pendingDisbursementNet: Number(pendingDisbursementNet.toFixed(2)),
        pendingSlipsCount: pendingSlips.length,
        totalGrossYtd: Number(totalGrossYtd.toFixed(2)),
        totalDeductionsYtd: Number(totalDeductionsYtd.toFixed(2)),
        monthlyBaseLiability: Number(monthlyBaseLiability.toFixed(2)),
        totalRuns: runs.length,
        openPeriods: periods.filter(p => p.status !== 'Closed').length,
        activeStructures: structures.filter(st => st.isActive).length,
        coveredEmployees: employees.length,
        paymentsCount: payments.length,
      },
      departmentBreakdown: Array.from(deptMap.values()),
      recentRuns: runs.slice(0, 5),
      recentPayments: payments.slice(0, 6),
      upcomingPeriods: periods.slice(0, 4),
    };
  }

  // --- SALARY STRUCTURES ---
  @Get('salary-structures')
  @RequirePermissions('payroll:read')
  async listSalaryStructures(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'name',
        'code',
        'employmentType',
        'payFrequency',
        'basicPercent',
        'taxRatePercent',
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
      filter.$or = [{ name: rx }, { code: rx }, { employmentType: rx }, { description: rx }];
    }
    const [items, total] = await Promise.all([
      this.structureModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.structureModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('salary-structures')
  @RequirePermissions('payroll:write')
  async createSalaryStructure(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 100);
    if (!name) throw new BadRequestException('Salary structure name is required.');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const isDefault = Boolean(body?.isDefault);
    if (isDefault) {
      await this.structureModel.updateMany({ tenantId }, { $set: { isDefault: false } }).exec();
    }
    const freq =
      body?.payFrequency === 'Bi-Weekly' || body?.payFrequency === 'Weekly'
        ? body.payFrequency
        : 'Monthly';
    return this.structureModel.create({
      tenantId,
      name,
      code: asCleanString(body?.code, 24).toUpperCase() || `SS-${Date.now().toString().slice(-4)}`,
      employmentType: asCleanString(body?.employmentType, 40) || 'Full-Time',
      payFrequency: freq,
      basicPercent: asPositiveNumber(body?.basicPercent, 60),
      hraPercent: asPositiveNumber(body?.hraPercent, 20),
      allowanceFixed: asPositiveNumber(body?.allowanceFixed, 2000),
      overtimeHourlyRate: asPositiveNumber(body?.overtimeHourlyRate, 300),
      providentFundPercent: asPositiveNumber(body?.providentFundPercent, 10),
      socialSecurityPercent: asPositiveNumber(body?.socialSecurityPercent, 1),
      taxRatePercent: asPositiveNumber(body?.taxRatePercent, 5),
      latePenaltyPerDay: asPositiveNumber(body?.latePenaltyPerDay, 0),
      description: asCleanString(body?.description, 240),
      isDefault,
      isActive: body?.isActive !== false,
    });
  }

  @Patch('salary-structures/:id')
  @RequirePermissions('payroll:write')
  async updateSalaryStructure(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid salary structure id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    if (body.isDefault === true) {
      await this.structureModel.updateMany({ tenantId }, { $set: { isDefault: false } }).exec();
    }
    return this.structureModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId },
        {
          $set: {
            ...(body.name ? { name: asCleanString(body.name, 100) } : {}),
            ...(body.employmentType
              ? { employmentType: asCleanString(body.employmentType, 40) }
              : {}),
            ...(body.payFrequency ? { payFrequency: asCleanString(body.payFrequency, 20) } : {}),
            ...(body.basicPercent !== undefined
              ? { basicPercent: asPositiveNumber(body.basicPercent, 60) }
              : {}),
            ...(body.hraPercent !== undefined
              ? { hraPercent: asPositiveNumber(body.hraPercent, 20) }
              : {}),
            ...(body.allowanceFixed !== undefined
              ? { allowanceFixed: asPositiveNumber(body.allowanceFixed, 0) }
              : {}),
            ...(body.overtimeHourlyRate !== undefined
              ? { overtimeHourlyRate: asPositiveNumber(body.overtimeHourlyRate, 0) }
              : {}),
            ...(body.providentFundPercent !== undefined
              ? { providentFundPercent: asPositiveNumber(body.providentFundPercent, 0) }
              : {}),
            ...(body.socialSecurityPercent !== undefined
              ? { socialSecurityPercent: asPositiveNumber(body.socialSecurityPercent, 0) }
              : {}),
            ...(body.taxRatePercent !== undefined
              ? { taxRatePercent: asPositiveNumber(body.taxRatePercent, 0) }
              : {}),
            ...(body.description !== undefined
              ? { description: asCleanString(body.description, 240) }
              : {}),
            ...(body.isDefault !== undefined ? { isDefault: Boolean(body.isDefault) } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Post('salary-structures/:id/assign')
  @RequirePermissions('payroll:write')
  async assignStructureToEmployees(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { employeeIds?: string[] }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid salary structure id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const structure = await this.structureModel
      .findOne({ _id: new Types.ObjectId(id), tenantId })
      .lean()
      .exec();
    if (!structure) throw new NotFoundException('Salary structure not found.');

    const empIds = Array.isArray(body?.employeeIds)
      ? body.employeeIds.filter(eid => Types.ObjectId.isValid(eid))
      : [];
    if (empIds.length === 0) throw new BadRequestException('Select at least one employee.');
    await this.empModel
      .updateMany(
        {
          _id: { $in: empIds.map(eid => new Types.ObjectId(eid)) },
          tenantId,
          ...this.branchScope(auth),
        },
        { $set: { salaryStructureId: String(structure._id), salaryStructureName: structure.name } }
      )
      .exec();
    return { updatedCount: empIds.length, structureName: structure.name };
  }

  @Delete('salary-structures/:id')
  @RequirePermissions('payroll:write')
  async deleteSalaryStructure(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid salary structure id');
    await this.structureModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- PAYROLL PERIODS ---
  @Get('periods')
  @RequirePermissions('payroll:read')
  async listPeriods(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'startDate',
        'endDate',
        'payDate',
        'periodCode',
        'name',
        'frequency',
        'workingDays',
        'status',
        'createdAt',
      ],
      'startDate',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { periodCode: rx }, { frequency: rx }];
    }
    const [items, total] = await Promise.all([
      this.periodModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.periodModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('periods')
  @RequirePermissions('payroll:write')
  async createPeriod(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const name = asCleanString(body?.name, 80);
    const startDate = asCleanString(body?.startDate, 20);
    const endDate = asCleanString(body?.endDate, 20);
    const payDate = asCleanString(body?.payDate, 20) || endDate;
    if (!name || !startDate || !endDate)
      throw new BadRequestException('Period name, start date, and end date are required.');
    const freq =
      body?.frequency === 'Bi-Weekly' || body?.frequency === 'Weekly' ? body.frequency : 'Monthly';
    return this.periodModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      periodCode:
        asCleanString(body?.periodCode, 24) ||
        `PP-${startDate.slice(0, 7)}-${Date.now().toString().slice(-2)}`,
      name,
      frequency: freq,
      startDate,
      endDate,
      payDate,
      workingDays: Math.max(1, asPositiveNumber(body?.workingDays, freq === 'Monthly' ? 26 : 13)),
      status: 'Open',
    });
  }

  @Patch('periods/:id')
  @RequirePermissions('payroll:write')
  async updatePeriod(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid period id');
    return this.periodModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        {
          $set: {
            ...(body.name ? { name: asCleanString(body.name, 80) } : {}),
            ...(body.payDate ? { payDate: asCleanString(body.payDate, 20) } : {}),
            ...(body.workingDays !== undefined
              ? { workingDays: Math.max(1, asPositiveNumber(body.workingDays, 26)) }
              : {}),
            ...(body.status && ['Open', 'Processing', 'Closed'].includes(String(body.status))
              ? { status: String(body.status) }
              : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Delete('periods/:id')
  @RequirePermissions('payroll:write')
  async deletePeriod(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid period id');
    await this.periodModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  // --- PAYROLL RUNS ---
  @Get('runs')
  @RequirePermissions('payroll:read')
  async listRuns(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'runNumber',
      'periodLabel',
      'payDate',
      'departmentFilter',
      'employeeCount',
      'totalGross',
      'totalDeductions',
      'totalNet',
      'paidCount',
      'executedBy',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { runNumber: rx },
        { periodLabel: rx },
        { departmentFilter: rx },
        { executedBy: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.batchRunModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.batchRunModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Get('runs/:id')
  @RequirePermissions('payroll:read')
  async getRunDetail(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid run id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const run = await this.batchRunModel
      .findOne({ _id: new Types.ObjectId(id), tenantId })
      .lean()
      .exec();
    if (!run) throw new NotFoundException('Payroll run not found.');
    const slips = await this.slipModel
      .find({ tenantId, batchRunId: String(run._id), ...this.branchScope(auth) })
      .sort({ employeeName: 1 })
      .lean()
      .exec();
    return { run, slips };
  }

  @Post('runs/execute')
  @RequirePermissions('payroll:write')
  async executePayrollRun(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>
  ) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const periodIdStr = asCleanString(body?.periodId, 64);
    const period =
      periodIdStr && Types.ObjectId.isValid(periodIdStr)
        ? await this.periodModel.findOne({ _id: new Types.ObjectId(periodIdStr), tenantId }).exec()
        : null;

    const periodLabel =
      period?.name || asCleanString(body?.periodLabel, 80) || 'Dec 2026 — Cycle 1';
    const frequency =
      period?.frequency || (body?.frequency === 'Bi-Weekly' ? 'Bi-Weekly' : 'Monthly');
    const workingDays =
      period?.workingDays || (frequency === 'Monthly' ? 26 : frequency === 'Bi-Weekly' ? 13 : 6);
    const payDate =
      period?.payDate || asCleanString(body?.payDate, 20) || new Date().toISOString().slice(0, 10);
    const departmentFilter = asCleanString(body?.departmentFilter, 80) || 'All Departments';
    const overtimeHoursDefault = asPositiveNumber(body?.defaultOvertimeHours, 2);

    const empFilter: Record<string, unknown> = {
      tenantId,
      status: 'Active',
      ...this.branchScope(auth, body?.branchId),
    };
    if (departmentFilter && departmentFilter !== 'All Departments') {
      empFilter.departmentName = departmentFilter;
    }

    const [employees, structures, approvedUnpaidLeaves] = await Promise.all([
      this.empModel.find(empFilter).lean().exec(),
      this.structureModel.find({ tenantId }).lean().exec(),
      period
        ? this.leaveModel
            .find({
              tenantId,
              status: 'Approved',
              leaveType: /Unpaid|LWP/i,
              startDate: { $lte: period.endDate },
              endDate: { $gte: period.startDate },
            })
            .lean()
            .exec()
        : Promise.resolve([]),
    ]);

    if (employees.length === 0) {
      throw new BadRequestException('No active employees match the selected department filter.');
    }

    const defaultStruct = structures.find(s => s.isDefault) ?? structures[0];
    const structMap = new Map(structures.map(s => [String(s._id), s]));
    const factor = frequency === 'Monthly' ? 1 : frequency === 'Bi-Weekly' ? 0.5 : 0.25;
    const runNumber = `PRUN-${Date.now().toString().slice(-6)}`;

    const { batchRun, slipsCount } = await runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const batch = await new this.batchRunModel({
        tenantId,
        runNumber,
        periodId: period ? String(period._id) : '',
        periodLabel,
        payDate,
        departmentFilter,
        employeeCount: employees.length,
        totalGross: 0,
        totalDeductions: 0,
        totalNet: 0,
        paidCount: 0,
        status: body?.autoApprove ? 'Approved' : 'Draft',
        executedBy: auth.name,
        notes: asCleanString(body?.notes, 240),
      }).save(sOpts);

      let totalGross = 0;
      let totalDeductions = 0;
      let totalNet = 0;

      const slipDocs = employees.map(emp => {
        const struct =
          (emp.salaryStructureId ? structMap.get(emp.salaryStructureId) : undefined) ?? defaultStruct;
        const baseSalaryForPeriod = Number(((emp.baseMonthlySalary || 0) * factor).toFixed(2));
        const basicPct = struct ? struct.basicPercent : 60;
        const basicPay = Number((baseSalaryForPeriod * (basicPct / 100)).toFixed(2));
        const hraPay = Number((baseSalaryForPeriod * ((struct?.hraPercent ?? 20) / 100)).toFixed(2));
        const fixedAllow = Number(((struct?.allowanceFixed ?? 0) * factor).toFixed(2));
        const allowances = Number(
          (baseSalaryForPeriod - basicPay + fixedAllow * 0.25 + hraPay * 0.1).toFixed(2)
        );
        const overtimeAndTips = Number(
          (overtimeHoursDefault * (struct?.overtimeHourlyRate ?? 300)).toFixed(2)
        );
        const grossPay = Number((basicPay + allowances + overtimeAndTips).toFixed(2));

        const unpaidLeaveDays = approvedUnpaidLeaves
          .filter(l => l.employeeId === String(emp._id) || l.employeeName === emp.fullName)
          .reduce((s, l) => s + l.daysCount, 0);
        const leavePenalty =
          workingDays > 0
            ? Number(((baseSalaryForPeriod / workingDays) * unpaidLeaveDays).toFixed(2))
            : 0;

        const pfDeduction = Number(
          (basicPay * ((struct?.providentFundPercent ?? 10) / 100)).toFixed(2)
        );
        const ssfDeduction = Number(
          (basicPay * ((struct?.socialSecurityPercent ?? 1) / 100)).toFixed(2)
        );
        const taxDeduction = Number((grossPay * ((struct?.taxRatePercent ?? 5) / 100)).toFixed(2));
        const otherDeductions = Number((ssfDeduction + leavePenalty).toFixed(2));
        const deductions = Number((pfDeduction + taxDeduction + otherDeductions).toFixed(2));
        const netPay = Math.max(0, Number((grossPay - deductions).toFixed(2)));

        totalGross += grossPay;
        totalDeductions += deductions;
        totalNet += netPay;

        return {
          tenantId,
          branchId: emp.branchId,
          batchRunId: String(batch._id),
          runNumber,
          periodId: period ? String(period._id) : '',
          periodLabel,
          employeeId: String(emp._id),
          employeeName: emp.fullName,
          employeeCode: emp.employeeCode,
          departmentName: emp.departmentName,
          salaryStructureName: struct?.name ?? 'Standard Structure',
          basePay: baseSalaryForPeriod,
          basicPay,
          allowances,
          overtimeAndTips,
          grossPay,
          taxDeduction,
          pfDeduction,
          otherDeductions,
          deductions,
          netPay,
          workingDays,
          unpaidLeaveDays,
          paymentMethod: 'Bank Transfer',
          status: 'Pending',
        };
      });

      await this.slipModel.insertMany(slipDocs, sOpts);

      batch.totalGross = Number(totalGross.toFixed(2));
      batch.totalDeductions = Number(totalDeductions.toFixed(2));
      batch.totalNet = Number(totalNet.toFixed(2));
      await batch.save(sOpts);

      if (period && period.status === 'Open') {
        await this.periodModel.updateOne({ _id: period._id, tenantId }, { $set: { status: 'Processing' } }, sOpts).exec();
      }

      return { batchRun: batch.toObject(), slipsCount: slipDocs.length };
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'PayrollBatchRun',
      resourceId: String(batchRun._id),
      summary: `Executed payroll run ${runNumber} (${employees.length} slips, ${periodLabel})`,
    });

    return { run: batchRun, slipsCount };
  }

  @Patch('runs/:id')
  @RequirePermissions('payroll:write')
  async updateRunStatus(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Draft' | 'Approved' | 'Completed' | 'Voided' }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid run id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const allowed = ['Draft', 'Approved', 'Completed', 'Voided'];

    return runInTransaction(this.mongoConnection, async (session) => {
      const sOpts = sessionOpts(session);
      const run = await this.batchRunModel.findOne({ _id: new Types.ObjectId(id), tenantId }, null, sOpts).exec();
      if (!run) throw new NotFoundException('Payroll run not found.');
      if (body?.status && allowed.includes(body.status)) {
        run.status = body.status;
        await run.save(sOpts);
        if (body.status === 'Voided') {
          await this.slipModel
            .updateMany(
              { tenantId, batchRunId: String(run._id), status: 'Pending' },
              { $set: { status: 'Voided' } },
              sOpts
            )
            .exec();
        }
      }
      return run.toObject();
    });
  }

  // --- PAYROLL PAYMENTS (DISBURSEMENTS) ---
  @Get('payments')
  @RequirePermissions('payroll:read')
  async listPayments(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      [
        'paidAt',
        'paymentNumber',
        'employeeName',
        'periodLabel',
        'runNumber',
        'paymentMethod',
        'paymentReference',
        'amount',
        'paidBy',
        'status',
      ],
      'paidAt',
      'desc'
    );
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { paymentNumber: rx },
        { employeeName: rx },
        { employeeCode: rx },
        { runNumber: rx },
        { paymentReference: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.paymentModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.paymentModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('payments/disburse')
  @RequirePermissions('payroll:write')
  async disbursePayroll(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      slipId?: string;
      batchRunId?: string;
      paymentMethod?: string;
      paymentReference?: string;
    }
  ) {
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const method = asCleanString(body?.paymentMethod, 40) || 'Bank Transfer';
    const refBase = asCleanString(body?.paymentReference, 60);

    const slipQuery: Record<string, unknown> = {
      tenantId,
      status: 'Pending',
      ...this.branchScope(auth),
    };
    if (body?.slipId) {
      if (!Types.ObjectId.isValid(body.slipId)) throw new BadRequestException('Invalid slip id');
      slipQuery._id = new Types.ObjectId(body.slipId);
    } else if (body?.batchRunId) {
      slipQuery.batchRunId = body.batchRunId;
    } else {
      throw new BadRequestException('Provide a slipId or batchRunId to disburse.');
    }

    const employees = await this.empModel.find({ tenantId }).lean().exec();
    const empByCode = new Map(employees.map(e => [e.employeeCode, e]));

    const { disbursedCount, totalDisbursed } = await runInTransaction(
      this.mongoConnection,
      async (session) => {
        const sOpts = sessionOpts(session);
        const slips = await this.slipModel.find(slipQuery, null, sOpts).exec();
        if (slips.length === 0) {
          throw new BadRequestException('No pending payslips matched this disbursement request.');
        }

        let disbursedSum = 0;
        const now = new Date();
        const touchedRunIds = new Set<string>();
        const paymentRecords: Array<Record<string, unknown>> = [];

        for (let i = 0; i < slips.length; i++) {
          const slip = slips[i]!;
          const ref =
            refBase ||
            `${method === 'Bank Transfer' ? 'NEFT' : 'PAY'}-${slip.employeeCode || 'EMP'}-${Date.now().toString().slice(-4)}${i}`;
          slip.status = 'Paid';
          slip.paidAt = now;
          slip.paymentMethod = method;
          slip.paymentReference = ref;
          slip.paidBy = auth.name;
          await slip.save(sOpts);

          disbursedSum += slip.netPay;
          if (slip.batchRunId) touchedRunIds.add(slip.batchRunId);

          const matchedEmp = empByCode.get(slip.employeeCode);
          const bankHint = matchedEmp?.bankName
            ? `${matchedEmp.bankName} ****${matchedEmp.bankAccountLast4 || '0000'}`
            : 'On File';

          paymentRecords.push({
            tenantId,
            paymentNumber: `PAYOUT-${Date.now().toString().slice(-6)}-${i + 1}`,
            payrollSlipId: String(slip._id),
            batchRunId: slip.batchRunId || '',
            runNumber: slip.runNumber || '',
            periodLabel: slip.periodLabel,
            employeeName: slip.employeeName,
            employeeCode: slip.employeeCode,
            amount: slip.netPay,
            paymentMethod: method,
            paymentReference: ref,
            bankAccountHint: bankHint,
            paidBy: auth.name,
            paidAt: now,
            status: 'Settled',
          });
        }

        await this.paymentModel.insertMany(paymentRecords, sOpts);

        for (const runId of touchedRunIds) {
          if (!Types.ObjectId.isValid(runId)) continue;
          const runSlips = await this.slipModel.find({ tenantId, batchRunId: runId }, null, sOpts).lean().exec();
          const paidCnt = runSlips.filter(s => s.status === 'Paid').length;
          const nextStatus =
            paidCnt >= runSlips.length ? 'Completed' : paidCnt > 0 ? 'Partially Paid' : 'Approved';
          const updatedRun = await this.batchRunModel
            .findByIdAndUpdate(
              runId,
              { $set: { paidCount: paidCnt, status: nextStatus } },
              { returnDocument: 'after', ...sOpts }
            )
            .lean()
            .exec();
          if (
            updatedRun?.periodId &&
            nextStatus === 'Completed' &&
            Types.ObjectId.isValid(updatedRun.periodId)
          ) {
            await this.periodModel
              .findByIdAndUpdate(updatedRun.periodId, { $set: { status: 'Closed' } }, sOpts)
              .exec();
          }
        }

        const roundedSum = Number(disbursedSum.toFixed(2));
        await this.accountModel
          .findOneAndUpdate(
            { tenantId, code: '5200' },
            { $inc: { balance: roundedSum } },
            sOpts
          )
          .exec();
        await this.accountModel
          .findOneAndUpdate(
            { tenantId, code: '1010' },
            { $inc: { balance: -roundedSum } },
            sOpts
          )
          .exec();

        return { disbursedCount: slips.length, totalDisbursed: roundedSum };
      }
    );

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'PayrollDisbursement',
      summary: `Disbursed ${disbursedCount} payslips totaling ${totalDisbursed.toFixed(2)} via ${method}`,
    });

    return { disbursedCount, totalDisbursed };
  }

  // --- PAYROLL HISTORY ---
  @Get('history')
  @RequirePermissions('payroll:read')
  async listHistory(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'periodLabel',
      'runNumber',
      'employeeName',
      'employeeCode',
      'departmentName',
      'basePay',
      'overtimeAndTips',
      'grossPay',
      'deductions',
      'netPay',
      'status',
    ]);
    const filter: Record<string, unknown> = {
      tenantId: new Types.ObjectId(auth.activeTenantId),
      ...this.branchScope(auth, query.branchId),
    };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const periodLabel = asCleanString(query.periodLabel, 80);
    if (periodLabel && periodLabel !== 'All') filter.periodLabel = periodLabel;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { employeeName: rx },
        { employeeCode: rx },
        { periodLabel: rx },
        { runNumber: rx },
        { departmentName: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.slipModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.slipModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }
}
