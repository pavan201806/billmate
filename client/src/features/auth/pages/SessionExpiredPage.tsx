import { useNavigate, useSearchParams } from 'react-router-dom';
import { AuthCenteredLayout } from '../../../components/layout/AuthCenteredLayout';
import { getSafeNextPath } from '../../../lib/safeRedirect';
import { useAuthStore } from '../store/useAuthStore';

export function SessionExpiredPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const reason = useAuthStore((s) => s.sessionExpiredReason);
  const lastSessionHint = useAuthStore((s) => s.lastSessionHint);
  const clearSessionExpired = useAuthStore((s) => s.clearSessionExpired);

  const description =
    reason === 'revoked'
      ? 'Your counter session was ended for security reasons. Please sign in again to continue.'
      : 'Your counter session timed out after 30 minutes of inactivity to protect store billing and financial data.';

  const handleSignInAgain = () => {
    clearSessionExpired();
    const safeNext = getSafeNextPath(searchParams.get('next'), '/dashboard');
    navigate(`/login?next=${encodeURIComponent(safeNext)}`, { replace: true });
  };

  return (
    <AuthCenteredLayout centeredText>
      <span className="w-12 h-12 rounded-full bg-warning-container text-on-warning-container inline-flex items-center justify-center">
        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
          schedule
        </span>
      </span>

      <div className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-headline-lg text-light-on-surface">Session Expired</h1>
        <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
          {description}
        </p>
      </div>

      {lastSessionHint && (
        <div className="w-full p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Last Signed-in Staff
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface truncate">
            {lastSessionHint.deviceLabel
              ? `${lastSessionHint.username} (${lastSessionHint.deviceLabel})`
              : lastSessionHint.username}
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={handleSignInAgain}
        className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          login
        </span>
        <span>Sign In Again</span>
      </button>

      <span className="font-label text-label-sm text-light-on-surface-variant">
        {lastSessionHint?.businessName ? `BillMate • ${lastSessionHint.businessName}` : 'BillMate'}
      </span>
    </AuthCenteredLayout>
  );
}
