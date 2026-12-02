export enum VenueType {
  RESTAURANT = 'Restaurant',
  CAFE = 'Cafe',
  COFFEE_SHOP = 'Coffee Shop',
  BAKERY = 'Bakery',
  BARISTA_BAR = 'Barista Bar',
  BAR_LOUNGE = 'Bar & Lounge',
  HOTEL_DINING = 'Hotel Dining',
  CLOUD_KITCHEN = 'Cloud Kitchen',
  DINER = 'Diner',
  BISTRO = 'Bistro',
  GRILL = 'Grill',
}

export enum RoleKey {
  SUPER_ADMIN = 'SUPER_ADMIN',
  TENANT_OWNER = 'TENANT_OWNER',
  GENERAL_MANAGER = 'GENERAL_MANAGER',
  CHEF_KITCHEN = 'CHEF_KITCHEN',
  CASHIER_POS = 'CASHIER_POS',
  HR_PAYROLL = 'HR_PAYROLL',
  DELIVERY_LEAD = 'DELIVERY_LEAD',
}

export const ALL_PERMISSIONS = [
  'platform:manage',
  'tenant:manage',
  'branch:manage',
  'users:read',
  'users:write',
  'roles:manage',
  'pos:read',
  'pos:write',
  'kitchen:read',
  'kitchen:write',
  'tables:read',
  'tables:write',
  'reservations:read',
  'reservations:write',
  'catering:read',
  'catering:write',
  'production:read',
  'production:write',
  'online_orders:read',
  'online_orders:write',
  'delivery:read',
  'delivery:write',
  'inventory:read',
  'inventory:write',
  'procurement:read',
  'procurement:write',
  'hr:read',
  'hr:write',
  'payroll:read',
  'payroll:write',
  'finance:read',
  'finance:write',
  'reconciliation:manage',
  'customers:read',
  'customers:write',
  'marketing:read',
  'marketing:write',
  'files:read',
  'files:write',
  'reports:read',
  'audit:read',
  'theme:manage',
  'integrations:manage',
  'subscriptions:manage',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export interface TenantThemeConfig {
  presetName: 'atelier-emerald' | 'brass-amber' | 'coastal-cobalt' | 'cellar-burgundy' | 'obsidian-slate';
  accentPrimary: string;
  accentHover: string;
  mode: 'light' | 'dark';
  density: 'comfortable' | 'compact';
  brandTagline?: string;
}

export const TENANT_THEME_PRESETS: Record<
  TenantThemeConfig['presetName'],
  { label: string; accentPrimary: string; accentHover: string }
> = {
  'atelier-emerald': { label: 'Atelier Emerald', accentPrimary: '#059669', accentHover: '#047857' },
  'brass-amber': { label: 'Brass Amber', accentPrimary: '#B45309', accentHover: '#92400E' },
  'coastal-cobalt': { label: 'Coastal Cobalt', accentPrimary: '#1D4ED8', accentHover: '#1E40AF' },
  'cellar-burgundy': { label: 'Cellar Burgundy', accentPrimary: '#9F1239', accentHover: '#881337' },
  'obsidian-slate': { label: 'Obsidian Slate', accentPrimary: '#334155', accentHover: '#1E293B' },
};

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface ListQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  status?: string;
  category?: string;
  branchId?: string;
}

export interface AuthUserDTO {
  id: string;
  tenantId: string;
  branchId?: string;
  name: string;
  email: string;
  roleKey: RoleKey | string;
  roleName: string;
  permissions: string[];
  avatarUrl?: string;
  phone?: string;
  designationTitle?: string;
  departmentName?: string;
}

export interface OfflineSyncMutation {
  id: string;
  entity: 'pos_order' | 'kds_status' | 'inventory_adjust' | 'table_status';
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
}
