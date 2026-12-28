import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { ModulePlaceholderPage } from '../components/layout/ModulePlaceholderPage';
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
import { DashboardPage } from '../features/dashboard/pages/DashboardPage';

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
                <ModulePlaceholderPage
                  title="New Billing (POS)"
                  icon="receipt_long"
                  description="Unified wholesale and retail point-of-sale billing terminal."
                  phaseLabel="Phase 3"
                />
              </PermissionRoute>
            }
          />

          <Route
            path="/billing/history"
            element={
              <PermissionRoute requiredPermission="billing:view_history">
                <ModulePlaceholderPage
                  title="Billing History"
                  icon="history"
                  description="Searchable invoice history, delivery challan preview, returns, and cancellations."
                  phaseLabel="Phase 3"
                />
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
                <ModulePlaceholderPage
                  title="Products & Inventory"
                  icon="inventory_2"
                  description="Dual-unit product catalog, stock movements, and physical audit reconciliation."
                  phaseLabel="Phase 2"
                />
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
                <ModulePlaceholderPage
                  title="Customers"
                  icon="groups"
                  description="Wholesale and retail customer directory, credit limits, and account statements."
                  phaseLabel="Phase 2"
                />
              </PermissionRoute>
            }
          />

          <Route
            path="/collections"
            element={
              <PermissionRoute requiredPermission="payments:record">
                <ModulePlaceholderPage
                  title="Payment Collections"
                  icon="account_balance_wallet"
                  description="Daily cash and UPI collections, pending dues tracking, and receipt printing."
                  phaseLabel="Phase 4"
                />
              </PermissionRoute>
            }
          />

          <Route
            path="/reports"
            element={
              <PermissionRoute
                requiredAnyPermissions={['reports:export', 'inventory:view_reports']}
              >
                <ModulePlaceholderPage
                  title="Reports & Analytics"
                  icon="bar_chart"
                  description="Sales, collection, outstanding, and inventory analytics with PDF and Excel exports."
                  phaseLabel="Phase 5"
                />
              </PermissionRoute>
            }
          />

          <Route
            path="/staff"
            element={
              <PermissionRoute requiredPermission="admin:staff_settings">
                <ModulePlaceholderPage
                  title="Staff Management"
                  icon="badge"
                  description="Manage operator accounts, roles, and individual permission overrides."
                  phaseLabel="Phase 6"
                />
              </PermissionRoute>
            }
          />

          <Route
            path="/settings"
            element={
              <PermissionRoute requiredPermission="admin:staff_settings">
                <ModulePlaceholderPage
                  title="Settings"
                  icon="settings"
                  description="Business profile, thermal printer, notifications, application defaults, and audit logs."
                  phaseLabel="Phase 6"
                />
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
