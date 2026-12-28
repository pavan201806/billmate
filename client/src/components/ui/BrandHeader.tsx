interface BrandHeaderProps {
  subtitle?: string;
  size?: 'sm' | 'md';
  rightSlot?: React.ReactNode;
}

export function BrandHeader({
  subtitle = 'Billing & Inventory Suite',
  size = 'sm',
  rightSlot,
}: BrandHeaderProps) {
  const iconSize = size === 'md' ? 'text-[22px]' : 'text-[20px]';

  return (
    <div className="flex items-center justify-between gap-gutter-sm">
      <div className="flex items-center gap-gutter-sm">
        <span className="w-9 h-9 rounded bg-light-primary-container text-light-on-primary-container inline-flex items-center justify-center shrink-0">
          <span className={`material-symbols-outlined ${iconSize}`} aria-hidden="true">
            storefront
          </span>
        </span>
        <div className="flex flex-col">
          <span className="font-headline text-title-md text-light-on-surface leading-tight">
            BillMate
          </span>
          <span className="font-label text-label-sm text-light-on-surface-variant leading-tight">
            {subtitle}
          </span>
        </div>
      </div>
      {rightSlot}
    </div>
  );
}
