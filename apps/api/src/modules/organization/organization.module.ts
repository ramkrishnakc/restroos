import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Module,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ALL_BRANCH_ROLES,
  ALL_PERMISSIONS,
  PERMISSION_CATALOG,
  PRIVILEGED_ADMIN_PERMISSIONS,
  RESERVED_ROLE_KEYS,
  RoleKey,
} from '@restro/shared';
import { Connection, Model, Types } from 'mongoose';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import {
  AuthGuard,
  type AuthenticatedContext,
  CurrentUser,
  RequireAnyPermissions,
  RequirePermissions,
} from '../../common/auth.guard.ts';
import { RedisService } from '../../common/redis.module.ts';
import { imageMulterOptions, MEDIA_ROOT } from '../../common/media.ts';
import { sendEmail } from '../../common/mailer.ts';
import { welcomeAccountTemplate } from '../../common/email-templates.ts';
import {
  asCleanString,
  asPositiveNumber,
  buildPaginationMeta,
  escapeRegExp,
  hashPassword,
  parsePaginationAndSort,
  validatePasswordAgainstPolicy,
} from '../../common/security.ts';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import {
  Branch,
  Department,
  Designation,
  Employee,
  FinancialAccount,
  LeaveRequest,
  PayrollRun,
  PlatformGlobalSettings,
  Role,
  SalaryStructure,
  SubscriptionRecord,
  Tenant,
  User,
} from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import { AttendanceController } from './attendance.controller.ts';
import { HrController } from './hr.controller.ts';
import { LeaveController } from './leave.controller.ts';
import { PayrollController } from './payroll.controller.ts';
import { ImageCompressionPipe } from '../../common/sharp.pipe.ts';

@Controller('api/organization')
@UseGuards(AuthGuard)
export class OrganizationController {
  constructor(
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(SubscriptionRecord.name))
    private readonly subModel: Model<SubscriptionRecord>,
    @Inject(getModelToken(Department.name)) private readonly deptModel: Model<Department>,
    @Inject(getModelToken(Designation.name)) private readonly desigModel: Model<Designation>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(PayrollRun.name)) private readonly payrollModel: Model<PayrollRun>,
    @Inject(getModelToken(LeaveRequest.name)) private readonly leaveModel: Model<LeaveRequest>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(FinancialAccount.name))
    private readonly accountModel: Model<FinancialAccount>,
    @Inject(getModelToken(SalaryStructure.name))
    private readonly salaryStructModel: Model<SalaryStructure>,
    @Inject(getModelToken(PlatformGlobalSettings.name))
    private readonly globalSettingsModel: Model<PlatformGlobalSettings>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
    @Optional() @Inject(RedisService) private readonly redisService?: RedisService
  ) {}

  private sanitizeAvatarUrl(rawUrl: unknown): string | undefined {
    const val = asCleanString(rawUrl, 300);
    if (!val) return undefined;
    if (
      val.startsWith('/api/media/') ||
      val.startsWith('/src/assets/') ||
      val.startsWith('https://')
    ) {
      return val;
    }
    return undefined;
  }

  private sanitizePermissions(
    rawPermissions: unknown,
    callerPermissions: string[],
    isCustomRole = false
  ): string[] {
    const allowedSet = new Set<string>(ALL_PERMISSIONS);
    const canAssignPlatform = callerPermissions.includes('platform:manage');
    const privilegedSet = new Set<string>(PRIVILEGED_ADMIN_PERMISSIONS);
    const list = Array.isArray(rawPermissions) ? rawPermissions : [];
    const deduped = Array.from(
      new Set(
        list
          .map(p => String(p).trim())
          .filter(p => {
            if (!allowedSet.has(p)) return false;
            if (!canAssignPlatform && p === 'platform:manage') return false;
            if (isCustomRole && privilegedSet.has(p)) return false;
            return true;
          })
      )
    );
    return deduped;
  }

  @Get('overview')
  @RequireAnyPermissions('users:read', 'hr:read', 'roles:manage', 'branch:manage', 'tenant:manage')
  async getOrganizationOverview(@CurrentUser() auth: AuthenticatedContext) {
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const [tenant, sub, departments, designations, branches, users, roles, employees] =
      await Promise.all([
        this.tenantModel.findById(tenantObj).lean().exec(),
        this.subModel.findOne({ tenantId: tenantObj }).lean().exec(),
        this.deptModel.find({ tenantId: tenantObj }).sort({ name: 1 }).lean().exec(),
        this.desigModel.find({ tenantId: tenantObj }).sort({ level: -1, title: 1 }).lean().exec(),
        this.branchModel
          .find({ tenantId: tenantObj })
          .sort({ isFlagship: -1, name: 1 })
          .lean()
          .exec(),
        this.userModel.find({ tenantId: tenantObj }).select('-passwordHash').lean().exec(),
        this.roleModel.find({ tenantId: tenantObj }).lean().exec(),
        this.empModel.find({ tenantId: tenantObj }).lean().exec(),
      ]);

    const empCountByDept = new Map<string, number>();
    for (const e of employees) {
      const key = (e.departmentName || '').toLowerCase();
      empCountByDept.set(key, (empCountByDept.get(key) ?? 0) + 1);
    }

    const departmentHierarchy = departments.map(d => ({
      _id: d._id,
      name: d.name,
      code: d.code,
      costCenter: d.costCenter,
      headName: d.headName,
      status: d.status || 'Active',
      employeeCount: empCountByDept.get(d.name.toLowerCase()) ?? 0,
      designations: designations
        .filter(
          des =>
            String(des.departmentId) === String(d._id) ||
            des.departmentName.toLowerCase() === d.name.toLowerCase()
        )
        .map(des => ({
          _id: des._id,
          title: des.title,
          level: des.level,
          status: des.status || 'Active',
        })),
    }));

    return {
      tenant: tenant
        ? {
            _id: tenant._id,
            name: tenant.name,
            slug: tenant.slug,
            venueType: tenant.venueType,
            status: tenant.status,
            currency: tenant.currency,
            timezone: tenant.timezone,
            subscriptionPlan: tenant.subscriptionPlan,
            legalName: tenant.legalName,
          }
        : null,
      counts: {
        departments: departments.length,
        activeDepartments: departments.filter(d => (d.status || 'Active') === 'Active').length,
        designations: designations.length,
        branches: branches.length,
        openBranches: branches.filter(b => b.status === 'Open').length,
        users: users.length,
        activeUsers: users.filter(u => u.isActive).length,
        roles: roles.length,
        customRoles: roles.filter(r => !r.isSystem).length,
        employees: employees.length,
        permissionsCount: ALL_PERMISSIONS.length,
      },
      quotas: {
        maxBranches: sub?.maxBranches ?? 10,
        maxUsers: sub?.maxUsers ?? 150,
        planName: sub?.planName ?? tenant?.subscriptionPlan ?? 'Growth Multi-Branch',
        subscriptionStatus: sub?.status ?? 'Active',
      },
      departmentHierarchy,
    };
  }

  @Post(['upload-image', 'upload-image/:employeeId'])
  @RequirePermissions('hr:write')
  @UseInterceptors(FileInterceptor('file', imageMulterOptions))
  async uploadEmployeeImage(
    @CurrentUser() auth: AuthenticatedContext,
    @UploadedFile(ImageCompressionPipe) filename: string,
    @Param('employeeId') employeeId?: string
  ) {
    if (!filename) throw new BadRequestException('Please select a valid PNG, JPG or JPEG image.');
    const imageUrl = `/api/media/${filename}`;

    if (employeeId) {
      const employee = await this.empModel
        .findById(employeeId)
        .select({ _id: 1, avatarUrl: 1 })
        .lean()
        .exec();
      // Remove recently uplaoded avatar file if employee not found
      if (!employee) {
        const filePath = path.join(MEDIA_ROOT, filename);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
        throw new NotFoundException('Employee not found.');
      }

      // Remove old avatar file if it exists and is stored in the media folder
      const oldFileName = employee.avatarUrl ? employee.avatarUrl.split('/').pop() : null;
      if (oldFileName && employee.avatarUrl.includes('/api/')) {
        const oldFilePath = path.join(MEDIA_ROOT, oldFileName);
        if (fs.existsSync(oldFilePath)) {
          fs.unlinkSync(oldFilePath);
        }
      }
      // Update employee record with new avatar URL
      await this.empModel
        .updateOne({ _id: employee._id }, { $set: { avatarUrl: imageUrl } })
        .exec();
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPLOAD',
      resource: 'EmployeeAvatar',
      resourceId: filename,
      summary: 'Uploaded employee profile photo',
    });
    return { imageUrl };
  }

  @Get('departments')
  @RequirePermissions('hr:read')
  async listDepartments(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'code', 'costCenter', 'headName', 'status', 'createdAt'],
      'name',
      'asc'
    );
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const filter: Record<string, unknown> = { tenantId: tenantObj };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { headName: rx }, { costCenter: rx }];
    }
    const [items, total, employees, designations] = await Promise.all([
      this.deptModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.deptModel.countDocuments(filter).exec(),
      this.empModel.find({ tenantId: tenantObj }).select('departmentName').lean().exec(),
      this.desigModel
        .find({ tenantId: tenantObj })
        .select('departmentId departmentName')
        .lean()
        .exec(),
    ]);
    const empByDept = new Map<string, number>();
    for (const e of employees) {
      const k = (e.departmentName || '').toLowerCase();
      empByDept.set(k, (empByDept.get(k) ?? 0) + 1);
    }
    const enriched = items.map(d => ({
      ...d,
      status: d.status || 'Active',
      employeeCount: empByDept.get(d.name.toLowerCase()) ?? 0,
      designationCount: designations.filter(
        des =>
          String(des.departmentId) === String(d._id) ||
          des.departmentName.toLowerCase() === d.name.toLowerCase()
      ).length,
    }));
    return { items: enriched, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('departments')
  @RequirePermissions('hr:write')
  async createDepartment(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: { name?: string; code?: string; costCenter?: string; headName?: string; status?: string }
  ) {
    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Department name is required.');
    const created = await this.deptModel.create({
      tenantId: new Types.ObjectId(auth.activeTenantId),
      name,
      code: asCleanString(body?.code, 20) || `DEP-${Date.now().toString().slice(-3)}`,
      costCenter: asCleanString(body?.costCenter, 20),
      headName: asCleanString(body?.headName, 80),
      status: body?.status === 'Inactive' ? 'Inactive' : 'Active',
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

  @Patch('departments/:id')
  @RequirePermissions('hr:write')
  async updateDepartment(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: { name?: string; code?: string; costCenter?: string; headName?: string; status?: string }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid department id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const cleanName = asCleanString(body.name, 80);
      if (!cleanName) throw new BadRequestException('Department name cannot be empty.');
      update.name = cleanName;
    }
    if (body.code !== undefined) update.code = asCleanString(body.code, 20);
    if (body.costCenter !== undefined) update.costCenter = asCleanString(body.costCenter, 20);
    if (body.headName !== undefined) update.headName = asCleanString(body.headName, 80);
    if (body.status === 'Active' || body.status === 'Inactive') update.status = body.status;

    const updated = await this.deptModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: tenantObj },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Department not found.');

    if (update.name) {
      await this.desigModel
        .updateMany(
          { tenantId: tenantObj, departmentId: new Types.ObjectId(id) },
          { $set: { departmentName: update.name } }
        )
        .exec();
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'Department',
      resourceId: id,
      summary: `Updated department ${updated.name}`,
    });
    return updated;
  }

  @Delete('departments/:id')
  @RequirePermissions('hr:write')
  async deleteDepartment(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid department id');
    await this.deptModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'Department',
      resourceId: id,
      summary: `Deleted department ${id}`,
    });
    return { ok: true };
  }

  @Get('designations')
  @RequirePermissions('hr:read')
  async listDesignations(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['title', 'departmentName', 'level', 'status', 'createdAt'],
      'level',
      'desc'
    );
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const filter: Record<string, unknown> = { tenantId: tenantObj };
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    const deptFilter = asCleanString(query.departmentName, 80);
    if (deptFilter && deptFilter !== 'All') filter.departmentName = deptFilter;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ title: rx }, { departmentName: rx }];
    }
    const [items, total, employees] = await Promise.all([
      this.desigModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.desigModel.countDocuments(filter).exec(),
      this.empModel.find({ tenantId: tenantObj }).select('designationTitle').lean().exec(),
    ]);
    const empByDesig = new Map<string, number>();
    for (const e of employees) {
      const k = (e.designationTitle || '').toLowerCase();
      empByDesig.set(k, (empByDesig.get(k) ?? 0) + 1);
    }
    const enriched = items.map(d => ({
      ...d,
      status: d.status || 'Active',
      employeeCount: empByDesig.get(d.title.toLowerCase()) ?? 0,
    }));
    return { items: enriched, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('designations')
  @RequirePermissions('hr:write')
  async createDesignation(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      title?: string;
      departmentId?: string;
      departmentName?: string;
      level?: number;
      status?: string;
    }
  ) {
    const title = asCleanString(body?.title, 80);
    if (!title) throw new BadRequestException('Designation title is required.');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    let departmentId: Types.ObjectId | undefined;
    let departmentName = asCleanString(body?.departmentName, 80) || 'Operations';
    if (body?.departmentId && Types.ObjectId.isValid(body.departmentId)) {
      const dept = await this.deptModel
        .findOne({ _id: new Types.ObjectId(body.departmentId), tenantId: tenantObj })
        .lean()
        .exec();
      if (dept) {
        departmentId = dept._id as Types.ObjectId;
        departmentName = dept.name;
      }
    }

    const created = await this.desigModel.create({
      tenantId: tenantObj,
      title,
      departmentId,
      departmentName,
      level: Math.min(10, Math.max(1, asPositiveNumber(body?.level, 2))),
      status: body?.status === 'Inactive' ? 'Inactive' : 'Active',
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Designation',
      resourceId: String(created._id),
      summary: `Created designation ${created.title} (Level ${created.level})`,
    });
    return created;
  }

  @Patch('designations/:id')
  @RequirePermissions('hr:write')
  async updateDesignation(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      title?: string;
      departmentId?: string;
      departmentName?: string;
      level?: number;
      status?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid designation id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};
    if (body.title !== undefined) {
      const cleanTitle = asCleanString(body.title, 80);
      if (!cleanTitle) throw new BadRequestException('Designation title cannot be empty.');
      update.title = cleanTitle;
    }
    if (body.departmentId && Types.ObjectId.isValid(body.departmentId)) {
      const dept = await this.deptModel
        .findOne({ _id: new Types.ObjectId(body.departmentId), tenantId: tenantObj })
        .lean()
        .exec();
      if (dept) {
        update.departmentId = dept._id;
        update.departmentName = dept.name;
      }
    } else if (body.departmentName !== undefined) {
      update.departmentName = asCleanString(body.departmentName, 80) || 'Operations';
    }
    if (body.level !== undefined)
      update.level = Math.min(10, Math.max(1, asPositiveNumber(body.level, 2)));
    if (body.status === 'Active' || body.status === 'Inactive') update.status = body.status;

    const updated = await this.desigModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: tenantObj },
        { $set: update },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('Designation not found.');
    return updated;
  }

  @Delete('designations/:id')
  @RequirePermissions('hr:write')
  async deleteDesignation(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid designation id');
    await this.desigModel
      .deleteOne({ _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) })
      .exec();
    return { ok: true };
  }

  @Get('branches')
  async listBranches(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'code', 'address', 'managerName', 'seatingCapacity', 'status', 'isFlagship', 'createdAt'],
      'isFlagship',
      'desc'
    );
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const filter: Record<string, unknown> = { tenantId: tenantObj };
    if (!auth.hasAllBranchAccess && auth.enforcedBranchId) {
      filter._id = new Types.ObjectId(auth.enforcedBranchId);
    }
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { address: rx }, { managerName: rx }, { phone: rx }];
    }
    const [items, total] = await Promise.all([
      this.branchModel.find(filter).sort(sortObj).skip(skip).limit(limit).lean().exec(),
      this.branchModel.countDocuments(filter).exec(),
    ]);
    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('branches')
  @RequirePermissions('branch:manage')
  async createBranch(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      name?: string;
      code?: string;
      address?: string;
      phone?: string;
      managerName?: string;
      seatingCapacity?: number;
      isFlagship?: boolean;
    }
  ) {
    const name = asCleanString(body?.name, 100);
    const address = asCleanString(body?.address, 200);
    if (!name || !address) throw new BadRequestException('Branch name and address are required.');

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const isFlagship = Boolean(body?.isFlagship);

    const branch = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      if (isFlagship) {
        await this.branchModel
          .updateMany({ tenantId: tenantObj }, { $set: { isFlagship: false } }, opts)
          .exec();
      }

      const [created] = await this.branchModel.create(
        [
          {
            tenantId: tenantObj,
            name,
            code: asCleanString(body?.code, 20) || `BR-${Date.now().toString().slice(-4)}`,
            address,
            phone: asCleanString(body?.phone, 40),
            managerName: asCleanString(body?.managerName, 80),
            seatingCapacity: asPositiveNumber(body?.seatingCapacity, 40),
            isFlagship,
            status: 'Open',
          },
        ],
        opts
      );
      return created!.toObject();
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Branch',
      resourceId: String(branch._id),
      summary: `Created branch ${branch.name} (${branch.code})${isFlagship ? ' as Main Flagship' : ''}`,
    });
    return branch;
  }

  @Patch('branches/:id')
  @RequirePermissions('branch:manage')
  async updateBranch(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid branch id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const update: Record<string, unknown> = {};
    if (body.status && ['Open', 'Closed', 'Maintenance'].includes(String(body.status))) {
      update.status = String(body.status);
    }
    if (body.name !== undefined) {
      const cleanName = asCleanString(body.name, 100);
      if (!cleanName) throw new BadRequestException('Branch name cannot be empty.');
      update.name = cleanName;
    }
    if (body.code !== undefined) update.code = asCleanString(body.code, 20);
    if (body.address !== undefined) update.address = asCleanString(body.address, 200);
    if (body.phone !== undefined) update.phone = asCleanString(body.phone, 40);
    if (body.managerName !== undefined) update.managerName = asCleanString(body.managerName, 80);
    if (body.seatingCapacity !== undefined)
      update.seatingCapacity = asPositiveNumber(body.seatingCapacity, 40);
    if (body.isFlagship !== undefined) {
      update.isFlagship = Boolean(body.isFlagship);
    }

    const updated = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      if (update.isFlagship === true) {
        await this.branchModel
          .updateMany({ tenantId: tenantObj }, { $set: { isFlagship: false } }, opts)
          .exec();
      }
      const doc = await this.branchModel
        .findOneAndUpdate(
          { _id: new Types.ObjectId(id), tenantId: tenantObj },
          { $set: update },
          { ...opts, returnDocument: 'after' }
        )
        .lean()
        .exec();
      if (!doc) throw new NotFoundException('Branch not found.');
      return doc;
    });
    return updated;
  }

  @Delete('branches/:id')
  @RequirePermissions('branch:manage')
  async deleteBranch(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid branch id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const count = await this.branchModel.countDocuments({ tenantId: tenantObj }).exec();
    if (count <= 1) {
      throw new BadRequestException('Cannot delete the only remaining branch in a workspace.');
    }
    const existing = await this.branchModel.findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }).lean().exec();
    if (!existing) throw new NotFoundException('Branch not found.');
    if (existing.isFlagship) {
      throw new BadRequestException('Cannot delete the main flagship branch. Assign another branch as flagship first.');
    }
    await this.branchModel.deleteOne({ _id: existing._id, tenantId: tenantObj }).exec();
    return { ok: true };
  }

  @Post('branches/switch')
  async switchBranch(@CurrentUser() auth: AuthenticatedContext, @Body() body: { branchId?: string }) {
    if (!auth.hasAllBranchAccess) {
      throw new ForbiddenException('Branch selection is restricted to your assigned branch.');
    }
    const branchId = asCleanString(body?.branchId, 64);
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const user = await this.userModel.findById(auth.userId).exec();
    if (!user) throw new UnauthorizedException('Account not found.');

    let targetBranchId: Types.ObjectId | undefined;
    if (branchId && Types.ObjectId.isValid(branchId)) {
      const branch = await this.branchModel.findOne({ _id: new Types.ObjectId(branchId), tenantId: tenantObj }).lean().exec();
      if (!branch) throw new BadRequestException('Branch not found.');
      targetBranchId = branch._id as Types.ObjectId;
    }

    if (!auth.isSuperAdmin) {
      user.branchId = targetBranchId;
      await user.save();
    }
    return { ok: true, branchId: targetBranchId ? String(targetBranchId) : null };
  }

  @Get('roles')
  @RequireAnyPermissions('roles:manage', 'users:read', 'users:write', 'files:read', 'files:write')
  async listRoles(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search } = parsePaginationAndSort(
      query,
      ['name', 'key', 'isSystem', 'permissionsCount', 'userCount', 'createdAt'],
      'isSystem',
      'desc'
    );
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const filter: Record<string, unknown> = { tenantId: tenantObj };
    const statusFilter = asCleanString(query.status, 30);
    if (statusFilter === 'System') filter.isSystem = true;
    if (statusFilter === 'Custom') filter.isSystem = false;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { key: rx }, { description: rx }];
    }

    const [allMatched, users] = await Promise.all([
      this.roleModel.find(filter).sort({ isSystem: -1, name: 1 }).lean().exec(),
      this.userModel.find({ tenantId: tenantObj }).select('roleKey').lean().exec(),
    ]);

    const userCountByRole = new Map<string, number>();
    for (const u of users) {
      userCountByRole.set(u.roleKey, (userCountByRole.get(u.roleKey) ?? 0) + 1);
    }

    const enriched = allMatched.map(r => ({
      ...r,
      userCount: userCountByRole.get(r.key) ?? 0,
      permissionsCount: (r.permissions || []).length,
    }));

    const sortBy = asCleanString(query.sortBy, 40);
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    if (sortBy) {
      enriched.sort((a, b) => {
        if (sortBy === 'userCount') return (a.userCount - b.userCount) * sortDir;
        if (sortBy === 'permissionsCount')
          return (a.permissionsCount - b.permissionsCount) * sortDir;
        if (sortBy === 'isSystem') return (Number(a.isSystem) - Number(b.isSystem)) * sortDir;
        if (sortBy === 'key') return a.key.localeCompare(b.key) * sortDir;
        if (sortBy === 'name') return a.name.localeCompare(b.name) * sortDir;
        return 0;
      });
    }

    const total = enriched.length;
    const paged = enriched.slice(skip, skip + limit);

    return {
      items: paged,
      meta: buildPaginationMeta(page, limit, total),
      availablePermissions: [...ALL_PERMISSIONS],
      permissionCatalog: PERMISSION_CATALOG,
    };
  }

  @Post('roles')
  @RequirePermissions('roles:manage')
  async createRole(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { name?: string; key?: string; description?: string; permissions?: string[] }
  ) {
    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    if (settings?.securityPolicy?.allowCustomRoles === false && !auth.isSuperAdmin) {
      throw new ForbiddenException('Custom role creation is disabled by Platform Security policy.');
    }

    const name = asCleanString(body?.name, 80);
    if (!name) throw new BadRequestException('Role name is required.');
    const key = (
      asCleanString(body?.key, 40).toUpperCase() || name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')
    ).replace(/^_|_$/g, '');
    if (!key) throw new BadRequestException('Valid role key is required.');
    if (RESERVED_ROLE_KEYS.includes(key)) {
      throw new BadRequestException(`Role key "${key}" is reserved for a core system role.`);
    }

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const duplicate = await this.roleModel.findOne({ tenantId: tenantObj, key }).lean().exec();
    if (duplicate)
      throw new BadRequestException(`Role key "${key}" already exists in this workspace.`);

    const requestedPerms = Array.isArray(body?.permissions) ? body.permissions : [];
    const forbiddenRequested = requestedPerms.filter(p =>
      (PRIVILEGED_ADMIN_PERMISSIONS as readonly string[]).includes(String(p))
    );
    if (forbiddenRequested.length > 0) {
      throw new ForbiddenException(
        `Custom roles cannot be granted admin/owner/platform permissions: ${forbiddenRequested.join(', ')}`
      );
    }

    const permissions = this.sanitizePermissions(requestedPerms, auth.permissions, true);

    const role = await this.roleModel.create({
      tenantId: tenantObj,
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
      summary: `Created custom role ${role.name} (${role.key}) with ${permissions.length} permissions`,
    });
    return role;
  }

  @Post('roles/:id/clone')
  @RequirePermissions('roles:manage')
  async cloneRole(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { name?: string; key?: string }
  ) {
    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    if (settings?.securityPolicy?.allowCustomRoles === false && !auth.isSuperAdmin) {
      throw new ForbiddenException('Custom role creation is disabled by Platform Security policy.');
    }

    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid role id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const source = await this.roleModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .lean()
      .exec();
    if (!source) throw new NotFoundException('Source role not found.');

    const name = asCleanString(body?.name, 80) || `${source.name} (Copy)`;
    const baseKey = asCleanString(body?.key, 40).toUpperCase() || `${source.key}_COPY`;
    const uniqueKey = `${baseKey.replace(/[^A-Z0-9_]/g, '_')}_${Date.now().toString().slice(-3)}`;
    if (RESERVED_ROLE_KEYS.includes(uniqueKey)) {
      throw new BadRequestException('Cloned role key cannot match a reserved system role key.');
    }
    const permissions = this.sanitizePermissions(source.permissions, auth.permissions, true);

    const cloned = await this.roleModel.create({
      tenantId: tenantObj,
      key: uniqueKey,
      name,
      description: source.description || `Cloned from ${source.name}`,
      permissions,
      isSystem: false,
    });

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'CREATE',
      resource: 'Role',
      resourceId: String(cloned._id),
      summary: `Cloned role ${source.name} into custom role ${cloned.name}`,
    });
    return cloned;
  }

  @Patch('roles/:id')
  @RequirePermissions('roles:manage')
  async updateRolePermissions(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { name?: string; description?: string; permissions?: string[] }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid role id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const existing = await this.roleModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .lean()
      .exec();
    if (!existing) throw new NotFoundException('Role not found.');

    if (existing.key === RoleKey.SUPER_ADMIN) {
      throw new ForbiddenException('The Platform Super Admin role cannot be modified here.');
    }

    const isCustomRole = !existing.isSystem;
    if (isCustomRole && Array.isArray(body?.permissions)) {
      const forbiddenRequested = body.permissions.filter(p =>
        (PRIVILEGED_ADMIN_PERMISSIONS as readonly string[]).includes(String(p))
      );
      if (forbiddenRequested.length > 0) {
        throw new ForbiddenException(
          `Custom roles cannot be granted admin/owner/platform permissions: ${forbiddenRequested.join(', ')}`
        );
      }
    }

    const permissions = Array.isArray(body?.permissions)
      ? this.sanitizePermissions(body.permissions, auth.permissions, isCustomRole)
      : undefined;

    const updated = await this.roleModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: tenantObj },
        {
          $set: {
            ...(body.name ? { name: asCleanString(body.name, 80) } : {}),
            ...(body.description !== undefined
              ? { description: asCleanString(body.description, 200) }
              : {}),
            ...(permissions ? { permissions } : {}),
          },
        },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();

    if (permissions && updated && this.redisService) {
      const affectedUsers = await this.userModel
        .find({ tenantId: tenantObj, roleKey: updated.key })
        .select('_id')
        .lean()
        .exec();
      const nowSec = String(Math.floor(Date.now() / 1000));
      await Promise.all(
        affectedUsers.map(u =>
          this.redisService!.set(`revoked:user_before:${String(u._id)}`, nowSec, 7 * 86400)
        )
      );
    }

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

  @Delete('roles/:id')
  @RequirePermissions('roles:manage')
  async deleteRole(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid role id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const role = await this.roleModel
      .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj })
      .lean()
      .exec();
    if (!role) throw new NotFoundException('Role not found.');
    if (role.isSystem) throw new BadRequestException('System default roles cannot be deleted.');

    const assignedUsers = await this.userModel
      .countDocuments({ tenantId: tenantObj, roleKey: role.key })
      .exec();
    if (assignedUsers > 0) {
      throw new BadRequestException(
        `Cannot delete role "${role.name}" while ${assignedUsers} user(s) are still assigned to it.`
      );
    }

    await this.roleModel.deleteOne({ _id: role._id, tenantId: tenantObj }).exec();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'Role',
      resourceId: id,
      summary: `Deleted custom role ${role.name} (${role.key})`,
    });
    return { ok: true };
  }

  @Get('permissions')
  @RequirePermissions('roles:manage')
  async listPermissionsCatalog(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search } = parsePaginationAndSort(
      query,
      ['key', 'module', 'label', 'scope', 'assignedRolesCount'],
      'module',
      'asc'
    );
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const roles = await this.roleModel
      .find({ tenantId: tenantObj })
      .sort({ isSystem: -1, name: 1 })
      .lean()
      .exec();

    const moduleFilter = asCleanString(query.category, 60) || asCleanString(query.module, 60);
    const scopeFilter = asCleanString(query.status, 20) || asCleanString(query.scope, 20);

    let rows = PERMISSION_CATALOG.map(item => {
      const assignedRoles = roles
        .filter(r => (r.permissions || []).includes(item.key))
        .map(r => ({ _id: String(r._id), key: r.key, name: r.name, isSystem: r.isSystem }));
      return {
        ...item,
        assignedRoles,
        assignedRolesCount: assignedRoles.length,
      };
    });

    if (moduleFilter && moduleFilter !== 'All') {
      rows = rows.filter(r => r.module === moduleFilter);
    }
    if (scopeFilter && scopeFilter !== 'All') {
      rows = rows.filter(r => r.scope === scopeFilter);
    }
    if (search) {
      const q = search.toLowerCase();
      rows = rows.filter(
        r =>
          r.key.toLowerCase().includes(q) ||
          r.label.toLowerCase().includes(q) ||
          r.module.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q)
      );
    }

    const sortBy = asCleanString(query.sortBy, 40) || 'module';
    const sortDir = query.sortOrder === 'desc' ? -1 : 1;
    rows.sort((a, b) => {
      if (sortBy === 'assignedRolesCount')
        return (a.assignedRolesCount - b.assignedRolesCount) * sortDir;
      if (sortBy === 'key') return a.key.localeCompare(b.key) * sortDir;
      if (sortBy === 'label') return a.label.localeCompare(b.label) * sortDir;
      if (sortBy === 'scope') return a.scope.localeCompare(b.scope) * sortDir;
      const modCmp = a.module.localeCompare(b.module);
      return modCmp !== 0 ? modCmp * sortDir : a.key.localeCompare(b.key);
    });

    const total = rows.length;
    const items = rows.slice(skip, skip + limit);
    const modules = Array.from(new Set(PERMISSION_CATALOG.map(p => p.module)));

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
      modules,
      summary: {
        totalPermissions: PERMISSION_CATALOG.length,
        readCount: PERMISSION_CATALOG.filter(p => p.scope === 'read').length,
        writeCount: PERMISSION_CATALOG.filter(p => p.scope === 'write').length,
        adminCount: PERMISSION_CATALOG.filter(p => p.scope === 'admin').length,
      },
    };
  }

  @Put('permissions/matrix')
  @RequirePermissions('roles:manage')
  async updatePermissionMatrix(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { updates?: Array<{ roleId?: string; permissions?: string[] }> }
  ) {
    const updates = Array.isArray(body?.updates) ? body.updates : [];
    if (updates.length === 0) throw new BadRequestException('No role permission updates provided.');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const { updatedCount, affectedRoleKeys } = await runInTransaction(
      this.mongoConnection,
      async dbSession => {
        const opts = sessionOpts(dbSession);
        const roleKeys: string[] = [];
        for (const entry of updates) {
          const roleId = asCleanString(entry.roleId, 64);
          if (!Types.ObjectId.isValid(roleId) || !Array.isArray(entry.permissions)) continue;
          const role = await this.roleModel
            .findOne({ _id: new Types.ObjectId(roleId), tenantId: tenantObj }, undefined, opts)
            .exec();
          if (!role || role.key === RoleKey.SUPER_ADMIN) continue;
          const isCustomRole = !role.isSystem;
          role.permissions = this.sanitizePermissions(entry.permissions, auth.permissions, isCustomRole);
          await role.save(opts);
          roleKeys.push(role.key);
        }
        return { updatedCount: roleKeys.length, affectedRoleKeys: roleKeys };
      }
    );

    if (this.redisService && affectedRoleKeys.length > 0) {
      const affectedUsers = await this.userModel
        .find({ tenantId: tenantObj, roleKey: { $in: affectedRoleKeys } })
        .select('_id')
        .lean()
        .exec();
      const nowSec = String(Math.floor(Date.now() / 1000));
      await Promise.all(
        affectedUsers.map(u =>
          this.redisService!.set(`revoked:user_before:${String(u._id)}`, nowSec, 7 * 86400)
        )
      );
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'PermissionMatrix',
      summary: `Bulk-updated RBAC permission matrix across ${updatedCount} role(s)`,
    });

    return { ok: true, updatedCount };
  }

  @Get('users')
  @RequirePermissions('users:read')
  async listUsers(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(
      query,
      ['name', 'email', 'roleKey', 'isActive', 'lastLoginAt', 'createdAt'],
      'createdAt',
      'desc'
    );
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const filter: Record<string, unknown> = { tenantId: tenantObj };
    const statusFilter = asCleanString(query.status, 30);
    if (statusFilter === 'Active') filter.isActive = true;
    if (statusFilter === 'Inactive') filter.isActive = false;
    const roleFilter = asCleanString(query.roleKey, 40) || asCleanString(query.category, 40);
    if (roleFilter && roleFilter !== 'All') filter.roleKey = roleFilter;
    const branchId = !auth.hasAllBranchAccess && auth.enforcedBranchId
      ? auth.enforcedBranchId
      : asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId))
      filter.branchId = new Types.ObjectId(branchId);

    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [{ name: rx }, { email: rx }, { roleKey: rx }, { phone: rx }];
    }
    const [users, total, branches, roles] = await Promise.all([
      this.userModel
        .find(filter)
        .select('-passwordHash')
        .sort(sortObj)
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.userModel.countDocuments(filter).exec(),
      this.branchModel.find({ tenantId: tenantObj }).select('name code').lean().exec(),
      this.roleModel.find({ tenantId: tenantObj }).select('key name').lean().exec(),
    ]);

    const branchMap = new Map(branches.map(b => [String(b._id), b.name]));
    const roleMap = new Map(roles.map(r => [r.key, r.name]));
    const enriched = users.map(u => ({
      ...u,
      branchName: u.branchId
        ? (branchMap.get(String(u.branchId)) ?? 'Assigned Branch')
        : 'All Branches',
      roleName: roleMap.get(u.roleKey) ?? u.roleKey,
    }));

    return { items: enriched, meta: buildPaginationMeta(page, limit, total) };
  }

  @Post('users')
  @RequirePermissions('users:write')
  async createUser(
    @CurrentUser() auth: AuthenticatedContext,
    @Req() req: { protocol?: string; get?: (name: string) => string | undefined },
    @Body()
    body: {
      name?: string;
      email?: string;
      password?: string;
      roleKey?: string;
      branchId?: string;
      phone?: string;
      isActive?: boolean;
    }
  ) {
    const name = asCleanString(body?.name, 80);
    const email = asCleanString(body?.email, 120).toLowerCase();
    const password = typeof body?.password === 'string' ? body.password : '';
    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    const policyErr = validatePasswordAgainstPolicy(password, settings?.securityPolicy);
    if (!name || !email || !email.includes('@') || policyErr) {
      throw new BadRequestException(policyErr || 'Valid name, email, and password are required.');
    }

    const requestedRoleKey = asCleanString(body?.roleKey, 40) || 'CASHIER_POS';
    if (requestedRoleKey === RoleKey.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Only a single Platform Super Admin can exist in the application and cannot be created under a tenant.'
      );
    }

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const [exists, sub, currentUsersCount, tenant, targetRole] = await Promise.all([
      this.userModel.findOne({ email }).lean().exec(),
      this.subModel.findOne({ tenantId: tenantObj }).lean().exec(),
      this.userModel.countDocuments({ tenantId: tenantObj }).exec(),
      this.tenantModel.findById(tenantObj).lean().exec(),
      this.roleModel.findOne({ tenantId: tenantObj, key: requestedRoleKey }).lean().exec(),
    ]);
    if (exists) throw new BadRequestException('A user with this email already exists.');
    if (sub && currentUsersCount >= (sub.maxUsers || 150)) {
      throw new BadRequestException(
        `Subscription user limit reached (${sub.maxUsers} max users). Upgrade plan to add more users.`
      );
    }
    if (!targetRole) {
      throw new BadRequestException(
        `Role "${requestedRoleKey}" does not exist in this organization.`
      );
    }

    if (requestedRoleKey === RoleKey.TENANT_OWNER || requestedRoleKey === RoleKey.TENANT_ADMIN) {
      const existingSingleton = await this.userModel
        .findOne({ tenantId: tenantObj, roleKey: requestedRoleKey })
        .lean()
        .exec();
      if (existingSingleton) {
        throw new BadRequestException(
          `Only a single ${requestedRoleKey === RoleKey.TENANT_OWNER ? 'Tenant Owner' : 'Tenant Admin'} is allowed per tenant.`
        );
      }
    }

    const isAllBranchRole = ALL_BRANCH_ROLES.includes(targetRole.key);
    let validBranchId: Types.ObjectId | undefined;
    if (body.branchId && Types.ObjectId.isValid(body.branchId)) {
      const br = await this.branchModel
        .findOne({ _id: new Types.ObjectId(body.branchId), tenantId: tenantObj })
        .lean()
        .exec();
      if (br) validBranchId = br._id as Types.ObjectId;
    }
    if (!isAllBranchRole && !validBranchId) {
      throw new BadRequestException(
        `Branch assignment is required for role "${targetRole.name}".`
      );
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    const created = await this.userModel.create({
      tenantId: tenantObj,
      branchId: validBranchId,
      name,
      email,
      passwordHash: hashPassword(password),
      roleKey: targetRole.key,
      isOwner: targetRole.key === RoleKey.TENANT_OWNER,
      phone: asCleanString(body?.phone, 40),
      isActive: body?.isActive !== false,
      isEmailVerified: false,
      emailVerificationToken: verificationToken,
      emailVerificationExpires: new Date(Date.now() + 24 * 3600 * 1000),
    });

    const configuredAppUrl = process.env.APP_URL?.trim();
    const originHeader = req?.get?.('origin')?.trim();
    const hostHeader = req?.get?.('host')?.trim();
    const baseUrl =
      configuredAppUrl ||
      originHeader ||
      (hostHeader && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(hostHeader)
        ? `${req?.protocol === 'https' ? 'https' : 'http'}://${hostHeader}`
        : '');

    const welcomeMail = welcomeAccountTemplate({
      recipientName: created.name,
      workspaceName: tenant?.name ?? 'RestroOS',
      roleName: targetRole.name ?? created.roleKey,
      email: created.email,
      loginLink: `${baseUrl}/login`,
      verifyLink: `${baseUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(created.email)}`,
    });
    await sendEmail({
      to: created.email,
      ...welcomeMail,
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
      phone: created.phone,
      branchId: created.branchId,
      isActive: created.isActive,
    };
  }

  @Patch('users/:id')
  @RequirePermissions('users:write')
  async updateUser(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      email?: string;
      phone?: string;
      roleKey?: string;
      isActive?: boolean;
      branchId?: string;
      password?: string;
    }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid user id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const [existing, tenant, settings] = await Promise.all([
      this.userModel.findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }).exec(),
      this.tenantModel.findById(tenantObj).lean().exec(),
      this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec(),
    ]);
    if (!existing) throw new NotFoundException('User not found.');
    if (existing.roleKey === RoleKey.SUPER_ADMIN) {
      throw new ForbiddenException('Platform Super Admin account cannot be modified.');
    }

    const isTenantActive = tenant?.status !== 'Suspended';
    const isSingletonAccount =
      existing.roleKey === RoleKey.TENANT_OWNER ||
      existing.roleKey === RoleKey.TENANT_ADMIN ||
      existing.isOwner;

    const update: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const cleanName = asCleanString(body.name, 80);
      if (!cleanName) throw new BadRequestException('User name cannot be empty.');
      update.name = cleanName;
    }
    if (body.email !== undefined) {
      const nextEmail = asCleanString(body.email, 120).toLowerCase();
      if (!nextEmail?.includes('@')) throw new BadRequestException('Valid email is required.');
      if (nextEmail !== existing.email) {
        const dup = await this.userModel
          .findOne({ email: nextEmail, _id: { $ne: existing._id } })
          .lean()
          .exec();
        if (dup) throw new BadRequestException('Another account already uses that email address.');
        update.email = nextEmail;
      }
    }
    if (body.phone !== undefined) update.phone = asCleanString(body.phone, 40);

    let effectiveRoleKey = existing.roleKey;
    if (body.roleKey !== undefined && body.roleKey !== existing.roleKey) {
      const nextRoleKey = asCleanString(body.roleKey, 40);
      if (nextRoleKey === RoleKey.SUPER_ADMIN) {
        throw new ForbiddenException('Cannot assign Platform Super Admin role.');
      }
      if (isSingletonAccount && isTenantActive) {
        throw new BadRequestException(
          `Cannot change the role of ${existing.roleKey} while the tenant is Active.`
        );
      }
      if (nextRoleKey === RoleKey.TENANT_OWNER || nextRoleKey === RoleKey.TENANT_ADMIN) {
        const dupSingleton = await this.userModel
          .findOne({ tenantId: tenantObj, roleKey: nextRoleKey, _id: { $ne: existing._id } })
          .lean()
          .exec();
        if (dupSingleton) {
          throw new BadRequestException(
            `Only a single ${nextRoleKey === RoleKey.TENANT_OWNER ? 'Tenant Owner' : 'Tenant Admin'} is allowed per tenant.`
          );
        }
      }
      const roleDoc = await this.roleModel
        .findOne({ tenantId: tenantObj, key: nextRoleKey })
        .lean()
        .exec();
      if (!roleDoc) throw new BadRequestException(`Role "${nextRoleKey}" not found.`);
      update.roleKey = roleDoc.key;
      update.isOwner = roleDoc.key === RoleKey.TENANT_OWNER;
      effectiveRoleKey = roleDoc.key;
    }

    if (body.isActive !== undefined) {
      if (!body.isActive) {
        if (String(existing._id) === auth.userId) {
          throw new BadRequestException('You cannot suspend or deactivate your own active session.');
        }
        if (isSingletonAccount && isTenantActive) {
          throw new BadRequestException(
            `${existing.roleKey === RoleKey.TENANT_ADMIN ? 'Tenant Admin' : 'Tenant Owner'} cannot be suspended while the tenant is Active.`
          );
        }
      }
      update.isActive = Boolean(body.isActive);
    }

    if (body.branchId !== undefined) {
      if (body.branchId === '' || body.branchId === null) {
        if (!ALL_BRANCH_ROLES.includes(effectiveRoleKey)) {
          throw new BadRequestException('A valid branch assignment is required for this role.');
        }
        update.branchId = undefined;
      } else if (Types.ObjectId.isValid(body.branchId)) {
        const br = await this.branchModel
          .findOne({ _id: new Types.ObjectId(body.branchId), tenantId: tenantObj })
          .lean()
          .exec();
        if (!br) throw new BadRequestException('Branch not found in this tenant.');
        update.branchId = br._id;
      }
    }

    if (typeof body.password === 'string' && body.password.trim().length > 0) {
      const pwErr = validatePasswordAgainstPolicy(body.password, settings?.securityPolicy);
      if (pwErr) throw new BadRequestException(pwErr);
      update.passwordHash = hashPassword(body.password);
    }

    const updated = await this.userModel
      .findOneAndUpdate(
        { _id: existing._id, tenantId: tenantObj },
        { $set: update },
        { returnDocument: 'after' }
      )
      .select('-passwordHash')
      .lean()
      .exec();

    if (
      this.redisService &&
      (update.isActive === false ||
        update.roleKey !== undefined ||
        update.passwordHash !== undefined)
    ) {
      await this.redisService.set(
        `revoked:user_before:${String(existing._id)}`,
        String(Math.floor(Date.now() / 1000)),
        7 * 86400
      );
    }

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'User',
      resourceId: id,
      summary: `Updated user account ${updated?.email ?? existing.email}`,
    });

    return updated;
  }

  @Delete('users/:id')
  @RequirePermissions('users:write')
  async deleteUser(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid user id');
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const [existing, tenant] = await Promise.all([
      this.userModel.findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }).lean().exec(),
      this.tenantModel.findById(tenantObj).lean().exec(),
    ]);
    if (!existing) throw new NotFoundException('User not found.');
    if (existing.roleKey === RoleKey.SUPER_ADMIN) {
      throw new ForbiddenException('Platform Super Admin account cannot be removed.');
    }
    const isTenantActive = tenant?.status !== 'Suspended';
    if (
      isTenantActive &&
      (existing.isOwner ||
        existing.roleKey === RoleKey.TENANT_OWNER ||
        existing.roleKey === RoleKey.TENANT_ADMIN)
    ) {
      throw new BadRequestException(
        `${existing.roleKey === RoleKey.TENANT_ADMIN ? 'Tenant Admin' : 'Tenant Owner'} cannot be removed while the tenant is Active.`
      );
    }
    if (String(existing._id) === auth.userId)
      throw new BadRequestException('You cannot delete your own active account.');

    await this.userModel.deleteOne({ _id: existing._id, tenantId: tenantObj }).exec();
    if (this.redisService) {
      await this.redisService.set(
        `revoked:user_before:${String(existing._id)}`,
        String(Math.floor(Date.now() / 1000)),
        7 * 86400
      );
    }
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: auth.name,
      actorRole: auth.roleName,
      action: 'DELETE',
      resource: 'User',
      resourceId: id,
      summary: `Removed user account ${existing.email}`,
    });
    return { ok: true };
  }

  @Get('employees')
  @RequirePermissions('hr:read')
  async listEmployees(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'fullName',
      'employeeCode',
      'email',
      'departmentName',
      'designationTitle',
      'employmentType',
      'branchName',
      'baseMonthlySalary',
      'shiftPattern',
      'status',
      'createdAt',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    const branchId = !auth.hasAllBranchAccess && auth.enforcedBranchId
      ? auth.enforcedBranchId
      : asCleanString(query.branchId, 64);
    if (branchId && Types.ObjectId.isValid(branchId))
      filter.branchId = new Types.ObjectId(branchId);
    const status = asCleanString(query.status, 30);
    if (status && status !== 'All') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegExp(search), 'i');
      filter.$or = [
        { fullName: rx },
        { employeeCode: rx },
        { departmentName: rx },
        { designationTitle: rx },
      ];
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
    @Body() body: Record<string, unknown>
  ) {
    const fullName = asCleanString(body?.fullName, 100);
    const email = asCleanString(body?.email, 120).toLowerCase();
    if (!fullName || !email) throw new BadRequestException('Full name and email are required.');

    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const existingUser = await this.userModel.findOne({ tenantId: tenantObj, email }).exec();
    if (existingUser) {
      const userRole = await this.roleModel.findOne({ tenantId: tenantObj, key: existingUser.roleKey }).lean().exec();
      const isSuperAdminOrPlatform = existingUser.isOwner || existingUser.roleKey === 'SUPER_ADMIN' || userRole?.permissions?.includes('platform:manage');
      if (isSuperAdminOrPlatform) {
        throw new BadRequestException('Platform Admin or Super Admin cannot have records in the Employee table.');
      }
      if (existingUser.employeeId) {
        throw new BadRequestException('This user account is already linked to another employee record. An employee can have only one user account.');
      }
      const existingEmp = await this.empModel.findOne({ tenantId: tenantObj, userId: existingUser._id }).lean().exec();
      if (existingEmp) {
        throw new BadRequestException('An employee can have only one user account.');
      }
    }

    const branchIdStr = !auth.hasAllBranchAccess && auth.enforcedBranchId
      ? auth.enforcedBranchId
      : asCleanString(body?.branchId, 64);
    const branch =
      branchIdStr && Types.ObjectId.isValid(branchIdStr)
        ? await this.branchModel
            .findOne({
              _id: new Types.ObjectId(branchIdStr),
              tenantId: tenantObj,
            })
            .lean()
            .exec()
        : null;

    const structId = asCleanString(body?.salaryStructureId, 64);
    const struct =
      structId && Types.ObjectId.isValid(structId)
        ? await this.salaryStructModel
            .findOne({
              _id: new Types.ObjectId(structId),
              tenantId: tenantObj,
            })
            .lean()
            .exec()
        : null;

    const created = await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const userDoc = existingUser
        ? await this.userModel.findById(existingUser._id, undefined, opts).exec()
        : null;
      if (userDoc?.employeeId) {
        throw new BadRequestException('This user account is already linked to another employee record. An employee can have only one user account.');
      }

      const [empDoc] = await this.empModel.create(
        [
          {
            tenantId: tenantObj,
            branchId: branch?._id,
            branchName: branch?.name ?? 'Unassigned',
            userId: userDoc ? userDoc._id : undefined,
            employeeCode:
              asCleanString(body?.employeeCode, 20) || `EMP-${Math.floor(1000 + Math.random() * 9000)}`,
            fullName,
            email,
            phone: asCleanString(body?.phone, 40),
            departmentName: asCleanString(body?.departmentName, 80) || 'Front of House Service',
            designationTitle: asCleanString(body?.designationTitle, 80) || 'Team Member',
            employmentType: asCleanString(body?.employmentType, 30) || 'Full-Time',
            baseMonthlySalary: asPositiveNumber(body?.baseMonthlySalary, 3200),
            shiftPattern: asCleanString(body?.shiftPattern, 80) || 'Day (09:00 - 17:00)',
            status: 'Active',
            avatarUrl: this.sanitizeAvatarUrl(body?.avatarUrl) || '/src/assets/images/avatar.jpg',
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
          },
        ],
        opts
      );

      if (userDoc && empDoc) {
        userDoc.employeeId = empDoc._id as Types.ObjectId;
        await userDoc.save(opts);
      }

      return empDoc!.toObject();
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
  async updateEmployee(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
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
    if (body.baseMonthlySalary !== undefined)
      updates.baseMonthlySalary = asPositiveNumber(body.baseMonthlySalary, 3200);
    if (body.shiftPattern) updates.shiftPattern = asCleanString(body.shiftPattern, 80);
    if (body.dateOfBirth !== undefined) updates.dateOfBirth = asCleanString(body.dateOfBirth, 20);
    if (body.gender !== undefined) updates.gender = asCleanString(body.gender, 30);
    if (body.address !== undefined) updates.address = asCleanString(body.address, 200);
    if (body.emergencyContactName !== undefined)
      updates.emergencyContactName = asCleanString(body.emergencyContactName, 80);
    if (body.emergencyContactPhone !== undefined)
      updates.emergencyContactPhone = asCleanString(body.emergencyContactPhone, 40);
    if (body.bankName !== undefined) updates.bankName = asCleanString(body.bankName, 80);
    if (body.bankAccountLast4 !== undefined)
      updates.bankAccountLast4 = asCleanString(body.bankAccountLast4, 10);
    if (body.taxIdPan !== undefined) updates.taxIdPan = asCleanString(body.taxIdPan, 30);
    if (body.managerName !== undefined) updates.managerName = asCleanString(body.managerName, 80);
    if (body.bioNotes !== undefined) updates.bioNotes = asCleanString(body.bioNotes, 400);

    const safeAvatar = this.sanitizeAvatarUrl(body.avatarUrl);
    if (safeAvatar) updates.avatarUrl = safeAvatar;

    if (body.branchId && Types.ObjectId.isValid(String(body.branchId))) {
      const br = await this.branchModel
        .findOne({ _id: new Types.ObjectId(String(body.branchId)), tenantId })
        .lean()
        .exec();
      if (br) {
        updates.branchId = br._id;
        updates.branchName = br.name;
      }
    }

    if (body.salaryStructureId !== undefined) {
      const sId = asCleanString(body.salaryStructureId, 64);
      if (sId && Types.ObjectId.isValid(sId)) {
        const struct = await this.salaryStructModel
          .findOne({ _id: new Types.ObjectId(sId), tenantId })
          .lean()
          .exec();
        if (struct) {
          updates.salaryStructureId = String(struct._id);
          updates.salaryStructureName = struct.name;
        }
      } else {
        updates.salaryStructureId = '';
        updates.salaryStructureName = '';
      }
    }

    return this.empModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId },
        { $set: updates },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
  }

  @Get('payroll')
  @RequirePermissions('payroll:read')
  async listPayroll(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'periodLabel',
      'employeeName',
      'employeeCode',
      'departmentName',
      'basePay',
      'overtimeAndTips',
      'deductions',
      'netPay',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (!auth.hasAllBranchAccess && auth.enforcedBranchId) {
      filter.branchId = new Types.ObjectId(auth.enforcedBranchId);
    } else if (asCleanString(query.branchId, 64) && Types.ObjectId.isValid(String(query.branchId))) {
      filter.branchId = new Types.ObjectId(String(query.branchId));
    }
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
  async generatePayrollCycle(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: { periodLabel?: string }
  ) {
    const periodLabel = asCleanString(body?.periodLabel, 60) || 'Dec 2026 — Cycle 1';
    const employees = await this.empModel
      .find({ tenantId: new Types.ObjectId(auth.activeTenantId), status: 'Active' })
      .lean()
      .exec();

    const createdDocs = await this.payrollModel.create(
      employees.map(emp => {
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
      })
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
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    return runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      const existing = await this.payrollModel
        .findOne({ _id: new Types.ObjectId(id), tenantId: tenantObj }, undefined, opts)
        .exec();
      if (!existing) throw new NotFoundException('Payroll slip not found.');
      if (existing.status === 'Paid') return existing.toObject();

      existing.status = 'Paid';
      existing.paidAt = new Date();
      await existing.save(opts);

      await this.accountModel
        .findOneAndUpdate(
          { tenantId: tenantObj, code: '5200' },
          { $inc: { balance: existing.netPay } },
          opts
        )
        .exec();
      await this.accountModel
        .findOneAndUpdate(
          { tenantId: tenantObj, code: '1010' },
          { $inc: { balance: -existing.netPay } },
          opts
        )
        .exec();

      return existing.toObject();
    });
  }

  @Get('leaves')
  @RequirePermissions('hr:read')
  async listLeaves(
    @CurrentUser() auth: AuthenticatedContext,
    @Query() query: Record<string, unknown>
  ) {
    const { page, limit, skip, search, sortObj } = parsePaginationAndSort(query, [
      'createdAt',
      'employeeName',
      'leaveType',
      'startDate',
      'endDate',
      'daysCount',
      'status',
    ]);
    const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(auth.activeTenantId) };
    if (!auth.hasAllBranchAccess && auth.enforcedBranchId) {
      filter.branchId = new Types.ObjectId(auth.enforcedBranchId);
    } else if (asCleanString(query.branchId, 64) && Types.ObjectId.isValid(String(query.branchId))) {
      filter.branchId = new Types.ObjectId(String(query.branchId));
    }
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
  @RequireAnyPermissions('hr:write', 'hr:read', 'attendance:read')
  async requestLeave(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      employeeName?: string;
      leaveType?: string;
      startDate?: string;
      endDate?: string;
      daysCount?: number;
      reason?: string;
    }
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
    @Body() body: { status?: 'Approved' | 'Rejected' }
  ) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid leave id');
    const nextStatus = body?.status === 'Rejected' ? 'Rejected' : 'Approved';
    const updated = await this.leaveModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(auth.activeTenantId) },
        { $set: { status: nextStatus, reviewedBy: auth.name } },
        { returnDocument: 'after' }
      )
      .lean()
      .exec();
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
  controllers: [
    OrganizationController,
    LeaveController,
    PayrollController,
    HrController,
    AttendanceController,
  ],
})
export class OrganizationModule {}
