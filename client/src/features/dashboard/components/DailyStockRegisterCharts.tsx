import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChartCard } from '../../../components/charts/ChartCard';
import { CHART_PALETTE, formatCompactQty } from '../../../components/charts/chartFormatters';
import { HorizontalBarChart } from '../../../components/charts/HorizontalBarChart';
import { InteractiveBarChart } from '../../../components/charts/InteractiveBarChart';
import { InteractiveDonutChart } from '../../../components/charts/InteractiveDonutChart';
import type { DailyStockRegisterDTO } from '../../reports/api/dailyStockRegisterApi';
import type { DailyRegisterDisplayMode } from './DailyStockRegisterSection';

interface DailyStockRegisterChartsProps {
  register: DailyStockRegisterDTO;
  mode: DailyRegisterDisplayMode;
}

export function DailyStockRegisterCharts({ register, mode }: DailyStockRegisterChartsProps) {
  const navigate = useNavigate();

  const movedRows = useMemo(
    () =>
      [...register.rows]
        .filter((r) => r.stockReceivedQty > 0 || r.saleQty > 0 || r.auditAdjustmentQty !== 0)
        .sort((a, b) => b.stockReceivedQty + b.saleQty - (a.stockReceivedQty + a.saleQty))
        .slice(0, 8),
    [register.rows],
  );

  const topClosingRows = useMemo(
    () => [...register.rows].sort((a, b) => b.closingStockQty - a.closingStockQty).slice(0, 8),
    [register.rows],
  );

  const lowAndZeroRows = useMemo(
    () =>
      [...register.rows]
        .filter((r) => r.stockHealth === 'LOW' || r.stockHealth === 'OUT')
        .sort((a, b) => a.closingStockQty - b.closingStockQty)
        .slice(0, 8),
    [register.rows],
  );

  const topSoldRows = useMemo(
    () =>
      [...register.rows]
        .filter((r) => r.saleQty > 0)
        .sort((a, b) => b.saleQty - a.saleQty)
        .slice(0, 8),
    [register.rows],
  );

  const okCount = Math.max(
    0,
    register.summary.totalProducts -
      register.summary.lowStockCount -
      register.summary.zeroStockCount,
  );

  if (mode === 'sales') {
    return (
      <div className="print:hidden" data-testid="register-visual-analytics">
        <ChartCard
          title="Top Selling Items (Today's Units)"
          description="Product-wise quantities sold from finalized invoices"
          headingId="reg-sales-chart-heading"
          isEmpty={topSoldRows.length === 0}
          emptyTitle="No sales recorded on this date"
          emptyDescription="Finalized invoices for this date will appear here."
        >
          <HorizontalBarChart
            ariaLabel="Top selling products by quantity"
            showRank
            defaultColor={CHART_PALETTE.primary}
            items={topSoldRows.map((r) => ({
              id: r.productId,
              label: r.productName,
              subLabel: `${r.sku} • ${r.unit}`,
              value: r.saleQty,
              displayValue: `${formatCompactQty(r.saleQty)} ${r.unit}`,
            }))}
          />
        </ChartCard>
      </div>
    );
  }

  return (
    <div
      className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md print:hidden"
      data-testid="register-visual-analytics"
    >
      {/* Stock Received vs Stock Sold */}
      <ChartCard
        className="xl:col-span-7"
        title="Stock Received vs Stock Sold"
        description="Ledger movement comparison for top active items on selected date"
        headingId="reg-received-vs-sold-heading"
        legend={[
          { label: 'Stock Received', color: CHART_PALETTE.success },
          { label: 'Units Sold', color: CHART_PALETTE.primary },
        ]}
        isEmpty={movedRows.length === 0}
        emptyTitle="No stock movement on this date"
        emptyDescription="Purchases, restocks, and invoice sales for this date will appear here."
      >
        <InteractiveBarChart
          ariaLabel="Stock received versus stock sold"
          labels={movedRows.map((r) => r.productName)}
          series={[
            {
              key: 'received',
              label: 'Stock Received',
              color: CHART_PALETTE.success,
              values: movedRows.map((r) => r.stockReceivedQty),
            },
            {
              key: 'sold',
              label: 'Units Sold',
              color: CHART_PALETTE.primary,
              values: movedRows.map((r) => r.saleQty),
            },
          ]}
          valueFormatter={(v) => `${formatCompactQty(v)} units`}
          axisFormatter={formatCompactQty}
          height={220}
        />
      </ChartCard>

      {/* Stock Health Distribution */}
      <ChartCard
        className="xl:col-span-5"
        title="Stock Health Overview"
        description="Closing stock health across all registered items"
        headingId="reg-health-donut-heading"
        isEmpty={register.summary.totalProducts === 0}
        emptyTitle="No products in register"
      >
        <InteractiveDonutChart
          ariaLabel="Stock health distribution"
          centerLabel="Total Items"
          centerValue={formatCompactQty(register.summary.totalProducts)}
          slices={[
            {
              id: 'ok',
              label: 'In Stock (Healthy)',
              value: okCount,
              displayValue: String(okCount),
              color: CHART_PALETTE.success,
            },
            {
              id: 'low',
              label: 'Low Stock',
              value: register.summary.lowStockCount,
              displayValue: String(register.summary.lowStockCount),
              color: CHART_PALETTE.warning,
            },
            {
              id: 'out',
              label: 'Zero Stock',
              value: register.summary.zeroStockCount,
              displayValue: String(register.summary.zeroStockCount),
              color: CHART_PALETTE.error,
            },
          ]}
          onSliceClick={mode === 'full' ? () => navigate('/inventory/products') : undefined}
        />
      </ChartCard>

      {/* Product-wise Closing Stock */}
      <ChartCard
        className="xl:col-span-7"
        title="Current Closing Stock Comparison"
        description="Highest closing stock balances for selected date"
        headingId="reg-closing-chart-heading"
        isEmpty={topClosingRows.length === 0}
        emptyTitle="No closing stock data"
      >
        <HorizontalBarChart
          ariaLabel="Product-wise closing stock comparison"
          items={topClosingRows.map((r) => ({
            id: r.productId,
            label: r.productName,
            subLabel: `${r.sku} • ${r.unit}`,
            value: Math.max(0, r.closingStockQty),
            displayValue: `${formatCompactQty(r.closingStockQty)} ${r.unit}`,
            color:
              r.stockHealth === 'OUT'
                ? CHART_PALETTE.error
                : r.stockHealth === 'LOW'
                  ? CHART_PALETTE.warning
                  : CHART_PALETTE.tertiary,
            badge: r.stockHealth === 'OUT' ? 'Zero' : r.stockHealth === 'LOW' ? 'Low' : undefined,
          }))}
          onItemClick={mode === 'full' ? () => navigate('/inventory/products') : undefined}
        />
      </ChartCard>

      {/* Low & Zero Stock Attention Chart */}
      <ChartCard
        className="xl:col-span-5"
        title="Low & Zero Stock Alerts"
        description="Items at or below reorder threshold requiring attention"
        headingId="reg-low-stock-heading"
        isEmpty={lowAndZeroRows.length === 0}
        emptyIcon="check_circle"
        emptyTitle="All items healthy"
        emptyDescription="No low-stock or zero-stock items on this date."
      >
        <HorizontalBarChart
          ariaLabel="Low stock and zero stock products"
          items={lowAndZeroRows.map((r) => ({
            id: r.productId,
            label: r.productName,
            subLabel: `Threshold: ${r.lowStockThreshold} ${r.unit}`,
            value: Math.max(0, r.closingStockQty),
            displayValue: `${formatCompactQty(r.closingStockQty)} ${r.unit}`,
            color: r.stockHealth === 'OUT' ? CHART_PALETTE.error : CHART_PALETTE.warning,
            badge: r.stockHealth === 'OUT' ? 'Zero' : 'Low',
          }))}
          onItemClick={mode === 'full' ? () => navigate('/inventory/purchases') : undefined}
        />
      </ChartCard>
    </div>
  );
}
