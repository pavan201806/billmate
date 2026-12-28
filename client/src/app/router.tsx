import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from '../features/auth/components/RouteGuards';
import { AuthenticatedPlaceholderPage } from '../features/auth/pages/AuthenticatedPlaceholderPage';
import { ChangePasswordPage } from '../features/auth/pages/ChangePasswordPage';
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage';
import { SessionExpiredPage } from '../features/auth/pages/SessionExpiredPage';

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
        <Route path="/dashboard" element={<AuthenticatedPlaceholderPage />} />
        <Route path="/account/change-password" element={<ChangePasswordPage />} />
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
