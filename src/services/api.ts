import axios, { type InternalAxiosRequestConfig } from 'axios';

let tokenGetter: () => string | null = () => null;
let tenantIdGetter: () => string | null = () => null;

export function bindStoreGetters(getToken: () => string | null, getTenantId: () => string | null) {
  tokenGetter = getToken;
  tenantIdGetter = getTenantId;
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
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (tenantId) {
    config.headers['x-tenant-id'] = tenantId;
  }
  return config;
});
