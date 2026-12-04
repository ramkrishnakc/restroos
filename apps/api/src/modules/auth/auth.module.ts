import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Module,
  Patch,
  Post,
  Req,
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
import crypto from 'node:crypto';

import { AuthGuard, type AuthenticatedContext, CurrentUser } from '../../common/auth.guard.ts';
import { imageMulterOptions, MEDIA_ROOT, MediaController } from '../../common/media.ts';
import {
  asCleanString,
  hashPassword,
  signAuthToken,
  verifyPassword,
} from '../../common/security.ts';
import { isGmailMailerConfigured, sendEmail } from '../../common/mailer.ts';
import {
  passwordResetSuccessTemplate,
  resetPasswordTemplate,
  twoFactorCodeTemplate,
  verifyEmailTemplate,
  welcomeAccountTemplate,
} from '../../common/email-templates.ts';
import { Branch, Department, Designation, Role, Tenant, User, Employee } from '../../database/schemas.ts';
import { GovernanceService } from '../governance/governance.module.ts';
import { ImageCompressionPipe } from '../../common/sharp.pipe.ts';

type HeaderRequest = { protocol?: string; get?: (name: string) => string | undefined };

function resolveAppBaseUrl(req?: HeaderRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid APP_URL
    }
  }

  const origin = req?.get?.('origin')?.trim();
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid origin
    }
  }

  const host = req?.get?.('host')?.trim();
  if (host && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    const forwardedProto = req?.get?.('x-forwarded-proto')?.split(',')[0]?.trim();
    const proto = forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : req?.protocol === 'https'
        ? 'https'
        : 'http';
    return `${proto}://${host}`;
  }

  return '';
}

@Controller('api/auth')
export class AuthController {
  constructor(
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(Department.name)) private readonly deptModel: Model<Department>,
    @Inject(getModelToken(Designation.name)) private readonly desigModel: Model<Designation>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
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
    @Body() body: { name?: string; email?: string; password?: string; workspaceName?: string },
    @Req() req: HeaderRequest,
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
    const refreshToken = crypto.randomBytes(32).toString('hex');
    ownerUser.refreshToken = refreshToken;
    const verificationToken = crypto.randomBytes(32).toString('hex');
    ownerUser.isEmailVerified = false;
    ownerUser.emailVerificationToken = verificationToken;
    ownerUser.emailVerificationExpires = new Date(Date.now() + 24 * 3600 * 1000);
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

    const baseUrl = resolveAppBaseUrl(req);
    const verifyLink = `${baseUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(ownerUser.email)}`;
    const welcomeMail = welcomeAccountTemplate({
      recipientName: ownerUser.name,
      workspaceName: ownerTenant.name,
      roleName: role?.name ?? ownerUser.roleKey,
      email: ownerUser.email,
      loginLink: `${baseUrl}/login`,
      verifyLink,
    });
    await sendEmail({
      to: ownerUser.email,
      ...welcomeMail,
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
      refreshToken,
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
        isTwoFactorEnabled: ownerUser.isTwoFactorEnabled,
        isEmailVerified: Boolean(ownerUser.isEmailVerified),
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

    // If 2FA is enabled, generate code and send via Nodemailer
    if (user.isTwoFactorEnabled && !matchesEnvPasscode) {
      const code = crypto.randomInt(100000, 1000000).toString();
      user.twoFactorCode = code;
      user.twoFactorExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 mins
      await user.save();

      const twoFaMail = twoFactorCodeTemplate({
        recipientName: user.name,
        code,
        expiresInMinutes: 10,
      });
      await sendEmail({
        to: user.email,
        ...twoFaMail,
      });

      return {
        requires2fa: true,
        email: user.email,
        message: 'Verification code sent to your email address.',
      };
    }

    user.lastLoginAt = new Date();
    const refreshToken = crypto.randomBytes(32).toString('hex');
    user.refreshToken = refreshToken;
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
      refreshToken,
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
        isTwoFactorEnabled: user.isTwoFactorEnabled,
        isEmailVerified: Boolean(user.isEmailVerified),
      },
    };
  }

  @Post('verify-2fa')
  async verify2fa(@Body() body: { email?: string; code?: string }) {
    const email = asCleanString(body?.email, 120).toLowerCase();
    const code = asCleanString(body?.code, 10);
    if (!email || !code) {
      throw new BadRequestException('Email and verification code are required.');
    }

    const user = await this.userModel.findOne({ email }).exec();
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid verification request.');
    }

    if (!user.twoFactorCode || user.twoFactorCode !== code || !user.twoFactorExpires || user.twoFactorExpires < new Date()) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    user.twoFactorCode = '';
    user.twoFactorExpires = undefined;
    user.lastLoginAt = new Date();
    const refreshToken = crypto.randomBytes(32).toString('hex');
    user.refreshToken = refreshToken;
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

    return {
      token,
      refreshToken,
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
        isTwoFactorEnabled: user.isTwoFactorEnabled,
        isEmailVerified: Boolean(user.isEmailVerified),
      },
    };
  }

  @Post('refresh')
  async refreshAccessToken(@Body() body: { refreshToken?: string }) {
    const refreshToken = asCleanString(body?.refreshToken, 256);
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token required.');
    }

    const user = await this.userModel.findOne({ refreshToken, isActive: true }).exec();
    if (!user) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    const newAccessToken = signAuthToken({
      sub: String(user._id),
      tenantId: String(user.tenantId),
      roleKey: user.roleKey,
    });
    const newRefreshToken = crypto.randomBytes(32).toString('hex');
    user.refreshToken = newRefreshToken;
    await user.save();

    return {
      token: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }

  @Post('forgot-password')
  async forgotPassword(
    @Body() body: { email?: string },
    @Req() req: HeaderRequest,
  ) {
    const email = asCleanString(body?.email, 120).toLowerCase();
    if (!email || !email.includes('@')) {
      throw new BadRequestException('Valid email address is required.');
    }

    const user = await this.userModel.findOne({ email, isActive: true }).exec();
    if (user) {
      const resetToken = crypto.randomBytes(32).toString('hex');
      user.resetPasswordToken = resetToken;
      user.resetPasswordExpires = new Date(Date.now() + 3600 * 1000); // 1 hour
      await user.save();

      const baseUrl = resolveAppBaseUrl(req);
      const resetLink = `${baseUrl}/reset-password?token=${resetToken}&email=${encodeURIComponent(email)}`;
      const resetMail = resetPasswordTemplate({
        recipientName: user.name,
        resetLink,
        expiresInMinutes: 60,
      });
      await sendEmail({
        to: email,
        ...resetMail,
      });
    }

    return { ok: true, message: 'If an account with that email exists, a password reset link has been sent.' };
  }

  @Post('reset-password')
  async resetPassword(
    @Body() body: { email?: string; token?: string; newPassword?: string },
    @Req() req: HeaderRequest,
  ) {
    const email = asCleanString(body?.email, 120).toLowerCase();
    const token = asCleanString(body?.token, 128);
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (!email || !token || newPassword.length < 6) {
      throw new BadRequestException('Email, reset token, and new password (min 6 chars) are required.');
    }

    const user = await this.userModel.findOne({
      email,
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: new Date() },
      isActive: true,
    }).exec();

    if (!user) {
      throw new BadRequestException('Invalid or expired password reset token.');
    }

    user.passwordHash = hashPassword(newPassword);
    user.resetPasswordToken = '';
    user.resetPasswordExpires = undefined;
    await user.save();

    const baseUrl = resolveAppBaseUrl(req);
    const successMail = passwordResetSuccessTemplate({
      recipientName: user.name,
      loginLink: baseUrl ? `${baseUrl}/login` : undefined,
    });
    await sendEmail({
      to: email,
      ...successMail,
    });

    return { ok: true, message: 'Password has been successfully reset. You can now log in.' };
  }

  @Post('send-verification')
  @UseGuards(AuthGuard)
  async sendEmailVerification(
    @CurrentUser() auth: AuthenticatedContext,
    @Req() req: HeaderRequest,
  ) {
    const user = await this.userModel.findById(auth.userId).exec();
    if (!user) throw new UnauthorizedException('Account not found.');

    if (user.isEmailVerified) {
      return {
        ok: true,
        isEmailVerified: true,
        message: 'Your email address is already verified.',
      };
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    user.emailVerificationToken = verificationToken;
    user.emailVerificationExpires = new Date(Date.now() + 24 * 3600 * 1000); // 24 hours
    await user.save();

    const tenant = await this.tenantModel.findById(user.tenantId).lean().exec();
    const baseUrl = resolveAppBaseUrl(req);
    const verifyLink = `${baseUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(user.email)}`;
    const verificationMail = verifyEmailTemplate({
      recipientName: user.name,
      verifyLink,
      workspaceName: tenant?.name ?? 'RestroOS',
      expiresInHours: 24,
    });

    const sent = await sendEmail({
      to: user.email,
      ...verificationMail,
    });

    if (!sent) {
      throw new BadRequestException(
        isGmailMailerConfigured()
          ? 'Failed to send verification email via Gmail SMTP. Check your Gmail credentials.'
          : 'Gmail SMTP is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD environment variables.'
      );
    }

    return {
      ok: true,
      isEmailVerified: false,
      message: `Verification link sent to ${user.email}.`,
    };
  }

  @Post('verify-email')
  async verifyEmail(@Body() body: { email?: string; token?: string }) {
    const email = asCleanString(body?.email, 120).toLowerCase();
    const token = asCleanString(body?.token, 128);

    if (!email || !token) {
      throw new BadRequestException('Email and verification token are required.');
    }

    const user = await this.userModel.findOne({
      email,
      emailVerificationToken: token,
      emailVerificationExpires: { $gt: new Date() },
      isActive: true,
    }).exec();

    if (!user) {
      throw new BadRequestException('Invalid or expired email verification token.');
    }

    user.isEmailVerified = true;
    user.emailVerificationToken = '';
    user.emailVerificationExpires = undefined;
    await user.save();

    await this.governanceService.recordAudit({
      tenantId: String(user.tenantId),
      actorName: user.name,
      actorRole: user.roleKey,
      action: 'VERIFY',
      resource: 'UserEmail',
      resourceId: String(user._id),
      summary: `Verified email address for ${user.email}`,
    });

    return {
      ok: true,
      isEmailVerified: true,
      message: 'Your email address has been verified successfully.',
    };
  }

  @Patch('2fa-toggle')
  @UseGuards(AuthGuard)
  async toggle2fa(@CurrentUser() auth: AuthenticatedContext, @Body() body: { enabled?: boolean }) {
    const user = await this.userModel.findById(auth.userId).exec();
    if (!user) throw new UnauthorizedException('Account not found.');

    user.isTwoFactorEnabled = Boolean(body?.enabled);
    await user.save();

    return {
      ok: true,
      isTwoFactorEnabled: user.isTwoFactorEnabled,
      mailerConfigured: isGmailMailerConfigured(),
    };
  }

  @Post('switch-branch')
  @UseGuards(AuthGuard)
  async switchBranch(@CurrentUser() auth: AuthenticatedContext, @Body() body: { branchId?: string }) {
    const branchId = asCleanString(body?.branchId, 64);
    const tenantObj = new Types.ObjectId(auth.activeTenantId);

    const user = await this.userModel.findById(auth.userId).exec();
    if (!user) throw new UnauthorizedException('Account not found.');

    let targetBranchId: Types.ObjectId | undefined;
    if (branchId && Types.ObjectId.isValid(branchId)) {
      const branch = await this.branchModel.findOne({ _id: new Types.ObjectId(branchId), tenantId: tenantObj }).lean().exec();
      if (!branch) throw new BadRequestException('Branch not found.');

      // Check role permissions: Platform admin, owner, manager can switch anywhere.
      // Other roles can only switch if assigned or permitted.
      const canSwitchAny = auth.permissions.includes('platform:manage') || auth.permissions.includes('branches:manage') || user.isOwner || auth.roleKey === 'SUPER_ADMIN' || auth.roleKey === 'GENERAL_MANAGER';
      if (!canSwitchAny && user.branchId && String(user.branchId) !== String(branch._id)) {
        throw new BadRequestException('You do not have permission to switch to this branch.');
      }
      targetBranchId = branch._id as Types.ObjectId;
    }

    user.branchId = targetBranchId;
    await user.save();

    const newToken = signAuthToken({
      sub: String(user._id),
      tenantId: String(user.tenantId),
      roleKey: user.roleKey,
    });

    return {
      token: newToken,
      branchId: targetBranchId ? String(targetBranchId) : null,
      message: 'Branch switched successfully.',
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
        branchId: user?.branchId ? String(user.branchId) : auth.branchId,
        name: user?.name ?? auth.name,
        email: user?.email ?? auth.email,
        roleKey: auth.roleKey,
        roleName: auth.roleName,
        permissions: auth.permissions,
        avatarUrl: user?.avatarUrl ?? '',
        phone: user?.phone ?? '',
        isTwoFactorEnabled: user?.isTwoFactorEnabled ?? false,
        isEmailVerified: user?.isEmailVerified ?? false,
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
