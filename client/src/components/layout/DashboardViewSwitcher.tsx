import { useEffect, useRef, useState } from 'react';
import {
  DASHBOARD_VIEW_OPTIONS,
  getDashboardViewOption,
  useDashboardViewStore,
} from '../../features/dashboard/store/useDashboardViewStore';

export function DashboardViewSwitcher() {
  const viewMode = useDashboardViewStore((s) => s.viewMode);
  const setViewMode = useDashboardViewStore((s) => s.setViewMode);

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const current = getDashboardViewOption(viewMode);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        id="dashboard-role-switcher-btn"
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Dashboard view: ${current.label}. Switch view`}
        className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded bg-light-surface-container-low border border-light-outline-variant hover:border-light-primary hover:bg-light-surface text-light-on-surface transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
      >
        <span
          className="material-symbols-outlined text-[18px] text-light-primary shrink-0"
          aria-hidden="true"
        >
          {current.icon}
        </span>
        <span className="hidden lg:inline font-label text-label-sm text-light-on-surface-variant">
          View:
        </span>
        <span className="hidden sm:inline font-label text-label-md text-light-on-surface">
          {current.label}
        </span>
        <span className="sm:hidden font-label text-label-sm text-light-on-surface">
          {current.shortLabel}
        </span>
        <span
          className="material-symbols-outlined text-[16px] text-light-on-surface-variant shrink-0"
          aria-hidden="true"
        >
          expand_more
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Switch dashboard view"
          className="absolute right-0 mt-2 w-64 bg-light-surface border border-light-outline-variant rounded-md shadow-md py-1.5 z-50"
        >
          <div className="px-gutter-md py-1.5 border-b border-light-outline-variant">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wide">
              Dashboard View
            </span>
          </div>

          <div className="py-1 flex flex-col">
            {DASHBOARD_VIEW_OPTIONS.map((option) => {
              const selected = option.value === viewMode;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    setViewMode(option.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-start gap-gutter-sm px-gutter-md py-2 text-left transition-colors duration-state-change focus-visible:outline-none focus-visible:bg-light-surface-container-low ${
                    selected
                      ? 'bg-light-primary-tint text-light-on-primary-tint'
                      : 'text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[18px] mt-0.5 shrink-0 ${
                      selected ? 'text-light-on-primary-tint' : 'text-light-on-surface-variant'
                    }`}
                    aria-hidden="true"
                  >
                    {option.icon}
                  </span>
                  <span className="flex flex-col flex-1 min-w-0">
                    <span className="font-label text-label-md leading-tight">{option.label}</span>
                    <span
                      className={`font-body text-body-sm leading-snug ${
                        selected ? 'text-light-on-primary-tint/85' : 'text-light-on-surface-variant'
                      }`}
                    >
                      {option.description}
                    </span>
                  </span>
                  {selected && (
                    <span
                      className="material-symbols-outlined text-[18px] mt-0.5 shrink-0"
                      aria-hidden="true"
                    >
                      check
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="px-gutter-md pt-1.5 pb-1 border-t border-light-outline-variant">
            <span className="font-body text-[11px] text-light-on-surface-variant block">
              Changes dashboard layout &amp; menu only. Account permissions remain unchanged.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
