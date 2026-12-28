export function ChannelBreakdownCard() {
  return (
    <section
      aria-labelledby="channel-breakdown-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-lg min-w-0"
    >
      {/* Retail vs Wholesale */}
      <div className="flex flex-col gap-gutter-md">
        <div className="flex items-baseline justify-between gap-gutter-sm">
          <h2
            id="channel-breakdown-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Retail vs Wholesale
          </h2>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            ₹2,84,650
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-body text-body-sm">
            <span className="text-light-on-surface-variant">Retail Counter (114 bills)</span>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              ₹1,68,450 (59%)
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
            <div className="h-full bg-info rounded-full" style={{ width: '59%' }} />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-body text-body-sm">
            <span className="text-light-on-surface-variant">Wholesale Distribution (28 bills)</span>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              ₹1,16,200 (41%)
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
            <div
              className="h-full bg-light-primary-container rounded-full"
              style={{ width: '41%' }}
            />
          </div>
        </div>
      </div>

      {/* Payment Method Breakdown */}
      <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm">
        <div className="flex items-baseline justify-between gap-gutter-sm">
          <h3 className="font-headline text-title-md text-light-on-surface">
            Payment Method Breakdown
          </h3>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            ₹2,18,400
          </span>
        </div>

        <div className="w-full h-2.5 rounded-full overflow-hidden flex bg-light-surface-container">
          <div className="h-full bg-success" style={{ width: '42%' }} />
          <div className="h-full bg-light-primary-container" style={{ width: '48%' }} />
          <div className="h-full bg-light-outline" style={{ width: '10%' }} />
        </div>

        <div className="grid grid-cols-3 gap-gutter-sm pt-1">
          <div className="flex flex-col">
            <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
              <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
              Cash
            </span>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              ₹92,400
            </span>
          </div>
          <div className="flex flex-col">
            <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
              <span
                className="w-2 h-2 rounded-full bg-light-primary-container"
                aria-hidden="true"
              />
              PhonePe
            </span>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              ₹1,04,800
            </span>
          </div>
          <div className="flex flex-col">
            <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
              <span className="w-2 h-2 rounded-full bg-light-outline" aria-hidden="true" />
              Other
            </span>
            <span className="font-label text-label-md text-light-on-surface tabular-nums">
              ₹21,200
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
