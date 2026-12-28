interface AlertBannerProps {
  variant: 'error' | 'success';
  id?: string;
  children: React.ReactNode;
}

export function AlertBanner({ variant, id, children }: AlertBannerProps) {
  const isError = variant === 'error';

  return (
    <div
      id={id}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={`p-gutter-sm rounded border border-light-outline-variant flex items-start gap-gutter-sm ${
        isError
          ? 'bg-light-error-container text-light-on-error-container'
          : 'bg-success-container text-on-success-container'
      }`}
    >
      <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
        {isError ? 'error' : 'check_circle'}
      </span>
      <span className="font-body text-body-sm">{children}</span>
    </div>
  );
}
