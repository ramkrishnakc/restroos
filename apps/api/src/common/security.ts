import crypto from 'node:crypto';
import type { PaginationMeta } from '@restro/shared';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface TokenPayload {
  sub: string;
  tenantId: string;
  roleKey: string;
  jti: string;
  iat: number;
  exp: number;
}

export function signAuthToken(
  payload: Omit<TokenPayload, 'exp' | 'jti' | 'iat'>,
  ttlSeconds = 60 * 60 * 12
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: TokenPayload = {
    ...payload,
    jti: crypto.randomUUID(),
    iat: nowSec,
    exp: nowSec + Math.max(60, ttlSeconds),
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || typeof parsed.tenantId !== 'string' || !parsed.exp) return null;
    if (!parsed.tenantId && parsed.roleKey !== 'SUPER_ADMIN') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeObjectInPlace(input: unknown, depth = 0): void {
  if (!input || typeof input !== 'object' || depth > 10) return;
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) {
      const val = input[i];
      if (typeof val === 'string' && val.includes('\0')) {
        input[i] = val.replace(/\0/g, '');
      } else {
        sanitizeObjectInPlace(val, depth + 1);
      }
    }
    return;
  }
  const obj = input as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete obj[key];
      continue;
    }
    const val = obj[key];
    if (typeof val === 'string' && val.includes('\0')) {
      obj[key] = val.replace(/\0/g, '');
    } else {
      sanitizeObjectInPlace(val, depth + 1);
    }
  }
}

export function validatePasswordAgainstPolicy(
  password: string,
  policy?: { minPasswordLength?: number; requireUppercaseAndNumber?: boolean }
): string | null {
  const minLen = Math.max(6, Number(policy?.minPasswordLength) || 6);
  if (typeof password !== 'string' || password.length < minLen) {
    return `Password must be at least ${minLen} characters.`;
  }
  if (policy?.requireUppercaseAndNumber) {
    if (!/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Password must include at least one uppercase letter and one number.';
    }
  }
  return null;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function asCleanString(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function asPositiveNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

export function parsePaginationAndSort(
  query: Record<string, unknown>,
  allowedSortFields: string[],
  defaultSortField = 'createdAt',
  defaultSortOrder: 'asc' | 'desc' = 'desc',
): {
  page: number;
  limit: number;
  skip: number;
  search: string;
  sortObj: Record<string, 1 | -1>;
} {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(Math.floor(rawLimit), 100) : 12;
  const skip = (page - 1) * limit;

  const search = asCleanString(query.search, 120);
  const requestedSort = asCleanString(query.sortBy, 60);
  const sortField = allowedSortFields.includes(requestedSort) ? requestedSort : defaultSortField;
  const sortOrder = query.sortOrder ? (query.sortOrder === 'asc' ? 1 : -1) : (defaultSortOrder === 'asc' ? 1 : -1);

  return {
    page,
    limit,
    skip,
    search,
    sortObj: { [sortField]: sortOrder },
  };
}

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export function isSafePublicWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
