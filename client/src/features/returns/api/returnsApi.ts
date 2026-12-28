import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';
import {
  toBackendPaymentMethod,
  toUiPaymentMethod,
  type BackendInvoicePaymentMethod,
} from '../../billing/api/invoicesApi';
import type { PaymentMethod } from '../../billing/types';
import type {
  RefundRecord,
  RefundStatus,
  RestockSummaryStatus,
  ReturnItemCondition,
  ReturnReason,
  SalesReturnItemSnapshot,
  SalesReturnRecord,
  SalesReturnsSummary,
} from '../types';

const REASON_TO_BE: Record<ReturnReason, string> = {
  'Defective / Damaged': 'DEFECTIVE_DAMAGED',
  'Wrong Item Delivered': 'WRONG_ITEM',
  'Quality Issue': 'QUALITY_ISSUE',
  'Customer Changed Mind': 'CHANGED_MIND',
  'Expired / Near Expiry': 'EXPIRED',
  Other: 'OTHER',
};
const REASON_TO_UI: Record<string, ReturnReason> = Object.fromEntries(
  Object.entries(REASON_TO_BE).map(([k, v]) => [v, k as ReturnReason]),
);

const COND_TO_BE: Record<ReturnItemCondition, string> = {
  'Good / Sealed': 'GOOD_SEALED',
  Opened: 'OPENED',
  Damaged: 'DAMAGED',
};
const COND_TO_UI: Record<string, ReturnItemCondition> = Object.fromEntries(
  Object.entries(COND_TO_BE).map(([k, v]) => [v, k as ReturnItemCondition]),
);

const REFUND_STATUS_TO_UI: Record<string, RefundStatus> = {
  NOT_ELIGIBLE: 'Not Eligible',
  PENDING: 'Pending',
  PARTIALLY_REFUNDED: 'Partially Refunded',
  REFUNDED: 'Refunded',
};

const REFUND_STATUS_TO_BE: Record<RefundStatus, string> = {
  'Not Eligible': 'NOT_ELIGIBLE',
  Pending: 'PENDING',
  'Partially Refunded': 'PARTIALLY_REFUNDED',
  Refunded: 'REFUNDED',
};

const RESTOCK_TO_UI: Record<string, RestockSummaryStatus> = {
  RESTOCKED: 'Restocked',
  PARTIAL_RESTOCK: 'Partial Restock',
  NO_RESTOCK: 'No Restock',
};

interface BackendReturnDTO {
  id: string;
  returnNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string | null;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  returnDate: string;
  reason: string;
  notes?: string;
  items: Array<Omit<SalesReturnItemSnapshot, 'condition'> & { condition: string }>;
  totalReturnQuantity: number;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  returnTotalPaise: number;
  outstandingAdjustmentPaise: number;
  refundableCapPaise: number;
  refundedAmountPaise: number;
  returnStatus: 'CONFIRMED';
  refundStatus: string;
  restockStatus: string;
  createdBy: string;
  createdAt: string;
}

interface BackendRefundDTO {
  id: string;
  refundReference: string;
  returnId: string;
  returnNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string | null;
  customerName: string;
  amountPaise: number;
  refundMethod: BackendInvoicePaymentMethod;
  refundDate: string;
  transactionReference?: string;
  notes?: string;
  processedBy: string;
  createdAt: string;
}

const mapReturn = (dto: BackendReturnDTO): SalesReturnRecord => ({
  ...dto,
  customerId: dto.customerId ?? 'WALK-IN',
  reason: REASON_TO_UI[dto.reason] ?? 'Other',
  items: dto.items.map((i) => ({ ...i, condition: COND_TO_UI[i.condition] ?? 'Damaged' })),
  returnStatus: 'Confirmed',
  refundStatus: REFUND_STATUS_TO_UI[dto.refundStatus] ?? 'Not Eligible',
  restockStatus: RESTOCK_TO_UI[dto.restockStatus] ?? 'No Restock',
  restockBatchApplied: dto.items.some((i) => i.restockApplied),
});

const mapRefund = (dto: BackendRefundDTO): RefundRecord => ({
  ...dto,
  customerId: dto.customerId ?? 'WALK-IN',
  refundMethod: toUiPaymentMethod(dto.refundMethod),
});

export const returnsApi = {
  async listReturns(query?: {
    page?: number;
    limit?: number;
    search?: string;
    fromDate?: string;
    toDate?: string;
    refundStatus?: RefundStatus;
    invoiceId?: string;
  }): Promise<{
    items: SalesReturnRecord[];
    pagination: { page: number; limit: number; totalItems: number; totalPages: number };
    summary: SalesReturnsSummary;
  }> {
    const params: Record<string, string | number> = {};
    if (query?.page) params.page = query.page;
    if (query?.limit) params.limit = query.limit;
    if (query?.search?.trim()) params.search = query.search.trim();
    if (query?.fromDate) params.fromDate = query.fromDate;
    if (query?.toDate) params.toDate = query.toDate;
    if (query?.refundStatus) params.refundStatus = REFUND_STATUS_TO_BE[query.refundStatus];
    if (query?.invoiceId) params.invoiceId = query.invoiceId;

    const res = await apiClient.get<
      ApiSuccess<{
        items: BackendReturnDTO[];
        pagination: { page: number; limit: number; totalItems: number; totalPages: number };
        summary: SalesReturnsSummary;
      }>
    >('/returns', { params });
    return {
      items: res.data.data.items.map(mapReturn),
      pagination: res.data.data.pagination,
      summary: res.data.data.summary,
    };
  },

  async createReturn(
    payload: {
      invoiceId: string;
      returnDate: string;
      reason: ReturnReason;
      notes?: string;
      items: Array<{
        productId: string;
        returnQuantity: number;
        condition: ReturnItemCondition;
        restock: boolean;
      }>;
    },
    idempotencyKey: string,
  ): Promise<{ salesReturn: SalesReturnRecord; replayed: boolean }> {
    const res = await apiClient.post<ApiSuccess<BackendReturnDTO>>(
      '/returns',
      {
        invoiceId: payload.invoiceId,
        returnDate: payload.returnDate,
        reason: REASON_TO_BE[payload.reason],
        notes: payload.notes?.trim() || undefined,
        items: payload.items.map((i) => ({
          productId: i.productId,
          returnQuantity: i.returnQuantity,
          condition: COND_TO_BE[i.condition],
          restock: i.restock,
        })),
      },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
    return {
      salesReturn: mapReturn(res.data.data),
      replayed: res.headers?.['x-idempotent-replay'] === 'true',
    };
  },

  async processRefund(
    returnId: string,
    payload: {
      amountPaise: number;
      refundMethod: PaymentMethod;
      refundDate: string;
      transactionReference?: string;
      notes?: string;
    },
    idempotencyKey: string,
  ): Promise<{ refund: RefundRecord; salesReturn: SalesReturnRecord; replayed: boolean }> {
    const res = await apiClient.post<
      ApiSuccess<{ refund: BackendRefundDTO; salesReturn: BackendReturnDTO }>
    >(
      `/returns/${returnId}/refunds`,
      {
        amountPaise: payload.amountPaise,
        refundMethod: toBackendPaymentMethod(payload.refundMethod),
        refundDate: payload.refundDate,
        transactionReference: payload.transactionReference?.trim() || undefined,
        notes: payload.notes?.trim() || undefined,
      },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
    return {
      refund: mapRefund(res.data.data.refund),
      salesReturn: mapReturn(res.data.data.salesReturn),
      replayed: res.headers?.['x-idempotent-replay'] === 'true',
    };
  },

  async listRefunds(query?: {
    page?: number;
    limit?: number;
    invoiceId?: string;
    returnId?: string;
  }): Promise<{
    items: RefundRecord[];
    pagination: { page: number; limit: number; totalItems: number; totalPages: number };
  }> {
    const res = await apiClient.get<
      ApiSuccess<{
        items: BackendRefundDTO[];
        pagination: { page: number; limit: number; totalItems: number; totalPages: number };
      }>
    >('/refunds', { params: query });
    return {
      items: res.data.data.items.map(mapRefund),
      pagination: res.data.data.pagination,
    };
  },
};
