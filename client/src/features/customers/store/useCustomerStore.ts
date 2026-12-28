import { create } from 'zustand';
import { extractApiError } from '../../../lib/apiClient';
import { customersApi } from '../api/customersApi';
import { INITIAL_CUSTOMERS } from '../data/mockCustomers';
import { normalizeCustomerPhone } from '../schemas/customerSchemas';
import type {
  CreateCustomerInput,
  Customer,
  CustomerListQuery,
  CustomerPaginationMeta,
  CustomerStatus,
  CustomerSummaryCounts,
  UpdateCustomerInput,
} from '../types';

interface CustomerMutationResult {
  ok: boolean;
  error?: string;
  code?: string;
  field?: 'customerCode' | 'phone';
  customer?: Customer;
}

const DEFAULT_PAGINATION: CustomerPaginationMeta = {
  page: 1,
  limit: 10,
  totalItems: 0,
  totalPages: 1,
};

const computeLocalSummary = (list: readonly Customer[]): CustomerSummaryCounts => {
  let active = 0;
  let inactiveCount = 0;
  let wholesale = 0;
  let retail = 0;
  let withDues = 0;
  let totalOutstandingPaise = 0;

  for (const c of list) {
    if (c.status !== 'Active') {
      inactiveCount += 1;
      continue;
    }
    active += 1;
    if (c.customerType === 'Wholesale') wholesale += 1;
    else retail += 1;
    if (c.outstandingBalancePaise > 0) {
      withDues += 1;
      totalOutstandingPaise += c.outstandingBalancePaise;
    }
  }
  return {
    total: active,
    active,
    inactiveCount,
    wholesale,
    retail,
    withDues,
    totalOutstandingPaise,
  };
};

const mapConflictField = (code: string): 'customerCode' | 'phone' | undefined => {
  if (code === 'DUPLICATE_CUSTOMER_CODE') return 'customerCode';
  if (code === 'DUPLICATE_PHONE') return 'phone';
  return undefined;
};

interface CustomerStoreState {
  customers: Customer[];
  pagination: CustomerPaginationMeta;
  summary: CustomerSummaryCounts;
  lastQuery: CustomerListQuery | null;
  hasLoadedFromApi: boolean;
  isLoading: boolean;
  isMutating: boolean;
  error: string | null;

  // API-backed actions (Customer Management + New Billing POS)
  fetchCustomers: (query?: CustomerListQuery) => Promise<boolean>;
  createCustomerApi: (input: CreateCustomerInput) => Promise<CustomerMutationResult>;
  updateCustomerApi: (id: string, input: UpdateCustomerInput) => Promise<CustomerMutationResult>;
  setCustomerStatusApi: (id: string, status: CustomerStatus) => Promise<CustomerMutationResult>;
  clearError: () => void;

  // Legacy client-side compatibility helpers retained for not-yet-migrated mock modules
  // (Billing History, Payment Collections, Sales Returns, Reports) until Phase 3 Tasks 4–10.
  addCustomer: (input: CreateCustomerInput) => CustomerMutationResult;
  updateCustomer: (id: string, input: UpdateCustomerInput) => CustomerMutationResult;
  setCustomerStatus: (id: string, status: CustomerStatus) => CustomerMutationResult;
  resetCustomers: () => void;
}

const cloneInitialCustomers = (): Customer[] => INITIAL_CUSTOMERS.map((c) => ({ ...c }));

const normalizeCode = (code: string): string => code.trim().toUpperCase();

const todayIsoDate = (): string => new Date().toISOString().slice(0, 10);

let nextSeq = 1;
let latestFetchRequestId = 0;

export const useCustomerStore = create<CustomerStoreState>((set, get) => ({
  customers: cloneInitialCustomers(),
  pagination: { ...DEFAULT_PAGINATION },
  summary: computeLocalSummary(INITIAL_CUSTOMERS),
  lastQuery: null,
  hasLoadedFromApi: false,
  isLoading: false,
  isMutating: false,
  error: null,

  fetchCustomers: async (query) => {
    const requestId = ++latestFetchRequestId;
    const effectiveQuery = query ?? get().lastQuery ?? { page: 1, limit: 10, status: 'ACTIVE' };
    set({ isLoading: true, error: null, lastQuery: effectiveQuery });
    try {
      const res = await customersApi.listCustomers(effectiveQuery);
      // Discard stale out-of-order responses.
      if (requestId !== latestFetchRequestId) return false;
      set({
        customers: res.items,
        pagination: res.pagination,
        summary: res.summary,
        hasLoadedFromApi: true,
        isLoading: false,
        error: null,
      });
      return true;
    } catch (err) {
      if (requestId !== latestFetchRequestId) return false;
      const parsed = extractApiError(err);
      set({ isLoading: false, error: parsed.message });
      return false;
    }
  },

  createCustomerApi: async (input) => {
    set({ isMutating: true, error: null });
    try {
      const customer = await customersApi.createCustomer(input);
      set({ isMutating: false });
      return { ok: true, customer };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false });
      return {
        ok: false,
        code: parsed.code,
        field: mapConflictField(parsed.code),
        error: parsed.message,
      };
    }
  },

  updateCustomerApi: async (id, input) => {
    set({ isMutating: true, error: null });
    try {
      const customer = await customersApi.updateCustomer(id, input);
      set((state) => ({
        customers: state.customers.map((c) => (c.id === id ? customer : c)),
        isMutating: false,
      }));
      return { ok: true, customer };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false });
      return {
        ok: false,
        code: parsed.code,
        field: mapConflictField(parsed.code),
        error: parsed.message,
      };
    }
  },

  setCustomerStatusApi: async (id, status) => {
    set({ isMutating: true, error: null });
    try {
      const customer = await customersApi.setCustomerStatus(id, status);
      set({ isMutating: false });
      return { ok: true, customer };
    } catch (err) {
      const parsed = extractApiError(err);
      set({ isMutating: false });
      return { ok: false, code: parsed.code, error: parsed.message };
    }
  },

  clearError: () => set({ error: null }),

  // --- Client-side compatibility helpers for mock-only modules ---

  addCustomer: (input) => {
    const code = normalizeCode(input.customerCode ?? `CUST-LOCAL-${nextSeq}`);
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
    const opening =
      input.openingBalancePaise !== undefined
        ? Math.max(0, Math.round(input.openingBalancePaise))
        : 0;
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
      openingBalancePaise: opening,
      outstandingBalancePaise: opening,
      status: 'Active',
      createdAt: today,
      updatedAt: today,
    };

    set((state) => {
      const customers = [newCustomer, ...state.customers];
      return { customers, summary: computeLocalSummary(customers) };
    });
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

    // Preserve ID, createdAt, openingBalancePaise, and outstandingBalancePaise.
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

    set((state) => {
      const customers = state.customers.map((c) => (c.id === id ? updated : c));
      return { customers, summary: computeLocalSummary(customers) };
    });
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

    set((state) => {
      const customers = state.customers.map((c) => (c.id === id ? updated : c));
      return { customers, summary: computeLocalSummary(customers) };
    });
    return { ok: true, customer: updated };
  },

  resetCustomers: () => {
    const initial = cloneInitialCustomers();
    latestFetchRequestId += 1;
    set({
      customers: initial,
      pagination: { ...DEFAULT_PAGINATION },
      summary: computeLocalSummary(initial),
      lastQuery: null,
      hasLoadedFromApi: false,
      isLoading: false,
      isMutating: false,
      error: null,
    });
  },
}));
