import { Link, useNavigate } from 'react-router-dom';
import { AuthCenteredLayout } from '../../../components/layout/AuthCenteredLayout';
import { BrandHeader } from '../../../components/ui/BrandHeader';
import { useAuthStore } from '../store/useAuthStore';

/**
 * Minimal authenticated landing placeholder for verifying protected routes and auth flows.
 * The real Dashboard screen will be implemented in a later phase.
 */
export function AuthenticatedPlaceholderPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const business = useAuthStore((s) => s.business);
  const role = useAuthStore((s) => s.role);
  const permissions = useAuthStore((s) => s.permissions);
  const logout = useAuthStore((s) => s.logout);
  const isLoading = useAuthStore((s) => s.isLoading);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <AuthCenteredLayout>
      <BrandHeader
        subtitle={business?.name ?? 'Authenticated'}
        rightSlot={
          role ? (
            <span className="px-gutter-sm py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm">
              {role.key}
            </span>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-md text-light-on-surface">
          Signed in as {user?.fullName}
        </h1>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Authentication is active. Dashboard and business modules are scheduled for upcoming
          phases.
        </p>
      </div>

      <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
        <span className="font-label text-label-sm text-light-on-surface-variant">
          Effective Permissions ({permissions.length})
        </span>
        <span className="font-mono text-mono-sm text-light-on-surface break-words">
          {permissions.join(', ') || 'None'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-gutter-sm">
        <Link
          to="/account/change-password"
          className="inline-flex items-center justify-center px-gutter-md py-2.5 rounded bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg whitespace-nowrap"
        >
          Change Password
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          disabled={isLoading}
          className="inline-flex items-center justify-center px-gutter-md py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg whitespace-nowrap disabled:opacity-60"
        >
          {isLoading ? 'Signing out...' : 'Sign Out'}
        </button>
      </div>
    </AuthCenteredLayout>
  );
}
