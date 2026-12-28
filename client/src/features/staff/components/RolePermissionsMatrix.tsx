import {
  PERMISSION_LABELS,
  ROLE_BADGE_CLASSES,
  ROLE_LABELS,
  ROLE_MATRIX_CARDS,
  ROLE_TAGLINES,
  roleHasDefaultPermission,
} from '../constants/rolePermissions';

/**
 * Read-only visualization of canonical BillMate roles and backend permission codes.
 * Backend RBAC remains authoritative; live role-permission editing is deferred.
 */
export function RolePermissionsMatrix() {
  return (
    <section
      aria-labelledby="role-matrix-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h2
            id="role-matrix-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Role-Based Access &amp; Canonical Permissions
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Effective capabilities defined by BillMate backend RBAC for each staff role.
          </p>
        </div>
        <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
          Read-only view
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md">
        {ROLE_MATRIX_CARDS.map((card) => (
          <div
            key={card.role}
            className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-gutter-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-title text-title-md text-light-on-surface">
                {ROLE_LABELS[card.role]}
              </span>
              <span
                className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${ROLE_BADGE_CLASSES[card.role]}`}
              >
                {ROLE_TAGLINES[card.role]}
              </span>
            </div>

            <ul className="flex flex-col gap-1.5">
              {card.permissions.map((perm) => {
                const enabled = roleHasDefaultPermission(card.role, perm);
                return (
                  <li key={perm} className="flex items-center justify-between gap-2 py-1">
                    <div className="flex flex-col min-w-0">
                      <span
                        className={`font-body text-body-sm ${
                          enabled ? 'text-light-on-surface' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {PERMISSION_LABELS[perm]}
                      </span>
                      <span className="font-mono text-mono-sm text-light-outline truncate">
                        {perm}
                      </span>
                    </div>
                    <span
                      aria-label={enabled ? 'Enabled by default' : 'Override required'}
                      className={`w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 ${
                        enabled
                          ? 'bg-light-primary-container text-light-on-primary-container'
                          : 'border border-light-outline-variant bg-light-surface text-light-outline'
                      }`}
                    >
                      {enabled && (
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          check
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <p className="font-body text-body-sm text-light-on-surface-variant">
        Role permission overrides are enforced by the backend and cannot be modified from this
        frontend-only prototype.
      </p>
    </section>
  );
}
