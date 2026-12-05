import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { RedisService } from './redis.module.ts';
import { asCleanString, verifyAuthToken } from './security.ts';

export interface RateLimitRule {
  bucket: string;
  limit: number;
  windowSeconds: number;
}

export const RATE_LIMIT_KEY = 'restro_rate_limit';
export const RateLimit = (rule: RateLimitRule) => SetMetadata(RATE_LIMIT_KEY, rule);

export function resolveClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0]!.trim().slice(0, 64);
  }
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return String(ip).slice(0, 64);
}

const DEFAULT_API_RULE: RateLimitRule = {
  bucket: 'api-default',
  limit: 300,
  windowSeconds: 60,
};

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Optional() @Inject(RedisService) private readonly redisService?: RedisService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http' || !this.redisService) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();

    const rule =
      this.reflector.getAllAndOverride<RateLimitRule>(RATE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? DEFAULT_API_RULE;

    const ip = resolveClientIp(req);
    let subject = `ip:${ip}`;

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const tokenPayload = verifyAuthToken(authHeader.slice(7).trim());
      if (tokenPayload?.sub) {
        subject = `uid:${tokenPayload.sub}:${ip}`;
      }
    } else if (rule.bucket === 'login' || rule.bucket === 'forgot-password' || rule.bucket === 'verify-2fa') {
      const email = asCleanString((req.body as Record<string, unknown> | undefined)?.email, 120).toLowerCase();
      if (email) {
        subject = `auth:${email}:${ip}`;
      }
    }

    const rlKey = `rl:${rule.bucket}:${subject}`;
    const { count, ttlRemaining } = await this.redisService.incrWithTtl(rlKey, rule.windowSeconds);
    const remaining = Math.max(0, rule.limit - count);
    const resetEpoch = Math.floor(Date.now() / 1000) + ttlRemaining;

    if (res && typeof res.setHeader === 'function') {
      res.setHeader('X-RateLimit-Limit', String(rule.limit));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
      res.setHeader('X-RateLimit-Reset', String(resetEpoch));
    }

    if (count > rule.limit) {
      if (res && typeof res.setHeader === 'function') {
        res.setHeader('Retry-After', String(ttlRemaining));
      }
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Too many requests. Please retry after ${ttlRemaining}s.`,
          retryAfterSeconds: ttlRemaining,
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    return true;
  }
}
