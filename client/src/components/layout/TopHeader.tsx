import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getPageTitleByPath } from '../../config/navigation';
import { useAuthStore } from '../../features/auth/store/useAuthStore';
import { DashboardViewSwitcher } from './DashboardViewSwitcher';

interface TopHeaderProps {
  onOpenMobileMenu: () => void;
}

const getInitials = (fullName: string | undefined): string => {
  if (!fullName) return 'U';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const formatDisplayDate = (): string => {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return '';
  }
};

export function TopHeader({ onOpenMobileMenu }: TopHeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const business = useAuthStore((s) => s.business);
  const role = useAuthStore((s) => s.role);
  const logout = useAuthStore((s) => s.logout);
  const isLoading = useAuthStore((s) => s.isLoading);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const pageTitle = getPageTitleByPath(location.pathname);
  const initials = getInitials(user?.fullName);
  const todayLabel = formatDisplayDate();

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-20 h-16 bg-light-surface border-b border-light-outline-variant px-gutter-md lg:px-gutter-xl flex items-center justify-between gap-gutter-md shrink-0 print:hidden">
      {/* Left: Hamburger + Breadcrumb / Page Title */}
      <div className="flex items-center gap-gutter-sm min-w-0">
        <button
          id="sidebar-open-btn"
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0"
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            menu
          </span>
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-gutter-xs min-w-0">
          <span className="hidden sm:inline font-label text-label-md text-light-on-surface-variant truncate">
            {business?.name ?? 'BillMate'}
          </span>
          <span
            className="hidden sm:inline material-symbols-outlined text-[16px] text-light-outline"
            aria-hidden="true"
          >
            chevron_right
          </span>
          <span className="font-headline text-title-md text-light-on-surface truncate">
            {pageTitle}
          </span>
        </nav>
      </div>

      {/* Right: Role View Switcher + Date Badge + Account Dropdown */}
      <div className="flex items-center gap-gutter-sm shrink-0">
        <DashboardViewSwitcher />

        {todayLabel && (
          <div className="hidden md:inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              calendar_today
            </span>
            <span className="font-label text-label-md tabular-nums whitespace-nowrap">
              {todayLabel}
            </span>
          </div>
        )}

        <div className="relative" ref={menuRef}>
          <button
            id="account-menu-btn"
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={`Account menu for ${user?.fullName ?? 'staff user'}`}
            className="inline-flex items-center gap-gutter-sm px-2 py-1.5 rounded hover:bg-light-surface-container-low transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="w-8 h-8 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm inline-flex items-center justify-center shrink-0">
              {initials}
            </span>
            <div className="hidden sm:flex flex-col items-start min-w-0">
              <span className="font-label text-label-md text-light-on-surface leading-tight truncate max-w-[140px]">
                {user?.fullName ?? 'Staff Member'}
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant leading-tight truncate max-w-[140px]">
                {role?.name ?? role?.key ?? 'Staff'}
              </span>
            </div>
            <span
              className="material-symbols-outlined text-[18px] text-light-on-surface-variant"
              aria-hidden="true"
            >
              expand_more
            </span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Account actions"
              className="absolute right-0 mt-2 w-60 bg-light-surface border border-light-outline-variant rounded-md shadow-md py-1.5 z-50"
            >
              <div className="px-gutter-md py-gutter-sm border-b border-light-outline-variant flex flex-col gap-0.5">
                <span className="font-label text-label-lg text-light-on-surface truncate">
                  {user?.fullName}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
                  @{user?.username}
                </span>
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  {role && (
                    <span className="px-2 py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm">
                      {role.key}
                    </span>
                  )}
                  {business && (
                    <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm truncate max-w-[130px]">
                      {business.code}
                    </span>
                  )}
                </div>
              </div>

              <Link
                to="/account/change-password"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-gutter-sm px-gutter-md py-2 text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md focus-visible:outline-none focus-visible:bg-light-surface-container-low"
              >
                <span
                  className="material-symbols-outlined text-[18px] text-light-on-surface-variant"
                  aria-hidden="true"
                >
                  lock_reset
                </span>
                <span>Change Password</span>
              </Link>

              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                disabled={isLoading}
                className="w-full flex items-center gap-gutter-sm px-gutter-md py-2 text-light-error hover:bg-light-error-container font-label text-label-md focus-visible:outline-none focus-visible:bg-light-error-container disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  logout
                </span>
                <span>{isLoading ? 'Signing out...' : 'Sign Out'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
