import { useState } from 'react';
import { buildAxisTicks, CHART_PALETTE } from './chartFormatters';

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
  fillArea?: boolean;
}

interface InteractiveLineChartProps {
  labels: string[];
  series: LineSeries[];
  valueFormatter: (value: number) => string;
  axisFormatter: (value: number) => string;
  height?: number;
  ariaLabel: string;
  onPointClick?: (index: number, label: string) => void;
}

export function InteractiveLineChart({
  labels,
  series,
  valueFormatter,
  axisFormatter,
  height = 240,
  ariaLabel,
  onPointClick,
}: InteractiveLineChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 760;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const rawMax = series.reduce((max, s) => s.values.reduce((m, v) => (v > m ? v : m), max), 0);
  const ticks = buildAxisTicks(rawMax, 4);
  const maxVal = ticks[ticks.length - 1] || 1;
  const count = labels.length;

  const getX = (i: number): number =>
    count <= 1 ? padLeft + plotW / 2 : padLeft + (i / (count - 1)) * plotW;
  const getY = (val: number): number =>
    padTop + plotH - Math.max(0, Math.min(1, val / maxVal)) * plotH;

  // Limit X-axis labels cleanly when there are many buckets
  const labelStride = count <= 10 ? 1 : Math.ceil(count / 8);

  return (
    <div className="relative w-full min-w-0">
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal gridlines + Y-axis labels */}
        {ticks.map((tick) => {
          const y = getY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={CHART_PALETTE.grid}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill={CHART_PALETTE.axisText}
                fontSize="11"
                fontFamily="Inter, sans-serif"
              >
                {axisFormatter(tick)}
              </text>
            </g>
          );
        })}

        {/* Hover guide line */}
        {hoverIdx !== null && count > 0 && (
          <line
            x1={getX(hoverIdx)}
            y1={padTop}
            x2={getX(hoverIdx)}
            y2={padTop + plotH}
            stroke={CHART_PALETTE.slate}
            strokeOpacity="0.35"
            strokeDasharray="4 3"
          />
        )}

        {/* Series areas and lines */}
        {series.map((s) => {
          if (s.values.length === 0) return null;
          const points = s.values.map((v, i) => `${getX(i).toFixed(1)},${getY(v).toFixed(1)}`);
          const linePath = `M ${points.join(' L ')}`;
          const areaPath =
            s.fillArea && count > 0
              ? `${linePath} L ${getX(count - 1).toFixed(1)},${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
              : null;

          return (
            <g key={s.key}>
              {areaPath && <path d={areaPath} fill={s.color} fillOpacity="0.09" />}
              <path
                d={linePath}
                fill="none"
                stroke={s.color}
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {s.values.map((v, i) => {
                const isActive = hoverIdx === i;
                return (
                  <circle
                    key={`${s.key}-${labels[i]}`}
                    cx={getX(i)}
                    cy={getY(v)}
                    r={isActive ? 5 : count <= 14 ? 3 : 0}
                    fill={isActive ? s.color : '#FFFFFF'}
                    stroke={s.color}
                    strokeWidth="2"
                  />
                );
              })}
            </g>
          );
        })}

        {/* X-axis labels */}
        {labels.map((label, i) => {
          if (i % labelStride !== 0 && i !== count - 1) return null;
          return (
            <text
              key={`${label}-${i}`}
              x={getX(i)}
              y={height - 10}
              textAnchor={i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle'}
              fill={CHART_PALETTE.axisText}
              fontSize="11"
              fontFamily="Inter, sans-serif"
            >
              {label}
            </text>
          );
        })}

        {/* Invisible interactive hit zones */}
        {labels.map((label, i) => {
          const stepW = count <= 1 ? plotW : plotW / (count - 1);
          const x = count <= 1 ? padLeft : Math.max(padLeft, getX(i) - stepW / 2);
          const w = count <= 1 ? plotW : Math.min(stepW, width - padRight - x);
          return (
            <rect
              key={`hit-${label}-${i}`}
              x={x}
              y={padTop}
              width={Math.max(4, w)}
              height={plotH}
              fill="transparent"
              className={onPointClick ? 'cursor-pointer' : ''}
              onMouseEnter={() => setHoverIdx(i)}
              onFocus={() => setHoverIdx(i)}
              onBlur={() => setHoverIdx(null)}
              onClick={() => onPointClick?.(i, label)}
              tabIndex={onPointClick ? 0 : -1}
              aria-label={`${label}: ${series
                .map((s) => `${s.label} ${valueFormatter(s.values[i] ?? 0)}`)
                .join(', ')}`}
            />
          );
        })}
      </svg>

      {/* Interactive Tooltip */}
      {hoverIdx !== null && labels[hoverIdx] !== undefined && (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-2 right-2 bg-light-inverse-surface text-light-inverse-on-surface rounded px-3 py-2 shadow-md text-xs z-20 min-w-[160px]"
        >
          <div className="font-label font-semibold mb-1">{labels[hoverIdx]}</div>
          <div className="flex flex-col gap-0.5">
            {series.map((s) => (
              <div key={s.key} className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 opacity-90">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.label}
                </span>
                <span className="font-mono tabular-nums font-semibold">
                  {valueFormatter(s.values[hoverIdx] ?? 0)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
