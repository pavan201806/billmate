import { useState } from 'react';

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  displayValue: string;
  color: string;
}

interface InteractiveDonutChartProps {
  slices: readonly DonutSlice[];
  centerLabel: string;
  centerValue: string;
  ariaLabel: string;
  onSliceClick?: (slice: DonutSlice) => void;
}

export function InteractiveDonutChart({
  slices,
  centerLabel,
  centerValue,
  ariaLabel,
  onSliceClick,
}: InteractiveDonutChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  const radius = 56;
  const strokeWidth = 20;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const arcs = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const share = total > 0 ? s.value / total : 0;
      const dashLen = share * circumference;
      const offset = cumulativeOffset;
      cumulativeOffset += dashLen;
      return { ...s, share, dashLen, offset };
    });

  const activeSlice = hoveredId ? slices.find((s) => s.id === hoveredId) : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-gutter-lg min-w-0">
      <div className="relative w-40 h-40 shrink-0">
        <svg
          viewBox="0 0 150 150"
          role="img"
          aria-label={ariaLabel}
          className="w-full h-full -rotate-90"
        >
          <circle
            cx="75"
            cy="75"
            r={radius}
            fill="none"
            stroke="#F1F5F9"
            strokeWidth={strokeWidth}
          />
          {arcs.map((arc) => {
            const isHovered = hoveredId === arc.id;
            return (
              <circle
                key={arc.id}
                cx="75"
                cy="75"
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={`${arc.dashLen} ${circumference - arc.dashLen}`}
                strokeDashoffset={-arc.offset}
                className={`transition-all duration-state-change ${onSliceClick ? 'cursor-pointer' : ''}`}
                onMouseEnter={() => setHoveredId(arc.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSliceClick?.(arc)}
                opacity={hoveredId === null || isHovered ? 1 : 0.55}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="font-label text-[11px] text-light-on-surface-variant truncate max-w-full">
            {activeSlice ? activeSlice.label : centerLabel}
          </span>
          <span className="font-headline text-title-md text-light-on-surface tabular-nums truncate max-w-full">
            {activeSlice ? activeSlice.displayValue : centerValue}
          </span>
        </div>
      </div>

      <ul className="flex-1 w-full flex flex-col gap-2 min-w-0">
        {slices.map((s) => {
          const pct = total > 0 ? Math.round((Math.max(0, s.value) / total) * 100) : 0;
          const isHovered = hoveredId === s.id;
          return (
            <li key={s.id}>
              <div
                onMouseEnter={() => setHoveredId(s.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSliceClick?.(s)}
                role={onSliceClick ? 'button' : undefined}
                tabIndex={onSliceClick ? 0 : undefined}
                onKeyDown={(e) => {
                  if (onSliceClick && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSliceClick(s);
                  }
                }}
                className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded transition-colors ${
                  isHovered ? 'bg-light-surface-container-low' : ''
                } ${onSliceClick ? 'cursor-pointer' : ''}`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: s.color }}
                    aria-hidden="true"
                  />
                  <span className="font-label text-label-md text-light-on-surface truncate">
                    {s.label}
                  </span>
                </span>
                <span className="inline-flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="font-label text-label-md text-light-on-surface">
                    {s.displayValue}
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant w-9 text-right">
                    {pct}%
                  </span>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
