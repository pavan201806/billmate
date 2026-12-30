import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';
import {
  toBackendPaymentMethod,
  toUiPaymentMethod,
  type BackendInvoicePaymentMethod,
} from '../../billing/api/invoicesApi';
import type { PaymentMethod } from '../../billing/types';
import type { PaymentCollectionsSummary, PaymentRecord } from '../types';

export interface BackendPaymentAllocationDTO {
  invoiceId: string;
  invoiceNumber: string;
  allocatedAmountPaise: number;
}

export interface BackendPaymentDTO {
  id: string;
  receiptReference: string;
  customerId: string | null;
  customerSnapshot: {
    customerCode: string;
    name: string;
    phone: string;
    customerType: 'WHOLESALE' | 'RETAIL' | 'WALK_IN';
    beatId?: string;
    beatCode?: string;
    beatName?: string;
  };
  amountPaise: number;
  paymentMethod: BackendInvoicePaymentMethod;
  paymentDate: string;
  paidAt: string;
  transactionReference?: string;
  notes?: string;
  recordedBy: string;
  recordedByName: string;
  status: 'POSTED' | 'VOIDED';
  allocations: BackendPaymentAllocationDTO[];
  createdAt: string;
}

export interface CollectionsSummaryResponse extends PaymentCollectionsSummary {
  outstandingInvoiceCount: number;
}

export interface CreatePaymentPayload {
  amountPaise: number;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  transactionReference?: string;
  notes?: string;
  allocations: Array<{
    invoiceId: string;
    amountPaise: number;
  }>;
}

export interface CreatePaymentApiResult {
  payment: PaymentRecord;
  updatedInvoices: Array<{
    id: string;
    invoiceNumber: string;
    amountPaidPaise: number;
    effectiveBalanceDuePaise: number;
    paymentStatus: 'PAID' | 'PARTIAL' | 'PENDING';
  }>;
  replayed: boolean;
}

export const mapBackendPaymentToUi = (dto: BackendPaymentDTO): PaymentRecord => {
  const firstAlloc = dto.allocations[0];
  return {
    id: dto.id,
    receiptReference: dto.receiptReference,
    invoiceId: firstAlloc?.invoiceId ?? '',
    invoiceNumber: firstAlloc?.invoiceNumber ?? '—',
    customerId: dto.customerId ?? 'WALK-IN',
    customerName: dto.customerSnapshot.name,
    customerPhone: dto.customerSnapshot.phone,
    ...(dto.customerSnapshot.beatId ? { beatId: dto.customerSnapshot.beatId } : {}),
    ...(dto.customerSnapshot.beatCode ? { beatCode: dto.customerSnapshot.beatCode } : {}),
    ...(dto.customerSnapshot.beatName ? { beatName: dto.customerSnapshot.beatName } : {}),
    amountPaise: dto.amountPaise,
    paymentMethod: toUiPaymentMethod(dto.paymentMethod),
    paymentDate: dto.paymentDate,
    ...(dto.transactionReference ? { transactionReference: dto.transactionReference } : {}),
    ...(dto.notes ? { notes: dto.notes } : {}),
    recordedBy: dto.recordedByName,
    createdAt: dto.createdAt,
  };
};

export const paymentsApi = {
  async listPayments(params?: {
    page?: number;
    limit?: number;
    search?: string;
    fromDate?: string;
    toDate?: string;
    paymentMethod?: PaymentMethod;
    customerId?: string;
    invoiceId?: string;
    beatId?: string;
  }): Promise<{
    items: PaymentRecord[];
    pagination: { page: number; limit: number; totalItems: number; totalPages: number };
  }> {
    const query: Record<string, string | number> = {};
    if (params?.page) query.page = params.page;
    if (params?.limit) query.limit = params.limit;
    if (params?.search?.trim()) query.search = params.search.trim();
    if (params?.fromDate) query.fromDate = params.fromDate;
    if (params?.toDate) query.toDate = params.toDate;
    if (params?.paymentMethod) query.paymentMethod = toBackendPaymentMethod(params.paymentMethod);
    if (params?.customerId) query.customerId = params.customerId;
    if (params?.invoiceId) query.invoiceId = params.invoiceId;
    if (params?.beatId) query.beatId = params.beatId;

    const res = await apiClient.get<
      ApiSuccess<{
        items: BackendPaymentDTO[];
        pagination: { page: number; limit: number; totalItems: number; totalPages: number };
      }>
    >('/payments', { params: query });

    return {
      items: res.data.data.items.map(mapBackendPaymentToUi),
      pagination: res.data.data.pagination,
    };
  },

  async getPayment(id: string): Promise<PaymentRecord> {
    const res = await apiClient.get<ApiSuccess<BackendPaymentDTO>>(`/payments/${id}`);
    return mapBackendPaymentToUi(res.data.data);
  },

  async createPayment(
    payload: CreatePaymentPayload,
    idempotencyKey: string,
  ): Promise<CreatePaymentApiResult> {
    const res = await apiClient.post<
      ApiSuccess<{
        payment: BackendPaymentDTO;
        updatedInvoices: CreatePaymentApiResult['updatedInvoices'];
      }>
    >(
      '/payments',
      {
        amountPaise: payload.amountPaise,
        paymentMethod: toBackendPaymentMethod(payload.paymentMethod),
        paymentDate: payload.paymentDate,
        transactionReference: payload.transactionReference?.trim() || undefined,
        notes: payload.notes?.trim() || undefined,
        allocations: payload.allocations,
      },
      {
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
      },
    );
    return {
      payment: mapBackendPaymentToUi(res.data.data.payment),
      updatedInvoices: res.data.data.updatedInvoices,
      replayed: res.headers?.['x-idempotent-replay'] === 'true',
    };
  },

  async getCollectionsSummary(): Promise<CollectionsSummaryResponse> {
    const res = await apiClient.get<ApiSuccess<CollectionsSummaryResponse>>('/collections/summary');
    return res.data.data;
  },
};
