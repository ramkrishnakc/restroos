import {
  Activity,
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
  LayoutDashboard,
  LogOut,
  Menu,
  Megaphone,
  Package,
  Plug,
  RefreshCw,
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
import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store';
import { logoutAction, setActiveBranchAction, switchTenantThunk } from '../../store/actions';
import { apiClient } from '../../services/api';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectBranches,
  selectHasPermission,
  selectIsOnline,
  selectOfflineQueue,
  selectTenants,
  selectUnreadNotificationsCount,
} from '../../store/selectors';

interface NavSection {
  title: string;
  items: Array<{
    to: string;
    label: string;
    icon: ReactNode;
  }>;
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [
      { to: '/', label: 'Role Dashboards', icon: <LayoutDashboard className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Front of House',
    items: [
      { to: '/pos', label: 'POS Terminal', icon: <ShoppingCart className="w-4 h-4" /> },
      { to: '/orders', label: 'Orders Management', icon: <ClipboardList className="w-4 h-4" /> },
      { to: '/tables', label: 'Floor & Tables', icon: <UtensilsCrossed className="w-4 h-4" /> },
      { to: '/reservations', label: 'Reservations', icon: <CalendarClock className="w-4 h-4" /> },
      { to: '/online-orders', label: 'Online Orders', icon: <Globe className="w-4 h-4" /> },
      { to: '/delivery', label: 'Delivery Dispatch', icon: <Truck className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Culinary & Ops',
    items: [
      { to: '/menu-management', label: 'Menu Management', icon: <BookOpen className="w-4 h-4" /> },
      { to: '/kitchen', label: 'Kitchen Management', icon: <ChefHat className="w-4 h-4" /> },
      { to: '/production', label: 'Production & Prep', icon: <Activity className="w-4 h-4" /> },
      { to: '/retail', label: 'Retail Catalog', icon: <ShoppingBag className="w-4 h-4" /> },
      { to: '/catering', label: 'Catering Events', icon: <Store className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Supply & Workforce',
    items: [
      { to: '/inventory', label: 'Inventory Management', icon: <Package className="w-4 h-4" /> },
      { to: '/procurement', label: 'Procurement & POs', icon: <ClipboardCheck className="w-4 h-4" /> },
      { to: '/hr', label: 'HR Management', icon: <Briefcase className="w-4 h-4" /> },
      { to: '/employees', label: 'Employees', icon: <Users className="w-4 h-4" /> },
      { to: '/attendance', label: 'Attendance', icon: <Clock className="w-4 h-4" /> },
      { to: '/leave', label: 'Leave Management', icon: <CalendarCheck className="w-4 h-4" /> },
      { to: '/payroll', label: 'Payroll Management', icon: <Wallet className="w-4 h-4" /> },
      { to: '/org', label: 'Org, Users & RBAC', icon: <UserCog className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Finance & Growth',
    items: [
      { to: '/finance', label: 'Payments & Accounts', icon: <CreditCard className="w-4 h-4" /> },
      { to: '/reconciliation', label: 'Reconciliation', icon: <FileText className="w-4 h-4" /> },
      { to: '/customers', label: 'Customers & Marketing', icon: <Megaphone className="w-4 h-4" /> },
      { to: '/reports', label: 'Reports & Export', icon: <BarChart3 className="w-4 h-4" /> },
    ],
  },
  {
    title: 'Platform & System',
    items: [
      { to: '/files', label: 'Files & Media', icon: <FolderOpen className="w-4 h-4" /> },
      { to: '/integrations', label: 'Integrations', icon: <Plug className="w-4 h-4" /> },
      { to: '/notifications', label: 'Alerts, Audit & Logs', icon: <Bell className="w-4 h-4" /> },
      { to: '/platform', label: 'Tenants, Theme & Health', icon: <Building2 className="w-4 h-4" /> },
      { to: '/offline-sync', label: 'Offline & Sync', icon: <RefreshCw className="w-4 h-4" /> },
      { to: '/profile', label: 'Profile Settings', icon: <UserCheck className="w-4 h-4" /> },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const user = useAppSelector(selectAuthUser);
  const activeTenant = useAppSelector(selectActiveTenant);
  const tenants = useAppSelector(selectTenants);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const isPlatformAdmin = useAppSelector((s) => selectHasPermission(s, 'platform:manage'));
  const isOnline = useAppSelector(selectIsOnline);
  const offlineQueue = useAppSelector(selectOfflineQueue);
  const unreadCount = useAppSelector(selectUnreadNotificationsCount);

  const handleTenantChange = async (tenantId: string) => {
    await dispatch(switchTenantThunk(tenantId) as never);
  };

  const handleBranchChange = async (branchId: string) => {
    dispatch(setActiveBranchAction(branchId));
    try {
      await apiClient.post('/auth/switch-branch', { branchId });
    } catch (err) {
      console.error('Branch switch failed:', err);
    }
  };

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
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <NavLink to="/" className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            RestroOS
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

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_SECTIONS.map((section) => (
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
            onClick={() => dispatch(logoutAction())}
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

            {isPlatformAdmin && tenants.length > 1 ? (
              <select
                value={activeTenant?._id ?? ''}
                onChange={(e) => handleTenantChange(e.target.value)}
                aria-label="Select active tenant"
                className="max-w-[200px] px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-800 dark:text-slate-200 truncate"
              >
                {tenants.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
                {activeTenant?.name ?? 'RestroOS'}
              </span>
            )}

            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>

            <select
              value={activeBranchId}
              onChange={(e) => handleBranchChange(e.target.value)}
              aria-label="Select active branch"
              className="hidden sm:block max-w-[210px] px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-300 truncate"
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/offline-sync')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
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
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{user?.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">{user?.roleName}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('/pos')}
              className="btn-accent px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Open POS
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
