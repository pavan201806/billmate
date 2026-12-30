import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { DailyStockRegisterSection } from '../components/DailyStockRegisterSection';

export function DailyStockRegisterPage() {
  const business = useAuthStore((s) => s.business);

  return (
    <PageContainer>
      <div className="print:hidden">
        <PageHeader
          title="Daily Stock & Sales Register"
          subtitle={`Complete product-wise daily closing, stock received & sales ledger${business?.name ? ` for ${business.name}` : ''}`}
        />
      </div>
      <DailyStockRegisterSection mode="full" businessName={business?.name} />
    </PageContainer>
  );
}
