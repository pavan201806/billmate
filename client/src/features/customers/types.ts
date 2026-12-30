export type CustomerType = 'Wholesale' | 'Retail';

export type CustomerStatus = 'Active' | 'Inactive';

export type BackendCustomerType = 'WHOLESALE' | 'RETAIL';

export type BackendCustomerStatus = 'ACTIVE' | 'INACTIVE';

export type CustomerSortField = 'name' | 'createdAt' | 'creditLimit' | 'openingBalance';

/**
 * Canonical Customer model shared by Customer Management and New Billing (POS).
 * All monetary fields are stored strictly in integer paise (₹1 = 100 paise).
 */
export interface CustomerBeatRef {
  id: string;
  beatCode: string;
  name: string;
  area?: string;
  assignedSalespersonName?: string;
  status: 'Active' | 'Inactive';
}

export interface Customer {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
  /** Explicit opening receivable balance stored separately from invoice-derived dues. */
  openingBalancePaise?: number;
  /** Derived live outstanding balance (openingBalancePaise + active invoice dues). */
  outstandingBalancePaise: number;
  beatId?: string | null;
  beat?: CustomerBeatRef;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCustomerInput {
  /** Optional: server auto-generates CUST-XXXX via business-scoped Counter when omitted. */
  customerCode?: string;
  name: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
  openingBalancePaise?: number;
  beatId?: string | null;
}

export interface UpdateCustomerInput {
  customerCode: string;
  name: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
  beatId?: string | null;
}

export interface CustomerListQuery {
  page?: number;
  limit?: number;
  search?: string;
  customerType?: BackendCustomerType;
  beatId?: string;
  balanceStatus?: 'DUE' | 'SETTLED';
  status?: 'ACTIVE' | 'INACTIVE' | 'ALL';
  sortBy?: CustomerSortField;
  sortOrder?: 'asc' | 'desc';
}

export interface CustomerPaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface CustomerSummaryCounts {
  total: number;
  active: number;
  inactiveCount: number;
  wholesale: number;
  retail: number;
  withDues: number;
  totalOutstandingPaise: number;
}

export interface CustomerListResponse {
  items: Customer[];
  pagination: CustomerPaginationMeta;
  summary: CustomerSummaryCounts;
}

/**
 * POS-compatible view shape (adds Walk-in support without changing canonical Customer records).
 */
export interface PosCustomerView {
  id: string;
  code: string;
  name: string;
  phone: string;
  type: CustomerType | 'Walk-in';
  address?: string;
  previousOutstandingPaise: number;
}

export const toPosCustomer = (customer: Customer): PosCustomerView => ({
  id: customer.id,
  code: customer.customerCode,
  name: customer.name,
  phone: customer.phone,
  type: customer.customerType,
  address: customer.address,
  previousOutstandingPaise: customer.outstandingBalancePaise,
});
