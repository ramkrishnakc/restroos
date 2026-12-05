import axios, { type InternalAxiosRequestConfig } from 'axios';

let tokenGetter: () => string | null = () => null;
let tenantIdGetter: () => string | null = () => null;
let branchIdGetter: () => string | null = () => null;
let unauthorizedHandler: (() => void) | null = null;

export function bindStoreGetters(
  getToken: () => string | null,
  getTenantId: () => string | null,
  getBranchId: () => string | null = () => null,
) {
  tokenGetter = getToken;
  tenantIdGetter = getTenantId;
  branchIdGetter = getBranchId;
}

export function bindUnauthorizedHandler(handler: () => void) {
  unauthorizedHandler = handler;
}

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenGetter();
  const tenantId = tenantIdGetter();
  const branchId = branchIdGetter();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (tenantId && !config.headers['x-tenant-id']) {
    config.headers['x-tenant-id'] = tenantId;
  }
  if (branchId && !config.headers['x-branch-id']) {
    config.headers['x-branch-id'] = branchId;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const reqUrl = String(error?.config?.url ?? '');
    const hadAuth = Boolean(error?.config?.headers?.Authorization || tokenGetter());
    const isAuthPublicEndpoint =
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/verify-2fa') ||
      reqUrl.includes('/auth/claim-owner') ||
      reqUrl.includes('/auth/reset-password') ||
      reqUrl.includes('/auth/forgot-password');
    if (status === 401 && hadAuth && !isAuthPublicEndpoint && unauthorizedHandler) {
      unauthorizedHandler();
    }
    return Promise.reject(error);
  },
);
