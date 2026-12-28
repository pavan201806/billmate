import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { getSafeNextPath } from '../../../lib/safeRedirect';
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
