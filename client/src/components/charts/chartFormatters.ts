import { formatPaiseToINR } from '../../features/billing/utils/billingCalculations';

/** Compact Indian Rupee label for chart axes and bar badges (₹1.2L, ₹45k, ₹850). */
export const formatCompactINR = (paise: number): string => {
  const abs = Math.abs(Math.round(paise)) / 100;
  const sign = paise < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(2)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(abs >= 1_000_000 ? 1 : 2)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}${formatPaiseToINR(Math.abs(Math.round(paise)))}`;
};

/** Compact numeric formatter for quantity axes. */
export const formatCompactQty = (qty: number): string => {
  const abs = Math.abs(qty);
  const sign = qty < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(0)}k`;
  return new Intl.NumberFormat('en-IN').format(qty);
};

/** Generates 4 evenly spaced nice axis ticks from 0 up to >= maxValue. */
export const buildNiceMax = (rawMax: number): number => {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 0;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let nice = 10;
  if (normalized <= 1) nice = 1;
  else if (normalized <= 2) nice = 2;
  else if (normalized <= 5) nice = 5;
  return nice * magnitude;
};

export const buildAxisTicks = (maxValue: number, count = 4): number[] => {
  const niceMax = buildNiceMax(maxValue);
  if (niceMax <= 0) return [0];
  const step = niceMax / count;
  return Array.from({ length: count + 1 }, (_, i) => Math.round(step * i));
};

export const CHART_PALETTE = {
  primary: '#4F46E5',
  primaryDeep: '#3525CD',
  success: '#059669',
  warning: '#D97706',
  error: '#DC2626',
  tertiary: '#0284C7',
  info: '#2563EB',
  slate: '#64748B',
  grid: '#E2E8F0',
  axisText: '#64748B',
} as const;

export const SERIES_COLORS: readonly string[] = [
  '#4F46E5',
  '#059669',
  '#0284C7',
  '#D97706',
  '#DC2626',
  '#64748B',
];
