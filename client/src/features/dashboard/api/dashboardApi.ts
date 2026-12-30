import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';

export interface DashboardSummaryDTO {
  inventory: {
    totalProducts: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  financials: {
    invoiceCount: number;
    grossSalesPaise: number;
    returnCreditsPaise: number;
    netSalesPaise: number;
    totalCollectedPaise: number;
    totalOutstandingPaise: number;
    pendingInvoiceCount: number;
    activeCustomerCount: number;
    activeBeatCount?: number;
    byBeat?: Array<{
      beatId: string | null;
      beatCode: string;
      beatName: string;
      customerCount: number;
      netSalesPaise: number;
      outstandingPaise: number;
    }>;
  } | null;
}

export const dashboardApi = {
  async getSummary(): Promise<DashboardSummaryDTO> {
    const res = await apiClient.get<ApiSuccess<DashboardSummaryDTO>>('/dashboard/summary');
    return res.data.data;
  },
};
