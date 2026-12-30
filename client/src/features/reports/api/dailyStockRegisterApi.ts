import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';

export type RegisterExportMode = 'register' | 'sales' | 'received' | 'closing' | 'movements';

export interface DailyStockRegisterRowDTO {
  serialNo: number;
  productId: string;
  productName: string;
  sku: string;
  category: string;
  unit: string;
  status: 'ACTIVE' | 'INACTIVE';
  lowStockThreshold: number;
  previousClosingQty: number;
  stockReceivedQty: number;
  purchaseInQty: number;
  returnRestockInQty: number;
  openingEntryQty: number;
  saleQty: number;
  grossSaleOutQty: number;
  saleCancelInQty: number;
  auditAdjustmentQty: number;
  closingStockQty: number;
  liveStockQty: number;
  reconciled: boolean;
  stockHealth: 'OUT' | 'LOW' | 'OK';
  movementCount: number;
  sources: string[];
}

export interface DailyStockRegisterSummaryDTO {
  totalProducts: number;
  totalPreviousClosingQty: number;
  totalStockReceivedQty: number;
  totalSaleQty: number;
  totalAuditAdjustmentQty: number;
  totalClosingStockQty: number;
  totalCurrentStockQty: number;
  zeroStockCount: number;
  lowStockCount: number;
  unreconciledCount: number;
}

export interface DailyStockRegisterDTO {
  date: string;
  todayDate: string;
  isToday: boolean;
  timezone: 'Asia/Kolkata';
  summary: DailyStockRegisterSummaryDTO;
  rows: DailyStockRegisterRowDTO[];
}

export interface RegisterMovementHistoryItemDTO {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  movementType:
    | 'OPENING_STOCK'
    | 'SALE_OUT'
    | 'SALE_CANCEL_IN'
    | 'PURCHASE_IN'
    | 'AUDIT_ADJUSTMENT'
    | 'RETURN_RESTOCK_IN';
  quantityDelta: number;
  resultingQuantity: number;
  sourceType: string;
  sourceId: string;
  actorStaffId: string;
  actorName?: string;
  reference: string | null;
  reason: string | null;
  occurredAt: string;
}

export interface RegisterMovementHistoryResponseDTO {
  productId: string;
  range: { from: string; to: string };
  items: RegisterMovementHistoryItemDTO[];
}

export const dailyStockRegisterApi = {
  async getRegister(date?: string): Promise<DailyStockRegisterDTO> {
    const res = await apiClient.get<ApiSuccess<DailyStockRegisterDTO>>(
      '/reports/daily-stock-register',
      { params: date ? { date } : undefined },
    );
    return res.data.data;
  },

  async getProductMovements(
    productId: string,
    from: string,
    to: string,
  ): Promise<RegisterMovementHistoryResponseDTO> {
    const res = await apiClient.get<ApiSuccess<RegisterMovementHistoryResponseDTO>>(
      '/reports/daily-stock-register/movements',
      { params: { productId, from, to } },
    );
    return res.data.data;
  },

  async exportCsv(params: {
    mode: RegisterExportMode;
    date?: string;
    from?: string;
    to?: string;
    productId?: string;
  }): Promise<Blob> {
    const res = await apiClient.get<Blob>('/reports/daily-stock-register/export', {
      params,
      responseType: 'blob',
    });
    return res.data;
  },
};

export const downloadRegisterCsvBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
