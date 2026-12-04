import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Patch,
  Post,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { Model, Types } from 'mongoose';
import path from 'node:path';
import fs from 'node:fs';

import { AuthGuard, type AuthenticatedContext, CurrentUser } from '../../common/auth.guard.ts';
import { imageMulterOptions, MEDIA_ROOT, MediaController } from '../../common/media.ts';
import {
  asCleanString,
  hashPassword,
  signAuthToken,
  verifyPassword,
} from '../../common/security.ts';
import { Branch, Department, Designation, Role, Tenant, User } from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import { ImageCompressionPipe } from '../../common/sharp.pipe.ts';

@Controller('api/auth')
export class AuthController {
  constructor(
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(Department.name)) private readonly deptModel: Model<Department>,
    @Inject(getModelToken(Designation.name)) private readonly desigModel: Model<Designation>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService
  ) {}

  @Get('status')
  async getBootstrapStatus() {
    const ownerTenant = await this.tenantModel.findOne({ slug: 'saffron-hearth' }).lean().exec();
    const envPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const initialized = envPasscode || Boolean(ownerTenant?.isClaimed);
    return {
      initialized,
      defaultEmail: 'owner@saffronhearth.com',
      workspaceName: ownerTenant?.name ?? 'Saffron & Hearth Hospitality',
    };
  }

  @Post('claim-owner')
  async claimOwner(
    @Body() body: { name?: string; email?: string; password?: string; workspaceName?: string }
  ) {
    const password = typeof body?.password === 'string' ? body.password : '';
    if (password.length < 6) {
      throw new BadRequestException('Choose a password with at least 6 characters.');
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const ownerTenant = await this.tenantModel.findOne({ slug: 'saffron-hearth' }).exec();
    if (!ownerTenant) {
      throw new BadRequestException('Workspace seed record missing.');
    }
    if (envPasscode || ownerTenant.isClaimed) {
      throw new BadRequestException('Workspace owner is already initialized. Please sign in.');
    }

    const email = asCleanString(body?.email, 120).toLowerCase() || 'owner@saffronhearth.com';
    const name = asCleanString(body?.name, 80) || 'Elena Vance';
    const workspaceName = asCleanString(body?.workspaceName, 100);
    if (workspaceName) {
      ownerTenant.name = workspaceName;
    }
    ownerTenant.isClaimed = true;
    await ownerTenant.save();

    const ownerUser = await this.userModel
      .findOne({ tenantId: ownerTenant._id, isOwner: true })
      .exec();
    if (!ownerUser) {
      throw new BadRequestException('Owner account not found.');
    }
    ownerUser.name = name;
    ownerUser.email = email;
    ownerUser.passwordHash = hashPassword(password);
    ownerUser.lastLoginAt = new Date();
    await ownerUser.save();

    const role = await this.roleModel
      .findOne({ tenantId: ownerTenant._id, key: ownerUser.roleKey })
      .lean()
      .exec();
    const token = signAuthToken({
      sub: String(ownerUser._id),
      tenantId: String(ownerUser.tenantId),
      roleKey: ownerUser.roleKey,
    });

    await this.governanceService.recordAudit({
      tenantId: String(ownerTenant._id),
      actorName: ownerUser.name,
      actorRole: role?.name ?? ownerUser.roleKey,
      action: 'BOOTSTRAP',
      resource: 'WorkspaceOwner',
      resourceId: String(ownerUser._id),
      summary: `Initialized workspace owner account for ${ownerTenant.name}`,
    });

    return {
      token,
      user: {
        id: String(ownerUser._id),
        tenantId: String(ownerUser.tenantId),
        branchId: ownerUser.branchId ? String(ownerUser.branchId) : undefined,
        name: ownerUser.name,
        email: ownerUser.email,
        roleKey: ownerUser.roleKey,
        roleName: role?.name ?? ownerUser.roleKey,
        permissions: role?.permissions ?? [],
        avatarUrl: ownerUser.avatarUrl,
        phone: ownerUser.phone,
      },
    };
  }

  @Post('login')
  async login(@Body() body: { email?: string; password?: string }) {
    const email = asCleanString(body?.email, 120).toLowerCase();
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !password) {
      throw new UnauthorizedException('Email and password are required.');
    }

    const user = await this.userModel.findOne({ email }).exec();
    if (!user?.isActive) throw new UnauthorizedException('Invalid credentials.');

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const tenant = await this.tenantModel.findById(user.tenantId).lean().exec();
    if (!envPasscode && tenant && !tenant.isClaimed) {
      throw new UnauthorizedException('Please initialize the workspace owner password first.');
    }

    const matchesEnvPasscode = Boolean(envPasscode && user.isOwner && password === envPasscode);
    const matchesHash = verifyPassword(password, user.passwordHash);
    if (!matchesEnvPasscode && !matchesHash) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const role = await this.roleModel
      .findOne({ tenantId: user.tenantId, key: user.roleKey })
      .lean()
      .exec();
    const token = signAuthToken({
      sub: String(user._id),
      tenantId: String(user.tenantId),
      roleKey: user.roleKey,
    });

    await this.governanceService.recordLog({
      tenantId: String(user.tenantId),
      level: 'INFO',
      module: 'Auth',
      message: `User ${user.email} signed in (${role?.name ?? user.roleKey})`,
      route: '/api/auth/login',
    });

    return {
      token,
      user: {
        id: String(user._id),
        tenantId: String(user.tenantId),
        branchId: user.branchId ? String(user.branchId) : undefined,
        name: user.name,
        email: user.email,
        roleKey: user.roleKey,
        roleName: role?.name ?? user.roleKey,
        permissions: role?.permissions ?? [],
        avatarUrl: user.avatarUrl,
        phone: user.phone,
      },
    };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async getProfile(@CurrentUser() auth: AuthenticatedContext) {
    const user = await this.userModel.findById(auth.userId).lean().exec();
    const [tenant, branches, departments, designations] = await Promise.all([
      this.tenantModel.findById(auth.activeTenantId).lean().exec(),
      this.branchModel
        .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
        .sort({ isFlagship: -1, name: 1 })
        .lean()
        .exec(),
      this.deptModel
        .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
        .lean()
        .exec(),
      this.desigModel
        .find({ tenantId: new Types.ObjectId(auth.activeTenantId) })
        .lean()
        .exec(),
    ]);
    return {
      user: {
        id: auth.userId,
        tenantId: auth.tenantId,
        activeTenantId: auth.activeTenantId,
        branchId: auth.branchId,
        name: user?.name ?? auth.name,
        email: user?.email ?? auth.email,
        roleKey: auth.roleKey,
        roleName: auth.roleName,
        permissions: auth.permissions,
        avatarUrl: user?.avatarUrl ?? '',
        phone: user?.phone ?? '',
      },
      tenant,
      branches,
      departmentsCount: departments.length,
      designationsCount: designations.length,
    };
  }

  @Patch('profile')
  @UseGuards(AuthGuard)
  async updateProfile(
    @CurrentUser() auth: AuthenticatedContext,
    @Body()
    body: {
      name?: string;
      phone?: string;
      avatarUrl?: string;
      currentPassword?: string;
      newPassword?: string;
    }
  ) {
    const user = await this.userModel.findById(auth.userId).exec();
    if (!user) throw new UnauthorizedException('Account not found.');

    const name = asCleanString(body?.name, 80);
    const phone = asCleanString(body?.phone, 40);
    const avatarUrl = asCleanString(body?.avatarUrl, 300);

    if (name) user.name = name;
    if (body.phone !== undefined) user.phone = phone;
    if (avatarUrl && (avatarUrl.startsWith('/') || avatarUrl.startsWith('https://'))) {
      user.avatarUrl = avatarUrl;
    }

    if (body.newPassword) {
      if (body.newPassword.length < 6) {
        throw new BadRequestException('New password must be at least 6 characters.');
      }
      if (!body.currentPassword || !verifyPassword(body.currentPassword, user.passwordHash)) {
        throw new BadRequestException('Current password verification failed.');
      }
      user.passwordHash = hashPassword(body.newPassword);
    }

    await user.save();
    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: user.name,
      actorRole: auth.roleName,
      action: 'UPDATE',
      resource: 'UserProfile',
      resourceId: String(user._id),
      summary: 'Updated profile details',
    });

    return {
      id: String(user._id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
    };
  }

  @Post('avatar')
  @UseGuards(AuthGuard)
  @UseInterceptors(FileInterceptor('file', imageMulterOptions))
  async uploadAvatar(
    @CurrentUser() auth: AuthenticatedContext,
    @UploadedFile(ImageCompressionPipe) savedFilename: string
  ) {
    if (!savedFilename) {
      throw new BadRequestException('Please choose a valid image file (PNG, JPG, or JPEG).');
    }

    const user = await this.userModel.findById(auth.userId).exec();
    if (!user) throw new UnauthorizedException('Account not found.');

    // Remove old avatar file if it exists and is stored in the media folder
    const oldFileName = user.avatarUrl ? user.avatarUrl.split('/').pop() : null;
    if (oldFileName && user.avatarUrl.includes('/api/')) {
      const oldFilePath = path.join(MEDIA_ROOT, oldFileName);
      if (fs.existsSync(oldFilePath)) {
        fs.unlinkSync(oldFilePath);
      }
    }

    const avatarUrl = `/api/media/${savedFilename}`;
    user.avatarUrl = avatarUrl;
    await user.save();

    await this.governanceService.recordAudit({
      tenantId: auth.activeTenantId,
      actorName: user.name,
      actorRole: auth.roleName,
      action: 'UPLOAD',
      resource: 'UserAvatar',
      resourceId: String(user._id),
      summary: 'Uploaded new profile avatar',
    });

    return {
      avatarUrl,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatarUrl,
      },
    };
  }
}

@Module({
  controllers: [AuthController, MediaController],
})
export class AuthModule {}
