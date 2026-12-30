import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';
import type {
  BackendCustomerStatus,
  BackendCustomerType,
  CreateCustomerInput,
  Customer,
  CustomerListQuery,
  CustomerListResponse,
  CustomerPaginationMeta,
  CustomerStatus,
  CustomerSummaryCounts,
  CustomerType,
  UpdateCustomerInput,
} from '../types';

interface BackendCustomerDTO {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  email?: string;
  customerType: BackendCustomerType;
  address?: string;
  gstin?: string;
  creditLimitPaise?: number;
  openingBalancePaise: number;
  outstandingBalancePaise: number;
  beatId?: string | null;
  beat?: {
    id: string;
    beatCode: string;
    name: string;
    area?: string;
    assignedSalespersonName?: string;
    status: 'ACTIVE' | 'INACTIVE';
  };
  status: BackendCustomerStatus;
  createdAt: string;
  updatedAt: string;
}

interface BackendCustomerListDTO {
  items: BackendCustomerDTO[];
  pagination: CustomerPaginationMeta;
  summary: CustomerSummaryCounts;
}

export const toUiCustomerType = (type: BackendCustomerType): CustomerType =>
  type === 'WHOLESALE' ? 'Wholesale' : 'Retail';

export const toBackendCustomerType = (type: CustomerType): BackendCustomerType =>
  type === 'Wholesale' ? 'WHOLESALE' : 'RETAIL';

export const toUiCustomerStatus = (status: BackendCustomerStatus): CustomerStatus =>
  status === 'ACTIVE' ? 'Active' : 'Inactive';

export const toBackendCustomerStatus = (status: CustomerStatus): BackendCustomerStatus =>
  status === 'Active' ? 'ACTIVE' : 'INACTIVE';

export const mapBackendCustomerToUi = (dto: BackendCustomerDTO): Customer => ({
  id: dto.id,
  customerCode: dto.customerCode,
  name: dto.name,
  phone: dto.phone,
  ...(dto.email ? { email: dto.email } : {}),
  customerType: toUiCustomerType(dto.customerType),
  ...(dto.address ? { address: dto.address } : {}),
  ...(dto.gstin ? { gstin: dto.gstin } : {}),
  ...(dto.creditLimitPaise !== undefined ? { creditLimitPaise: dto.creditLimitPaise } : {}),
  openingBalancePaise: dto.openingBalancePaise,
  outstandingBalancePaise: dto.outstandingBalancePaise,
  beatId: dto.beatId ?? null,
  ...(dto.beat
    ? {
        beat: {
          id: dto.beat.id,
          beatCode: dto.beat.beatCode,
          name: dto.beat.name,
          ...(dto.beat.area ? { area: dto.beat.area } : {}),
          ...(dto.beat.assignedSalespersonName
            ? { assignedSalespersonName: dto.beat.assignedSalespersonName }
            : {}),
          status: dto.beat.status === 'ACTIVE' ? 'Active' : 'Inactive',
        },
      }
    : {}),
  status: toUiCustomerStatus(dto.status),
  createdAt: dto.createdAt.slice(0, 10),
  updatedAt: dto.updatedAt.slice(0, 10),
});

export const customersApi = {
  async listCustomers(query?: CustomerListQuery): Promise<CustomerListResponse> {
    const params: Record<string, string | number> = {};
    if (query?.page) params.page = query.page;
    if (query?.limit) params.limit = query.limit;
    if (query?.search?.trim()) params.search = query.search.trim();
    if (query?.customerType) params.customerType = query.customerType;
    if (query?.beatId) params.beatId = query.beatId;
    if (query?.balanceStatus) params.balanceStatus = query.balanceStatus;
    if (query?.status) params.status = query.status;
    if (query?.sortBy) params.sortBy = query.sortBy;
    if (query?.sortOrder) params.sortOrder = query.sortOrder;

    const res = await apiClient.get<ApiSuccess<BackendCustomerListDTO>>('/customers', { params });
    return {
      items: res.data.data.items.map(mapBackendCustomerToUi),
      pagination: res.data.data.pagination,
      summary: res.data.data.summary,
    };
  },

  async getCustomer(id: string): Promise<Customer> {
    const res = await apiClient.get<ApiSuccess<BackendCustomerDTO>>(`/customers/${id}`);
    return mapBackendCustomerToUi(res.data.data);
  },

  async createCustomer(input: CreateCustomerInput): Promise<Customer> {
    const res = await apiClient.post<ApiSuccess<BackendCustomerDTO>>('/customers', {
      customerCode: input.customerCode?.trim() || undefined,
      name: input.name,
      phone: input.phone,
      email: input.email || undefined,
      customerType: toBackendCustomerType(input.customerType),
      address: input.address || undefined,
      gstin: input.gstin || undefined,
      ...(input.creditLimitPaise !== undefined ? { creditLimitPaise: input.creditLimitPaise } : {}),
      openingBalancePaise: input.openingBalancePaise ?? 0,
      ...(input.beatId !== undefined ? { beatId: input.beatId } : {}),
    });
    return mapBackendCustomerToUi(res.data.data);
  },

  async updateCustomer(id: string, input: UpdateCustomerInput): Promise<Customer> {
    // Never include openingBalancePaise or derived outstandingBalancePaise in profile edits.
    const res = await apiClient.patch<ApiSuccess<BackendCustomerDTO>>(`/customers/${id}`, {
      customerCode: input.customerCode,
      name: input.name,
      phone: input.phone,
      email: input.email || undefined,
      customerType: toBackendCustomerType(input.customerType),
      address: input.address || undefined,
      gstin: input.gstin || undefined,
      ...(input.creditLimitPaise !== undefined ? { creditLimitPaise: input.creditLimitPaise } : {}),
      ...(input.beatId !== undefined ? { beatId: input.beatId } : {}),
    });
    return mapBackendCustomerToUi(res.data.data);
  },

  async setCustomerStatus(id: string, status: CustomerStatus): Promise<Customer> {
    const res = await apiClient.patch<ApiSuccess<BackendCustomerDTO>>(`/customers/${id}/status`, {
      status: toBackendCustomerStatus(status),
    });
    return mapBackendCustomerToUi(res.data.data);
  },
};
