import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';
import type {
  BillingHistoryInvoice,
  BillingHistorySummary,
  InvoiceItemSnapshot,
  InvoiceStatus,
  PaymentStatus,
} from '../../billing-history/types';
import type { CustomerType } from '../../customers/types';
import type { PaymentMethod } from '../types';

export type BackendInvoicePaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER';
export type BackendInvoiceStatus = 'ACTIVE' | 'CANCELLED';
export type BackendInvoicePaymentStatus = 'PAID' | 'PARTIAL' | 'PENDING';
export type BackendInvoiceCustomerType = 'RETAIL' | 'WHOLESALE' | 'WALK_IN';

export interface BackendInvoiceItemDTO {
  productId: string;
  productName: string;
  sku: string;
  category: string;
  unit: string;
  quantity: number;
  unitPricePaise: number;
  standardPricePaise: number;
  priceOverriddenBy?: string;
  taxRatePercent: number;
  lineSubtotalPaise: number;
  lineDiscountPaise: number;
  lineTaxablePaise: number;
  lineTaxPaise: number;
  lineTotalPaise: number;
}

export interface BackendInvoiceCustomerSnapshotDTO {
  customerCode: string;
  name: string;
  phone: string;
  gstin?: string;
  address?: string;
  customerType: BackendInvoiceCustomerType;
  beatId?: string;
  beatCode?: string;
  beatName?: string;
}

export interface BackendInvoiceDTO {
  id: string;
  invoiceNumber: string;
  customerId: string | null;
  customerSnapshot: BackendInvoiceCustomerSnapshotDTO;
  invoiceDate: string;
  businessDateKey: string;
  items: BackendInvoiceItemDTO[];
  subtotalPaise: number;
  discountPaise: number;
  taxableAmountPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
  initialPaymentMethod: BackendInvoicePaymentMethod;
  invoiceStatus: BackendInvoiceStatus;
  cancelledAt: string | null;
  cancelReason: string | null;
  amountPaidPaise: number;
  returnedCreditPaise: number;
  effectiveBalanceDuePaise: number;
  paymentStatus: BackendInvoicePaymentStatus;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoicePaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

interface BackendInvoiceListDTO {
  items: BackendInvoiceDTO[];
  pagination: InvoicePaginationMeta;
  summary: BillingHistorySummary;
}

export interface InvoiceListQuery {
  page?: number;
  limit?: number;
  search?: string;
  fromDate?: string;
  toDate?: string;
  paymentStatus?: PaymentStatus;
  invoiceStatus?: InvoiceStatus;
  paymentMethod?: PaymentMethod;
  customerId?: string;
  beatId?: string;
  sortBy?: 'invoiceDate' | 'grandTotal' | 'invoiceNumber';
  sortOrder?: 'asc' | 'desc';
}

export interface InvoiceListResponse {
  items: BillingHistoryInvoice[];
  pagination: InvoicePaginationMeta;
  summary: BillingHistorySummary;
}

export interface InitialPaymentPayload {
  amountPaise: number;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  transactionReference?: string;
  notes?: string;
}

export interface InitialPaymentReceiptDTO {
  id: string;
  receiptReference: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  transactionReference?: string;
}

interface BackendInitialPaymentReceiptDTO {
  id: string;
  receiptReference: string;
  amountPaise: number;
  paymentMethod: BackendInvoicePaymentMethod;
  paymentDate: string;
  transactionReference?: string;
}

export interface CreateInvoicePayload {
  customerId: string | null;
  items: Array<{
    productId: string;
    quantity: number;
    overrideUnitPricePaise?: number;
  }>;
  discountPaise: number;
  paymentMethod: PaymentMethod;
  initialPayment?: InitialPaymentPayload;
}

export interface CreateInvoiceResult {
  invoice: BillingHistoryInvoice;
  initialPaymentReceipt?: InitialPaymentReceiptDTO;
  replayed: boolean;
}

export const toBackendPaymentMethod = (method: PaymentMethod): BackendInvoicePaymentMethod => {
  switch (method) {
    case 'Cash':
      return 'CASH';
    case 'UPI':
      return 'UPI';
    case 'Card':
      return 'CARD';
    case 'Bank Transfer':
      return 'BANK_TRANSFER';
  }
};

export const toUiPaymentMethod = (method: BackendInvoicePaymentMethod): PaymentMethod => {
  switch (method) {
    case 'CASH':
      return 'Cash';
    case 'UPI':
      return 'UPI';
    case 'CARD':
      return 'Card';
    case 'BANK_TRANSFER':
      return 'Bank Transfer';
  }
};

export const toBackendInvoiceStatus = (status: InvoiceStatus): BackendInvoiceStatus =>
  status === 'Active' ? 'ACTIVE' : 'CANCELLED';

export const toUiInvoiceStatus = (status: BackendInvoiceStatus): InvoiceStatus =>
  status === 'ACTIVE' ? 'Active' : 'Cancelled';

export const toBackendPaymentStatus = (status: PaymentStatus): BackendInvoicePaymentStatus => {
  switch (status) {
    case 'Paid':
      return 'PAID';
    case 'Partial':
      return 'PARTIAL';
    case 'Pending':
      return 'PENDING';
  }
};

export const toUiPaymentStatus = (status: BackendInvoicePaymentStatus): PaymentStatus => {
  switch (status) {
    case 'PAID':
      return 'Paid';
    case 'PARTIAL':
      return 'Partial';
    case 'PENDING':
      return 'Pending';
  }
};

const toUiCustomerType = (type: BackendInvoiceCustomerType): CustomerType | 'Walk-in' => {
  switch (type) {
    case 'WHOLESALE':
      return 'Wholesale';
    case 'RETAIL':
      return 'Retail';
    case 'WALK_IN':
      return 'Walk-in';
  }
};

export const mapBackendInvoiceToUi = (dto: BackendInvoiceDTO): BillingHistoryInvoice => {
  const items: InvoiceItemSnapshot[] = dto.items.map((line) => ({
    productId: line.productId,
    productName: line.productName,
    sku: line.sku,
    unit: line.unit,
    quantity: line.quantity,
    unitPricePaise: line.unitPricePaise,
    taxRatePercent: line.taxRatePercent,
    lineSubtotalPaise: line.lineSubtotalPaise,
    lineTaxPaise: line.lineTaxPaise,
  }));

  return {
    id: dto.id,
    invoiceNumber: dto.invoiceNumber,
    customerId: dto.customerId ?? 'WALK-IN',
    customerCode: dto.customerSnapshot.customerCode,
    customerName: dto.customerSnapshot.name,
    customerPhone: dto.customerSnapshot.phone,
    ...(dto.customerSnapshot.gstin ? { customerGstin: dto.customerSnapshot.gstin } : {}),
    customerType: toUiCustomerType(dto.customerSnapshot.customerType),
    ...(dto.customerSnapshot.beatId ? { beatId: dto.customerSnapshot.beatId } : {}),
    ...(dto.customerSnapshot.beatCode ? { beatCode: dto.customerSnapshot.beatCode } : {}),
    ...(dto.customerSnapshot.beatName ? { beatName: dto.customerSnapshot.beatName } : {}),
    invoiceDate: dto.invoiceDate,
    items,
    subtotalPaise: dto.subtotalPaise,
    discountPaise: dto.discountPaise,
    taxPaise: dto.taxPaise,
    grandTotalPaise: dto.grandTotalPaise,
    amountPaidPaise: dto.amountPaidPaise,
    balanceDuePaise: dto.effectiveBalanceDuePaise,
    paymentMethod: toUiPaymentMethod(dto.initialPaymentMethod),
    paymentStatus: toUiPaymentStatus(dto.paymentStatus),
    invoiceStatus: toUiInvoiceStatus(dto.invoiceStatus),
    createdBy: dto.createdByName,
  };
};

export const generateIdempotencyKey = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inv-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
};

export const invoicesApi = {
  async listInvoices(query?: InvoiceListQuery): Promise<InvoiceListResponse> {
    const params: Record<string, string | number> = {};
    if (query?.page) params.page = query.page;
    if (query?.limit) params.limit = query.limit;
    if (query?.search?.trim()) params.search = query.search.trim();
    if (query?.fromDate) params.fromDate = query.fromDate;
    if (query?.toDate) params.toDate = query.toDate;
    if (query?.paymentStatus) params.paymentStatus = toBackendPaymentStatus(query.paymentStatus);
    if (query?.invoiceStatus) params.invoiceStatus = toBackendInvoiceStatus(query.invoiceStatus);
    if (query?.paymentMethod) params.paymentMethod = toBackendPaymentMethod(query.paymentMethod);
    if (query?.customerId) params.customerId = query.customerId;
    if (query?.beatId) params.beatId = query.beatId;
    if (query?.sortBy) params.sortBy = query.sortBy;
    if (query?.sortOrder) params.sortOrder = query.sortOrder;

    const res = await apiClient.get<ApiSuccess<BackendInvoiceListDTO>>('/invoices', { params });
    return {
      items: res.data.data.items.map(mapBackendInvoiceToUi),
      pagination: res.data.data.pagination,
      summary: res.data.data.summary,
    };
  },

  async getInvoice(id: string): Promise<BillingHistoryInvoice> {
    const res = await apiClient.get<ApiSuccess<BackendInvoiceDTO>>(`/invoices/${id}`);
    return mapBackendInvoiceToUi(res.data.data);
  },

  async createInvoice(
    payload: CreateInvoicePayload,
    idempotencyKey: string,
  ): Promise<CreateInvoiceResult> {
    const res = await apiClient.post<
      ApiSuccess<BackendInvoiceDTO & { initialPaymentReceipt?: BackendInitialPaymentReceiptDTO }>
    >(
      '/invoices',
      {
        customerId: payload.customerId,
        items: payload.items,
        discountPaise: payload.discountPaise,
        paymentMethod: toBackendPaymentMethod(payload.paymentMethod),
        ...(payload.initialPayment
          ? {
              initialPayment: {
                amountPaise: payload.initialPayment.amountPaise,
                paymentMethod: toBackendPaymentMethod(payload.initialPayment.paymentMethod),
                paymentDate: payload.initialPayment.paymentDate,
                ...(payload.initialPayment.transactionReference?.trim()
                  ? { transactionReference: payload.initialPayment.transactionReference.trim() }
                  : {}),
                ...(payload.initialPayment.notes?.trim()
                  ? { notes: payload.initialPayment.notes.trim() }
                  : {}),
              },
            }
          : {}),
      },
      {
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
      },
    );
    const replayedHeader = res.headers?.['x-idempotent-replay'];
    const rawReceipt = res.data.data.initialPaymentReceipt;
    return {
      invoice: mapBackendInvoiceToUi(res.data.data),
      ...(rawReceipt
        ? {
            initialPaymentReceipt: {
              id: rawReceipt.id,
              receiptReference: rawReceipt.receiptReference,
              amountPaise: rawReceipt.amountPaise,
              paymentMethod: toUiPaymentMethod(rawReceipt.paymentMethod),
              paymentDate: rawReceipt.paymentDate,
              ...(rawReceipt.transactionReference
                ? { transactionReference: rawReceipt.transactionReference }
                : {}),
            },
          }
        : {}),
      replayed: replayedHeader === 'true',
    };
  },

  async cancelInvoice(id: string, reason?: string): Promise<BillingHistoryInvoice> {
    const res = await apiClient.post<ApiSuccess<BackendInvoiceDTO>>(`/invoices/${id}/cancel`, {
      reason: reason?.trim() || undefined,
    });
    return mapBackendInvoiceToUi(res.data.data);
  },
};
