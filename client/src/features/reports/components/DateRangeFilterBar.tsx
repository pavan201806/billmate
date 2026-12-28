import type { DateRangePreset, ResolvedDateRange } from '../types';
import { DATE_RANGE_PRESETS } from '../utils/dateRangeUtils';

interface DateRangeFilterBarProps {
  preset: DateRangePreset;
  customFrom: string;
  customTo: string;
  resolvedRange: ResolvedDateRange;
  onPresetChange: (preset: DateRangePreset) => void;
  onCustomFromChange: (value: string) => void;
  onCustomToChange: (value: string) => void;
}

export function DateRangeFilterBar({
  preset,
  customFrom,
  customTo,
  resolvedRange,
  onPresetChange,
  onCustomFromChange,
  onCustomToChange,
}: DateRangeFilterBarProps) {
  const isCustomInvalid = preset === 'custom' && customFrom && customTo && customFrom > customTo;

  return (
    <section
      aria-label="Report date range filter"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-sm shadow-sm flex flex-col gap-gutter-sm print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Quick date range presets"
        >
          {DATE_RANGE_PRESETS.map((option) => {
            const active = preset === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onPresetChange(option.value)}
                className={`px-gutter-md py-1.5 rounded font-label text-label-md whitespace-nowrap transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                  active
                    ? 'bg-light-primary-tint text-light-on-primary-tint'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <span
          data-testid="active-date-range-label"
          className="px-gutter-sm font-mono text-mono-sm text-light-on-surface-variant tabular-nums"
        >
          {resolvedRange.label}
        </span>
      </div>

      {preset === 'custom' && (
        <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap items-end gap-gutter-md px-gutter-xs">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="report-custom-from"
              className="font-label text-label-sm text-light-on-surface-variant"
            >
              From Date
            </label>
            <input
              id="report-custom-from"
              type="date"
              value={customFrom}
              onChange={(e) => onCustomFromChange(e.target.value)}
              className="px-gutter-sm py-1.5 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="report-custom-to"
              className="font-label text-label-sm text-light-on-surface-variant"
            >
              To Date
            </label>
            <input
              id="report-custom-to"
              type="date"
              value={customTo}
              onChange={(e) => onCustomToChange(e.target.value)}
              className="px-gutter-sm py-1.5 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            />
          </div>

          {isCustomInvalid && (
            <p role="alert" className="font-body text-body-sm text-light-error pb-1.5">
              Start date cannot be after end date.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
