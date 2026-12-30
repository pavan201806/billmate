import { useState } from 'react';
import { buildAxisTicks, CHART_PALETTE } from './chartFormatters';

export interface BarSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

interface InteractiveBarChartProps {
  labels: string[];
  series: BarSeries[];
  valueFormatter: (value: number) => string;
  axisFormatter: (value: number) => string;
  height?: number;
  ariaLabel: string;
  onBarClick?: (index: number, label: string) => void;
}

export function InteractiveBarChart({
  labels,
  series,
  valueFormatter,
  axisFormatter,
  height = 230,
  ariaLabel,
  onBarClick,
}: InteractiveBarChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 720;
  const padLeft = 64;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const rawMax = series.reduce((max, s) => s.values.reduce((m, v) => (v > m ? v : m), max), 0);
  const ticks = buildAxisTicks(rawMax, 4);
  const maxVal = ticks[ticks.length - 1] || 1;
  const count = Math.max(labels.length, 1);
  const groupW = plotW / count;
  const innerGap = 4;
  const groupPad = Math.max(4, groupW * 0.18);
  const barW = Math.max(
    4,
    Math.min(28, (groupW - groupPad * 2 - innerGap * (series.length - 1)) / series.length),
  );
  const totalBarsW = barW * series.length + innerGap * (series.length - 1);
  const labelStride = labels.length <= 10 ? 1 : Math.ceil(labels.length / 8);

  return (
    <div className="relative w-full min-w-0">
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {ticks.map((tick) => {
          const y = padTop + plotH - (tick / maxVal) * plotH;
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

        {labels.map((label, i) => {
          const gx = padLeft + i * groupW;
          const startX = gx + (groupW - totalBarsW) / 2;
          const isHovered = hoverIdx === i;
          return (
            <g
              key={`${label}-${i}`}
              className={onBarClick ? 'cursor-pointer' : ''}
              onMouseEnter={() => setHoverIdx(i)}
              onClick={() => onBarClick?.(i, label)}
            >
              {/* Subtle column highlight */}
              <rect
                x={gx + 2}
                y={padTop}
                width={Math.max(4, groupW - 4)}
                height={plotH}
                rx="4"
                fill={isHovered ? '#F1F5F9' : 'transparent'}
              />
              {series.map((s, si) => {
                const val = Math.max(0, s.values[i] ?? 0);
                const bh = val > 0 ? Math.max(3, (val / maxVal) * plotH) : 0;
                const bx = startX + si * (barW + innerGap);
                const by = padTop + plotH - bh;
                return (
                  <rect
                    key={`${s.key}-${i}`}
                    x={bx}
                    y={by}
                    width={barW}
                    height={bh}
                    rx="3"
                    fill={s.color}
                    opacity={hoverIdx === null || isHovered ? 1 : 0.65}
                  />
                );
              })}
              {(i % labelStride === 0 || i === labels.length - 1) && (
                <text
                  x={gx + groupW / 2}
                  y={height - 12}
                  textAnchor="middle"
                  fill={isHovered ? '#0F172A' : CHART_PALETTE.axisText}
                  fontWeight={isHovered ? 600 : 400}
                  fontSize="11"
                  fontFamily="Inter, sans-serif"
                >
                  {label.length > 12 ? `${label.slice(0, 11)}…` : label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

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
                    className="w-2 h-2 rounded-sm shrink-0"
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
