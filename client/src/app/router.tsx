import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  PermissionRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from '../features/auth/components/RouteGuards';
import { ChangePasswordPage } from '../features/auth/pages/ChangePasswordPage';
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage';
import { SessionExpiredPage } from '../features/auth/pages/SessionExpiredPage';
import { BillingHistoryPage } from '../features/billing-history/pages/BillingHistoryPage';
import { NewBillingPage } from '../features/billing/pages/NewBillingPage';
import { CustomersPage } from '../features/customers/pages/CustomersPage';
import { DashboardPage } from '../features/dashboard/pages/DashboardPage';
import { PaymentCollectionsPage } from '../features/payments/pages/PaymentCollectionsPage';
import { ProductsInventoryPage } from '../features/products/pages/ProductsInventoryPage';
import { StockInwardPage } from '../features/purchases/pages/StockInwardPage';
import { ReportsAnalyticsPage } from '../features/reports/pages/ReportsAnalyticsPage';
import { SalesReturnsPage } from '../features/returns/pages/SalesReturnsPage';
import { StockAuditPage } from '../features/stock-audit/pages/StockAuditPage';
import { SettingsPage } from '../features/staff/pages/SettingsPage';
import { StaffManagementPage } from '../features/staff/pages/StaffManagementPage';

export function AppRoutes() {
  return (
    <Routes>
      {/* Public-only routes (redirect authenticated staff to /dashboard) */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      {/* Public recovery and session-timeout routes */}
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/session-expired" element={<SessionExpiredPage />} />

      {/* Protected routes (blocked until auth initialization completes) */}
      <Route element={<ProtectedRoute />}>
        {/* Standalone auth utility screen (preserves approved Stitch layout) */}
        <Route path="/account/change-password" element={<ChangePasswordPage />} />

        {/* Authenticated Application Shell */}
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<DashboardPage />} />

          <Route
            path="/billing/new"
            element={
              <PermissionRoute requiredPermission="billing:create">
                <NewBillingPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/billing/history"
            element={
              <PermissionRoute requiredPermission="billing:view_history">
                <BillingHistoryPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/returns"
            element={
              <PermissionRoute
                requiredAnyPermissions={['billing:view_history', 'billing:cancel_adjust']}
              >
                <SalesReturnsPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/inventory/products"
            element={
              <PermissionRoute
                requiredAnyPermissions={[
                  'inventory:manage_products',
                  'inventory:update_stock',
                  'inventory:view_reports',
                  'billing:create',
                ]}
              >
                <ProductsInventoryPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/inventory/purchases"
            element={
              <PermissionRoute
                requiredAnyPermissions={['inventory:update_stock', 'inventory:manage_products']}
              >
                <StockInwardPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/inventory/stock-audit"
            element={
              <PermissionRoute
                requiredAnyPermissions={[
                  'inventory:update_stock',
                  'inventory:approve_writeoff',
                  'inventory:view_reports',
                ]}
              >
                <StockAuditPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/customers"
            element={
              <PermissionRoute
                requiredAnyPermissions={[
                  'billing:create',
                  'payments:record',
                  'billing:view_history',
                ]}
              >
                <CustomersPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/collections"
            element={
              <PermissionRoute requiredPermission="payments:record">
                <PaymentCollectionsPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/reports"
            element={
              <PermissionRoute
                requiredAnyPermissions={['reports:export', 'inventory:view_reports']}
              >
                <ReportsAnalyticsPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/staff"
            element={
              <PermissionRoute requiredPermission="admin:staff_settings">
                <StaffManagementPage />
              </PermissionRoute>
            }
          />

          <Route
            path="/settings"
            element={
              <PermissionRoute requiredPermission="admin:staff_settings">
                <SettingsPage />
              </PermissionRoute>
            }
          />
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
