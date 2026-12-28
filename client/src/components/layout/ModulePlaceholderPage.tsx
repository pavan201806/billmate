import { Link } from 'react-router-dom';
import { PageContainer } from './PageContainer';
import { PageHeader } from './PageHeader';

interface ModulePlaceholderPageProps {
  title: string;
  icon: string;
  description: string;
  phaseLabel: string;
}

export function ModulePlaceholderPage({
  title,
  icon,
  description,
  phaseLabel,
}: ModulePlaceholderPageProps) {
  return (
    <PageContainer>
      <PageHeader title={title} subtitle={description} />

      <section
        aria-label={`${title} module status`}
        className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-xl shadow-sm flex flex-col items-start gap-gutter-md max-w-2xl"
      >
        <div className="flex items-center gap-gutter-sm">
          <span className="w-10 h-10 rounded bg-light-primary-tint text-light-on-primary-tint inline-flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              {icon}
            </span>
          </span>
          <div className="flex flex-col">
            <span className="font-headline text-headline-sm text-light-on-surface">
              Module not implemented yet
            </span>
            <span className="font-label text-label-sm text-light-on-surface-variant">
              Scheduled for {phaseLabel}
            </span>
          </div>
        </div>

        <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
          The navigation route and permission guards for <strong>{title}</strong> are wired inside
          the BillMate application shell. Operational screens and backend APIs will be added in{' '}
          {phaseLabel}.
        </p>

        <Link
          to="/dashboard"
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Dashboard</span>
        </Link>
      </section>
    </PageContainer>
  );
}
