interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md min-w-0">
      <div className="flex flex-col gap-0.5 min-w-0">
        <h1 className="font-headline text-headline-lg text-light-on-surface tracking-tight truncate">
          {title}
        </h1>
        {subtitle && (
          <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">{actions}</div>
      )}
    </div>
  );
}
