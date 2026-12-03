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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { ALL_PERMISSIONS } from '@restro/shared';
import { Model, Types } from 'mongoose';
import { AuthGuard, type AuthenticatedContext, CurrentUser, RequirePermissions } from '../../common/auth.guard.ts';
import { imageMulterOptions } from '../../common/media.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  hashPassword,
  parsePaginationAndSort,
} from '../../common/security.ts';
import {
  Branch,
  Department,
  Designation,
  Employee,
  FinancialAccount,
  LeaveRequest,
  PayrollRun,
  Role,
  SalaryStructure,
  User,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import { HrController } from './hr.controller.ts';
import { LeaveController } from './leave.controller.ts';
import { PayrollController } from './payroll.controller.ts';

@Controller('api/organization')
@UseGuards(AuthGuard)
export class OrganizationController {
  constructor(
    @Inject(getModelToken(Department.name)) private readonly deptModel: Model<Department>,
    @Inject(getModelToken(Designation.name)) private readonly desigModel: Model<Designation>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(PayrollRun.name)) private readonly payrollModel: Model<PayrollRun>,
    @Inject(getModelToken(LeaveRequest.name)) private readonly leaveModel: Model<LeaveRequest>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(FinancialAccount.name)) private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(SalaryStructure.name)) private readonly salaryStructModel: Model<SalaryStructure>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
  ) {}

  private sanitizeAvatarUrl(rawUrl: unknown): string | undefined {
    const val = asCleanString(rawUrl, 300);
    if (!val) return undefined;
    if (val.startsWith('/api/media/') || val.startsWith('/src/assets/') || val.startsWith('https://')) {
      return val;
    }
    return undefined;
  }

  @Post('upload-image')
  @RequirePermissions('hr:write')
  @UseInterceptors(FileInterceptor('file', imageMulterOptions))
  async uploadEmployeeImage(
    @CurrentUser() auth: AuthenticatedContext,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Please select a valid PNG, JPG, WebP, or GIF image.');
    const imageUrl = `/api/media/${file.filename}`;
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPLOAD',
      resource: 'EmployeeAvatar',
      resourceId: file.filename,
      summary: `Uploaded employee profile photo ${file.originalname}`,
    });
    return { imageUrl };
  }

  @Get('departments')
  async listDepartments(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['name', 'code', 'createdAt']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { headName: rx }];
    }
    const [items, total] = await Promise.all([
      this.deptModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.deptModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('departments')
  @RequirePermissions('hr:write')
  async createDepartment(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { name?: string; code?: string; costCenter?: string; headName?: string },
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Department name is required.');
    const created = await this.deptModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 20) || `DEP-${Date.now().toString().slice(-3)}`,
      costCenter: asCleanString(body?.costCenter, 20),
      headName: asCleanString(body?.headName, 80),
    });
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Department',
      resourceId: String(created._id),
      summary: `Added department ${created.name}`,
    });
    return created;
  }

  @Delete('departments/:id')
  @RequirePermissions('hr:write')
  async deleteDepartment(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid department id');
    await this.deptModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  @Get('designations')
  async listDesignations(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['title', 'departmentName', 'level', 'createdAt']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ title: rx }, { departmentName: rx }];
    }
    const [items, total] = await Promise.all([
      this.desigModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.desigModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('designations')
  @RequirePermissions('hr:write')
  async createDesignation(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { title?: string; departmentName?: string; level?: number },
  ) {
    const title = asCleanString(body?.title, 80);
    if (!title) throw new BadRequestException('Designation title is required.');
    return this.desigModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      title,
      departmentName: asCleanString(body?.departmentName, 80) || 'Operations',
      level: Math.min(10, Math.max(1, asPositiveNumber(body?.level, 2))),
    });
  }

  @Delete('designations/:id')
  @RequirePermissions('hr:write')
  async deleteDesignation(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid designation id');
    await this.desigModel.deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) }).exec();
    return { ok: true };
  }

  @Get('roles')
  async listRoles(@CurrentUser() auth: AuthenticatedContext) {
    const items = await this.roleModel.find({ tenantId: new Types.ObjectId(auth.activeTenantId) }).sort({ isSystem: -1, name: 1 }).lean().exec();
    return { items, availablePermissions: [...ALL_PERMISSIONS] };
  }

  @Post('roles')
  @RequirePermissions('roles:manage')
  async createRole(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { name?: string; key?: string; description?: string; permissions?: string[] },
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Role name is required.');
    const key = asCleanString(body?.key, 40).toUpperCase() || name.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    const allowedSet = new Set<string>(ALL_PERMISSIONS);
    const permissions = Array.isArray(body?.permissions) ? body.permissions.filter((p) => allowedSet.has(p)) : [];

    const role = await this.roleModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      key,
      name,
      description: asCleanString(body?.description, 200),
      permissions,
      isSystem: false,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Role',
      resourceId: String(role._id),
      summary: `Created RBAC role ${role.name} with ${permissions.length} permissions`,
    });
    return role;
  }

  @Patch('roles/:id')
  @RequirePermissions('roles:manage')
  async updateRolePermissions(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { name?: string; description?: string; permissions?: string[] },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid role id');
    const allowedSet = new Set<string>(ALL_PERMISSIONS);
    const permissions = Array.isArray(body?.permissions) ? body.permissions.filter((p) => allowedSet.has(p)) : undefined;

    const updated = await this.roleModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      {
        $set: {
          ...(body.name ? { name: asCleanString(body.name, 80) } : {}),
          ...(body.description !== undefined ? { description: asCleanString(body.description, 200) } : {}),
          ...(permissions ? { permissions } : {}),
        },
      },
      { new: true },
    ).lean().exec();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'RolePermissions',
      resourceId: id,
      summary: `Updated permissions for ${updated?.name ?? id}`,
    });
    return updated;
  }

  @Get('users')
  @RequirePermissions('users:read')
  async listUsers(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['name', 'email', 'roleKey', 'isActive', 'createdAt']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { email: rx }, { roleKey: rx }];
    }
    const [users, total] = await Promise.all([
      this.userModel.find(filter).select('-passwordHash').sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.userModel.countDocuments(filter).exec(),
    ]);
    return { items: users, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('users')
  @RequirePermissions('users:write')
  async createUser(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { name?: string; email?: string; password?: string; roleKey?: string; branchId?: string; phone?: string },
  ) {
    const name = asCleanString(body?.name, 80);
    const email = asCleanString(body?.email, 120).toLowerCase();
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!name || !email || password.length < 6) {
      throw new BadRequestException('Name, email, and password (min 6 chars) are required.');
    }

    const exists = await this.userModel.findOne({ email }).lean().exec();
    if (exists) throw new BadRequestException('A user with this email already exists.');

    const created = await this.userModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: body.branchId && Types.ObjectId.isValid(body.branchId) ? new Types.ObjectId(body.branchId) : undefined,
      name,
      email,
      passwordHash: hashPassword(password),
      roleKey: asCleanString(body?.roleKey, 40) || 'CASHIER_POS',
      phone: asCleanString(body?.phone, 40),
      isActive: true,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'User',
      resourceId: String(created._id),
      summary: `Provisioned user ${created.email} (${created.roleKey})`,
    });

    return {
      _id: created._id,
      name: created.name,
      email: created.email,
      roleKey: created.roleKey,
      isActive: created.isActive,
    };
  }

  @Patch('users/:id')
  @RequirePermissions('users:write')
  async updateUser(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { roleKey?: string; isActive?: boolean; branchId?: string },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid user id');
    return this.userModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        {
          $set: {
            ...(body.roleKey ? { roleKey: asCleanString(body.roleKey, 40) } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
            ...(body.branchId && Types.ObjectId.isValid(body.branchId) ? { branchId: new Types.ObjectId(body.branchId) } : {}),
          },
        },
        { new: true },
      )
      .select('-passwordHash')
      .lean()
      .exec();
  }

  @Get('employees')
  @RequirePermissions('hr:read')
  async listEmployees(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['fullName', 'employeeCode', 'departmentName', 'baseMonthlySalary', 'status', 'createdAt']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const branchId = asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = new Types.ObjectId(branchId);
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ fullName: rx }, { employeeCode: rx }, { departmentName: rx }, { designationTitle: rx }];
    }
    const [items, total] = await Promise.all([
      this.empModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.empModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('employees')
  @RequirePermissions('hr:write')
  async createEmployee(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>,
  ) {
    const fullName = asCleanString(body?.fullName, 100);
    const email = asCleanString(body?.email, 120).toLowerCase();
    if (!fullName || !email) throw new BadRequestException('Full name and email are required.');
    const branchIdStr = asCleanString(body?.branchId, 64);
    const branch = branchIdStr && Types.ObjectId.isValid(branchIdStr)
      ? await this.branchModel.findOne({ _id: new Types.ObjectId(branchIdStr), tenantId: new Types.ObjectId(auth.activeTenantId) }).lean().exec()
      : null;

    const structId = asCleanString(body?.salaryStructureId, 64);
    const struct = structId && Types.ObjectId.isValid(structId)
      ? await this.salaryStructModel.findOne({ _id: new Types.ObjectId(structId), tenantId: new Types.ObjectId(auth.activeTenantId) }).lean().exec()
      : null;

    const created = await this.empModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      branchId: branch?._id,
      branchName: branch?.name ?? 'Unassigned',
      employeeCode: asCleanString(body?.employeeCode, 20) || `EMP-${Math.floor(1000 + Math.random() * 9000)}`,
      fullName,
      email,
      phone: asCleanString(body?.phone, 40),
      departmentName: asCleanString(body?.departmentName, 80) || 'Front of House Service',
      designationTitle: asCleanString(body?.designationTitle, 80) || 'Team Member',
      employmentType: asCleanString(body?.employmentType, 30) || 'Full-Time',
      baseMonthlySalary: asPositiveNumber(body?.baseMonthlySalary, 3200),
      shiftPattern: asCleanString(body?.shiftPattern, 80) || 'Day (09:00 - 17:00)',
      status: 'Active',
      avatarUrl: this.sanitizeAvatarUrl(body?.avatarUrl) || '/src/assets/images/restro_hospitality_avatar_1796012072121.jpg',
      dateOfBirth: asCleanString(body?.dateOfBirth, 20),
      gender: asCleanString(body?.gender, 30),
      address: asCleanString(body?.address, 200),
      emergencyContactName: asCleanString(body?.emergencyContactName, 80),
      emergencyContactPhone: asCleanString(body?.emergencyContactPhone, 40),
      bankName: asCleanString(body?.bankName, 80),
      bankAccountLast4: asCleanString(body?.bankAccountLast4, 10),
      taxIdPan: asCleanString(body?.taxIdPan, 30),
      managerName: asCleanString(body?.managerName, 80),
      salaryStructureId: struct ? String(struct._id) : '',
      salaryStructureName: struct?.name ?? '',
      bioNotes: asCleanString(body?.bioNotes, 400),
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Employee',
      resourceId: String(created._id),
      summary: `Onboarded ${created.fullName} (${created.designationTitle})`,
    });
    return created;
  }

  @Patch('employees/:id')
  @RequirePermissions('hr:write')
  async updateEmployee(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid employee id');
    const tenantId = new Types.ObjectId(auth.activeTenantId);
    const updates: Record<string, unknown> = {};

    if (body.fullName) updates.fullName = asCleanString(body.fullName, 100);
    if (body.email) updates.email = asCleanString(body.email, 120).toLowerCase();
    if (body.phone !== undefined) updates.phone = asCleanString(body.phone, 40);
    if (body.departmentName) updates.departmentName = asCleanString(body.departmentName, 80);
    if (body.designationTitle) updates.designationTitle = asCleanString(body.designationTitle, 80);
    if (body.employmentType) updates.employmentType = asCleanString(body.employmentType, 30);
    if (body.status) updates.status = asCleanString(body.status, 30);
    if (body.baseMonthlySalary !== undefined) updates.baseMonthlySalary = asPositiveNumber(body.baseMonthlySalary, 3200);
    if (body.shiftPattern) updates.shiftPattern = asCleanString(body.shiftPattern, 80);
    if (body.dateOfBirth !== undefined) updates.dateOfBirth = asCleanString(body.dateOfBirth, 20);
    if (body.gender !== undefined) updates.gender = asCleanString(body.gender, 30);
    if (body.address !== undefined) updates.address = asCleanString(body.address, 200);
    if (body.emergencyContactName !== undefined) updates.emergencyContactName = asCleanString(body.emergencyContactName, 80);
    if (body.emergencyContactPhone !== undefined) updates.emergencyContactPhone = asCleanString(body.emergencyContactPhone, 40);
    if (body.bankName !== undefined) updates.bankName = asCleanString(body.bankName, 80);
    if (body.bankAccountLast4 !== undefined) updates.bankAccountLast4 = asCleanString(body.bankAccountLast4, 10);
    if (body.taxIdPan !== undefined) updates.taxIdPan = asCleanString(body.taxIdPan, 30);
    if (body.managerName !== undefined) updates.managerName = asCleanString(body.managerName, 80);
    if (body.bioNotes !== undefined) updates.bioNotes = asCleanString(body.bioNotes, 400);

    const safeAvatar = this.sanitizeAvatarUrl(body.avatarUrl);
    if (safeAvatar) updates.avatarUrl = safeAvatar;

    if (body.branchId && Types.ObjectId.isValid(String(body.branchId))) {
      const br = await this.branchModel.findOne({ _id: new Types.ObjectId(String(body.branchId)), tenantId }).lean().exec();
      if (br) {
        updates.branchId = br._id;
        updates.branchName = br.name;
      }
    }

    if (body.salaryStructureId !== undefined) {
      const sId = asCleanString(body.salaryStructureId, 64);
      if (sId && Types.ObjectId.isValid(sId)) {
        const struct = await this.salaryStructModel.findOne({ _id: new Types.ObjectId(sId), tenantId }).lean().exec();
        if (struct) {
          updates.salaryStructureId = String(struct._id);
          updates.salaryStructureName = struct.name;
        }
      } else {
        updates.salaryStructureId = '';
        updates.salaryStructureName = '';
      }
    }

    return this.empModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId },
      { $set: updates },
      { new: true },
    ).lean().exec();
  }

  @Get('payroll')
  @RequirePermissions('payroll:read')
  async listPayroll(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['createdAt', 'employeeName', 'netPay', 'status']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ employeeName: rx }, { periodLabel: rx }, { employeeCode: rx }];
    }
    const [items, total] = await Promise.all([
      this.payrollModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.payrollModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('payroll/generate')
  @RequirePermissions('payroll:write')
  async generatePayrollCycle(@CurrentUser() auth: AuthenticatedContext, @Body() body: { periodLabel?: string }) {
    const periodLabel = asCleanString(body?.periodLabel, 60) || 'Dec 2026 — Cycle 1';
    const employees = await this.empModel.find({ tenantId: new Types.ObjectId(auth.activeTenantId), status: 'Active' }).lean().exec();

    const createdDocs = await this.payrollModel.create(
      employees.map((emp) => {
        const basePay = Number((emp.baseMonthlySalary / 2).toFixed(2));
        const overtimeAndTips = Math.round(basePay * 0.08);
        const deductions = Math.round(basePay * 0.14);
        const netPay = Number((basePay + overtimeAndTips - deductions).toFixed(2));
        return {
          tenantId: emp.tenantId,
          branchId: emp.branchId,
          periodLabel,
          employeeName: emp.fullName,
          employeeCode: emp.employeeCode,
          departmentName: emp.departmentName,
          basePay,
          overtimeAndTips,
          deductions,
          netPay,
          status: 'Pending',
        };
      }),
    );

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'PayrollBatch',
      summary: `Generated ${createdDocs.length} payroll slips for ${periodLabel}`,
    });

    return { generatedCount: createdDocs.length, periodLabel };
  }

  @Patch('payroll/:id/pay')
  @RequirePermissions('payroll:write')
  async markPayrollPaid(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid payroll id');
    const slip = await this.payrollModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: { status: 'Paid', paidAt: new Date() } },
      { new: true },
    ).lean().exec();

    if (slip) {
      await this.accountModel.findOneAndUpdate(
        { tenantId: new Types.ObjectId(auth.activeTenantId), code: '5200' },
        { $inc: { balance: slip.netPay } },
      ).exec();
      await this.accountModel.findOneAndUpdate(
        { tenantId: new Types.ObjectId(auth.activeTenantId), code: '1010' },
        { $inc: { balance: -slip.netPay } },
      ).exec();
    }
    return slip;
  }

  @Get('leaves')
  @RequirePermissions('hr:read')
  async listLeaves(@CurrentUser() auth: AuthenticatedContext, @Query() query: Record<string, unknown>) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, ['createdAt', 'employeeName', 'status']);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ employeeName: rx }, { leaveType: rx }, { reason: rx }];
    }
    const [items, total] = await Promise.all([
      this.leaveModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.leaveModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('leaves')
  async requestLeave(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { employeeName?: string; leaveType?: string; startDate?: string; endDate?: string; daysCount?: number; reason?: string },
  ) {
    const employeeName = asCleanString(body?.employeeName, 100) || auth.name;
    const startDate = asCleanString(body?.startDate, 20) || '2026-12-15';
    const endDate = asCleanString(body?.endDate, 20) || startDate;
    return this.leaveModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      employeeName,
      leaveType: asCleanString(body?.leaveType, 40) || 'Annual Leave',
      startDate,
      endDate,
      daysCount: Math.max(1, asPositiveNumber(body?.daysCount, 1)),
      reason: asCleanString(body?.reason, 200),
      status: 'Pending',
    });
  }

  @Patch('leaves/:id')
  @RequirePermissions('hr:write')
  async reviewLeave(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { status?: 'Approved' | 'Rejected' },
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid leave id');
    const nextStatus = body?.status === 'Rejected' ? 'Rejected' : 'Approved';
    const updated = await this.leaveModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
      { $set: { status: nextStatus, reviewedBy: auth.name } },
      { new: true },
    ).lean().exec();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'LeaveRequest',
      resourceId: id,
      summary: `${nextStatus} leave request for ${updated?.employeeName ?? id}`,
    });
    return updated;
  }
}

@Module({
  controllers: [OrganizationController, LeaveController, PayrollController, HrController],
})
export class OrganizationModule {}
