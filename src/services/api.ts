import axios, { type InternalAxiosRequestConfig } from 'axios';

let tokenGetter: () => string | null = () => null;
let tenantIdGetter: () => string | null = () => null;
let branchIdGetter: () => string | null = () => null;

export function bindStoreGetters(
  getToken: () => string | null,
  getTenantId: () => string | null,
  getBranchId: () => string | null = () => null,
) {
  tokenGetter = getToken;
  tenantIdGetter = getTenantId;
  branchIdGetter = getBranchId;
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
