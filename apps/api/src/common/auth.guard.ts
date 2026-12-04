import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Request } from 'express';
import { Model, Types } from 'mongoose';
import { Role, User } from '../database/schemas.ts';
import { asCleanString, verifyAuthToken } from './security.ts';

export const PERMISSIONS_KEY = 'restro_permissions';
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export interface AuthenticatedContext {
  userId: string;
  tenantId: string;
  activeTenantId: string;
  branchId?: string;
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

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(getModelToken(User.name)) private readonly userModel: Model<User>,
    @Inject(getModelToken(Role.name)) private readonly roleModel: Model<Role>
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

    const role = await this.roleModel
      .findOne({ tenantId: user.tenantId, key: user.roleKey })
      .lean()
      .exec();
    const permissions = role?.permissions ?? [];

    let activeTenantId = String(user.tenantId);
    const requestedTenantId = asCleanString(req.headers['x-tenant-id'], 64);
    if (
      requestedTenantId &&
      Types.ObjectId.isValid(requestedTenantId) &&
      (permissions.includes('platform:manage') || user.roleKey === 'SUPER_ADMIN')
    ) {
      activeTenantId = requestedTenantId;
    }

    req.auth = {
      userId: String(user._id),
      tenantId: String(user.tenantId),
      activeTenantId,
      branchId: user.branchId ? String(user.branchId) : undefined,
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
        perm => permissions.includes(perm) || permissions.includes('platform:manage')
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
