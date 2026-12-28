import type { DashboardKpiItem, KpiBadgeTone } from '../data/mockDashboardData';

const BADGE_TONE_CLASSES: Record<KpiBadgeTone, string> = {
  success: 'bg-success-container text-on-success-container',
  info: 'bg-info-container text-on-info-container',
  warning: 'bg-warning-container text-on-warning-container',
  neutral: 'bg-light-secondary-container text-light-on-secondary-container',
};

interface KpiStatCardProps {
  item: DashboardKpiItem;
}

export function KpiStatCard({ item }: KpiStatCardProps) {
  return (
    <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-sm min-w-0">
      <div className="flex items-start justify-between gap-gutter-sm">
        <span className="font-label text-label-md text-light-on-surface-variant leading-snug">
          {item.label}
        </span>
        <span
          className={`w-8 h-8 rounded inline-flex items-center justify-center shrink-0 ${item.iconTone}`}
          aria-hidden="true"
        >
          <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
        </span>
      </div>

      <div className="flex flex-wrap items-baseline gap-gutter-sm min-w-0">
        <span className="font-headline text-headline-lg text-light-on-surface tabular-nums truncate">
          {item.value}
        </span>
        <span
          className={`px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums whitespace-nowrap ${BADGE_TONE_CLASSES[item.badgeTone]}`}
        >
          {item.badge}
        </span>
      </div>

      <span className="font-body text-body-sm text-light-on-surface-variant truncate">
        {item.subtitle}
      </span>
    </article>
  );
}
