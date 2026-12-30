import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { getVisibleNavItems } from '../../config/navigation';
import { useAuthStore } from '../../features/auth/store/useAuthStore';
import { useDashboardViewStore } from '../../features/dashboard/store/useDashboardViewStore';
import { paymentsApi } from '../../features/payments/api/paymentsApi';

interface SidebarProps {
  mobileOpen: boolean;
  collapsed: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
}

export function Sidebar({ mobileOpen, collapsed, onCloseMobile, onToggleCollapse }: SidebarProps) {
  const business = useAuthStore((s) => s.business);
  const permissions = useAuthStore((s) => s.permissions);
  const viewMode = useDashboardViewStore((s) => s.viewMode);
  const session = useAuthStore((s) => s.session);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canViewCollections = hasPermission('payments:record');
  const [outstandingBadge, setOutstandingBadge] = useState<number | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !canViewCollections) {
      setOutstandingBadge(null);
      return;
    }
    let active = true;
    void paymentsApi
      .getCollectionsSummary()
      .then((summary) => {
        if (active) setOutstandingBadge(summary.outstandingInvoiceCount);
      })
      .catch(() => {
        if (active) setOutstandingBadge(null);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, canViewCollections]);

  const navItems = getVisibleNavItems(permissions, viewMode);

  return (
    <>
      {/* Mobile / Tablet Drawer Backdrop */}
      {mobileOpen && (
        <div
          id="sidebar-backdrop"
          className="fixed inset-0 z-30 bg-light-on-surface/40 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        id="app-sidebar"
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-40 bg-light-surface border-r border-light-outline-variant flex flex-col justify-between transition-all duration-surface-enter ease-surface-enter shrink-0 lg:static lg:translate-x-0 print:hidden ${
          mobileOpen ? 'translate-x-0 w-[264px]' : '-translate-x-full w-[264px]'
        } ${collapsed ? 'lg:w-[76px]' : 'lg:w-[248px]'}`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Row */}
          <div className="h-16 px-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm shrink-0">
            <NavLink
              to="/dashboard"
              onClick={onCloseMobile}
              className="flex items-center gap-gutter-sm min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded"
            >
              <span className="w-9 h-9 rounded bg-light-primary-container text-light-on-primary-container inline-flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  storefront
                </span>
              </span>
              {!collapsed && (
                <div className="flex flex-col min-w-0">
                  <span className="font-headline text-title-md text-light-on-surface leading-tight truncate">
                    BillMate
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant leading-tight truncate">
                    {business?.name ?? 'Enterprise Suite'}
                  </span>
                </div>
              )}
            </NavLink>

            {/* Mobile Close */}
            <button
              id="sidebar-close-btn"
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="lg:hidden p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>

            {/* Desktop Collapse Toggle */}
            <button
              id="sidebar-collapse-btn"
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:inline-flex p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {collapsed ? 'chevron_right' : 'chevron_left'}
              </span>
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto p-gutter-sm flex flex-col gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === '/dashboard'}
                onClick={onCloseMobile}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center ${
                    collapsed ? 'lg:justify-center' : 'justify-between'
                  } gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                    isActive
                      ? 'bg-light-primary-tint text-light-on-primary-tint font-semibold'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                  }`
                }
              >
                <span className="flex items-center gap-gutter-sm min-w-0">
                  <span
                    className="material-symbols-outlined text-[20px] shrink-0"
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                </span>
                {(() => {
                  const badgeText =
                    item.id === 'payment-collections' &&
                    outstandingBadge !== null &&
                    outstandingBadge > 0
                      ? String(outstandingBadge)
                      : item.badge;
                  if (!badgeText || collapsed) return null;
                  return (
                    <span
                      className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums shrink-0"
                      title={
                        item.id === 'payment-collections'
                          ? `${badgeText} outstanding invoice(s)`
                          : undefined
                      }
                    >
                      {badgeText}
                    </span>
                  );
                })()}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Bottom Depot / Terminal Status Card */}
        <div className="p-gutter-sm border-t border-light-outline-variant shrink-0">
          {collapsed ? (
            <div
              className="hidden lg:flex items-center justify-center py-2"
              title={`${business?.name ?? 'Business'} • ${session?.deviceLabel ?? 'Active'}`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-success" aria-label="Session active" />
            </div>
          ) : (
            <div className="p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
              <div className="flex flex-col min-w-0">
                <span className="font-label text-label-sm text-light-on-surface truncate">
                  {business?.name ?? 'Active Business'}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                  {business?.code
                    ? `Code: ${business.code}`
                    : (session?.deviceLabel ?? 'Connected')}
                </span>
              </div>
              <span
                className="w-2.5 h-2.5 rounded-full bg-success shrink-0"
                title="Authenticated session active"
                aria-hidden="true"
              />
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
