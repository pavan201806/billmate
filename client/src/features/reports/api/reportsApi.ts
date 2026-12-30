import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';

export interface BeatSalesBreakdownDTO {
  beatId: string | null;
  beatCode: string;
  beatName: string;
  invoiceCount: number;
  grossSalesPaise: number;
  returnCreditsPaise: number;
  netSalesPaise: number;
}

export interface SalesReportDTO {
  range: { from: string; to: string };
  summary: {
    totalInvoices: number;
    grossSalesPaise: number;
    returnCreditsPaise: number;
    netSalesPaise: number;
    averageInvoicePaise: number;
  };
  trend: Array<{
    dateKey: string;
    invoiceCount: number;
    grossSalesPaise: number;
    returnCreditsPaise: number;
    netSalesPaise: number;
    taxPaise: number;
  }>;
  byBeat?: BeatSalesBreakdownDTO[];
  byCustomer?: Array<{
    customerId: string | null;
    customerName: string;
    invoiceCount: number;
    grossSalesPaise: number;
    netSalesPaise: number;
  }>;
}

export interface CollectionsReportDTO {
  range: { from: string; to: string };
  totalCollectedPaise: number;
  outgoingRefundsPaise: number;
  outgoingRefundCount: number;
  byMethod: Array<{ method: string; count: number; amountPaise: number }>;
  trend: Array<{ dateKey: string; count: number; amountPaise: number }>;
  byBeat?: Array<{
    beatId: string | null;
    beatCode: string;
    beatName: string;
    count: number;
    amountPaise: number;
  }>;
  byCustomer?: Array<{
    customerId: string | null;
    customerName: string;
    count: number;
    amountPaise: number;
  }>;
}

export type ReportExportType =
  | 'sales'
  | 'collections'
  | 'outstanding'
  | 'purchases'
  | 'products'
  | 'customers'
  | 'inventory'
  | 'beats';

export interface OutstandingReportItemDTO {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  beatId?: string | null;
  beatCode?: string;
  beatName?: string;
  dateKey: string;
  grandTotalPaise: number;
  amountPaidPaise: number;
  returnedCreditPaise: number;
  effectiveBalanceDuePaise: number;
  paymentStatus: string;
}

export interface OutstandingByBeatDTO {
  beatId: string | null;
  beatCode: string;
  beatName: string;
  invoiceCount: number;
  outstandingPaise: number;
}

export interface CustomerReportItemDTO {
  customerId: string | null;
  customerName: string;
  beatId?: string | null;
  beatCode?: string;
  beatName?: string;
  invoiceCount: number;
  grossSalesPaise: number;
  outstandingPaise: number;
}

export interface CustomerByBeatDTO {
  beatId: string | null;
  beatCode: string;
  beatName: string;
  customerCount: number;
  activeCustomerCount: number;
  invoiceCount: number;
  grossSalesPaise: number;
  outstandingPaise: number;
}

export interface InventoryReportItemDTO {
  productId: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  availableStock: number;
  lowStockThreshold: number;
}

export const reportsApi = {
  async getSalesReport(
    from: string,
    to: string,
    granularity: 'day' | 'week' | 'month' = 'day',
    beatId?: string,
  ) {
    const res = await apiClient.get<ApiSuccess<SalesReportDTO>>('/reports/sales', {
      params: { from, to, granularity, ...(beatId ? { beatId } : {}) },
    });
    return res.data.data;
  },

  async getCollectionsReport(from: string, to: string, beatId?: string) {
    const res = await apiClient.get<ApiSuccess<CollectionsReportDTO>>('/reports/collections', {
      params: { from, to, ...(beatId ? { beatId } : {}) },
    });
    return res.data.data;
  },

  async getOutstandingReport(beatId?: string) {
    const res = await apiClient.get<
      ApiSuccess<{
        totalOutstandingPaise: number;
        items: OutstandingReportItemDTO[];
        byBeat?: OutstandingByBeatDTO[];
      }>
    >('/reports/outstanding', { params: beatId ? { beatId } : undefined });
    return res.data.data;
  },

  async getPurchasesReport(from: string, to: string) {
    const res = await apiClient.get<
      ApiSuccess<{
        range: { from: string; to: string };
        totalPurchaseValuePaise: number;
        trend: Array<{ dateKey: string; count: number; totalValuePaise: number }>;
      }>
    >('/reports/purchases', { params: { from, to } });
    return res.data.data;
  },

  async getProductsReport(from: string, to: string) {
    const res = await apiClient.get<
      ApiSuccess<{
        range: { from: string; to: string };
        items: Array<{
          productId: string;
          sku: string;
          productName: string;
          category: string;
          quantitySold: number;
          quantityReturned: number;
          grossSalesPaise: number;
          returnCreditsPaise: number;
          netSalesPaise: number;
        }>;
      }>
    >('/reports/products', { params: { from, to } });
    return res.data.data;
  },

  async getCustomersReport(from: string, to: string, beatId?: string) {
    const res = await apiClient.get<
      ApiSuccess<{
        range: { from: string; to: string };
        items: CustomerReportItemDTO[];
        byBeat?: CustomerByBeatDTO[];
      }>
    >('/reports/customers', { params: { from, to, ...(beatId ? { beatId } : {}) } });
    return res.data.data;
  },

  async getInventoryReport() {
    const res = await apiClient.get<
      ApiSuccess<{
        totalActiveSkus: number;
        totalUnitsInStock: number;
        lowStockCount: number;
        outOfStockCount: number;
        items: InventoryReportItemDTO[];
      }>
    >('/reports/inventory');
    return res.data.data;
  },

  async exportCsv(
    type: ReportExportType,
    from: string,
    to: string,
    beatId?: string,
  ): Promise<Blob> {
    const res = await apiClient.get<Blob>(`/reports/${type}/export`, {
      params: { from, to, ...(beatId ? { beatId } : {}) },
      responseType: 'blob',
    });
    return res.data;
  },
};
