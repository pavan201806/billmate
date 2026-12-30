import type { DateRangePreset, ResolvedDateRange, TrendGranularity } from '../types';

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const toDateKeyFromParts = (year: number, monthIndex: number, day: number): string => {
  const date = new Date(year, monthIndex, day);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const parseDateKey = (dateKey: string): Date | null => {
  if (!DATE_KEY_REGEX.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
};

export const getTodayDateKey = (now: Date = new Date()): string =>
  toDateKeyFromParts(now.getFullYear(), now.getMonth(), now.getDate());

export const addDaysToDateKey = (dateKey: string, deltaDays: number): string => {
  const base = parseDateKey(dateKey);
  if (!base) return dateKey;
  return toDateKeyFromParts(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
};

export const formatShortDate = (dateKey: string): string => {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

export const formatDayMonth = (dateKey: string): string => {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
  }).format(date);
};

export const formatMonthYear = (dateKey: string): string => {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey;
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: 'numeric',
  }).format(date);
};

export const countDaysInclusive = (from: string, to: string): number => {
  const start = parseDateKey(from);
  const end = parseDateKey(to);
  if (!start || !end) return 0;
  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return 0;
  return Math.floor(diffMs / 86_400_000) + 1;
};

export const determineGranularity = (from: string, to: string): TrendGranularity => {
  const days = countDaysInclusive(from, to);
  if (days <= 14) return 'day';
  if (days <= 62) return 'week';
  return 'month';
};

export const isDateKeyInRange = (dateKey: string, from: string, to: string): boolean => {
  if (!dateKey || !DATE_KEY_REGEX.test(dateKey)) return false;
  if (from > to) return false;
  return dateKey >= from && dateKey <= to;
};

export const resolveDateRange = (
  preset: DateRangePreset,
  customFrom?: string,
  customTo?: string,
  referenceDateKey: string = getTodayDateKey(),
): ResolvedDateRange => {
  const refDate = parseDateKey(referenceDateKey) ?? new Date();
  const year = refDate.getFullYear();
  const month = refDate.getMonth();

  let from = referenceDateKey;
  let to = referenceDateKey;

  switch (preset) {
    case 'today':
      from = referenceDateKey;
      to = referenceDateKey;
      break;
    case 'last_7_days':
      from = addDaysToDateKey(referenceDateKey, -6);
      to = referenceDateKey;
      break;
    case 'last_30_days':
      from = addDaysToDateKey(referenceDateKey, -29);
      to = referenceDateKey;
      break;
    case 'this_month':
      from = toDateKeyFromParts(year, month, 1);
      to = referenceDateKey;
      break;
    case 'previous_month': {
      const prevStart = toDateKeyFromParts(year, month - 1, 1);
      const prevEnd = toDateKeyFromParts(year, month, 0);
      from = prevStart;
      to = prevEnd;
      break;
    }
    case 'this_year':
      from = toDateKeyFromParts(year, 0, 1);
      to = referenceDateKey;
      break;
    case 'custom': {
      from =
        customFrom && parseDateKey(customFrom) ? customFrom : toDateKeyFromParts(year, month, 1);
      to = customTo && parseDateKey(customTo) ? customTo : referenceDateKey;
      break;
    }
  }

  const label =
    from === to ? formatShortDate(from) : `${formatShortDate(from)} – ${formatShortDate(to)}`;

  return { preset, from, to, label };
};

export const DATE_RANGE_PRESETS: readonly { value: DateRangePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'previous_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'custom', label: 'Custom Range' },
] as const;

export interface TimeBucket {
  key: string;
  label: string;
  dateKeys: string[];
}

/**
 * Generates ordered Daily / Weekly / Monthly buckets covering `[from, to]`.
 * Caps daily buckets cleanly when a range spans more than 366 days.
 */
export const buildTimeBuckets = (
  from: string,
  to: string,
  granularity: TrendGranularity,
): TimeBucket[] => {
  const start = parseDateKey(from);
  const end = parseDateKey(to);
  if (!start || !end || start > end) return [];

  const buckets = new Map<string, TimeBucket>();
  let cursor = from;
  let guard = 0;

  while (cursor <= to && guard < 367) {
    guard += 1;
    let key = cursor;
    let label = formatDayMonth(cursor);

    if (granularity === 'week') {
      const d = parseDateKey(cursor)!;
      const dow = (d.getDay() + 6) % 7; // Monday = 0
      key = addDaysToDateKey(cursor, -dow);
      label = `Wk ${formatDayMonth(key)}`;
    } else if (granularity === 'month') {
      key = cursor.slice(0, 7);
      label = formatMonthYear(`${key}-01`);
    }

    const existing = buckets.get(key);
    if (existing) {
      existing.dateKeys.push(cursor);
    } else {
      buckets.set(key, { key, label, dateKeys: [cursor] });
    }
    cursor = addDaysToDateKey(cursor, 1);
  }

  return Array.from(buckets.values());
};
