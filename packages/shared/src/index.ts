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
  TENANT_ADMIN = 'TENANT_ADMIN',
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
  'support:read',
  'support:write',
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
  'attendance:read',
  'attendance:write',
  'payroll:read',
  'payroll:write',
  'finance:read',
  'finance:write',
  'accounting:read',
  'accounting:write',
  'periods:manage',
  'taxes:manage',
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

export const RESERVED_ROLE_KEYS: string[] = Object.values(RoleKey);

export const ALL_BRANCH_ROLES: string[] = [
  RoleKey.SUPER_ADMIN,
  RoleKey.TENANT_OWNER,
  RoleKey.TENANT_ADMIN,
];

export const PRIVILEGED_ADMIN_PERMISSIONS: Permission[] = [
  'platform:manage',
  'tenant:manage',
  'branch:manage',
  'subscriptions:manage',
  'users:write',
  'roles:manage',
  'integrations:manage',
  'theme:manage',
];

export const ROLE_DEFAULT_PERMISSIONS: Record<RoleKey, Permission[]> = {
  [RoleKey.SUPER_ADMIN]: [...ALL_PERMISSIONS],
  [RoleKey.TENANT_OWNER]: ALL_PERMISSIONS.filter((p) => p !== 'platform:manage'),
  [RoleKey.TENANT_ADMIN]: ALL_PERMISSIONS.filter((p) => p !== 'platform:manage'),
  [RoleKey.GENERAL_MANAGER]: [
    'users:read',
    'support:read',
    'support:write',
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
    'attendance:read',
    'attendance:write',
    'payroll:read',
    'finance:read',
    'accounting:read',
    'reconciliation:manage',
    'customers:read',
    'customers:write',
    'marketing:read',
    'marketing:write',
    'files:read',
    'files:write',
    'reports:read',
    'audit:read',
  ],
  [RoleKey.CHEF_KITCHEN]: [
    'support:read',
    'support:write',
    'kitchen:read',
    'kitchen:write',
    'production:read',
    'production:write',
    'inventory:read',
    'inventory:write',
    'procurement:read',
    'procurement:write',
    'catering:read',
    'catering:write',
    'pos:read',
    'files:read',
    'reports:read',
  ],
  [RoleKey.CASHIER_POS]: [
    'support:read',
    'support:write',
    'pos:read',
    'pos:write',
    'tables:read',
    'tables:write',
    'reservations:read',
    'reservations:write',
    'customers:read',
    'customers:write',
    'marketing:read',
    'online_orders:read',
    'finance:read',
    'reconciliation:manage',
  ],
  [RoleKey.HR_PAYROLL]: [
    'support:read',
    'support:write',
    'users:read',
    'hr:read',
    'hr:write',
    'attendance:read',
    'attendance:write',
    'payroll:read',
    'payroll:write',
    'finance:read',
    'finance:write',
    'accounting:read',
    'accounting:write',
    'periods:manage',
    'taxes:manage',
    'reconciliation:manage',
    'reports:read',
    'files:read',
    'files:write',
    'audit:read',
  ],
  [RoleKey.DELIVERY_LEAD]: [
    'support:read',
    'support:write',
    'delivery:read',
    'delivery:write',
    'online_orders:read',
    'online_orders:write',
    'pos:read',
    'tables:read',
    'customers:read',
    'reports:read',
  ],
};

export type PermissionScope = 'read' | 'write' | 'admin';

export interface PermissionCatalogItem {
  key: Permission;
  module: string;
  label: string;
  description: string;
  scope: PermissionScope;
}

export const PERMISSION_CATALOG: PermissionCatalogItem[] = [
  {
    key: 'platform:manage',
    module: 'Platform & Tenants',
    label: 'Platform Super Admin',
    description: 'Provision tenants, manage global platform health, and switch across workspaces.',
    scope: 'admin',
  },
  {
    key: 'tenant:manage',
    module: 'Platform & Tenants',
    label: 'Tenant Configuration',
    description:
      'Configure organization legal profile, IRD PAN/VAT settings, and workspace currency.',
    scope: 'admin',
  },
  {
    key: 'branch:manage',
    module: 'Platform & Tenants',
    label: 'Branch Management',
    description: 'Create, edit, open/close, and delete venue branch locations.',
    scope: 'admin',
  },
  {
    key: 'subscriptions:manage',
    module: 'Platform & Tenants',
    label: 'Subscription & Billing',
    description: 'Manage subscription plans, billing cycles, quotas, renewals, and invoices.',
    scope: 'admin',
  },
  {
    key: 'theme:manage',
    module: 'Platform & Tenants',
    label: 'Theme & Branding',
    description: 'Customize workspace color presets, display density, mode, and brand tagline.',
    scope: 'admin',
  },
  {
    key: 'integrations:manage',
    module: 'Platform & Tenants',
    label: 'Integrations & Webhooks',
    description:
      'Connect, configure, pause, and remove POS, aggregator, and accounting integrations.',
    scope: 'admin',
  },

  {
    key: 'users:read',
    module: 'Organization & Access',
    label: 'View User Accounts',
    description: 'View system user accounts, login status, and branch assignments.',
    scope: 'read',
  },
  {
    key: 'users:write',
    module: 'Organization & Access',
    label: 'Manage User Accounts',
    description: 'Provision, edit, activate/deactivate, reset passwords, and remove user accounts.',
    scope: 'write',
  },
  {
    key: 'roles:manage',
    module: 'Organization & Access',
    label: 'RBAC & Permissions',
    description: 'Create, edit, clone, and delete roles and modify role permission matrices.',
    scope: 'admin',
  },
  {
    key: 'support:read',
    module: 'Platform & Tenants',
    label: 'View Support Help Desk',
    description: 'View tenant help desk tickets, status updates, and resolution history.',
    scope: 'read',
  },
  {
    key: 'support:write',
    module: 'Platform & Tenants',
    label: 'Submit & Update Support Tickets',
    description: 'Submit help desk issues to Platform Super Admin and reply to ticket threads.',
    scope: 'write',
  },

  {
    key: 'pos:read',
    module: 'POS & Dining',
    label: 'View POS & Menu Catalog',
    description: 'Access POS terminal catalog, menus, modifiers, price lists, and order history.',
    scope: 'read',
  },
  {
    key: 'pos:write',
    module: 'POS & Dining',
    label: 'Operate POS & Edit Catalog',
    description:
      'Create POS orders, print IRD bills, process refunds, and manage menu/retail items.',
    scope: 'write',
  },
  {
    key: 'kitchen:read',
    module: 'POS & Dining',
    label: 'View Kitchen Display',
    description: 'Monitor live KDS queue tickets, stations, and SLA prep performance.',
    scope: 'read',
  },
  {
    key: 'kitchen:write',
    module: 'POS & Dining',
    label: 'Manage Kitchen & Routing',
    description: 'Bump KDS tickets, prioritize rush orders, and configure kitchen routing rules.',
    scope: 'write',
  },
  {
    key: 'tables:read',
    module: 'POS & Dining',
    label: 'View Floor & Tables',
    description: 'View floor plan zones, table layouts, seating capacity, and occupancy.',
    scope: 'read',
  },
  {
    key: 'tables:write',
    module: 'POS & Dining',
    label: 'Manage Floor & Tables',
    description: 'Add floor tables and update table availability/cleaning statuses.',
    scope: 'write',
  },
  {
    key: 'reservations:read',
    module: 'POS & Dining',
    label: 'View Reservations',
    description: 'View upcoming guest bookings, party sizes, and table assignments.',
    scope: 'read',
  },
  {
    key: 'reservations:write',
    module: 'POS & Dining',
    label: 'Manage Reservations',
    description: 'Book, confirm, seat, or cancel guest table reservations.',
    scope: 'write',
  },
  {
    key: 'catering:read',
    module: 'POS & Dining',
    label: 'View Catering Events',
    description: 'View scheduled banquets, corporate catering events, and deposits.',
    scope: 'read',
  },
  {
    key: 'catering:write',
    module: 'POS & Dining',
    label: 'Manage Catering Events',
    description: 'Create catering bookings and update event statuses or deposits.',
    scope: 'write',
  },

  {
    key: 'production:read',
    module: 'Kitchen & Production',
    label: 'View Production & Recipes',
    description: 'View commissary batches, recipe BOMs, production plans, and yield metrics.',
    scope: 'read',
  },
  {
    key: 'production:write',
    module: 'Kitchen & Production',
    label: 'Manage Production & BOMs',
    description: 'Create/edit recipes, schedule production plans, and execute prep batches.',
    scope: 'write',
  },
  {
    key: 'online_orders:read',
    module: 'Online & Delivery',
    label: 'View Online Orders',
    description: 'Monitor web direct, QR, and delivery aggregator incoming orders.',
    scope: 'read',
  },
  {
    key: 'online_orders:write',
    module: 'Online & Delivery',
    label: 'Manage Online Orders',
    description: 'Accept, advance, or reject online and QR channel orders.',
    scope: 'write',
  },
  {
    key: 'delivery:read',
    module: 'Online & Delivery',
    label: 'View Delivery Dispatch',
    description: 'Track delivery fleet jobs, ETAs, and assigned riders.',
    scope: 'read',
  },
  {
    key: 'delivery:write',
    module: 'Online & Delivery',
    label: 'Manage Delivery Dispatch',
    description: 'Assign riders, update ETAs, and mark deliveries complete.',
    scope: 'write',
  },

  {
    key: 'inventory:read',
    module: 'Supply & Procurement',
    label: 'View Inventory & Warehouses',
    description: 'View stock levels, warehouses, batches, ledger movements, and counts.',
    scope: 'read',
  },
  {
    key: 'inventory:write',
    module: 'Supply & Procurement',
    label: 'Adjust Stock & Transfers',
    description: 'Adjust stock, record receipts/issues, cycle counts, transfers, and write-offs.',
    scope: 'write',
  },
  {
    key: 'procurement:read',
    module: 'Supply & Procurement',
    label: 'View Suppliers & POs',
    description: 'View vendor directory, payment terms, and purchase orders.',
    scope: 'read',
  },
  {
    key: 'procurement:write',
    module: 'Supply & Procurement',
    label: 'Manage Suppliers & POs',
    description: 'Create suppliers, issue purchase orders, and receive PO shipments.',
    scope: 'write',
  },
  {
    key: 'files:read',
    module: 'Supply & Procurement',
    label: 'View File Vault',
    description: 'Browse and download uploaded menus, invoices, and compliance documents.',
    scope: 'read',
  },
  {
    key: 'files:write',
    module: 'Supply & Procurement',
    label: 'Manage File Vault',
    description: 'Upload and delete documents in local or cloud storage vault.',
    scope: 'write',
  },

  {
    key: 'hr:read',
    module: 'HR & Payroll',
    label: 'View HR, Leave & Org',
    description:
      'View departments, designations, staff directory, leave requests, goals, and policies.',
    scope: 'read',
  },
  {
    key: 'hr:write',
    module: 'HR & Payroll',
    label: 'Manage HR, Leave & Org',
    description: 'Manage departments, designations, onboarding, leaves, reviews, and HR policies.',
    scope: 'write',
  },
  {
    key: 'attendance:read',
    module: 'HR & Payroll',
    label: 'View Attendance & Rosters',
    description:
      'Monitor live clock-ins, punch events, daily records, shifts, schedules, and overtime.',
    scope: 'read',
  },
  {
    key: 'attendance:write',
    module: 'HR & Payroll',
    label: 'Manage Attendance & Devices',
    description:
      'Record punches, approve corrections/overtime, configure shifts, rosters, and biometric devices.',
    scope: 'write',
  },
  {
    key: 'payroll:read',
    module: 'HR & Payroll',
    label: 'View Payroll & Compensation',
    description: 'View salary structures, pay periods, payroll runs, slips, and payouts.',
    scope: 'read',
  },
  {
    key: 'payroll:write',
    module: 'HR & Payroll',
    label: 'Run & Disburse Payroll',
    description: 'Configure salary structures, execute payroll runs, and disburse payouts.',
    scope: 'write',
  },

  {
    key: 'finance:read',
    module: 'Finance & Governance',
    label: 'View Payments & Ledger',
    description: 'View captured payments, tips, and chart of accounts balances.',
    scope: 'read',
  },
  {
    key: 'finance:write',
    module: 'Finance & Governance',
    label: 'Manage Accounts & Refunds',
    description: 'Process payment refunds and create chart of accounts ledger entries.',
    scope: 'write',
  },
  {
    key: 'accounting:read',
    module: 'Finance & Governance',
    label: 'View Accounting Suite',
    description: 'View General Ledger, Chart of Accounts, Invoices, Journals, Periods, and Taxes.',
    scope: 'read',
  },
  {
    key: 'accounting:write',
    module: 'Finance & Governance',
    label: 'Post Journals & Invoices',
    description: 'Create accounts, post/reverse double-entry journals, issue/pay invoices, and reconcile statements.',
    scope: 'write',
  },
  {
    key: 'periods:manage',
    module: 'Finance & Governance',
    label: 'Manage Fiscal Periods',
    description: 'Open, soft-close, lock, and reopen accounting fiscal periods.',
    scope: 'admin',
  },
  {
    key: 'taxes:manage',
    module: 'Finance & Governance',
    label: 'Manage Taxes & Returns',
    description: 'Configure tax codes/rates and file periodic VAT and sales tax returns.',
    scope: 'admin',
  },
  {
    key: 'reconciliation:manage',
    module: 'Finance & Governance',
    label: 'Shift Reconciliation',
    description: 'Submit and approve end-of-shift cash and card settlement reconciliations.',
    scope: 'admin',
  },
  {
    key: 'reports:read',
    module: 'Finance & Governance',
    label: 'View & Export Reports',
    description: 'Generate and export CSV financial, sales, and inventory valuation reports.',
    scope: 'read',
  },
  {
    key: 'audit:read',
    module: 'Finance & Governance',
    label: 'View Audit Trail',
    description: 'Inspect security, operational, and IRD print audit logs.',
    scope: 'read',
  },

  {
    key: 'customers:read',
    module: 'Customers & Marketing',
    label: 'View Guest CRM',
    description: 'View guest profiles, loyalty points, visits, and lifetime spend.',
    scope: 'read',
  },
  {
    key: 'customers:write',
    module: 'Customers & Marketing',
    label: 'Manage Guest CRM',
    description: 'Create and update guest CRM profiles, tiers, and dietary notes.',
    scope: 'write',
  },
  {
    key: 'marketing:read',
    module: 'Customers & Marketing',
    label: 'View Campaigns',
    description: 'View active promo codes, redemptions, and attributed revenue.',
    scope: 'read',
  },
  {
    key: 'marketing:write',
    module: 'Customers & Marketing',
    label: 'Manage Campaigns',
    description: 'Launch, pause, and end promotional marketing campaigns.',
    scope: 'write',
  },
];

export interface SubscriptionPlanPreset {
  id: string;
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPrice: number;
  maxBranches: number;
  maxUsers: number;
  features: string[];
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanPreset[] = [
  {
    id: 'starter-bistro',
    name: 'Starter Bistro',
    tagline: 'Single-venue POS, KDS & inventory essentials',
    monthlyPrice: 79,
    annualPrice: 790,
    maxBranches: 1,
    maxUsers: 15,
    features: ['1 Branch', '15 Staff Users', 'POS & IRD Tax Billing', 'Kitchen Display'],
  },
  {
    id: 'growth-multi-branch',
    name: 'Growth Multi-Branch',
    tagline: 'Multi-location hospitality, procurement & loyalty',
    monthlyPrice: 179,
    annualPrice: 1790,
    maxBranches: 5,
    maxUsers: 60,
    features: [
      'Up to 5 Branches',
      '60 Staff Users',
      'Supply & Procurement',
      'HR & Leave Management',
      'Online Orders & Delivery',
    ],
  },
  {
    id: 'enterprise-hospitality',
    name: 'Enterprise Hospitality',
    tagline: 'Full multi-venue ERP, payroll, production & governance',
    monthlyPrice: 349,
    annualPrice: 3490,
    maxBranches: 25,
    maxUsers: 300,
    features: [
      'Up to 25 Branches',
      '300 Staff Users',
      'Full Payroll & Accounting',
      'Central Commissary Production',
      'Custom RBAC & Audit Logs',
    ],
  },
  {
    id: 'flagship-unlimited',
    name: 'Flagship Unlimited',
    tagline: 'Multi-brand hospitality group with dedicated SLAs',
    monthlyPrice: 699,
    annualPrice: 6990,
    maxBranches: 100,
    maxUsers: 1500,
    features: [
      '100 Branches',
      '1,500 Staff Users',
      'Priority Integrations & Webhooks',
      'Multi-Tenant Governance',
    ],
  },
];

export interface TenantThemeConfig {
  presetName:
    'atelier-emerald' | 'brass-amber' | 'coastal-cobalt' | 'cellar-burgundy' | 'obsidian-slate';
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

export interface TenantFeatureDefinition {
  key: string;
  label: string;
  description: string;
}

export const TENANT_FEATURE_DEFINITIONS: TenantFeatureDefinition[] = [
  { key: 'pos', label: 'POS Terminal & Orders', description: 'Counter & table checkout, IRD tax bills, order history' },
  { key: 'kitchen', label: 'Kitchen Display (KDS)', description: 'Live prep stations, routing rules, SLA tracking' },
  { key: 'tables', label: 'Floor & Reservations', description: 'Dining floor plan, tables, guest bookings' },
  { key: 'onlineOrders', label: 'Online & QR Ordering', description: 'Web direct, QR & aggregator channels' },
  { key: 'delivery', label: 'Delivery Dispatch', description: 'Rider dispatch, ETAs & route management' },
  { key: 'catering', label: 'Catering & Banquets', description: 'Large events, schedules & deposits' },
  { key: 'production', label: 'Central Production & BOMs', description: 'Recipes, prep plans & commissary batches' },
  { key: 'retail', label: 'Retail Storefront', description: 'Packaged goods, serials, warranties & returns' },
  { key: 'inventory', label: 'Inventory & Warehouses', description: 'Multi-warehouse stock, batches, adjustments & transfers' },
  { key: 'procurement', label: 'Procurement & Vendors', description: 'Requisitions, suppliers, POs, GRNs & invoices' },
  { key: 'hr', label: 'HR, Attendance & Leave', description: 'Employees, shifts, biometric devices, leaves & reviews' },
  { key: 'payroll', label: 'Payroll Disbursement', description: 'Salary structures, pay periods & batch runs' },
  { key: 'finance', label: 'Finance & Reconciliation', description: 'Payments, ledger accounts & shift cash reconciliation' },
  { key: 'customers', label: 'Guest CRM & Marketing', description: 'Loyalty tiers, guest profiles & promo campaigns' },
  { key: 'reports', label: 'Reports & Audit Trail', description: 'Financial/operational CSV exports, alerts & audit logs' },
  { key: 'integrations', label: 'External Integrations', description: '3rd-party webhooks, aggregators & accounting connectors' },
];

export const DEFAULT_TENANT_FEATURES: Record<string, boolean> = Object.fromEntries(
  TENANT_FEATURE_DEFINITIONS.map((f) => [f.key, true])
);

export interface CustomTargetKpi {
  id: string;
  label: string;
  metricKey: string;
  targetValue: number;
  targetDirection: 'gte' | 'lte';
}

export interface DashboardPreference {
  hiddenKpis: string[];
  kpiOrder: string[];
  hiddenWidgets: string[];
  customKpis: CustomTargetKpi[];
}

export interface DashboardKpiDefinition {
  id: string;
  label: string;
  metricKey: string;
  format: 'currency' | 'number' | 'percent' | 'text';
  roles: string[];
  requiredPermission?: Permission;
  subtitle?: string;
}

export const KPI_CATALOG: DashboardKpiDefinition[] = [
  // SUPER_ADMIN platform KPIs
  { id: 'platform_total_tenants', label: 'Total Tenants', metricKey: 'platform.totalTenants', format: 'number', roles: [RoleKey.SUPER_ADMIN], requiredPermission: 'platform:manage' },
  { id: 'platform_active_tenants', label: 'Active Tenants', metricKey: 'platform.activeTenants', format: 'number', roles: [RoleKey.SUPER_ADMIN], requiredPermission: 'platform:manage' },
  { id: 'platform_suspended_tenants', label: 'Suspended / Frozen', metricKey: 'platform.suspendedTenants', format: 'number', roles: [RoleKey.SUPER_ADMIN], requiredPermission: 'platform:manage' },
  { id: 'platform_mrr', label: 'Platform MRR', metricKey: 'platform.mrr', format: 'currency', roles: [RoleKey.SUPER_ADMIN], requiredPermission: 'platform:manage' },
  { id: 'platform_open_tickets', label: 'Open Support Tickets', metricKey: 'platform.openTickets', format: 'number', roles: [RoleKey.SUPER_ADMIN], requiredPermission: 'platform:manage' },
  { id: 'platform_active_broadcasts', label: 'Active Broadcasts', metricKey: 'platform.activeBroadcasts', format: 'number', roles: [RoleKey.SUPER_ADMIN], requiredPermission: 'platform:manage' },
  { id: 'platform_total_users', label: 'Platform Users', metricKey: 'platform.totalUsers', format: 'number', roles: [RoleKey.SUPER_ADMIN], requiredPermission: 'platform:manage' },
  { id: 'platform_health', label: 'System Health', metricKey: 'platform.systemHealth', format: 'text', roles: [RoleKey.SUPER_ADMIN], requiredPermission: 'platform:manage' },

  // Shared & Role Operational KPIs
  { id: 'gross_revenue', label: 'Gross Revenue', metricKey: 'summary.totalRevenue', format: 'currency', roles: [RoleKey.SUPER_ADMIN, RoleKey.TENANT_OWNER, RoleKey.TENANT_ADMIN, RoleKey.GENERAL_MANAGER, RoleKey.CASHIER_POS, RoleKey.HR_PAYROLL], requiredPermission: 'pos:read' },
  { id: 'order_count', label: 'Total Orders', metricKey: 'summary.orderCount', format: 'number', roles: [RoleKey.TENANT_OWNER, RoleKey.TENANT_ADMIN, RoleKey.GENERAL_MANAGER, RoleKey.CASHIER_POS], requiredPermission: 'pos:read' },
  { id: 'avg_ticket', label: 'Average Ticket', metricKey: 'summary.avgTicket', format: 'currency', roles: [RoleKey.TENANT_OWNER, RoleKey.TENANT_ADMIN, RoleKey.GENERAL_MANAGER, RoleKey.CASHIER_POS], requiredPermission: 'pos:read' },
  { id: 'branch_count', label: 'Active Branches', metricKey: 'summary.branchCount', format: 'number', roles: [RoleKey.TENANT_OWNER, RoleKey.TENANT_ADMIN] },
  { id: 'tenant_users', label: 'Workspace Users', metricKey: 'summary.userCount', format: 'number', roles: [RoleKey.TENANT_OWNER, RoleKey.TENANT_ADMIN], requiredPermission: 'users:read' },
  { id: 'tenant_roles', label: 'RBAC Roles', metricKey: 'summary.roleCount', format: 'number', roles: [RoleKey.TENANT_ADMIN], requiredPermission: 'roles:manage' },
  { id: 'enabled_integrations', label: 'Active Integrations', metricKey: 'summary.enabledIntegrations', format: 'number', roles: [RoleKey.TENANT_ADMIN, RoleKey.TENANT_OWNER], requiredPermission: 'integrations:manage' },
  { id: 'occupied_tables', label: 'Occupied Tables', metricKey: 'summary.occupiedTables', format: 'number', roles: [RoleKey.TENANT_OWNER, RoleKey.GENERAL_MANAGER, RoleKey.CASHIER_POS], requiredPermission: 'tables:read' },
  { id: 'upcoming_reservations', label: 'Reservations Active', metricKey: 'summary.upcomingReservations', format: 'number', roles: [RoleKey.GENERAL_MANAGER, RoleKey.CASHIER_POS], requiredPermission: 'reservations:read' },
  { id: 'active_kds_tickets', label: 'Active KDS Tickets', metricKey: 'summary.activeKdsTickets', format: 'number', roles: [RoleKey.GENERAL_MANAGER, RoleKey.CHEF_KITCHEN], requiredPermission: 'kitchen:read' },
  { id: 'production_batches', label: 'Production Batches', metricKey: 'summary.productionBatchCount', format: 'number', roles: [RoleKey.CHEF_KITCHEN], requiredPermission: 'production:read' },
  { id: 'upcoming_catering', label: 'Catering Events', metricKey: 'summary.cateringEventCount', format: 'number', roles: [RoleKey.CHEF_KITCHEN, RoleKey.GENERAL_MANAGER], requiredPermission: 'catering:read' },
  { id: 'low_stock_count', label: 'Low Stock Alerts', metricKey: 'summary.lowStockCount', format: 'number', roles: [RoleKey.TENANT_OWNER, RoleKey.GENERAL_MANAGER, RoleKey.CHEF_KITCHEN], requiredPermission: 'inventory:read' },
  { id: 'pending_pos', label: 'Pending Purchase Orders', metricKey: 'summary.pendingPoCount', format: 'number', roles: [RoleKey.CHEF_KITCHEN, RoleKey.GENERAL_MANAGER], requiredPermission: 'procurement:read' },
  { id: 'retail_catalog_count', label: 'Retail Items', metricKey: 'summary.retailItemCount', format: 'number', roles: [RoleKey.CASHIER_POS], requiredPermission: 'pos:read' },
  { id: 'active_staff', label: 'Active Workforce', metricKey: 'summary.activeStaffCount', format: 'number', roles: [RoleKey.TENANT_OWNER, RoleKey.TENANT_ADMIN, RoleKey.GENERAL_MANAGER, RoleKey.HR_PAYROLL], requiredPermission: 'hr:read' },
  { id: 'pending_leaves', label: 'Pending Leave Requests', metricKey: 'summary.pendingLeaveCount', format: 'number', roles: [RoleKey.HR_PAYROLL, RoleKey.GENERAL_MANAGER], requiredPermission: 'hr:read' },
  { id: 'payroll_pending', label: 'Pending Payroll Liability', metricKey: 'summary.totalPayrollPending', format: 'currency', roles: [RoleKey.TENANT_OWNER, RoleKey.HR_PAYROLL], requiredPermission: 'payroll:read' },
  { id: 'reconciliation_flagged', label: 'Flagged Reconciliations', metricKey: 'summary.flaggedReconciliations', format: 'number', roles: [RoleKey.HR_PAYROLL, RoleKey.GENERAL_MANAGER, RoleKey.TENANT_ADMIN], requiredPermission: 'reconciliation:manage' },
  { id: 'ledger_revenue_balance', label: 'Captured Payments', metricKey: 'summary.capturedPaymentsTotal', format: 'currency', roles: [RoleKey.HR_PAYROLL, RoleKey.TENANT_OWNER], requiredPermission: 'finance:read' },
  { id: 'active_deliveries', label: 'Active Deliveries', metricKey: 'summary.activeDeliveries', format: 'number', roles: [RoleKey.GENERAL_MANAGER, RoleKey.DELIVERY_LEAD], requiredPermission: 'delivery:read' },
  { id: 'completed_deliveries', label: 'Completed Deliveries', metricKey: 'summary.deliveredCount', format: 'number', roles: [RoleKey.DELIVERY_LEAD], requiredPermission: 'delivery:read' },
  { id: 'online_orders_pending', label: 'Online Orders Queue', metricKey: 'summary.onlineOrderCount', format: 'number', roles: [RoleKey.DELIVERY_LEAD, RoleKey.CASHIER_POS], requiredPermission: 'online_orders:read' },
  { id: 'guest_crm_count', label: 'Registered Guests', metricKey: 'summary.customerCount', format: 'number', roles: [RoleKey.CASHIER_POS, RoleKey.GENERAL_MANAGER], requiredPermission: 'customers:read' },
];

export interface AuthUserDTO {
  id: string;
  tenantId: string;
  activeTenantId?: string;
  branchId?: string;
  hasAllBranchAccess?: boolean;
  isOwner?: boolean;
  name: string;
  email: string;
  roleKey: RoleKey | string;
  roleName: string;
  permissions: string[];
  avatarUrl?: string;
  phone?: string;
  designationTitle?: string;
  departmentName?: string;
  isTwoFactorEnabled?: boolean;
  isEmailVerified?: boolean;
  dashboardConfigs?: Record<string, DashboardPreference>;
}

export interface OfflineSyncMutation {
  id: string;
  entity: 'pos_order' | 'kds_status' | 'inventory_adjust' | 'table_status';
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface SelectedModifierDTO {
  groupName: string;
  optionName: string;
  priceDelta: number;
}

export interface IrdTaxBreakdown {
  grossAmount: number;
  discountAmount: number;
  serviceChargeRate: number;
  serviceChargeAmount: number;
  taxableAmount: number;
  nonTaxableAmount: number;
  vatRate: number;
  vatAmount: number;
  tipAmount: number;
  grandTotal: number;
}

export interface CurrencyPreset {
  code: string;
  name: string;
  symbol: string;
}

export const DEFAULT_CURRENCY_SYMBOLS: Record<string, string> = {
  NPR: 'Rs.',
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  AUD: 'A$',
  CAD: 'CA$',
  SGD: 'S$',
  JPY: '¥',
};

export const CURRENCY_PRESETS: CurrencyPreset[] = [
  { code: 'NPR', name: 'Nepalese Rupee', symbol: 'Rs.' },
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
];

export function resolveCurrencySymbol(currency?: string, customSymbol?: string): string {
  const custom = typeof customSymbol === 'string' ? customSymbol.trim() : '';
  if (custom) return custom;
  const code = (currency || 'NPR').trim().toUpperCase();
  return DEFAULT_CURRENCY_SYMBOLS[code] ?? code;
}

export const SUPPORTED_PAYMENT_METHODS = [
  'Cash',
  'Card',
  'QR Payment',
  'Bank Transfer',
  'Mobile Banking',
  'Pay Later',
] as const;

export type SupportedPaymentMethod = (typeof SUPPORTED_PAYMENT_METHODS)[number] | 'Split';

export type BillSplitMode = 'equal' | 'by_items' | 'custom_amount';

export interface BillSplitItemDTO {
  menuItemId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  isTaxExempt?: boolean;
}

export interface BillSplitDTO {
  splitId: string;
  label: string;
  splitMode: BillSplitMode;
  customerName: string;
  buyerPan?: string;
  items: BillSplitItemDTO[];
  subtotal: number;
  serviceChargeAmount: number;
  taxableAmount: number;
  nonTaxableAmount: number;
  taxAmount: number;
  tipAmount: number;
  amountDue: number;
  paidAmount: number;
  paymentMethod: string;
  paymentStatus: 'Pending' | 'Paid' | 'Refunded';
  paymentReference?: string;
  qrSessionToken?: string;
  paidAt?: string;
  printCount?: number;
}

export interface PaymentQrSessionDTO {
  token: string;
  orderId: string;
  orderNumber: string;
  irdInvoiceNumber?: string;
  splitId?: string;
  splitLabel?: string;
  merchantName: string;
  bankName: string;
  accountNumber: string;
  accountTitle: string;
  qrMerchantCode: string;
  mobileBankingProvider: string;
  mobileBankingNumber: string;
  currency: string;
  currencySymbol: string;
  fixedAmount: number;
  payloadUri: string;
  scanUrl: string;
  qrDataUrl?: string;
  status: 'Active' | 'Paid' | 'Expired' | 'Cancelled';
  paidMethod?: string;
  paidReference?: string;
  paidAt?: string;
  expiresAt: string;
}

export interface PurchaseCompanyDetailsDTO {
  companyName?: string;
  companyNumber?: string;
  companyAddress?: string;
  companyDetailAddress?: string;
  companyPanVat?: string;
  companyContactPerson?: string;
  companyContactPhone?: string;
}

