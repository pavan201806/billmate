import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import {
  dailyStockRegisterApi,
  downloadRegisterCsvBlob,
  type DailyStockRegisterDTO,
  type DailyStockRegisterRowDTO,
  type RegisterExportMode,
  type RegisterMovementHistoryItemDTO,
} from '../../reports/api/dailyStockRegisterApi';
import {
  addDaysToDateKey,
  formatShortDate,
  getTodayDateKey,
} from '../../reports/utils/dateRangeUtils';
import { DailyStockRegisterCharts } from './DailyStockRegisterCharts';

export type DailyRegisterDisplayMode = 'full' | 'accountant' | 'sales';

interface DailyStockRegisterSectionProps {
  mode: DailyRegisterDisplayMode;
  businessName?: string;
  showOpenFullLink?: boolean;
}

type FilterChip = 'all' | 'movement' | 'low' | 'zero';

const EXPORT_OPTIONS: readonly { mode: RegisterExportMode; label: string }[] = [
  { mode: 'register', label: 'Daily Stock Register (CSV)' },
  { mode: 'sales', label: 'Date-wise Product Sales (CSV)' },
  { mode: 'received', label: 'Stock Received Report (CSV)' },
  { mode: 'closing', label: 'Daily Closing Stock Report (CSV)' },
  { mode: 'movements', label: 'Stock Movement History (CSV)' },
];

const MOVEMENT_TYPE_LABEL: Record<RegisterMovementHistoryItemDTO['movementType'], string> = {
  OPENING_STOCK: 'Opening Entry',
  PURCHASE_IN: 'Purchase In',
  RETURN_RESTOCK_IN: 'Return Restock',
  SALE_OUT: 'Sale Invoice',
  SALE_CANCEL_IN: 'Cancelled Sale',
  AUDIT_ADJUSTMENT: 'Stock Audit Adj.',
};

const formatDateTime = (iso: string): string => {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export function DailyStockRegisterSection({
  mode,
  businessName,
  showOpenFullLink = false,
}: DailyStockRegisterSectionProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canExport = hasPermission('inventory:view_reports') || hasPermission('reports:export');
  const canViewMovements =
    mode === 'full' &&
    (hasPermission('inventory:view_reports') ||
      hasPermission('reports:export') ||
      hasPermission('inventory:update_stock'));
  const canAdjustStock =
    mode === 'full' &&
    (hasPermission('inventory:update_stock') || hasPermission('inventory:approve_writeoff'));
  const canManagePurchases =
    mode === 'full' &&
    (hasPermission('inventory:update_stock') || hasPermission('inventory:manage_products'));

  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateKey());
  const [register, setRegister] = useState<DailyStockRegisterDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterChip, setFilterChip] = useState<FilterChip>('all');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingMode, setExportingMode] = useState<RegisterExportMode | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [historyRow, setHistoryRow] = useState<DailyStockRegisterRowDTO | null>(null);
  const [historyRange, setHistoryRange] = useState<{ from: string; to: string }>({
    from: addDaysToDateKey(getTodayDateKey(), -29),
    to: getTodayDateKey(),
  });
  const [historyItems, setHistoryItems] = useState<RegisterMovementHistoryItemDTO[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [exportMenuOpen]);

  const loadRegister = useCallback(async (dateKey: string) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await dailyStockRegisterApi.getRegister(dateKey);
      setRegister(data);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRegister(selectedDate);
  }, [selectedDate, loadRegister]);

  const loadMovementHistory = useCallback(async (productId: string, from: string, to: string) => {
    setIsHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await dailyStockRegisterApi.getProductMovements(productId, from, to);
      setHistoryItems(res.items);
    } catch (err) {
      setHistoryError(extractApiError(err).message);
    } finally {
      setIsHistoryLoading(false);
    }
  }, []);

  const openHistoryModal = (row: DailyStockRegisterRowDTO) => {
    const to = selectedDate;
    const from = addDaysToDateKey(to, -29);
    setHistoryRow(row);
    setHistoryRange({ from, to });
    void loadMovementHistory(row.productId, from, to);
  };

  const handleExport = async (exportMode: RegisterExportMode, productId?: string) => {
    setExportMenuOpen(false);
    setExportingMode(exportMode);
    setExportError(null);
    try {
      const blob = await dailyStockRegisterApi.exportCsv({
        mode: exportMode,
        date: selectedDate,
        ...(exportMode === 'movements'
          ? {
              from: productId ? historyRange.from : addDaysToDateKey(selectedDate, -29),
              to: productId ? historyRange.to : selectedDate,
              ...(productId ? { productId } : {}),
            }
          : {}),
      });
      const filename =
        exportMode === 'movements'
          ? `billmate-stock-movements-${selectedDate}.csv`
          : `billmate-daily-register-${exportMode}-${selectedDate}.csv`;
      downloadRegisterCsvBlob(blob, filename);
    } catch (err) {
      setExportError(extractApiError(err).message);
    } finally {
      setExportingMode(null);
    }
  };

  const filteredRows = useMemo(() => {
    const rows = register?.rows ?? [];
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (q) {
        const haystack = `${row.productName} ${row.sku} ${row.category} ${row.unit}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (filterChip === 'movement') {
        return row.movementCount > 0 || row.stockReceivedQty !== 0 || row.saleQty !== 0;
      }
      if (filterChip === 'low') {
        return row.stockHealth === 'LOW';
      }
      if (filterChip === 'zero') {
        return row.stockHealth === 'OUT';
      }
      return true;
    });
  }, [register, searchQuery, filterChip]);

  const filteredTotals = useMemo(
    () =>
      filteredRows.reduce(
        (acc, r) => ({
          previousClosing: acc.previousClosing + r.previousClosingQty,
          stockReceived: acc.stockReceived + r.stockReceivedQty,
          sale: acc.sale + r.saleQty,
          adjustment: acc.adjustment + r.auditAdjustmentQty,
          closing: acc.closing + r.closingStockQty,
        }),
        { previousClosing: 0, stockReceived: 0, sale: 0, adjustment: 0, closing: 0 },
      ),
    [filteredRows],
  );

  const todayKey = register?.todayDate ?? getTodayDateKey();
  const isTodaySelected = selectedDate === todayKey;
  const headingTitle =
    mode === 'full'
      ? 'Daily Stock & Sales Register'
      : mode === 'accountant'
        ? 'Daily Product Sales Summary'
        : 'Daily Product Sales';
  const headingSubtitle =
    mode === 'full'
      ? 'Ledger-backed daily opening, stock received, sales & closing balance'
      : 'Product-wise units sold from finalized invoices (read-only)';

  return (
    <section
      aria-labelledby="daily-stock-register-heading"
      data-testid="daily-stock-register"
      className="flex flex-col gap-gutter-md"
    >
      {/* Print-Only Paper Register Header */}
      <div className="hidden print:block border-b-2 border-light-on-surface pb-2 mb-2">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="font-headline text-xl font-bold text-light-on-surface">
              {businessName ?? 'BillMate'} — Daily Stock &amp; Sales Register
            </div>
            <p className="text-xs text-light-on-surface-variant">
              Formula: New Closing = Previous Closing + Stock Received - Sale + Audit Adj.
            </p>
          </div>
          <div className="text-right text-xs">
            <div className="font-semibold">Date: {formatShortDate(selectedDate)}</div>
            <div className="text-light-on-surface-variant">
              Printed: {formatDateTime(new Date().toISOString())}
            </div>
          </div>
        </div>
      </div>

      {/* Section Header + Date Navigation + Actions */}
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-md print:border-0 print:shadow-none print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-gutter-sm print:hidden">
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="daily-stock-register-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                {headingTitle}
              </h2>
              {isTodaySelected && (
                <span className="px-2 py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm">
                  Today
                </span>
              )}
              {showOpenFullLink && mode === 'full' && (
                <Link
                  to="/inventory/daily-register"
                  className="font-label text-label-sm text-light-primary hover:underline whitespace-nowrap"
                >
                  Open Full View
                </Link>
              )}
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {headingSubtitle} • {formatShortDate(selectedDate)}
            </p>
          </div>

          {/* Date Controls & Export/Print Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded border border-light-outline-variant bg-light-surface-container-low overflow-hidden">
              <button
                type="button"
                aria-label="Previous day"
                onClick={() => setSelectedDate((prev) => addDaysToDateKey(prev, -1))}
                className="px-2 py-1.5 hover:bg-light-surface text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  chevron_left
                </span>
              </button>
              <input
                type="date"
                aria-label="Register date"
                value={selectedDate}
                max={todayKey}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="px-2 py-1.5 bg-transparent font-label text-label-md text-light-on-surface border-x border-light-outline-variant focus:outline-none tabular-nums"
              />
              <button
                type="button"
                aria-label="Next day"
                disabled={selectedDate >= todayKey}
                onClick={() =>
                  setSelectedDate((prev) => {
                    const next = addDaysToDateKey(prev, 1);
                    return next > todayKey ? todayKey : next;
                  })
                }
                className="px-2 py-1.5 hover:bg-light-surface text-light-on-surface disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  chevron_right
                </span>
              </button>
            </div>

            {!isTodaySelected && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low font-label text-label-sm text-light-primary whitespace-nowrap"
              >
                Today
              </button>
            )}

            {canExport && mode !== 'sales' && (
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  disabled={exportingMode !== null}
                  aria-expanded={exportMenuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low font-label text-label-md text-light-on-surface whitespace-nowrap disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    download
                  </span>
                  <span>{exportingMode ? 'Exporting...' : 'Export CSV'}</span>
                </button>
                {exportMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Register CSV export options"
                    className="absolute right-0 mt-1.5 w-60 bg-light-surface border border-light-outline-variant rounded-md shadow-md py-1 z-30"
                  >
                    {EXPORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        role="menuitem"
                        onClick={() => void handleExport(opt.mode)}
                        className="w-full text-left px-gutter-md py-2 font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                print
              </span>
              <span>Print Register</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        {register && (
          <div
            aria-label="Daily register summary metrics"
            className={`grid grid-cols-2 sm:grid-cols-3 ${
              mode === 'full' ? 'xl:grid-cols-6' : 'xl:grid-cols-3'
            } gap-gutter-sm print:hidden`}
          >
            <article className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Total Products
              </span>
              <span
                data-testid="reg-total-products"
                className="font-headline text-title-lg text-light-on-surface tabular-nums"
              >
                {register.summary.totalProducts}
              </span>
            </article>

            {mode === 'full' && (
              <article className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Stock Received
                </span>
                <span
                  data-testid="reg-total-received"
                  className="font-headline text-title-lg text-on-success-container tabular-nums"
                >
                  {register.summary.totalStockReceivedQty}
                </span>
              </article>
            )}

            <article className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Units Sold
              </span>
              <span
                data-testid="reg-total-sold"
                className="font-headline text-title-lg text-light-primary tabular-nums"
              >
                {register.summary.totalSaleQty}
              </span>
            </article>

            {mode === 'full' && (
              <article className="p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Closing Stock
                </span>
                <span
                  data-testid="reg-total-closing"
                  className="font-headline text-title-lg text-light-on-surface tabular-nums"
                >
                  {register.summary.totalClosingStockQty}
                </span>
              </article>
            )}

            {mode !== 'sales' && (
              <article className="p-gutter-sm rounded border border-light-outline-variant bg-light-error-container/50 flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-error">Zero Stock</span>
                <span
                  data-testid="reg-zero-stock"
                  className="font-headline text-title-lg text-light-error tabular-nums"
                >
                  {register.summary.zeroStockCount}
                </span>
              </article>
            )}

            {mode === 'full' && (
              <article className="p-gutter-sm rounded border border-light-outline-variant bg-warning-container/60 flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-on-warning-container">
                  Low Stock
                </span>
                <span
                  data-testid="reg-low-stock"
                  className="font-headline text-title-lg text-on-warning-container tabular-nums"
                >
                  {register.summary.lowStockCount}
                </span>
              </article>
            )}
          </div>
        )}

        {/* Visual Analytics derived directly from the same StockMovement ledger */}
        {register && <DailyStockRegisterCharts register={register} mode={mode} />}

        {/* Reconciliation Warning (Admin full mode only) */}
        {mode === 'full' && register && register.summary.unreconciledCount > 0 && (
          <AlertBanner id="register-reconcile-warning" variant="error">
            {register.summary.unreconciledCount} product(s) differ between the StockMovement ledger
            and live catalog stock. Review movement history before making manual adjustments.
          </AlertBanner>
        )}

        {exportError && (
          <AlertBanner id="register-export-error" variant="error">
            {exportError}
          </AlertBanner>
        )}

        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div className="flex-1 min-w-[200px]">
              <AlertBanner id="register-load-error" variant="error">
                {loadError}
              </AlertBanner>
            </div>
            <button
              type="button"
              onClick={() => void loadRegister(selectedDate)}
              className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint"
            >
              Retry
            </button>
          </div>
        )}

        {/* Search, Filter Chips & Controlled Inventory Links */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm print:hidden">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex items-center flex-1 max-w-xs">
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                aria-label="Search register products"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item, SKU or unit..."
                className="w-full pl-9 pr-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-body text-body-sm focus:outline-none focus:ring-2 focus:ring-light-primary"
              />
            </div>

            <div
              className="flex flex-wrap items-center gap-1"
              role="group"
              aria-label="Filter items"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'movement', label: 'With Movement' },
                  ...(mode === 'full'
                    ? [
                        { id: 'low', label: 'Low Stock' },
                        { id: 'zero', label: 'Zero Stock' },
                      ]
                    : []),
                ] as Array<{ id: FilterChip; label: string }>
              ).map((chip) => {
                const active = filterChip === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilterChip(chip.id)}
                    className={`px-2.5 py-1 rounded-full font-label text-label-sm border transition-colors ${
                      active
                        ? 'bg-light-primary-tint border-light-primary text-light-on-primary-tint'
                        : 'bg-light-surface border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {mode === 'full' && (canManagePurchases || canAdjustStock) && (
            <div className="flex flex-wrap items-center gap-2">
              {canManagePurchases && (
                <Link
                  to="/inventory/purchases"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low font-label text-label-sm text-light-on-surface whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    local_shipping
                  </span>
                  Record Purchase
                </Link>
              )}
              {canAdjustStock && (
                <Link
                  to="/inventory/stock-audit"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low font-label text-label-sm text-light-on-surface whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    fact_check
                  </span>
                  Stock Adjustment
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Main Register Table */}
        {isLoading && !register ? (
          <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
            Loading daily stock &amp; sales register...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-gutter-lg rounded border border-dashed border-light-outline-variant bg-light-surface-container-low text-center font-body text-body-sm text-light-on-surface-variant">
            No products match the current search or filter for {formatShortDate(selectedDate)}.
          </div>
        ) : (
          <div className="overflow-x-auto border border-light-outline-variant rounded print:rounded-none print:border-light-on-surface">
            <table
              aria-label="Daily stock and sales register"
              className="w-full text-left border-collapse min-w-[520px]"
            >
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-3 py-2 font-label text-label-sm w-12 text-center border-r border-light-outline-variant">
                    S.No
                  </th>
                  <th className="px-3 py-2 font-label text-label-sm border-r border-light-outline-variant">
                    Product Description
                  </th>
                  {mode === 'full' ? (
                    <>
                      <th
                        className="px-3 py-2 font-label text-label-sm text-right w-24 border-r border-light-outline-variant"
                        title="Previous day's closing stock"
                      >
                        Closing
                      </th>
                      <th
                        className="px-3 py-2 font-label text-label-sm text-right w-24 border-r border-light-outline-variant"
                        title="Additional stock received on selected date"
                      >
                        Stock
                      </th>
                      <th
                        className="px-3 py-2 font-label text-label-sm text-right w-24 border-r border-light-outline-variant"
                        title="Net units sold from finalized invoices (auto-calculated)"
                      >
                        Sale
                      </th>
                      <th
                        className="px-3 py-2 font-label text-label-sm text-right w-20 border-r border-light-outline-variant"
                        title="Physical stock audit adjustments"
                      >
                        Adj.
                      </th>
                      <th
                        className="px-3 py-2 font-label text-label-sm text-right w-28 border-r border-light-outline-variant"
                        title="New Closing = Previous Closing + Stock - Sale + Adj."
                      >
                        New Closing
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm print:hidden">
                        Movement / History
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="px-3 py-2 font-label text-label-sm w-24 border-r border-light-outline-variant">
                        Unit
                      </th>
                      <th className="px-3 py-2 font-label text-label-sm text-right w-28 border-r border-light-outline-variant">
                        Sale
                      </th>
                      {mode === 'accountant' && (
                        <th className="px-3 py-2 font-label text-label-sm text-right w-28">
                          Closing Stock
                        </th>
                      )}
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {filteredRows.map((row, index) => {
                  const rowTone =
                    mode === 'full' && row.stockHealth === 'OUT'
                      ? 'bg-light-error-container/35'
                      : mode === 'full' && row.stockHealth === 'LOW'
                        ? 'bg-warning-container/35'
                        : '';
                  return (
                    <tr
                      key={row.productId}
                      className={`${rowTone} hover:bg-light-surface-container-low/60`}
                    >
                      <td className="px-3 py-2 text-center font-label text-label-sm text-light-on-surface-variant tabular-nums border-r border-light-outline-variant">
                        {index + 1}
                      </td>
                      <td className="px-3 py-2 border-r border-light-outline-variant">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-label text-label-md text-light-on-surface">
                            {row.productName}
                          </span>
                          {mode === 'full' && row.status === 'INACTIVE' && (
                            <span className="px-1.5 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container font-label text-[10px]">
                              Inactive
                            </span>
                          )}
                          {mode === 'full' && row.stockHealth === 'OUT' && (
                            <span className="px-1.5 py-0.5 rounded bg-light-error-container text-light-error font-label text-[10px] print:hidden">
                              Zero Stock
                            </span>
                          )}
                          {mode === 'full' && row.stockHealth === 'LOW' && (
                            <span className="px-1.5 py-0.5 rounded bg-warning-container text-on-warning-container font-label text-[10px] print:hidden">
                              Low Stock
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-light-on-surface-variant print:text-[10px]">
                          {row.sku} • {row.unit}
                          {mode === 'full' ? ` • ${row.category}` : ''}
                        </div>
                      </td>

                      {mode === 'full' ? (
                        <>
                          <td className="px-3 py-2 text-right font-body text-body-sm tabular-nums border-r border-light-outline-variant">
                            {row.previousClosingQty}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-body text-body-sm tabular-nums border-r border-light-outline-variant ${
                              row.stockReceivedQty > 0
                                ? 'text-on-success-container font-semibold'
                                : 'text-light-on-surface-variant'
                            }`}
                            title={
                              row.stockReceivedQty > 0
                                ? `Purchase: ${row.purchaseInQty}, Return Restock: ${row.returnRestockInQty}, Opening: ${row.openingEntryQty}`
                                : undefined
                            }
                          >
                            {row.stockReceivedQty}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-body text-body-sm tabular-nums border-r border-light-outline-variant ${
                              row.saleQty > 0
                                ? 'text-light-primary font-semibold'
                                : 'text-light-on-surface-variant'
                            }`}
                            title={
                              row.saleCancelInQty > 0
                                ? `Gross Sale: ${row.grossSaleOutQty}, Cancelled Restored: ${row.saleCancelInQty}`
                                : 'Auto-calculated from finalized Sale Invoices'
                            }
                          >
                            {row.saleQty}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-body text-body-sm tabular-nums border-r border-light-outline-variant ${
                              row.auditAdjustmentQty !== 0
                                ? 'text-on-warning-container font-semibold'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {row.auditAdjustmentQty > 0
                              ? `+${row.auditAdjustmentQty}`
                              : row.auditAdjustmentQty}
                          </td>
                          <td className="px-3 py-2 text-right font-label text-label-md tabular-nums border-r border-light-outline-variant">
                            {row.closingStockQty}
                            {!row.reconciled && (
                              <span
                                className="ml-1 text-light-error print:hidden"
                                title={`Ledger cumulative differs from live stock (${row.liveStockQty})`}
                              >
                                !
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 print:hidden">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-body text-[11px] text-light-on-surface-variant truncate max-w-[160px]">
                                {row.sources.length > 0 ? row.sources.join(', ') : 'No movement'}
                              </span>
                              {canViewMovements && (
                                <button
                                  type="button"
                                  onClick={() => openHistoryModal(row)}
                                  className="font-label text-label-sm text-light-primary hover:underline whitespace-nowrap"
                                >
                                  History
                                </button>
                              )}
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-2 font-body text-body-sm text-light-on-surface-variant border-r border-light-outline-variant">
                            {row.unit}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-label text-label-md tabular-nums border-r border-light-outline-variant ${
                              row.saleQty > 0
                                ? 'text-light-primary'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {row.saleQty}
                          </td>
                          {mode === 'accountant' && (
                            <td className="px-3 py-2 text-right font-body text-body-sm tabular-nums">
                              {row.closingStockQty}
                            </td>
                          )}
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-light-surface-container-low border-t-2 border-light-outline-variant font-label text-label-md">
                <tr>
                  <td
                    colSpan={2}
                    className="px-3 py-2 text-right border-r border-light-outline-variant"
                  >
                    Total ({filteredRows.length} items — mixed units)
                  </td>
                  {mode === 'full' ? (
                    <>
                      <td className="px-3 py-2 text-right tabular-nums border-r border-light-outline-variant">
                        {filteredTotals.previousClosing}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums border-r border-light-outline-variant">
                        {filteredTotals.stockReceived}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums border-r border-light-outline-variant">
                        {filteredTotals.sale}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums border-r border-light-outline-variant">
                        {filteredTotals.adjustment > 0
                          ? `+${filteredTotals.adjustment}`
                          : filteredTotals.adjustment}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums border-r border-light-outline-variant">
                        {filteredTotals.closing}
                      </td>
                      <td className="px-3 py-2 print:hidden" />
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-2 border-r border-light-outline-variant" />
                      <td className="px-3 py-2 text-right tabular-nums border-r border-light-outline-variant">
                        {filteredTotals.sale}
                      </td>
                      {mode === 'accountant' && (
                        <td className="px-3 py-2 text-right tabular-nums">
                          {filteredTotals.closing}
                        </td>
                      )}
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="font-body text-[11px] text-light-on-surface-variant print:text-[10px]">
          Closing = previous day&apos;s closing stock from the append-only StockMovement ledger.
          Stock = purchases, sales return restocks &amp; opening entries. Sale = net units sold from
          finalized invoices (read-only; cancellations automatically adjusted). New Closing =
          Closing + Stock − Sale + Audit Adj.
        </p>
      </div>

      {/* Product Stock Movement History Modal */}
      {historyRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="movement-history-modal-title"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-gutter-md print:hidden"
        >
          <div className="bg-light-surface border border-light-outline-variant rounded-md shadow-lg w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-sm">
              <div>
                <h3
                  id="movement-history-modal-title"
                  className="font-headline text-headline-sm text-light-on-surface"
                >
                  Stock Movement History — {historyRow.productName}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {historyRow.sku} • {historyRow.unit} • Live Stock: {historyRow.liveStockQty}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close movement history"
                onClick={() => setHistoryRow(null)}
                className="p-1 rounded hover:bg-light-surface-container-low text-light-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="px-gutter-lg py-gutter-sm border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2 bg-light-surface-container-low">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="History from date"
                  value={historyRange.from}
                  max={historyRange.to}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const next = { ...historyRange, from: e.target.value };
                    setHistoryRange(next);
                    void loadMovementHistory(historyRow.productId, next.from, next.to);
                  }}
                  className="px-2 py-1 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm tabular-nums"
                />
                <span className="font-label text-label-sm text-light-on-surface-variant">to</span>
                <input
                  type="date"
                  aria-label="History to date"
                  value={historyRange.to}
                  min={historyRange.from}
                  max={todayKey}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const next = { ...historyRange, to: e.target.value };
                    setHistoryRange(next);
                    void loadMovementHistory(historyRow.productId, next.from, next.to);
                  }}
                  className="px-2 py-1 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm tabular-nums"
                />
              </div>

              {canExport && (
                <button
                  type="button"
                  onClick={() => void handleExport('movements', historyRow.productId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low font-label text-label-sm text-light-primary"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    download
                  </span>
                  Export History CSV
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-gutter-lg">
              {historyError && (
                <AlertBanner id="movement-history-error" variant="error">
                  {historyError}
                </AlertBanner>
              )}
              {isHistoryLoading ? (
                <p className="font-body text-body-sm text-light-on-surface-variant text-center py-6">
                  Loading movement history...
                </p>
              ) : historyItems.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant text-center py-6">
                  No stock movements recorded in this date range.
                </p>
              ) : (
                <div className="overflow-x-auto border border-light-outline-variant rounded">
                  <table className="w-full text-left border-collapse min-w-[540px]">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-3 py-2 font-label text-label-sm">Date &amp; Time</th>
                        <th className="px-3 py-2 font-label text-label-sm">Type / Source</th>
                        <th className="px-3 py-2 font-label text-label-sm">Ref / Reason</th>
                        <th className="px-3 py-2 font-label text-label-sm text-right">Delta</th>
                        <th className="px-3 py-2 font-label text-label-sm text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {historyItems.map((m) => (
                        <tr key={m.id}>
                          <td className="px-3 py-2 font-body text-body-sm whitespace-nowrap">
                            <div>{formatDateTime(m.occurredAt)}</div>
                            <div className="text-[11px] text-light-on-surface-variant">
                              By {m.actorName ?? 'Staff'}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-label text-label-sm text-light-on-surface">
                              {MOVEMENT_TYPE_LABEL[m.movementType] ?? m.movementType}
                            </div>
                            <div className="font-mono text-[11px] text-light-on-surface-variant">
                              {m.sourceType}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
                            <div>{m.reference ?? '—'}</div>
                            {m.reason && <div className="text-[11px]">{m.reason}</div>}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-label text-label-md tabular-nums ${
                              m.quantityDelta > 0 ? 'text-on-success-container' : 'text-light-error'
                            }`}
                          >
                            {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                          </td>
                          <td className="px-3 py-2 text-right font-body text-body-sm tabular-nums">
                            {m.resultingQuantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
