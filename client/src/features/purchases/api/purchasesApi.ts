import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';
import type {
  PurchaseItemSnapshot,
  PurchasePaymentStatus,
  PurchaseRecord,
  PurchaseStockStatus,
  PurchaseSummary,
  ReceiveStockLineInput,
  StockReceiptEntry,
} from '../types';

export type BackendPurchaseStockStatus =
  'DRAFT' | 'PENDING' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
export type BackendPurchasePaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';

export interface BackendPurchaseDTO {
  id: string;
  purchaseReference: string;
  supplierName: string;
  supplierPhone: string;
  supplierEmail?: string;
  supplierInvoiceRef?: string;
  purchaseDate: string;
  items: PurchaseItemSnapshot[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  amountPaidPaise: number;
  balanceDuePaise: number;
  paymentStatus: BackendPurchasePaymentStatus;
  stockStatus: BackendPurchaseStockStatus;
  receiptHistory: StockReceiptEntry[];
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

const toUiStockStatus = (s: BackendPurchaseStockStatus): PurchaseStockStatus => {
  switch (s) {
    case 'DRAFT':
      return 'Draft';
    case 'PENDING':
      return 'Pending';
    case 'PARTIALLY_RECEIVED':
      return 'Partially Received';
    case 'RECEIVED':
      return 'Received';
    case 'CANCELLED':
      return 'Cancelled';
  }
};

export const toBackendStockStatus = (s: PurchaseStockStatus): BackendPurchaseStockStatus => {
  switch (s) {
    case 'Draft':
      return 'DRAFT';
    case 'Pending':
      return 'PENDING';
    case 'Partially Received':
      return 'PARTIALLY_RECEIVED';
    case 'Received':
      return 'RECEIVED';
    case 'Cancelled':
      return 'CANCELLED';
  }
};

const toUiPaymentStatus = (s: BackendPurchasePaymentStatus): PurchasePaymentStatus => {
  switch (s) {
    case 'UNPAID':
      return 'Unpaid';
    case 'PARTIALLY_PAID':
      return 'Partially Paid';
    case 'PAID':
      return 'Paid';
  }
};

export const toBackendPaymentStatus = (s: PurchasePaymentStatus): BackendPurchasePaymentStatus => {
  switch (s) {
    case 'Unpaid':
      return 'UNPAID';
    case 'Partially Paid':
      return 'PARTIALLY_PAID';
    case 'Paid':
      return 'PAID';
  }
};

export const mapBackendPurchaseToUi = (dto: BackendPurchaseDTO): PurchaseRecord => ({
  id: dto.id,
  purchaseReference: dto.purchaseReference,
  supplierName: dto.supplierName,
  supplierPhone: dto.supplierPhone,
  ...(dto.supplierEmail ? { supplierEmail: dto.supplierEmail } : {}),
  ...(dto.supplierInvoiceRef ? { supplierInvoiceRef: dto.supplierInvoiceRef } : {}),
  purchaseDate: dto.purchaseDate,
  items: dto.items,
  subtotalPaise: dto.subtotalPaise,
  discountPaise: dto.discountPaise,
  taxPaise: dto.taxPaise,
  grandTotalPaise: dto.grandTotalPaise,
  amountPaidPaise: dto.amountPaidPaise,
  balanceDuePaise: dto.balanceDuePaise,
  paymentStatus: toUiPaymentStatus(dto.paymentStatus),
  stockStatus: toUiStockStatus(dto.stockStatus),
  receiptHistory: dto.receiptHistory,
  ...(dto.notes ? { notes: dto.notes } : {}),
  createdBy: dto.createdBy,
  createdAt: dto.createdAt,
  updatedAt: dto.updatedAt,
});

export const purchasesApi = {
  async listPurchases(query?: {
    page?: number;
    limit?: number;
    search?: string;
    fromDate?: string;
    toDate?: string;
    paymentStatus?: PurchasePaymentStatus;
    stockStatus?: PurchaseStockStatus;
  }): Promise<{
    items: PurchaseRecord[];
    pagination: { page: number; limit: number; totalItems: number; totalPages: number };
    summary: PurchaseSummary;
  }> {
    const params: Record<string, string | number> = {};
    if (query?.page) params.page = query.page;
    if (query?.limit) params.limit = query.limit;
    if (query?.search?.trim()) params.search = query.search.trim();
    if (query?.fromDate) params.fromDate = query.fromDate;
    if (query?.toDate) params.toDate = query.toDate;
    if (query?.paymentStatus) params.paymentStatus = toBackendPaymentStatus(query.paymentStatus);
    if (query?.stockStatus) params.stockStatus = toBackendStockStatus(query.stockStatus);

    const res = await apiClient.get<
      ApiSuccess<{
        items: BackendPurchaseDTO[];
        pagination: { page: number; limit: number; totalItems: number; totalPages: number };
        summary: PurchaseSummary;
      }>
    >('/purchases', { params });
    return {
      items: res.data.data.items.map(mapBackendPurchaseToUi),
      pagination: res.data.data.pagination,
      summary: res.data.data.summary,
    };
  },

  async getPurchase(id: string): Promise<PurchaseRecord> {
    const res = await apiClient.get<ApiSuccess<BackendPurchaseDTO>>(`/purchases/${id}`);
    return mapBackendPurchaseToUi(res.data.data);
  },

  async createPurchase(payload: {
    supplierName: string;
    supplierPhone: string;
    supplierEmail?: string;
    supplierInvoiceRef?: string;
    purchaseDate: string;
    discountPaise: number;
    amountPaidPaise: number;
    initialStatus: 'Draft' | 'Pending';
    notes?: string;
    items: Array<{
      productId: string;
      quantityOrdered: number;
      unitPurchasePricePaise: number;
    }>;
  }): Promise<PurchaseRecord> {
    const res = await apiClient.post<ApiSuccess<BackendPurchaseDTO>>('/purchases', {
      supplierName: payload.supplierName,
      supplierPhone: payload.supplierPhone,
      supplierEmail: payload.supplierEmail?.trim() || undefined,
      supplierInvoiceRef: payload.supplierInvoiceRef?.trim() || undefined,
      purchaseDate: payload.purchaseDate,
      discountPaise: payload.discountPaise,
      amountPaidPaise: payload.amountPaidPaise,
      initialStatus: payload.initialStatus === 'Draft' ? 'DRAFT' : 'PENDING',
      notes: payload.notes?.trim() || undefined,
      items: payload.items,
    });
    return mapBackendPurchaseToUi(res.data.data);
  },

  async receivePurchase(
    id: string,
    payload: {
      receivedDate: string;
      notes?: string;
      lines: readonly ReceiveStockLineInput[];
    },
    idempotencyKey: string,
  ): Promise<{ purchase: PurchaseRecord; movementsCreated: number; replayed: boolean }> {
    const res = await apiClient.post<
      ApiSuccess<{ purchase: BackendPurchaseDTO; movementsCreated: number }>
    >(
      `/purchases/${id}/receive`,
      {
        receivedDate: payload.receivedDate,
        notes: payload.notes?.trim() || undefined,
        lines: payload.lines,
      },
      {
        headers: { 'Idempotency-Key': idempotencyKey },
      },
    );
    return {
      purchase: mapBackendPurchaseToUi(res.data.data.purchase),
      movementsCreated: res.data.data.movementsCreated,
      replayed: res.headers?.['x-idempotent-replay'] === 'true',
    };
  },

  async cancelPurchase(id: string): Promise<PurchaseRecord> {
    const res = await apiClient.post<ApiSuccess<BackendPurchaseDTO>>(`/purchases/${id}/cancel`);
    return mapBackendPurchaseToUi(res.data.data);
  },
};
