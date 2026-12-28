import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { canAccessNavItem } from '../../../config/navigation';
import { getSafeNextPath } from '../../../lib/safeRedirect';
import type { PermissionCode } from '../../../types/auth';
import { useAuthStore } from '../store/useAuthStore';

export function AuthInitializingGate() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-light-background p-gutter-md">
      <div
        className="flex items-center gap-gutter-sm text-light-on-surface-variant"
        role="status"
        aria-live="polite"
      >
        <span
          className="material-symbols-outlined text-[20px] animate-spin text-light-primary"
          aria-hidden="true"
        >
          progress_activity
        </span>
        <span className="font-label text-label-lg">Verifying session…</span>
      </div>
    </main>
  );
}

export function ProtectedRoute() {
  const location = useLocation();
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const sessionExpired = useAuthStore((s) => s.sessionExpired);

  if (!isInitialized) {
    return <AuthInitializingGate />;
  }

  if (sessionExpired) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/session-expired?next=${next}`} replace />;
  }

  if (!isAuthenticated) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  return <Outlet />;
}

export function PublicOnlyRoute() {
  const location = useLocation();
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  if (!isInitialized) {
    return <AuthInitializingGate />;
  }

  if (isAuthenticated) {
    const params = new URLSearchParams(location.search);
    return <Navigate to={getSafeNextPath(params.get('next'))} replace />;
  }

  return <Outlet />;
}

interface PermissionRouteProps {
  requiredPermission?: PermissionCode;
  requiredAnyPermissions?: readonly PermissionCode[];
  children: React.ReactNode;
}

export function PermissionRoute({
  requiredPermission,
  requiredAnyPermissions,
  children,
}: PermissionRouteProps) {
  const permissions = useAuthStore((s) => s.permissions);
  const allowed = canAccessNavItem(permissions, { requiredPermission, requiredAnyPermissions });

  if (!allowed) {
    return (
      <div className="p-gutter-md lg:p-gutter-xl max-w-xl">
        <div
          role="alert"
          className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-xl shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="flex items-center gap-gutter-sm text-light-error">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              gpp_maybe
            </span>
            <h1 className="font-headline text-headline-sm text-light-on-surface">
              Access Restricted
            </h1>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Your current staff role does not have permission to view this section. Contact your
            business administrator if you need access.
          </p>
          <Link
            to="/dashboard"
            className="self-start inline-flex items-center gap-1 px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
