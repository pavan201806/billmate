import type { ReactNode } from 'react';
import { AlertBanner } from '../ui/AlertBanner';

export interface ChartLegendItem {
  label: string;
  color: string;
}

interface ChartCardProps {
  title: string;
  description?: string;
  headingId: string;
  legend?: readonly ChartLegendItem[];
  headerRight?: ReactNode;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  isEmpty?: boolean;
  emptyIcon?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function ChartCard({
  title,
  description,
  headingId,
  legend,
  headerRight,
  isLoading = false,
  error = null,
  onRetry,
  isEmpty = false,
  emptyIcon = 'bar_chart',
  emptyTitle = 'No data in this period',
  emptyDescription = 'Try selecting a broader date range.',
  footer,
  className = '',
  children,
}: ChartCardProps) {
  return (
    <section
      aria-labelledby={headingId}
      className={`bg-light-surface border border-light-outline-variant rounded-md p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md min-w-0 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h3 id={headingId} className="font-headline text-headline-sm text-light-on-surface">
            {title}
          </h3>
          {description && (
            <p className="font-body text-body-sm text-light-on-surface-variant">{description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
          {legend && legend.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              {legend.map((item) => (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  {item.label}
                </span>
              ))}
            </div>
          )}
          {headerRight}
        </div>
      </div>

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex-1 min-w-[180px]">
            <AlertBanner variant="error">{error}</AlertBanner>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint"
            >
              Retry
            </button>
          )}
        </div>
      ) : isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="flex-1 min-h-[180px] rounded bg-light-surface-container-low animate-pulse flex items-center justify-center font-body text-body-sm text-light-on-surface-variant"
        >
          Loading chart...
        </div>
      ) : isEmpty ? (
        <div className="flex-1 min-h-[170px] rounded bg-light-surface-container-low border border-dashed border-light-outline-variant flex flex-col items-center justify-center p-gutter-md text-center gap-1">
          <span
            className="material-symbols-outlined text-[26px] text-light-outline"
            aria-hidden="true"
          >
            {emptyIcon}
          </span>
          <p className="font-label text-label-md text-light-on-surface">{emptyTitle}</p>
          <p className="font-body text-body-sm text-light-on-surface-variant">{emptyDescription}</p>
        </div>
      ) : (
        <div className="flex-1 min-w-0">{children}</div>
      )}

      {footer && <div className="pt-gutter-sm border-t border-light-outline-variant">{footer}</div>}
    </section>
  );
}
