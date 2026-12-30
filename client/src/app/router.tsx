import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import {
  PermissionRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from '../features/auth/components/RouteGuards';

const ChangePasswordPage = lazy(() =>
  import('../features/auth/pages/ChangePasswordPage').then((m) => ({
    default: m.ChangePasswordPage,
  })),
);
const ForgotPasswordPage = lazy(() =>
  import('../features/auth/pages/ForgotPasswordPage').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const LoginPage = lazy(() =>
  import('../features/auth/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const ResetPasswordPage = lazy(() =>
  import('../features/auth/pages/ResetPasswordPage').then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const SessionExpiredPage = lazy(() =>
  import('../features/auth/pages/SessionExpiredPage').then((m) => ({
    default: m.SessionExpiredPage,
  })),
);
const BillingHistoryPage = lazy(() =>
  import('../features/billing-history/pages/BillingHistoryPage').then((m) => ({
    default: m.BillingHistoryPage,
  })),
);
const NewBillingPage = lazy(() =>
  import('../features/billing/pages/NewBillingPage').then((m) => ({
    default: m.NewBillingPage,
  })),
);
const CustomersPage = lazy(() =>
  import('../features/customers/pages/CustomersPage').then((m) => ({
    default: m.CustomersPage,
  })),
);
const BeatsPage = lazy(() =>
  import('../features/beats/pages/BeatsPage').then((m) => ({
    default: m.BeatsPage,
  })),
);
const BeatDetailPage = lazy(() =>
  import('../features/beats/pages/BeatDetailPage').then((m) => ({
    default: m.BeatDetailPage,
  })),
);
const DashboardPage = lazy(() =>
  import('../features/dashboard/pages/DashboardPage').then((m) => ({
    default: m.DashboardPage,
  })),
);
const DailyStockRegisterPage = lazy(() =>
  import('../features/dashboard/pages/DailyStockRegisterPage').then((m) => ({
    default: m.DailyStockRegisterPage,
  })),
);
const PaymentCollectionsPage = lazy(() =>
  import('../features/payments/pages/PaymentCollectionsPage').then((m) => ({
    default: m.PaymentCollectionsPage,
  })),
);
const ProductsInventoryPage = lazy(() =>
  import('../features/products/pages/ProductsInventoryPage').then((m) => ({
    default: m.ProductsInventoryPage,
  })),
);
const StockInwardPage = lazy(() =>
  import('../features/purchases/pages/StockInwardPage').then((m) => ({
    default: m.StockInwardPage,
  })),
);
const ReportsAnalyticsPage = lazy(() =>
  import('../features/reports/pages/ReportsAnalyticsPage').then((m) => ({
    default: m.ReportsAnalyticsPage,
  })),
);
const SalesReturnsPage = lazy(() =>
  import('../features/returns/pages/SalesReturnsPage').then((m) => ({
    default: m.SalesReturnsPage,
  })),
);
const StockAuditPage = lazy(() =>
  import('../features/stock-audit/pages/StockAuditPage').then((m) => ({
    default: m.StockAuditPage,
  })),
);
const SettingsPage = lazy(() =>
  import('../features/staff/pages/SettingsPage').then((m) => ({
    default: m.SettingsPage,
  })),
);
const StaffManagementPage = lazy(() =>
  import('../features/staff/pages/StaffManagementPage').then((m) => ({
    default: m.StaffManagementPage,
  })),
);

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[240px] w-full items-center justify-center p-gutter-lg font-body text-body-sm text-light-on-surface-variant"
    >
      Loading view...
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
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
              path="/inventory/daily-register"
              element={
                <PermissionRoute
                  requiredAnyPermissions={[
                    'inventory:view_reports',
                    'reports:export',
                    'billing:view_history',
                    'billing:create',
                  ]}
                >
                  <DailyStockRegisterPage />
                </PermissionRoute>
              }
            />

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
              path="/beats"
              element={
                <PermissionRoute
                  requiredAnyPermissions={[
                    'billing:create',
                    'payments:record',
                    'billing:view_history',
                    'reports:export',
                  ]}
                >
                  <BeatsPage />
                </PermissionRoute>
              }
            />

            <Route
              path="/beats/:beatId"
              element={
                <PermissionRoute
                  requiredAnyPermissions={[
                    'billing:create',
                    'payments:record',
                    'billing:view_history',
                    'reports:export',
                  ]}
                >
                  <BeatDetailPage />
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
    </Suspense>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
