import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';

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
}

export interface CollectionsReportDTO {
  range: { from: string; to: string };
  totalCollectedPaise: number;
  outgoingRefundsPaise: number;
  outgoingRefundCount: number;
  byMethod: Array<{ method: string; count: number; amountPaise: number }>;
  trend: Array<{ dateKey: string; count: number; amountPaise: number }>;
}

export type ReportExportType =
  'sales' | 'collections' | 'outstanding' | 'purchases' | 'products' | 'customers' | 'inventory';

export interface OutstandingReportItemDTO {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  dateKey: string;
  grandTotalPaise: number;
  amountPaidPaise: number;
  returnedCreditPaise: number;
  effectiveBalanceDuePaise: number;
  paymentStatus: string;
}

export interface CustomerReportItemDTO {
  customerId: string | null;
  customerName: string;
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
  async getSalesReport(from: string, to: string, granularity: 'day' | 'week' | 'month' = 'day') {
    const res = await apiClient.get<ApiSuccess<SalesReportDTO>>('/reports/sales', {
      params: { from, to, granularity },
    });
    return res.data.data;
  },

  async getCollectionsReport(from: string, to: string) {
    const res = await apiClient.get<ApiSuccess<CollectionsReportDTO>>('/reports/collections', {
      params: { from, to },
    });
    return res.data.data;
  },

  async getOutstandingReport() {
    const res =
      await apiClient.get<
        ApiSuccess<{ totalOutstandingPaise: number; items: OutstandingReportItemDTO[] }>
      >('/reports/outstanding');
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

  async getCustomersReport(from: string, to: string) {
    const res = await apiClient.get<
      ApiSuccess<{ range: { from: string; to: string }; items: CustomerReportItemDTO[] }>
    >('/reports/customers', { params: { from, to } });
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

  async exportCsv(type: ReportExportType, from: string, to: string): Promise<Blob> {
    const res = await apiClient.get<Blob>(`/reports/${type}/export`, {
      params: { from, to },
      responseType: 'blob',
    });
    return res.data;
  },
};
