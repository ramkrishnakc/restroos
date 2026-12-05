import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Module,
  Optional,
  Patch,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { ALL_BRANCH_ROLES, ALL_PERMISSIONS, RoleKey } from '@restro/shared';
import type { Request } from 'express';
import { Connection, Model, Types } from 'mongoose';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

import { AuthGuard, type AuthenticatedContext, CurrentUser } from '../../common/auth.guard.ts';
import { imageMulterOptions, MEDIA_ROOT, MediaController } from '../../common/media.ts';
import { RateLimit, resolveClientIp } from '../../common/rate-limit.guard.ts';
import { RedisService } from '../../common/redis.module.ts';
import {
  asCleanString,
  hashPassword,
  signAuthToken,
  validatePasswordAgainstPolicy,
  verifyAuthToken,
  verifyPassword,
} from '../../common/security.ts';
import { runInTransaction, sessionOpts } from '../../common/transaction.ts';
import { isGmailMailerConfigured, sendEmail } from '../../common/mailer.ts';
import {
  passwordResetSuccessTemplate,
  resetPasswordTemplate,
  twoFactorCodeTemplate,
  verifyEmailTemplate,
  welcomeAccountTemplate,
} from '../../common/email-templates.ts';
import {
  Branch,
  Department,
  Designation,
  Employee,
  PlatformGlobalSettings,
  Role,
  Tenant,
  User,
} from '../../database/schemas.ts';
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
    const proto =
      forwardedProto === 'https' || forwardedProto === 'http'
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
    @Inject(getConnectionToken()) private readonly mongoConnection: Connection,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(Department.name)) private readonly deptModel: Model<Department>,
    @Inject(getModelToken(Designation.name)) private readonly desigModel: Model<Designation>,
    @Inject(getModelToken(Employee.name)) private readonly empModel: Model<Employee>,
    @Inject(getModelToken(PlatformGlobalSettings.name))
    private readonly globalSettingsModel: Model<PlatformGlobalSettings>,
    @Inject(GovernanceService) private readonly governanceService: GovernanceService,
    @Optional() @Inject(RedisService) private readonly redisService?: RedisService
  ) {}

  private resolveSessionTtlSeconds(settings?: {
    securityPolicy?: { sessionTimeoutMinutes?: number };
  } | null): number {
    const mins = Number(settings?.securityPolicy?.sessionTimeoutMinutes) || 480;
    return Math.max(5, Math.min(43200, mins)) * 60;
  }

  private async resolveRoleAndPermissions(user: {
    tenantId?: Types.ObjectId | null;
    roleKey: string;
  }): Promise<{ roleName: string; permissions: string[] }> {
    if (user.roleKey === RoleKey.SUPER_ADMIN) {
      const role = await this.roleModel
        .findOne({
          key: RoleKey.SUPER_ADMIN,
          $or: [{ tenantId: null }, { tenantId: { $exists: false } }],
        })
        .lean()
        .exec();
      return {
        roleName: role?.name ?? 'Platform Super Admin',
        permissions: [...ALL_PERMISSIONS],
      };
    }
    const role = await this.roleModel
      .findOne({ tenantId: user.tenantId, key: user.roleKey })
      .lean()
      .exec();
    return {
      roleName: role?.name ?? user.roleKey,
      permissions: (role?.permissions ?? []).filter((p) => p !== 'platform:manage'),
    };
  }

  @Get('status')
  async getBootstrapStatus() {
    const [settings, ownerTenant, superAdmin] = await Promise.all([
      this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec(),
      this.tenantModel.findOne({ slug: 'saffron-hearth' }).lean().exec(),
      this.userModel.findOne({ roleKey: RoleKey.SUPER_ADMIN }).select('email').lean().exec(),
    ]);
    const envPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const initialized =
      envPasscode || Boolean(settings?.isBootstrapped) || Boolean(ownerTenant?.isClaimed);
    return {
      initialized,
      defaultEmail: superAdmin?.email ?? 'superadmin@restroos.com',
      workspaceName: settings?.appName ?? 'RestroOS Platform',
      maintenanceMode: Boolean(settings?.maintenanceMode),
      maintenanceMessage: settings?.maintenanceMessage ?? '',
    };
  }

  @Post('claim-owner')
  @RateLimit({ bucket: 'claim-owner', limit: 5, windowSeconds: 300 })
  async claimOwner(
    @Body() body: { name?: string; email?: string; password?: string; workspaceName?: string },
    @Req() req: HeaderRequest
  ) {
    const password = typeof body?.password === 'string' ? body.password : '';
    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).exec();
    const policyError = validatePasswordAgainstPolicy(password, settings?.securityPolicy);
    if (policyError) {
      throw new BadRequestException(policyError);
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const ownerTenant = await this.tenantModel.findOne({ slug: 'saffron-hearth' }).exec();
    if (envPasscode || settings?.isBootstrapped || ownerTenant?.isClaimed) {
      throw new BadRequestException('Platform Super Admin is already initialized. Please sign in.');
    }

    const superAdmin = await this.userModel.findOne({ roleKey: RoleKey.SUPER_ADMIN }).exec();
    if (!superAdmin) {
      throw new BadRequestException('Platform Super Admin seed record missing.');
    }

    const passwordHash = hashPassword(password);
    const refreshToken = crypto.randomBytes(32).toString('hex');

    await runInTransaction(this.mongoConnection, async dbSession => {
      const opts = sessionOpts(dbSession);
      if (settings) {
        settings.isBootstrapped = true;
        const appName = asCleanString(body?.workspaceName, 100);
        if (appName) settings.appName = appName;
        await settings.save(opts);
      }
      if (ownerTenant) {
        ownerTenant.isClaimed = true;
        await ownerTenant.save(opts);
      }

      // SUPER_ADMIN record can only update password & session metadata
      superAdmin.passwordHash = passwordHash;
      superAdmin.lastLoginAt = new Date();
      superAdmin.refreshToken = refreshToken;
      await superAdmin.save(opts);
    });
    if (settings) {
      await this.redisService?.del('cache:global_settings');
    }

    const { roleName, permissions } = await this.resolveRoleAndPermissions(superAdmin);
    const token = signAuthToken(
      {
        sub: String(superAdmin._id),
        tenantId: '',
        roleKey: RoleKey.SUPER_ADMIN,
      },
      this.resolveSessionTtlSeconds(settings)
    );

    const baseUrl = resolveAppBaseUrl(req);
    const welcomeMail = welcomeAccountTemplate({
      recipientName: superAdmin.name,
      workspaceName: settings?.appName ?? 'RestroOS Platform',
      roleName,
      email: superAdmin.email,
      loginLink: `${baseUrl}/login`,
      verifyLink: `${baseUrl}/login`,
    });
    await sendEmail({
      to: superAdmin.email,
      ...welcomeMail,
    });

    if (ownerTenant) {
      await this.governanceService.recordAudit({
        tenantId: String(ownerTenant._id),
        actorName: superAdmin.name,
        actorRole: roleName,
        action: 'BOOTSTRAP',
        resource: 'PlatformSuperAdmin',
        resourceId: String(superAdmin._id),
        summary: 'Initialized Platform Super Admin password',
      });
    }

    return {
      token,
      refreshToken,
      user: {
        id: String(superAdmin._id),
        tenantId: '',
        activeTenantId: ownerTenant ? String(ownerTenant._id) : '',
        hasAllBranchAccess: true,
        isOwner: false,
        name: superAdmin.name,
        email: superAdmin.email,
        roleKey: superAdmin.roleKey,
        roleName,
        permissions,
        avatarUrl: superAdmin.avatarUrl,
        phone: superAdmin.phone,
        isTwoFactorEnabled: superAdmin.isTwoFactorEnabled,
        isEmailVerified: Boolean(superAdmin.isEmailVerified),
        dashboardConfigs: superAdmin.dashboardConfigs ?? {},
      },
    };
  }

  @Post('login')
  @RateLimit({ bucket: 'login', limit: 20, windowSeconds: 60 })
  async login(@Body() body: { email?: string; password?: string }, @Req() req: Request) {
    const email = asCleanString(body?.email, 120).toLowerCase();
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !password) {
      throw new UnauthorizedException('Email and password are required.');
    }

    const clientIp = resolveClientIp(req);
    const lockKey = `auth:lock:${email}:${clientIp}`;
    const failKey = `auth:fail:${email}:${clientIp}`;
    if (this.redisService) {
      const lockVal = await this.redisService.get(lockKey);
      if (lockVal) {
        const rem = await this.redisService.ttl(lockKey);
        const waitSec = rem > 0 ? rem : 60;
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: `Too many failed sign-in attempts. Account temporarily locked for ${Math.ceil(waitSec / 60)} minute(s).`,
            retryAfterSeconds: waitSec,
          },
          HttpStatus.TOO_MANY_REQUESTS
        );
      }
    }

    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    const maxFailedLogins = Math.max(3, Number(settings?.securityPolicy?.maxFailedLogins) || 5);

    const recordFailedAttempt = async () => {
      if (!this.redisService) return;
      const { count } = await this.redisService.incrWithTtl(failKey, 900);
      if (count >= maxFailedLogins) {
        await this.redisService.set(lockKey, '1', 900);
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: `Too many failed sign-in attempts (${maxFailedLogins}). Account locked for 15 minutes.`,
            retryAfterSeconds: 900,
          },
          HttpStatus.TOO_MANY_REQUESTS
        );
      }
    };

    const user = await this.userModel.findOne({ email }).exec();
    if (!user?.isActive) {
      await recordFailedAttempt();
      throw new UnauthorizedException('Invalid credentials.');
    }

    const isSuperAdmin = user.roleKey === RoleKey.SUPER_ADMIN;
    if (settings?.maintenanceMode && !isSuperAdmin) {
      throw new ServiceUnavailableException(
        settings.maintenanceMessage || 'Platform is undergoing scheduled maintenance.'
      );
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (!envPasscode && settings && !settings.isBootstrapped) {
      throw new UnauthorizedException('Please initialize the Platform Super Admin password first.');
    }

    const tenant = user.tenantId
      ? await this.tenantModel.findById(user.tenantId).lean().exec()
      : null;

    if (!isSuperAdmin && tenant?.status === 'Suspended') {
      throw new ForbiddenException(
        'This organization workspace is suspended and frozen. Contact Platform Support.'
      );
    }

    const matchesEnvPasscode = Boolean(
      envPasscode && (isSuperAdmin || user.isOwner) && password === envPasscode
    );
    const matchesHash = verifyPassword(password, user.passwordHash);
    if (!matchesEnvPasscode && !matchesHash) {
      await recordFailedAttempt();
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (this.redisService) {
      await Promise.all([this.redisService.del(failKey), this.redisService.del(lockKey)]);
    }

    const requiresAdmin2fa =
      Boolean(settings?.securityPolicy?.enforceTwoFactorForAdmins) &&
      ALL_BRANCH_ROLES.includes(user.roleKey) &&
      isGmailMailerConfigured();

    if ((user.isTwoFactorEnabled || requiresAdmin2fa) && !matchesEnvPasscode) {
      const code = crypto.randomInt(100000, 1000000).toString();
      user.twoFactorCode = code;
      user.twoFactorExpires = new Date(Date.now() + 10 * 60 * 1000);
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

    const { roleName, permissions } = await this.resolveRoleAndPermissions(user);
    const token = signAuthToken(
      {
        sub: String(user._id),
        tenantId: user.tenantId ? String(user.tenantId) : '',
        roleKey: user.roleKey,
      },
      this.resolveSessionTtlSeconds(settings)
    );

    await this.governanceService.recordLog({
      tenantId: user.tenantId ? String(user.tenantId) : undefined,
      level: 'INFO',
      module: 'Auth',
      message: `User ${user.email} signed in (${roleName})`,
      route: '/api/auth/login',
    });

    return {
      token,
      refreshToken,
      user: {
        id: String(user._id),
        tenantId: user.tenantId ? String(user.tenantId) : '',
        branchId: user.branchId ? String(user.branchId) : undefined,
        hasAllBranchAccess: ALL_BRANCH_ROLES.includes(user.roleKey),
        isOwner: Boolean(user.isOwner),
        name: user.name,
        email: user.email,
        roleKey: user.roleKey,
        roleName,
        permissions,
        avatarUrl: user.avatarUrl,
        phone: user.phone,
        isTwoFactorEnabled: user.isTwoFactorEnabled,
        isEmailVerified: Boolean(user.isEmailVerified),
        dashboardConfigs: user.dashboardConfigs ?? {},
      },
    };
  }

  @Post('verify-2fa')
  @RateLimit({ bucket: 'verify-2fa', limit: 10, windowSeconds: 60 })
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

    if (user.roleKey !== RoleKey.SUPER_ADMIN && user.tenantId) {
      const tenant = await this.tenantModel.findById(user.tenantId).lean().exec();
      if (tenant?.status === 'Suspended') {
        throw new ForbiddenException('This organization workspace is suspended and frozen.');
      }
    }

    if (
      !user.twoFactorCode ||
      user.twoFactorCode !== code ||
      !user.twoFactorExpires ||
      user.twoFactorExpires < new Date()
    ) {
      throw new BadRequestException('Invalid or expired verification code.');
    }

    user.twoFactorCode = '';
    user.twoFactorExpires = undefined;
    user.lastLoginAt = new Date();
    const refreshToken = crypto.randomBytes(32).toString('hex');
    user.refreshToken = refreshToken;
    await user.save();

    const [settings, roleData] = await Promise.all([
      this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec(),
      this.resolveRoleAndPermissions(user),
    ]);
    const { roleName, permissions } = roleData;
    const token = signAuthToken(
      {
        sub: String(user._id),
        tenantId: user.tenantId ? String(user.tenantId) : '',
        roleKey: user.roleKey,
      },
      this.resolveSessionTtlSeconds(settings)
    );

    return {
      token,
      refreshToken,
      user: {
        id: String(user._id),
        tenantId: user.tenantId ? String(user.tenantId) : '',
        branchId: user.branchId ? String(user.branchId) : undefined,
        hasAllBranchAccess: ALL_BRANCH_ROLES.includes(user.roleKey),
        isOwner: Boolean(user.isOwner),
        name: user.name,
        email: user.email,
        roleKey: user.roleKey,
        roleName,
        permissions,
        avatarUrl: user.avatarUrl,
        phone: user.phone,
        isTwoFactorEnabled: user.isTwoFactorEnabled,
        isEmailVerified: Boolean(user.isEmailVerified),
        dashboardConfigs: user.dashboardConfigs ?? {},
      },
    };
  }

  @Post('refresh')
  @RateLimit({ bucket: 'refresh', limit: 20, windowSeconds: 60 })
  async refreshAccessToken(@Body() body: { refreshToken?: string }) {
    const refreshToken = asCleanString(body?.refreshToken, 256);
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token required.');
    }

    const user = await this.userModel.findOne({ refreshToken, isActive: true }).exec();
    if (!user) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    if (user.roleKey !== RoleKey.SUPER_ADMIN && user.tenantId) {
      const tenant = await this.tenantModel.findById(user.tenantId).lean().exec();
      if (tenant?.status === 'Suspended') {
        throw new ForbiddenException('This organization workspace is suspended and frozen.');
      }
    }

    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    const newAccessToken = signAuthToken(
      {
        sub: String(user._id),
        tenantId: user.tenantId ? String(user.tenantId) : '',
        roleKey: user.roleKey,
      },
      this.resolveSessionTtlSeconds(settings)
    );
    const newRefreshToken = crypto.randomBytes(32).toString('hex');
    user.refreshToken = newRefreshToken;
    await user.save();

    return {
      token: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  async logout(@CurrentUser() auth: AuthenticatedContext, @Req() req: Request) {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = token ? verifyAuthToken(token) : null;
    if (payload?.jti && this.redisService) {
      const remainingTtl = Math.max(60, payload.exp - Math.floor(Date.now() / 1000));
      await this.redisService.set(`revoked:jti:${payload.jti}`, '1', remainingTtl);
    }
    await this.userModel.updateOne({ _id: auth.userId }, { $set: { refreshToken: '' } }).exec();
    return { ok: true };
  }

  @Post('forgot-password')
  @RateLimit({ bucket: 'forgot-password', limit: 5, windowSeconds: 300 })
  async forgotPassword(@Body() body: { email?: string }, @Req() req: HeaderRequest) {
    const email = asCleanString(body?.email, 120).toLowerCase();
    if (!email || !email.includes('@')) {
      throw new BadRequestException('Valid email address is required.');
    }

    const user = await this.userModel.findOne({ email, isActive: true }).exec();
    if (user) {
      const resetToken = crypto.randomBytes(32).toString('hex');
      user.resetPasswordToken = resetToken;
      user.resetPasswordExpires = new Date(Date.now() + 3600 * 1000);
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

    return {
      ok: true,
      message: 'If an account with that email exists, a password reset link has been sent.',
    };
  }

  @Post('reset-password')
  @RateLimit({ bucket: 'reset-password', limit: 8, windowSeconds: 300 })
  async resetPassword(
    @Body() body: { email?: string; token?: string; newPassword?: string },
    @Req() req: HeaderRequest
  ) {
    const email = asCleanString(body?.email, 120).toLowerCase();
    const token = asCleanString(body?.token, 128);
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    const policyErr = validatePasswordAgainstPolicy(newPassword, settings?.securityPolicy);
    if (!email || !token || policyErr) {
      throw new BadRequestException(policyErr || 'Email and reset token are required.');
    }

    const user = await this.userModel
      .findOne({
        email,
        resetPasswordToken: token,
        resetPasswordExpires: { $gt: new Date() },
        isActive: true,
      })
      .exec();

    if (!user) {
      throw new BadRequestException('Invalid or expired password reset token.');
    }

    user.passwordHash = hashPassword(newPassword);
    user.resetPasswordToken = '';
    user.resetPasswordExpires = undefined;
    user.refreshToken = '';
    await user.save();

    if (this.redisService) {
      const ttl = this.resolveSessionTtlSeconds(settings);
      await this.redisService.set(
        `revoked:user_before:${String(user._id)}`,
        String(Math.floor(Date.now() / 1000)),
        ttl
      );
    }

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
    @Req() req: HeaderRequest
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
    user.emailVerificationExpires = new Date(Date.now() + 24 * 3600 * 1000);
    await user.save();

    const tenant = auth.activeTenantId
      ? await this.tenantModel.findById(auth.activeTenantId).lean().exec()
      : null;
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

    const user = await this.userModel
      .findOne({
        email,
        emailVerificationToken: token,
        emailVerificationExpires: { $gt: new Date() },
        isActive: true,
      })
      .exec();

    if (!user) {
      throw new BadRequestException('Invalid or expired email verification token.');
    }

    user.isEmailVerified = true;
    user.emailVerificationToken = '';
    user.emailVerificationExpires = undefined;
    await user.save();

    if (user.tenantId) {
      await this.governanceService.recordAudit({
        tenantId: String(user.tenantId),
        actorName: user.name,
        actorRole: user.roleKey,
        action: 'VERIFY',
        resource: 'UserEmail',
        resourceId: String(user._id),
        summary: `Verified email address for ${user.email}`,
      });
    }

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
    if (!auth.hasAllBranchAccess) {
      throw new ForbiddenException(
        'Your role is scoped to its assigned branch and cannot switch branches.'
      );
    }

    if (!auth.activeTenantId || !Types.ObjectId.isValid(auth.activeTenantId)) {
      throw new BadRequestException('Select a tenant workspace before switching branches.');
    }
    const branchId = asCleanString(body?.branchId, 64);
    const tenantObj = new Types.ObjectId(auth.activeTenantId);
    const user = await this.userModel.findById(auth.userId).exec();
    if (!user) throw new UnauthorizedException('Account not found.');

    let targetBranchId: Types.ObjectId | undefined;
    if (branchId && Types.ObjectId.isValid(branchId)) {
      const branch = await this.branchModel
        .findOne({ _id: new Types.ObjectId(branchId), tenantId: tenantObj })
        .lean()
        .exec();
      if (!branch) throw new BadRequestException('Branch not found.');
      targetBranchId = branch._id as Types.ObjectId;
    }

    if (!auth.isSuperAdmin) {
      user.branchId = targetBranchId;
      await user.save();
    }

    const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
    const newToken = signAuthToken(
      {
        sub: String(user._id),
        tenantId: user.tenantId ? String(user.tenantId) : '',
        roleKey: user.roleKey,
      },
      this.resolveSessionTtlSeconds(settings)
    );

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
    const tenantObj = auth.activeTenantId ? new Types.ObjectId(auth.activeTenantId) : null;
    const [tenant, allBranches, departments, designations, globalSettings] = await Promise.all([
      tenantObj ? this.tenantModel.findById(tenantObj).lean().exec() : Promise.resolve(null),
      tenantObj
        ? this.branchModel
            .find({ tenantId: tenantObj })
            .sort({ isFlagship: -1, name: 1 })
            .lean()
            .exec()
        : Promise.resolve([]),
      tenantObj
        ? this.deptModel.find({ tenantId: tenantObj }).lean().exec()
        : Promise.resolve([]),
      tenantObj
        ? this.desigModel.find({ tenantId: tenantObj }).lean().exec()
        : Promise.resolve([]),
      this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec(),
    ]);

    const visibleBranches = auth.hasAllBranchAccess
      ? allBranches
      : allBranches.filter((b) => String(b._id) === auth.branchId);

    return {
      user: {
        id: auth.userId,
        tenantId: auth.tenantId,
        activeTenantId: auth.activeTenantId,
        branchId: auth.branchId,
        hasAllBranchAccess: auth.hasAllBranchAccess,
        isOwner: auth.isOwner,
        name: user?.name ?? auth.name,
        email: user?.email ?? auth.email,
        roleKey: auth.roleKey,
        roleName: auth.roleName,
        permissions: auth.permissions,
        avatarUrl: user?.avatarUrl ?? '',
        phone: user?.phone ?? '',
        isTwoFactorEnabled: user?.isTwoFactorEnabled ?? false,
        isEmailVerified: user?.isEmailVerified ?? false,
        dashboardConfigs: user?.dashboardConfigs ?? {},
      },
      tenant,
      platformMode: auth.isSuperAdmin && !auth.activeTenantId,
      branches: visibleBranches,
      departmentsCount: departments.length,
      designationsCount: designations.length,
      platformSettings: globalSettings
        ? {
            appName: globalSettings.appName,
            supportEmail: globalSettings.supportEmail,
            maintenanceMode: globalSettings.maintenanceMode,
            securityPolicy: globalSettings.securityPolicy,
          }
        : null,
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

    if (auth.isSuperAdmin) {
      if (
        (body.name !== undefined && body.name !== user.name) ||
        (body.phone !== undefined && body.phone !== user.phone) ||
        (body.avatarUrl !== undefined && body.avatarUrl !== user.avatarUrl)
      ) {
        throw new ForbiddenException(
          'Platform Super Admin account details are locked; only password reset is allowed.'
        );
      }
      if (!body.newPassword) {
        throw new BadRequestException('Provide currentPassword and newPassword to reset password.');
      }
    } else {
      const name = asCleanString(body?.name, 80);
      const phone = asCleanString(body?.phone, 40);
      const avatarUrl = asCleanString(body?.avatarUrl, 300);

      if (name) user.name = name;
      if (body.phone !== undefined) user.phone = phone;
      if (avatarUrl && (avatarUrl.startsWith('/') || avatarUrl.startsWith('https://'))) {
        user.avatarUrl = avatarUrl;
      }
    }

    if (body.newPassword) {
      const settings = await this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec();
      const policyErr = validatePasswordAgainstPolicy(body.newPassword, settings?.securityPolicy);
      if (policyErr) {
        throw new BadRequestException(policyErr);
      }
      if (!body.currentPassword || !verifyPassword(body.currentPassword, user.passwordHash)) {
        throw new BadRequestException('Current password verification failed.');
      }
      user.passwordHash = hashPassword(body.newPassword);
      user.refreshToken = '';
      if (this.redisService) {
        await this.redisService.set(
          `revoked:user_before:${String(user._id)}`,
          String(Math.floor(Date.now() / 1000)),
          this.resolveSessionTtlSeconds(settings)
        );
      }
    }

    await user.save();
    if (auth.activeTenantId) {
      await this.governanceService.recordAudit({
        tenantId: auth.activeTenantId,
        actorName: user.name,
        actorRole: auth.roleName,
        action: 'UPDATE',
        resource: 'UserProfile',
        resourceId: String(user._id),
        summary: auth.isSuperAdmin ? 'Reset Platform Super Admin password' : 'Updated profile details',
      });
    }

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
    if (auth.isSuperAdmin) {
      throw new ForbiddenException(
        'Platform Super Admin account details cannot be modified; only password reset is allowed.'
      );
    }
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
