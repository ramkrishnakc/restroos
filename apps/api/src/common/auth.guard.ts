import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { ALL_BRANCH_ROLES, ALL_PERMISSIONS, RoleKey } from '@restro/shared';
import type { Request } from 'express';
import { Model, Types } from 'mongoose';
import { Branch, PlatformGlobalSettings, Role, Tenant, User } from '../database/schemas.ts';
import { asCleanString, verifyAuthToken } from './security.ts';

export const PERMISSIONS_KEY = 'restro_permissions';
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export interface AuthenticatedContext {
  userId: string;
  tenantId: string;
  activeTenantId: string;
  branchId?: string;
  enforcedBranchId?: string;
  hasAllBranchAccess: boolean;
  isSuperAdmin: boolean;
  isOwner: boolean;
  name: string;
  email: string;
  roleKey: string;
  roleName: string;
  permissions: string[];
}

export interface RequestWithAuth extends Request {
  auth?: AuthenticatedContext;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedContext => {
    const req = ctx.switchToHttp().getRequest<RequestWithAuth>();
    if (!req.auth) {
      throw new UnauthorizedException('Authentication required');
    }
    return req.auth;
  }
);

const SUSPENDED_MUTATION_ALLOWED_PREFIXES = [
  '/api/auth/',
  '/api/platform/tenants',
  '/api/platform/support-tickets',
  '/api/platform/broadcasts',
  '/api/platform/settings',
  '/api/platform/roles',
  '/api/platform/subscriptions',
];

const PLATFORM_MODE_ALLOWED_PREFIXES = [
  '/api/auth/',
  '/api/platform/',
  '/api/finance/dashboard',
  '/api/governance/notifications',
  '/api/governance/audit',
  '/api/governance/logs',
  '/api/media/',
];

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>,
    @Inject(getModelToken(Tenant.name)) private readonly tenantModel: Model<Tenant>,
    @Inject(getModelToken(Branch.name)) private readonly branchModel: Model<Branch>,
    @Inject(getModelToken(PlatformGlobalSettings.name))
    private readonly globalSettingsModel: Model<PlatformGlobalSettings>
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    const token = authHeader.slice(7).trim();
    const payload = verifyAuthToken(token);
    if (!payload) {
      throw new UnauthorizedException('Invalid or expired session token');
    }

    if (!Types.ObjectId.isValid(payload.sub)) {
      throw new UnauthorizedException('Invalid session subject');
    }

    const user = await this.userModel.findById(payload.sub).lean().exec();
    if (!user?.isActive) {
      throw new UnauthorizedException('User account is inactive or missing');
    }

    const isSuperAdmin = user.roleKey === RoleKey.SUPER_ADMIN;

    const [globalSettings, role] = await Promise.all([
      this.globalSettingsModel.findOne({ key: 'GLOBAL' }).lean().exec(),
      isSuperAdmin
        ? this.roleModel
            .findOne({
              key: RoleKey.SUPER_ADMIN,
              $or: [{ tenantId: null }, { tenantId: { $exists: false } }],
            })
            .lean()
            .exec()
        : this.roleModel.findOne({ tenantId: user.tenantId, key: user.roleKey }).lean().exec(),
    ]);

    if (globalSettings?.maintenanceMode && !isSuperAdmin) {
      throw new ServiceUnavailableException(
        globalSettings.maintenanceMessage ||
          'Platform is undergoing scheduled maintenance. Please check back shortly.'
      );
    }

    const permissions = isSuperAdmin
      ? Array.from(new Set([...(role?.permissions ?? []), ...ALL_PERMISSIONS]))
      : (role?.permissions ?? []).filter((p) => p !== 'platform:manage');

    let activeTenantId = user.tenantId ? String(user.tenantId) : '';
    const requestedTenantId = asCleanString(req.headers['x-tenant-id'], 64);
    const requestPath = (req.originalUrl || req.url || '').split('?')[0] || '';

    if (isSuperAdmin) {
      if (requestedTenantId === '__PLATFORM__') {
        activeTenantId = '';
      } else if (requestedTenantId && Types.ObjectId.isValid(requestedTenantId)) {
        const requestedTenant = await this.tenantModel
          .findById(requestedTenantId)
          .select('_id')
          .lean()
          .exec();
        if (requestedTenant) {
          activeTenantId = String(requestedTenant._id);
        }
      } else if (!activeTenantId) {
        const firstActive =
          (await this.tenantModel
            .findOne({ status: { $ne: 'Suspended' } })
            .sort({ createdAt: 1 })
            .select('_id')
            .lean()
            .exec()) ??
          (await this.tenantModel.findOne().sort({ createdAt: 1 }).select('_id').lean().exec());
        if (firstActive) {
          activeTenantId = String(firstActive._id);
        }
      }
    }

    const activeTenant =
      activeTenantId && Types.ObjectId.isValid(activeTenantId)
        ? await this.tenantModel.findById(activeTenantId).lean().exec()
        : null;

    if (!isSuperAdmin) {
      if (!activeTenant) {
        throw new ForbiddenException('Associated tenant workspace was not found.');
      }
      if (activeTenant.status === 'Suspended') {
        throw new ForbiddenException(
          'This tenant workspace is suspended and frozen. Contact Platform Support.'
        );
      }
    } else if (!activeTenantId) {
      const allowedInPlatformMode = PLATFORM_MODE_ALLOWED_PREFIXES.some((prefix) =>
        requestPath.startsWith(prefix)
      );
      if (!allowedInPlatformMode) {
        throw new BadRequestException(
          'Platform Super Admin is currently in Global Platform Mode. Select a tenant workspace to access tenant operations.'
        );
      }
    } else if (activeTenant?.status === 'Suspended') {
      const method = (req.method || 'GET').toUpperCase();
      const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
      const isAllowedOnFrozen = SUSPENDED_MUTATION_ALLOWED_PREFIXES.some((prefix) =>
        requestPath.startsWith(prefix)
      );
      if (isMutation && !isAllowedOnFrozen) {
        throw new ForbiddenException(
          `Tenant "${activeTenant.name}" is suspended and frozen. Reactivate the tenant before modifying operational data.`
        );
      }
    }

    const hasAllBranchAccess = ALL_BRANCH_ROLES.includes(user.roleKey);
    let resolvedBranchId = user.branchId ? String(user.branchId) : undefined;

    if (hasAllBranchAccess) {
      if (!activeTenantId) {
        resolvedBranchId = undefined;
      } else {
        const requestedBranchId = asCleanString(req.headers['x-branch-id'], 64);
        if (requestedBranchId === 'ALL') {
          resolvedBranchId = undefined;
        } else if (requestedBranchId && Types.ObjectId.isValid(requestedBranchId)) {
          const validBranch = await this.branchModel
            .findOne({
              _id: new Types.ObjectId(requestedBranchId),
              tenantId: new Types.ObjectId(activeTenantId),
            })
            .select('_id')
            .lean()
            .exec();
          if (validBranch) {
            resolvedBranchId = String(validBranch._id);
            if (
              req.query &&
              typeof req.query === 'object' &&
              !asCleanString((req.query as Record<string, unknown>).branchId, 64)
            ) {
              (req.query as Record<string, unknown>).branchId = resolvedBranchId;
            }
          }
        }
      }
    } else if (activeTenantId) {
      if (!resolvedBranchId) {
        const fallbackBranch = await this.branchModel
          .findOne({ tenantId: new Types.ObjectId(activeTenantId) })
          .sort({ isFlagship: -1, createdAt: 1 })
          .select('_id')
          .lean()
          .exec();
        if (fallbackBranch) {
          resolvedBranchId = String(fallbackBranch._id);
        }
      }

      const headerBranchId = asCleanString(req.headers['x-branch-id'], 64);
      if (
        headerBranchId &&
        headerBranchId !== 'ALL' &&
        Types.ObjectId.isValid(headerBranchId) &&
        resolvedBranchId &&
        headerBranchId !== resolvedBranchId
      ) {
        throw new ForbiddenException('Access is restricted to your assigned branch.');
      }

      const queryBranchId = asCleanString(
        (req.query as Record<string, unknown> | undefined)?.branchId,
        64
      );
      if (queryBranchId && resolvedBranchId && queryBranchId !== resolvedBranchId) {
        throw new ForbiddenException('Access is restricted to your assigned branch.');
      }

      const bodyBranchId = asCleanString(
        (req.body as Record<string, unknown> | undefined)?.branchId,
        64
      );
      if (bodyBranchId && resolvedBranchId && bodyBranchId !== resolvedBranchId) {
        throw new ForbiddenException('Access is restricted to your assigned branch.');
      }

      if (resolvedBranchId && req.query && typeof req.query === 'object') {
        (req.query as Record<string, unknown>).branchId = resolvedBranchId;
      }
    }

    req.auth = {
      userId: String(user._id),
      tenantId: user.tenantId ? String(user.tenantId) : '',
      activeTenantId,
      branchId: resolvedBranchId,
      enforcedBranchId: !hasAllBranchAccess ? resolvedBranchId : undefined,
      hasAllBranchAccess,
      isSuperAdmin,
      isOwner: Boolean(user.isOwner),
      name: user.name,
      email: user.email,
      roleKey: user.roleKey,
      roleName: role?.name ?? user.roleKey,
      permissions,
    };

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredPermissions && requiredPermissions.length > 0) {
      const hasAll = requiredPermissions.every(
        (perm) => permissions.includes(perm) || permissions.includes('platform:manage')
      );
      if (!hasAll) {
        throw new ForbiddenException(
          `Missing required permission: ${requiredPermissions.join(', ')}`
        );
      }
    }

    return true;
  }
}
