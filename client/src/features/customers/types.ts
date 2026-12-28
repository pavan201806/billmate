export type CustomerType = 'Wholesale' | 'Retail';

export type CustomerStatus = 'Active' | 'Inactive';

/**
 * Canonical Customer model shared by Customer Management and New Billing (POS).
 * All monetary fields are stored strictly in integer paise (₹1 = 100 paise).
 */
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
  outstandingBalancePaise: number;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCustomerInput {
  customerCode: string;
  name: string;
  phone: string;
  email?: string;
  customerType: CustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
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
