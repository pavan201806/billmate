import { create } from 'zustand';
import { INITIAL_CUSTOMERS } from '../data/mockCustomers';
import { normalizeCustomerPhone } from '../schemas/customerSchemas';
import type { CreateCustomerInput, Customer, CustomerStatus, UpdateCustomerInput } from '../types';

interface CustomerMutationResult {
  ok: boolean;
  error?: string;
  field?: 'customerCode' | 'phone';
  customer?: Customer;
}

interface CustomerStoreState {
  customers: Customer[];
  addCustomer: (input: CreateCustomerInput) => CustomerMutationResult;
  updateCustomer: (id: string, input: UpdateCustomerInput) => CustomerMutationResult;
  setCustomerStatus: (id: string, status: CustomerStatus) => CustomerMutationResult;
  resetCustomers: () => void;
}

const cloneInitialCustomers = (): Customer[] => INITIAL_CUSTOMERS.map((c) => ({ ...c }));

const normalizeCode = (code: string): string => code.trim().toUpperCase();

const todayIsoDate = (): string => new Date().toISOString().slice(0, 10);

let nextSeq = 1;

export const useCustomerStore = create<CustomerStoreState>((set, get) => ({
  customers: cloneInitialCustomers(),

  addCustomer: (input) => {
    const code = normalizeCode(input.customerCode);
    const phone = normalizeCustomerPhone(input.phone);

    if (get().customers.some((c) => normalizeCode(c.customerCode) === code)) {
      return {
        ok: false,
        field: 'customerCode',
        error: `A customer with code "${code}" already exists.`,
      };
    }

    if (get().customers.some((c) => normalizeCustomerPhone(c.phone) === phone)) {
      return {
        ok: false,
        field: 'phone',
        error: `A customer with phone number "${phone}" already exists.`,
      };
    }

    const today = todayIsoDate();
    const newCustomer: Customer = {
      id: `cust-local-${Date.now()}-${nextSeq++}`,
      customerCode: code,
      name: input.name.trim(),
      phone,
      email: input.email?.trim() || undefined,
      customerType: input.customerType,
      address: input.address?.trim() || undefined,
      gstin: input.gstin?.trim().toUpperCase() || undefined,
      creditLimitPaise:
        input.creditLimitPaise !== undefined
          ? Math.max(0, Math.round(input.creditLimitPaise))
          : undefined,
      outstandingBalancePaise: 0,
      status: 'Active',
      createdAt: today,
      updatedAt: today,
    };

    set((state) => ({ customers: [newCustomer, ...state.customers] }));
    return { ok: true, customer: newCustomer };
  },

  updateCustomer: (id, input) => {
    const current = get().customers.find((c) => c.id === id);
    if (!current) {
      return { ok: false, error: 'Customer not found.' };
    }

    const code = normalizeCode(input.customerCode);
    const phone = normalizeCustomerPhone(input.phone);

    if (get().customers.some((c) => c.id !== id && normalizeCode(c.customerCode) === code)) {
      return {
        ok: false,
        field: 'customerCode',
        error: `Another customer already uses code "${code}".`,
      };
    }

    if (get().customers.some((c) => c.id !== id && normalizeCustomerPhone(c.phone) === phone)) {
      return {
        ok: false,
        field: 'phone',
        error: `Another customer already uses phone number "${phone}".`,
      };
    }

    // Preserve ID, createdAt, and outstandingBalancePaise (adjusted only via billing/payments).
    const updated: Customer = {
      ...current,
      customerCode: code,
      name: input.name.trim(),
      phone,
      email: input.email?.trim() || undefined,
      customerType: input.customerType,
      address: input.address?.trim() || undefined,
      gstin: input.gstin?.trim().toUpperCase() || undefined,
      creditLimitPaise:
        input.creditLimitPaise !== undefined
          ? Math.max(0, Math.round(input.creditLimitPaise))
          : undefined,
      updatedAt: todayIsoDate(),
    };

    set((state) => ({
      customers: state.customers.map((c) => (c.id === id ? updated : c)),
    }));
    return { ok: true, customer: updated };
  },

  setCustomerStatus: (id, status) => {
    const current = get().customers.find((c) => c.id === id);
    if (!current) {
      return { ok: false, error: 'Customer not found.' };
    }

    const updated: Customer = {
      ...current,
      status,
      updatedAt: todayIsoDate(),
    };

    set((state) => ({
      customers: state.customers.map((c) => (c.id === id ? updated : c)),
    }));
    return { ok: true, customer: updated };
  },

  resetCustomers: () => {
    set({ customers: cloneInitialCustomers() });
  },
}));
