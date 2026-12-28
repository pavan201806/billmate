import { Link } from 'react-router-dom';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatInvoiceDateTime } from '../../billing-history/utils/billingHistoryUtils';

/**
 * Safe account & session summary reusing the existing /account/change-password workflow.
 * Never duplicates the Change Password form or displays any auth tokens.
 */
export function AccountSecurityPanel() {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const session = useAuthStore((s) => s.session);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
      {/* Password Management (reuses existing Change Password route) */}
      <section
        aria-labelledby="account-password-heading"
        className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs">
          <h2
            id="account-password-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Password &amp; Sign-In Security
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Use the dedicated BillMate Change Password screen to update your password securely
            against the authentication API.
          </p>
        </div>

        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col min-w-0">
            <span className="font-label text-label-md text-light-on-surface truncate">
              {user?.fullName ?? 'Signed-in staff'}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
              @{user?.username ?? '—'} {role ? `• ${role.key}` : ''}
            </span>
          </div>
          <span className="px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0">
            Authenticated
          </span>
        </div>

        <div className="flex justify-end">
          <Link
            to="/account/change-password"
            className="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              lock_reset
            </span>
            <span>Change Password</span>
          </Link>
        </div>
      </section>

      {/* Current Session Summary (no tokens or revocation of mock staff sessions) */}
      <section
        aria-labelledby="current-session-heading"
        className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs">
          <h2
            id="current-session-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Current Terminal Session
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Metadata for your active session. Multi-staff session revocation and full audit logs
            require backend admin endpoints.
          </p>
        </div>

        <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col min-w-0">
            <span className="font-title text-title-md text-light-on-surface truncate">
              {session?.deviceLabel ?? 'Current Browser Session'}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Last active:{' '}
              {session?.lastActiveAt ? formatInvoiceDateTime(session.lastActiveAt) : 'Active now'}
            </span>
          </div>
          <span className="px-gutter-sm py-0.5 rounded-full bg-info-container text-on-info-container font-label text-label-sm shrink-0">
            Current
          </span>
        </div>

        <p className="font-body text-body-sm text-light-on-surface-variant">
          Tokens, refresh cookies, and session secrets are kept protected and never exposed here.
        </p>
      </section>
    </div>
  );
}
