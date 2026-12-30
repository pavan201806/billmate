import { CHART_PALETTE } from './chartFormatters';

export interface HorizontalBarItem {
  id: string;
  label: string;
  subLabel?: string;
  value: number;
  displayValue: string;
  secondaryValue?: string;
  color?: string;
  badge?: string;
}

interface HorizontalBarChartProps {
  items: readonly HorizontalBarItem[];
  defaultColor?: string;
  showRank?: boolean;
  onItemClick?: (item: HorizontalBarItem) => void;
  ariaLabel: string;
}

export function HorizontalBarChart({
  items,
  defaultColor = CHART_PALETTE.primary,
  showRank = false,
  onItemClick,
  ariaLabel,
}: HorizontalBarChartProps) {
  const maxVal = items.reduce((m, item) => (item.value > m ? item.value : m), 0);

  return (
    <ul aria-label={ariaLabel} className="flex flex-col gap-2.5">
      {items.map((item, idx) => {
        const pct = maxVal > 0 ? Math.max(2, Math.round((item.value / maxVal) * 100)) : 0;
        const barColor = item.color ?? defaultColor;
        const content = (
          <div className="flex flex-col gap-1 w-full">
            <div className="flex items-center justify-between gap-2 text-left">
              <div className="flex items-center gap-2 min-w-0">
                {showRank && (
                  <span className="w-5 h-5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-[11px] inline-flex items-center justify-center shrink-0 tabular-nums">
                    {idx + 1}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-label text-label-md text-light-on-surface truncate">
                      {item.label}
                    </span>
                    {item.badge && (
                      <span className="px-1.5 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container font-label text-[10px] shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  {item.subLabel && (
                    <span className="font-mono text-[11px] text-light-on-surface-variant block truncate">
                      {item.subLabel}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="font-label text-label-md text-light-on-surface tabular-nums block">
                  {item.displayValue}
                </span>
                {item.secondaryValue && (
                  <span className="font-body text-[11px] text-light-on-surface-variant tabular-nums block">
                    {item.secondaryValue}
                  </span>
                )}
              </div>
            </div>
            <div className="w-full h-2.5 rounded-full bg-light-surface-container overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-surface-enter"
                style={{ width: `${item.value > 0 ? pct : 0}%`, backgroundColor: barColor }}
                aria-hidden="true"
              />
            </div>
          </div>
        );

        return (
          <li key={item.id}>
            {onItemClick ? (
              <button
                type="button"
                onClick={() => onItemClick(item)}
                title={`${item.label}: ${item.displayValue}${item.secondaryValue ? ` (${item.secondaryValue})` : ''}`}
                className="w-full p-1.5 -m-1.5 rounded hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors"
              >
                {content}
              </button>
            ) : (
              <div
                title={`${item.label}: ${item.displayValue}${item.secondaryValue ? ` (${item.secondaryValue})` : ''}`}
              >
                {content}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
