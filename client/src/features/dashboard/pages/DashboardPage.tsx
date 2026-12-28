import { Link } from 'react-router-dom';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { ChannelBreakdownCard } from '../components/ChannelBreakdownCard';
import { InventoryOverviewCard } from '../components/InventoryOverviewCard';
import { KpiStatCard } from '../components/KpiStatCard';
import { PaymentOverviewCard } from '../components/PaymentOverviewCard';
import { RecentTransactionsCard } from '../components/RecentTransactionsCard';
import { SalesTrendChart } from '../components/SalesTrendChart';
import { MOCK_DASHBOARD_KPIS } from '../data/mockDashboardData';

export function DashboardPage() {
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canCreateBill = hasPermission('billing:create');

  return (
    <PageContainer>
      <PageHeader
        title="Business Dashboard"
        subtitle={`Daily retail counter & wholesale distribution summary${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          <>
            <button
              type="button"
              disabled
              title="Report export will be connected in a later phase"
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface-variant font-label text-label-md opacity-70 cursor-not-allowed whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                download
              </span>
              <span>Export Report</span>
            </button>

            {canCreateBill && (
              <Link
                to="/billing/new"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add
                </span>
                <span>New Bill</span>
              </Link>
            )}
          </>
        }
      />

      {/* Explicit placeholder data notice */}
      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center gap-gutter-sm"
      >
        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
          info
        </span>
        <span className="font-body text-body-sm">
          <strong>Preview data:</strong> Figures shown on this dashboard are placeholder mock values
          matching the approved Stitch layout until live business modules are connected.
        </span>
      </div>

      {/* KPI Row */}
      <section
        aria-label="Key business metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md lg:gap-gutter-lg"
      >
        {MOCK_DASHBOARD_KPIS.map((item) => (
          <KpiStatCard key={item.id} item={item} />
        ))}
      </section>

      {/* Sales Trend & Channel Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg">
        <div className="xl:col-span-8 min-w-0">
          <SalesTrendChart />
        </div>
        <div className="xl:col-span-4 min-w-0">
          <ChannelBreakdownCard />
        </div>
      </div>

      {/* Payment Overview & Inventory Overview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md lg:gap-gutter-lg">
        <div className="xl:col-span-4 min-w-0">
          <PaymentOverviewCard />
        </div>
        <div className="xl:col-span-8 min-w-0">
          <InventoryOverviewCard />
        </div>
      </div>

      {/* Recent Transactions */}
      <RecentTransactionsCard />
    </PageContainer>
  );
}
