import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { isFeatureHidden } from './config/hiddenFeatures';
import { AccountingHubPage } from './pages/accounting/AccountingHubPage';
import { AccountingLedgersPage } from './pages/accounting/AccountingLedgersPage';
import { ChartOfAccountsPage } from './pages/accounting/ChartOfAccountsPage';
import { InvoicesPage } from './pages/accounting/InvoicesPage';
import { JournalsPage } from './pages/accounting/JournalsPage';
import { PeriodsPage } from './pages/accounting/PeriodsPage';
import { TaxesPage } from './pages/accounting/TaxesPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AttendancePage } from './pages/AttendancePage';
import { BillsPage } from './pages/BillsPage';
import { CateringPage } from './pages/CateringPage';
import { CustomersMarketingPage } from './pages/CustomersMarketingPage';
import { DashboardPage } from './pages/DashboardPage';
import { DeliveryPage } from './pages/DeliveryPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { FilesPage } from './pages/FilesPage';
import { FinancePage } from './pages/FinancePage';
import { FloorTablesPage } from './pages/FloorTablesPage';
import { HrManagementPage } from './pages/HrManagementPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { InventoryPage } from './pages/InventoryPage';
import { KitchenDisplayPage } from './pages/KitchenDisplayPage';
import { LeaveManagementPage } from './pages/LeaveManagementPage';
import { LoginPage } from './pages/LoginPage';
import { MenuManagementPage } from './pages/MenuManagementPage';
import { NotificationsAuditPage } from './pages/NotificationsAuditPage';
import { OfflineSyncPage } from './pages/OfflineSyncPage';
import { OnlineOrdersPage } from './pages/OnlineOrdersPage';
import { OrdersPage } from './pages/OrdersPage';
import { OrgAccessPage } from './pages/OrgAccessPage';
import { PayrollManagementPage } from './pages/PayrollManagementPage';
import { PlatformTenantsPage } from './pages/PlatformTenantsPage';
import { PosTerminalPage } from './pages/PosTerminalPage';
import { ProcurementPage } from './pages/ProcurementPage';
import { ProductionPage } from './pages/ProductionPage';
import { ProfilePage } from './pages/ProfilePage';
import { QrPayPage } from './pages/QrPayPage';
import { ReconciliationPage } from './pages/ReconciliationPage';
import { ReportsPage } from './pages/ReportsPage';
import { ReservationsPage } from './pages/ReservationsPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { RetailPage } from './pages/RetailPage';
import { SupportHelpDeskPage } from './pages/SupportHelpDeskPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { useAppSelector } from './store';
import {
  selectAuthUser,
  selectIsAuthenticated,
  selectIsPlatformMode,
  selectIsSuperAdmin,
  selectTenantFeatureMatrix,
} from './store/selectors';

function ProtectedShell({
  children,
  requiredAnyPermissions,
  featureKey,
  allowInPlatformMode = false,
}: {
  children: ReactNode;
  requiredAnyPermissions?: string[];
  featureKey?: string;
  allowInPlatformMode?: boolean;
}) {
  const location = useLocation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const isPlatformMode = useAppSelector(selectIsPlatformMode);
  const featureMatrix = useAppSelector(selectTenantFeatureMatrix);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (isFeatureHidden(location.pathname)) {
    return <Navigate to="/" replace />;
  }

  const perms = user?.permissions ?? [];
  const hasPlatform = isSuperAdmin || perms.includes('platform:manage');

  if (isSuperAdmin && isPlatformMode && !allowInPlatformMode) {
    return (
      <AppShell>
        <div className="max-w-lg mx-auto mt-12 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-indigo-500 mx-auto" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Global Platform Mode Active
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Select a tenant workspace from the top tenant switcher or click &ldquo;Act as Admin&rdquo; in
            Tenants &amp; Fleet to open tenant-level operations.
          </p>
          <div className="pt-2">
            <Link
              to="/platform"
              className="btn-accent inline-flex items-center px-4 py-2 text-xs font-medium rounded-lg"
            >
              Choose a Tenant Workspace
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!hasPlatform && featureKey && featureMatrix[featureKey] === false) {
    return (
      <AppShell>
        <div className="max-w-lg mx-auto mt-12 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-center space-y-2">
          <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Module Disabled</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            This module is currently disabled for your tenant in the Platform Feature Matrix. Contact your Platform
            Super Admin or open a Support Help Desk ticket to enable it.
          </p>
        </div>
      </AppShell>
    );
  }

  if (requiredAnyPermissions && requiredAnyPermissions.length > 0 && !hasPlatform) {
    const allowed = requiredAnyPermissions.some((p) => perms.includes(p));
    if (!allowed) {
      return (
        <AppShell>
          <div className="max-w-lg mx-auto mt-12 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-red-500 mx-auto" />
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Access Restricted</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Your assigned role ({user?.roleName}) does not hold permission to view this section.
            </p>
          </div>
        </AppShell>
      );
    }
  }

  return <AppShell>{children}</AppShell>;
}

export default function App() {
  const isAuthenticated = useAppSelector(selectIsAuthenticated);

  return (
    <Routes>
      <Route path="/login" element={isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/reset-password" element={isAuthenticated ? <Navigate to="/" replace /> : <ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/pay-qr/:token" element={<QrPayPage />} />
      <Route path="/" element={<ProtectedShell allowInPlatformMode><DashboardPage /></ProtectedShell>} />
      <Route path="/analytics" element={<ProtectedShell allowInPlatformMode><AnalyticsPage /></ProtectedShell>} />
      <Route path="/support" element={<ProtectedShell allowInPlatformMode requiredAnyPermissions={['support:read', 'platform:manage']}><SupportHelpDeskPage /></ProtectedShell>} />
      <Route path="/pos" element={<ProtectedShell requiredAnyPermissions={['pos:read']} featureKey="pos"><PosTerminalPage /></ProtectedShell>} />
      <Route path="/menu-management" element={<ProtectedShell requiredAnyPermissions={['pos:read']} featureKey="pos"><MenuManagementPage /></ProtectedShell>} />
      <Route path="/kitchen" element={<ProtectedShell requiredAnyPermissions={['kitchen:read']} featureKey="kitchen"><KitchenDisplayPage /></ProtectedShell>} />
      <Route path="/tables" element={<ProtectedShell requiredAnyPermissions={['tables:read']} featureKey="tables"><FloorTablesPage /></ProtectedShell>} />
      <Route path="/reservations" element={<ProtectedShell requiredAnyPermissions={['reservations:read']} featureKey="tables"><ReservationsPage /></ProtectedShell>} />
      <Route path="/online-orders" element={<ProtectedShell requiredAnyPermissions={['online_orders:read']} featureKey="onlineOrders"><OnlineOrdersPage /></ProtectedShell>} />
      <Route path="/orders" element={<ProtectedShell requiredAnyPermissions={['pos:read']} featureKey="pos"><OrdersPage /></ProtectedShell>} />
      <Route path="/bills" element={<ProtectedShell requiredAnyPermissions={['pos:read']} featureKey="pos"><BillsPage /></ProtectedShell>} />
      <Route path="/delivery" element={<ProtectedShell requiredAnyPermissions={['delivery:read']} featureKey="delivery"><DeliveryPage /></ProtectedShell>} />
      <Route path="/catering" element={<ProtectedShell requiredAnyPermissions={['catering:read']} featureKey="catering"><CateringPage /></ProtectedShell>} />
      <Route path="/production" element={<ProtectedShell requiredAnyPermissions={['production:read']} featureKey="production"><ProductionPage /></ProtectedShell>} />
      <Route path="/retail" element={<ProtectedShell requiredAnyPermissions={['pos:read']} featureKey="retail"><RetailPage /></ProtectedShell>} />
      <Route path="/inventory" element={<ProtectedShell requiredAnyPermissions={['inventory:read']} featureKey="inventory"><InventoryPage /></ProtectedShell>} />
      <Route path="/procurement" element={<ProtectedShell requiredAnyPermissions={['procurement:read']} featureKey="procurement"><ProcurementPage /></ProtectedShell>} />
      <Route path="/hr" element={<ProtectedShell requiredAnyPermissions={['hr:read']} featureKey="hr"><HrManagementPage /></ProtectedShell>} />
      <Route path="/employees" element={<ProtectedShell requiredAnyPermissions={['hr:read']} featureKey="hr"><EmployeesPage /></ProtectedShell>} />
      <Route path="/attendance" element={<ProtectedShell requiredAnyPermissions={['attendance:read']} featureKey="hr"><AttendancePage /></ProtectedShell>} />
      <Route path="/leave" element={<ProtectedShell requiredAnyPermissions={['hr:read']} featureKey="hr"><LeaveManagementPage /></ProtectedShell>} />
      <Route path="/payroll" element={<ProtectedShell requiredAnyPermissions={['payroll:read']} featureKey="payroll"><PayrollManagementPage /></ProtectedShell>} />
      <Route path="/org" element={<ProtectedShell requiredAnyPermissions={['users:read', 'users:write', 'roles:manage']}><OrgAccessPage /></ProtectedShell>} />
      <Route path="/accounting" element={<ProtectedShell requiredAnyPermissions={['accounting:read']} featureKey="finance"><AccountingHubPage /></ProtectedShell>} />
      <Route path="/accounting/ledgers" element={<ProtectedShell requiredAnyPermissions={['accounting:read']} featureKey="finance"><AccountingLedgersPage /></ProtectedShell>} />
      <Route path="/accounting/chart-of-accounts" element={<ProtectedShell requiredAnyPermissions={['accounting:read']} featureKey="finance"><ChartOfAccountsPage /></ProtectedShell>} />
      <Route path="/accounting/invoices" element={<ProtectedShell requiredAnyPermissions={['accounting:read']} featureKey="finance"><InvoicesPage /></ProtectedShell>} />
      <Route path="/accounting/journals" element={<ProtectedShell requiredAnyPermissions={['accounting:read']} featureKey="finance"><JournalsPage /></ProtectedShell>} />
      <Route path="/accounting/periods" element={<ProtectedShell requiredAnyPermissions={['accounting:read', 'periods:manage']} featureKey="finance"><PeriodsPage /></ProtectedShell>} />
      <Route path="/accounting/taxes" element={<ProtectedShell requiredAnyPermissions={['accounting:read', 'taxes:manage']} featureKey="finance"><TaxesPage /></ProtectedShell>} />
      <Route path="/finance" element={<ProtectedShell requiredAnyPermissions={['finance:read']} featureKey="finance"><FinancePage /></ProtectedShell>} />
      <Route path="/reconciliation" element={<ProtectedShell requiredAnyPermissions={['reconciliation:manage', 'accounting:read']} featureKey="finance"><ReconciliationPage /></ProtectedShell>} />
      <Route path="/customers" element={<ProtectedShell requiredAnyPermissions={['customers:read', 'marketing:read']} featureKey="customers"><CustomersMarketingPage /></ProtectedShell>} />
      <Route path="/reports" element={<ProtectedShell requiredAnyPermissions={['reports:read']} featureKey="reports"><ReportsPage /></ProtectedShell>} />
      <Route path="/files" element={<ProtectedShell requiredAnyPermissions={['files:read']}><FilesPage /></ProtectedShell>} />
      <Route path="/integrations" element={<ProtectedShell allowInPlatformMode requiredAnyPermissions={['integrations:manage', 'platform:manage']} featureKey="integrations"><IntegrationsPage /></ProtectedShell>} />
      <Route path="/notifications" element={<ProtectedShell allowInPlatformMode requiredAnyPermissions={['audit:read', 'reports:read']} featureKey="reports"><NotificationsAuditPage /></ProtectedShell>} />
      <Route path="/platform" element={<ProtectedShell allowInPlatformMode requiredAnyPermissions={['platform:manage', 'tenant:manage', 'branch:manage', 'subscriptions:manage', 'theme:manage']}><PlatformTenantsPage /></ProtectedShell>} />
      <Route path="/offline-sync" element={<ProtectedShell requiredAnyPermissions={['pos:write', 'kitchen:write', 'inventory:write', 'tables:write']}><OfflineSyncPage /></ProtectedShell>} />
      <Route path="/profile" element={<ProtectedShell allowInPlatformMode><ProfilePage /></ProtectedShell>} />
      <Route path="*" element={<Navigate to={isAuthenticated ? '/' : '/login'} replace />} />
    </Routes>
  );
}
