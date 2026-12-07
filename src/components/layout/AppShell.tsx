import { RoleKey } from '@restro/shared';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  ChefHat,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CreditCard,
  FileText,
  FolderOpen,
  Globe,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Percent,
  Plug,
  Receipt,
  RefreshCw,
  Scale,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
  UserCheck,
  UserCog,
  Users,
  UtensilsCrossed,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { isFeatureHidden } from '../../config/hiddenFeatures';
import { apiClient } from '../../services/api';
import { useAppDispatch, useAppSelector } from '../../store';
import {
  logoutThunk,
  setActiveBranchAction,
  switchTenantThunk,
  switchToPlatformModeThunk,
} from '../../store/actions';
import {
  selectActiveBranch,
  selectActiveBranchId,
  selectActiveBroadcasts,
  selectActiveTenant,
  selectAuthUser,
  selectBranches,
  selectHasAllBranchAccess,
  selectIsOnline,
  selectIsPlatformMode,
  selectIsSuperAdmin,
  selectOfflineQueue,
  selectTenantFeatureMatrix,
  selectTenants,
  selectUnreadNotificationsCount,
} from '../../store/selectors';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  requiredAnyPermissions?: string[];
  featureKey?: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const PLATFORM_MODE_SECTIONS: NavSection[] = [
  {
    title: 'Platform Command',
    items: [
      { to: '/', label: 'Platform Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
      { to: '/analytics', label: 'Role Analytics', icon: <BarChart3 className="w-4 h-4" /> },
      { to: '/platform', label: 'Tenants, Plans & Security', icon: <Building2 className="w-4 h-4" /> },
      { to: '/support', label: 'Tenant Help Desk', icon: <LifeBuoy className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Platform Infrastructure',
    items: [
      { to: '/integrations', label: '3rd-Party Integrations', icon: <Plug className="w-4 h-4" /> },
      { to: '/notifications', label: 'Platform Audit & Logs', icon: <Bell className="w-4 h-4" /> },
      { to: '/profile', label: 'Super Admin Profile', icon: <UserCheck className="w-4 h-4" /> },
    ],
  },
];

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [
      { to: '/', label: 'Role Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      {
        to: '/analytics',
        label: 'Role Analytics',
        icon: <BarChart3 className="w-4 h-4" />,
      },
      {
        to: '/support',
        label: 'Support Help Desk',
        icon: <LifeBuoy className="w-4 h-4" />,
        requiredAnyPermissions: ['support:read', 'platform:manage'],
      },
    ],
  },
  {
    title: 'Daily Service Flow',
    items: [
      {
        to: '/pos',
        label: '1. POS Terminal',
        icon: <ShoppingCart className="w-4 h-4" />,
        requiredAnyPermissions: ['pos:read'],
        featureKey: 'pos',
      },
      {
        to: '/tables',
        label: '2. Floor & Tables',
        icon: <UtensilsCrossed className="w-4 h-4" />,
        requiredAnyPermissions: ['tables:read'],
        featureKey: 'tables',
      },
      {
        to: '/kitchen',
        label: '3. Kitchen Display',
        icon: <ChefHat className="w-4 h-4" />,
        requiredAnyPermissions: ['kitchen:read'],
        featureKey: 'kitchen',
      },
      {
        to: '/orders',
        label: '4. Orders',
        icon: <ClipboardList className="w-4 h-4" />,
        requiredAnyPermissions: ['pos:read'],
        featureKey: 'pos',
      },
      {
        to: '/finance',
        label: '5. Payments',
        icon: <CreditCard className="w-4 h-4" />,
        requiredAnyPermissions: ['finance:read'],
        featureKey: 'finance',
      },
      {
        to: '/bills',
        label: '6. Bills & Receipts',
        icon: <Receipt className="w-4 h-4" />,
        requiredAnyPermissions: ['pos:read'],
        featureKey: 'pos',
      },
      {
        to: '/reservations',
        label: 'Reservations',
        icon: <CalendarClock className="w-4 h-4" />,
        requiredAnyPermissions: ['reservations:read'],
        featureKey: 'tables',
      },
      {
        to: '/online-orders',
        label: 'Online Orders',
        icon: <Globe className="w-4 h-4" />,
        requiredAnyPermissions: ['online_orders:read'],
        featureKey: 'onlineOrders',
      },
      {
        to: '/delivery',
        label: 'Delivery Dispatch',
        icon: <Truck className="w-4 h-4" />,
        requiredAnyPermissions: ['delivery:read'],
        featureKey: 'delivery',
      },
    ],
  },
  {
    title: 'Menu & Prep Ops',
    items: [
      {
        to: '/menu-management',
        label: 'Menu Management',
        icon: <BookOpen className="w-4 h-4" />,
        requiredAnyPermissions: ['pos:read'],
        featureKey: 'pos',
      },
      {
        to: '/production',
        label: 'Production & Prep',
        icon: <Activity className="w-4 h-4" />,
        requiredAnyPermissions: ['production:read'],
        featureKey: 'production',
      },
      {
        to: '/retail',
        label: 'Retail Catalog',
        icon: <ShoppingBag className="w-4 h-4" />,
        requiredAnyPermissions: ['pos:read'],
        featureKey: 'retail',
      },
      {
        to: '/catering',
        label: 'Catering Events',
        icon: <Store className="w-4 h-4" />,
        requiredAnyPermissions: ['catering:read'],
        featureKey: 'catering',
      },
    ],
  },
  {
    title: 'Supply & Workforce',
    items: [
      {
        to: '/inventory',
        label: 'Inventory Management',
        icon: <Package className="w-4 h-4" />,
        requiredAnyPermissions: ['inventory:read'],
        featureKey: 'inventory',
      },
      {
        to: '/procurement',
        label: 'Procurement & POs',
        icon: <ClipboardCheck className="w-4 h-4" />,
        requiredAnyPermissions: ['procurement:read'],
        featureKey: 'procurement',
      },
      {
        to: '/hr',
        label: 'HR Management',
        icon: <Briefcase className="w-4 h-4" />,
        requiredAnyPermissions: ['hr:read'],
        featureKey: 'hr',
      },
      {
        to: '/employees',
        label: 'Employees',
        icon: <Users className="w-4 h-4" />,
        requiredAnyPermissions: ['hr:read'],
        featureKey: 'hr',
      },
      {
        to: '/attendance',
        label: 'Attendance',
        icon: <Clock className="w-4 h-4" />,
        requiredAnyPermissions: ['attendance:read'],
        featureKey: 'hr',
      },
      {
        to: '/leave',
        label: 'Leave Management',
        icon: <CalendarCheck className="w-4 h-4" />,
        requiredAnyPermissions: ['hr:read'],
        featureKey: 'hr',
      },
      {
        to: '/payroll',
        label: 'Payroll Management',
        icon: <Wallet className="w-4 h-4" />,
        requiredAnyPermissions: ['payroll:read'],
        featureKey: 'payroll',
      },
      {
        to: '/org',
        label: 'Org, Users & RBAC',
        icon: <UserCog className="w-4 h-4" />,
        requiredAnyPermissions: ['users:read', 'users:write', 'roles:manage'],
      },
    ],
  },
  {
    title: 'Accounting',
    items: [
      {
        to: '/accounting',
        label: 'Accounting Overview',
        icon: <Landmark className="w-4 h-4" />,
        requiredAnyPermissions: ['accounting:read'],
        featureKey: 'finance',
      },
      {
        to: '/accounting/ledgers',
        label: 'Accounting Ledgers',
        icon: <BookOpen className="w-4 h-4" />,
        requiredAnyPermissions: ['accounting:read'],
        featureKey: 'finance',
      },
      {
        to: '/accounting/chart-of-accounts',
        label: 'Chart of Accounts',
        icon: <Scale className="w-4 h-4" />,
        requiredAnyPermissions: ['accounting:read'],
        featureKey: 'finance',
      },
      {
        to: '/accounting/invoices',
        label: 'Invoices (AR & AP)',
        icon: <Receipt className="w-4 h-4" />,
        requiredAnyPermissions: ['accounting:read'],
        featureKey: 'finance',
      },
      {
        to: '/accounting/journals',
        label: 'Journals',
        icon: <FileText className="w-4 h-4" />,
        requiredAnyPermissions: ['accounting:read'],
        featureKey: 'finance',
      },
      {
        to: '/accounting/periods',
        label: 'Fiscal Periods',
        icon: <CalendarClock className="w-4 h-4" />,
        requiredAnyPermissions: ['accounting:read', 'periods:manage'],
        featureKey: 'finance',
      },
      {
        to: '/accounting/taxes',
        label: 'Taxes & VAT',
        icon: <Percent className="w-4 h-4" />,
        requiredAnyPermissions: ['accounting:read', 'taxes:manage'],
        featureKey: 'finance',
      },
    ],
  },
  {
    title: 'Finance & Growth',
    items: [
      {
        to: '/reconciliation',
        label: 'Reconciliation',
        icon: <FileText className="w-4 h-4" />,
        requiredAnyPermissions: ['reconciliation:manage', 'accounting:read'],
        featureKey: 'finance',
      },
      {
        to: '/customers',
        label: 'Customers & Marketing',
        icon: <Megaphone className="w-4 h-4" />,
        requiredAnyPermissions: ['customers:read', 'marketing:read'],
        featureKey: 'customers',
      },
      {
        to: '/reports',
        label: 'Reports & Export',
        icon: <BarChart3 className="w-4 h-4" />,
        requiredAnyPermissions: ['reports:read'],
        featureKey: 'reports',
      },
    ],
  },
  {
    title: 'Platform & System',
    items: [
      {
        to: '/files',
        label: 'Files & Media',
        icon: <FolderOpen className="w-4 h-4" />,
        requiredAnyPermissions: ['files:read'],
      },
      {
        to: '/integrations',
        label: 'Integrations',
        icon: <Plug className="w-4 h-4" />,
        requiredAnyPermissions: ['integrations:manage', 'platform:manage'],
        featureKey: 'integrations',
      },
      {
        to: '/notifications',
        label: 'Alerts, Audit & Logs',
        icon: <Bell className="w-4 h-4" />,
        requiredAnyPermissions: ['audit:read', 'reports:read'],
        featureKey: 'reports',
      },
      {
        to: '/platform',
        label: 'Tenants, Theme & Health',
        icon: <Building2 className="w-4 h-4" />,
        requiredAnyPermissions: [
          'platform:manage',
          'tenant:manage',
          'branch:manage',
          'subscriptions:manage',
          'theme:manage',
        ],
      },
      {
        to: '/offline-sync',
        label: 'Offline & Sync',
        icon: <RefreshCw className="w-4 h-4" />,
        requiredAnyPermissions: ['pos:write', 'kitchen:write', 'inventory:write', 'tables:write'],
      },
      { to: '/profile', label: 'Profile Settings', icon: <UserCheck className="w-4 h-4" /> },
    ],
  },
];

interface RoleIdentityStyle {
  badgeLabel: string;
  badgeClass: string;
  sidebarAccent: string;
  ctaLabel: string;
  ctaPath: string;
}

function getRoleIdentity(
  roleKey: string | undefined,
  isPlatformMode: boolean,
  isSuperAdmin: boolean,
): RoleIdentityStyle {
  if (isSuperAdmin && isPlatformMode) {
    return {
      badgeLabel: 'Platform Super Admin · Global Mode',
      badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800',
      sidebarAccent: 'border-l-4 border-l-indigo-600',
      ctaLabel: 'Manage Tenants',
      ctaPath: '/platform',
    };
  }
  if (isSuperAdmin && !isPlatformMode) {
    return {
      badgeLabel: 'Super Admin · Acting as Tenant Admin',
      badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200 border-amber-200 dark:border-amber-800',
      sidebarAccent: 'border-l-4 border-l-amber-500',
      ctaLabel: 'Tenant Console',
      ctaPath: '/platform',
    };
  }
  switch (roleKey) {
    case RoleKey.TENANT_OWNER:
      return {
        badgeLabel: 'Company Owner · All Branches',
        badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800',
        sidebarAccent: 'border-l-4 border-l-emerald-600',
        ctaLabel: 'Reports & P&L',
        ctaPath: '/reports',
      };
    case RoleKey.TENANT_ADMIN:
      return {
        badgeLabel: 'Tenant Admin · All Branches',
        badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-200 border-violet-200 dark:border-violet-800',
        sidebarAccent: 'border-l-4 border-l-violet-600',
        ctaLabel: 'Org & RBAC',
        ctaPath: '/org',
      };
    case RoleKey.GENERAL_MANAGER:
      return {
        badgeLabel: 'General Manager · Branch Scope',
        badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-200 border-sky-200 dark:border-sky-800',
        sidebarAccent: 'border-l-4 border-l-sky-600',
        ctaLabel: 'Floor & Tables',
        ctaPath: '/tables',
      };
    case RoleKey.CHEF_KITCHEN:
      return {
        badgeLabel: 'Executive Chef · Kitchen & Stock',
        badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-200 border-orange-200 dark:border-orange-800',
        sidebarAccent: 'border-l-4 border-l-orange-500',
        ctaLabel: 'Kitchen Display',
        ctaPath: '/kitchen',
      };
    case RoleKey.CASHIER_POS:
      return {
        badgeLabel: 'Cashier & POS · Front Counter',
        badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-200 border-teal-200 dark:border-teal-800',
        sidebarAccent: 'border-l-4 border-l-teal-600',
        ctaLabel: isFeatureHidden('/pos') ? 'Orders' : 'Open POS',
        ctaPath: isFeatureHidden('/pos') ? '/orders' : '/pos',
      };
    case RoleKey.HR_PAYROLL:
      return {
        badgeLabel: 'HR & Payroll · People & Ledger',
        badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200 border-rose-200 dark:border-rose-800',
        sidebarAccent: 'border-l-4 border-l-rose-600',
        ctaLabel: isFeatureHidden('/payroll') ? 'Dashboard' : 'Run Payroll',
        ctaPath: isFeatureHidden('/payroll') ? '/' : '/payroll',
      };
    case RoleKey.DELIVERY_LEAD:
      return {
        badgeLabel: 'Delivery Lead · Fleet & Online',
        badgeClass: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800',
        sidebarAccent: 'border-l-4 border-l-cyan-600',
        ctaLabel: isFeatureHidden('/delivery') ? 'Orders' : 'Dispatch Board',
        ctaPath: isFeatureHidden('/delivery') ? '/orders' : '/delivery',
      };
    default:
      return {
        badgeLabel: 'Custom Role · Branch Scope',
        badgeClass: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700',
        sidebarAccent: 'border-l-4 border-l-slate-500',
        ctaLabel: 'Dashboard',
        ctaPath: '/',
      };
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dismissedBroadcastIds, setDismissedBroadcastIds] = useState<string[]>([]);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAppSelector(selectAuthUser);
  const activeTenant = useAppSelector(selectActiveTenant);
  const tenants = useAppSelector(selectTenants);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const activeBranch = useAppSelector(selectActiveBranch);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const isPlatformMode = useAppSelector(selectIsPlatformMode);
  const hasAllBranchAccess = useAppSelector(selectHasAllBranchAccess);
  const featureMatrix = useAppSelector(selectTenantFeatureMatrix);
  const broadcasts = useAppSelector(selectActiveBroadcasts);
  const isOnline = useAppSelector(selectIsOnline);
  const offlineQueue = useAppSelector(selectOfflineQueue);
  const unreadCount = useAppSelector(selectUnreadNotificationsCount);

  const roleIdentity = useMemo(
    () => getRoleIdentity(user?.roleKey, isPlatformMode, isSuperAdmin),
    [user?.roleKey, isPlatformMode, isSuperAdmin],
  );

  const { canAccessOfflineSync, canAccessNotifications } = useMemo(() => {
    const perms = new Set(user?.permissions ?? []);
    const hasPlatform = isSuperAdmin || perms.has('platform:manage');
    const offlineOk =
      hasPlatform ||
      ['pos:write', 'kitchen:write', 'inventory:write', 'tables:write'].some((p) => perms.has(p));
    const reportsEnabled = featureMatrix.reports !== false;
    const notifOk =
      hasPlatform ||
      (reportsEnabled && (perms.has('audit:read') || perms.has('reports:read')));
    return { canAccessOfflineSync: offlineOk, canAccessNotifications: notifOk };
  }, [user?.permissions, isSuperAdmin, featureMatrix]);

  const visibleSections = useMemo(() => {
    if (isSuperAdmin && isPlatformMode) {
      return PLATFORM_MODE_SECTIONS.map((section) => ({
        ...section,
        items: section.items.filter((item) => !isFeatureHidden(item.to)),
      })).filter((section) => section.items.length > 0);
    }

    const perms = new Set(user?.permissions ?? []);
    const hasPlatform = isSuperAdmin || perms.has('platform:manage');

    return NAV_SECTIONS.map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (isFeatureHidden(item.to)) {
          return false;
        }
        if (!hasPlatform && item.featureKey && featureMatrix[item.featureKey] === false) {
          return false;
        }
        if (!item.requiredAnyPermissions || item.requiredAnyPermissions.length === 0) {
          return true;
        }
        if (hasPlatform) return true;
        return item.requiredAnyPermissions.some((p) => perms.has(p));
      }),
    })).filter((section) => section.items.length > 0);
  }, [user?.permissions, isSuperAdmin, isPlatformMode, featureMatrix]);

  const visibleBroadcasts = useMemo(
    () => broadcasts.filter((b) => !dismissedBroadcastIds.includes(b._id)),
    [broadcasts, dismissedBroadcastIds],
  );

  const handleTenantChange = async (value: string) => {
    if (value === '__PLATFORM__') {
      await dispatch(switchToPlatformModeThunk() as never);
      const platformPaths = ['/', '/analytics', '/platform', '/support', '/integrations', '/notifications', '/profile'];
      if (!platformPaths.includes(location.pathname)) {
        navigate('/');
      }
      return;
    }
    if (!value) return;
    await dispatch(switchTenantThunk(value) as never);
  };

  const handleBranchChange = async (branchId: string) => {
    if (!hasAllBranchAccess) return;
    dispatch(setActiveBranchAction(branchId));
    try {
      await apiClient.post('/auth/switch-branch', { branchId });
    } catch (err) {
      console.error('Branch switch failed:', err);
    }
  };

  const severityStyle = (severity: string) => {
    if (severity === 'critical') {
      return 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 text-red-900 dark:text-red-200';
    }
    if (severity === 'warning') {
      return 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200';
    }
    if (severity === 'success') {
      return 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200';
    }
    return 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200';
  };

  const scopeRenderKey = `${isPlatformMode ? 'PLATFORM' : activeTenant?._id || 'NONE'}::${activeBranchId || 'ALL'}`;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          roleIdentity.sidebarAccent
        } ${mobileNavOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <NavLink
            to="/"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span>RestroOS</span>
            {isSuperAdmin && isPlatformMode && (
              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 rounded">
                PLATFORM
              </span>
            )}
          </NavLink>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/80">
          <div
            className={`px-2.5 py-1.5 text-[11px] font-medium border rounded-md truncate ${roleIdentity.badgeClass}`}
          >
            {roleIdentity.badgeLabel}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {visibleSections.map((section) => (
            <div key={section.title}>
              <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {section.title}
              </div>
              <div className="space-y-0.5">
                {section.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-accent-soft text-accent font-medium'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                      }`
                    }
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => void dispatch(logoutThunk() as never)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            {isSuperAdmin ? (
              <select
                value={isPlatformMode ? '__PLATFORM__' : activeTenant?._id ?? '__PLATFORM__'}
                onChange={(e) => void handleTenantChange(e.target.value)}
                aria-label="Select platform mode or active tenant"
                className="max-w-[235px] px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 truncate"
              >
                <option value="__PLATFORM__">Global Platform Mode (All Tenants)</option>
                {tenants.map((t) => (
                  <option key={t._id} value={t._id}>
                    Tenant: {t.name} ({t.currency}){t.status === 'Suspended' ? ' [Frozen]' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
                {activeTenant?.name ?? 'RestroOS'}
              </span>
            )}

            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>

            {isSuperAdmin && isPlatformMode ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-lg text-indigo-700 dark:text-indigo-300">
                <Shield className="w-3 h-3 shrink-0" />
                <span>Platform-Wide Scope</span>
              </span>
            ) : hasAllBranchAccess ? (
              <select
                value={activeBranchId}
                onChange={(e) => void handleBranchChange(e.target.value)}
                aria-label="Select active branch"
                className="hidden sm:block max-w-[210px] px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-300 truncate"
              >
                <option value="">All Branches Consolidated</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            ) : (
              <span
                title="Branch-scoped role locked to assigned branch"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 max-w-[210px] truncate"
              >
                <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                <span className="truncate">{activeBranch?.name ?? 'Assigned Branch'}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!isFeatureHidden('/offline-sync') && !isPlatformMode && canAccessOfflineSync && (
              <button
                type="button"
                onClick={() => navigate('/offline-sync')}
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  !isOnline
                    ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                    : offlineQueue.length > 0
                      ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {!isOnline ? <WifiOff className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span className="tabular-nums">
                  {!isOnline
                    ? `Offline · ${offlineQueue.length} queued`
                    : offlineQueue.length > 0
                      ? `Sync ${offlineQueue.length} pending`
                      : 'Synced'}
                </span>
              </button>
            )}

            {!isFeatureHidden('/notifications') && canAccessNotifications && (
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                aria-label="Notifications"
                className="relative p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-semibold text-white bg-red-600 rounded-full tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="hidden md:flex items-center gap-2 text-left hover:opacity-80 transition-opacity"
            >
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold">
                  {user?.name?.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="leading-tight">
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {user?.name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {user?.roleName}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate(roleIdentity.ctaPath)}
              className="btn-accent px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {roleIdentity.ctaLabel}
            </button>
          </div>
        </header>

        {((isSuperAdmin && !isPlatformMode && activeTenant) ||
          activeTenant?.status === 'Suspended' ||
          visibleBroadcasts.length > 0) && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4 max-w-[1440px] w-full mx-auto space-y-2">
            {isSuperAdmin && !isPlatformMode && activeTenant && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 shrink-0" />
                  <span>
                    <strong>Acting as Tenant Admin inside {activeTenant.name}</strong> ({activeTenant.currency} ·{' '}
                    {activeBranch ? activeBranch.name : 'All Branches Consolidated'})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleTenantChange('__PLATFORM__')}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-md hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                >
                  Return to Platform Mode
                </button>
              </div>
            )}

            {activeTenant?.status === 'Suspended' && !isPlatformMode && (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 text-xs text-red-900 dark:text-red-200">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    <strong>Tenant Frozen / Suspended:</strong> All workspace data and operational actions for{' '}
                    <strong>{activeTenant.name}</strong> are frozen. Reactivate the tenant in Platform Governance to
                    resume operations.
                  </span>
                </div>
              </div>
            )}

            {visibleBroadcasts.map((b) => (
              <div
                key={b._id}
                className={`flex items-start justify-between gap-3 px-4 py-2.5 rounded-lg border text-xs ${severityStyle(
                  b.severity,
                )}`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  <Megaphone className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="font-semibold">{b.title}:</span> <span>{b.message}</span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss announcement"
                  onClick={() => setDismissedBroadcastIds((prev) => [...prev, b._id])}
                  className="p-0.5 opacity-70 hover:opacity-100 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <div key={scopeRenderKey}>{children}</div>
        </main>
      </div>
    </div>
  );
}
