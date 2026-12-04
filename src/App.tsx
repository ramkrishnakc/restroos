import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AttendancePage } from './pages/AttendancePage';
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
import { ReconciliationPage } from './pages/ReconciliationPage';
import { ReportsPage } from './pages/ReportsPage';
import { ReservationsPage } from './pages/ReservationsPage';
import { RetailPage } from './pages/RetailPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { useAppSelector } from './store';
import { selectIsAuthenticated } from './store/selectors';

function ProtectedShell({ children }: { children: ReactNode }) {
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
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
      <Route path="/" element={<ProtectedShell><DashboardPage /></ProtectedShell>} />
      <Route path="/pos" element={<ProtectedShell><PosTerminalPage /></ProtectedShell>} />
      <Route path="/menu-management" element={<ProtectedShell><MenuManagementPage /></ProtectedShell>} />
      <Route path="/kitchen" element={<ProtectedShell><KitchenDisplayPage /></ProtectedShell>} />
      <Route path="/tables" element={<ProtectedShell><FloorTablesPage /></ProtectedShell>} />
      <Route path="/reservations" element={<ProtectedShell><ReservationsPage /></ProtectedShell>} />
      <Route path="/online-orders" element={<ProtectedShell><OnlineOrdersPage /></ProtectedShell>} />
      <Route path="/orders" element={<ProtectedShell><OrdersPage /></ProtectedShell>} />
      <Route path="/delivery" element={<ProtectedShell><DeliveryPage /></ProtectedShell>} />
      <Route path="/catering" element={<ProtectedShell><CateringPage /></ProtectedShell>} />
      <Route path="/production" element={<ProtectedShell><ProductionPage /></ProtectedShell>} />
      <Route path="/retail" element={<ProtectedShell><RetailPage /></ProtectedShell>} />
      <Route path="/inventory" element={<ProtectedShell><InventoryPage /></ProtectedShell>} />
      <Route path="/procurement" element={<ProtectedShell><ProcurementPage /></ProtectedShell>} />
      <Route path="/hr" element={<ProtectedShell><HrManagementPage /></ProtectedShell>} />
      <Route path="/employees" element={<ProtectedShell><EmployeesPage /></ProtectedShell>} />
      <Route path="/attendance" element={<ProtectedShell><AttendancePage /></ProtectedShell>} />
      <Route path="/leave" element={<ProtectedShell><LeaveManagementPage /></ProtectedShell>} />
      <Route path="/payroll" element={<ProtectedShell><PayrollManagementPage /></ProtectedShell>} />
      <Route path="/org" element={<ProtectedShell><OrgAccessPage /></ProtectedShell>} />
      <Route path="/finance" element={<ProtectedShell><FinancePage /></ProtectedShell>} />
      <Route path="/reconciliation" element={<ProtectedShell><ReconciliationPage /></ProtectedShell>} />
      <Route path="/customers" element={<ProtectedShell><CustomersMarketingPage /></ProtectedShell>} />
      <Route path="/reports" element={<ProtectedShell><ReportsPage /></ProtectedShell>} />
      <Route path="/files" element={<ProtectedShell><FilesPage /></ProtectedShell>} />
      <Route path="/integrations" element={<ProtectedShell><IntegrationsPage /></ProtectedShell>} />
      <Route path="/notifications" element={<ProtectedShell><NotificationsAuditPage /></ProtectedShell>} />
      <Route path="/platform" element={<ProtectedShell><PlatformTenantsPage /></ProtectedShell>} />
      <Route path="/offline-sync" element={<ProtectedShell><OfflineSyncPage /></ProtectedShell>} />
      <Route path="/profile" element={<ProtectedShell><ProfilePage /></ProtectedShell>} />
      <Route path="*" element={<Navigate to={isAuthenticated ? '/' : '/login'} replace />} />
    </Routes>
  );
}
