import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';
import type {
  BackendBeatStatus,
  Beat,
  BeatDetail,
  BeatListQuery,
  BeatListResponse,
  BeatOption,
  BeatPaginationMeta,
  BeatSalespersonOption,
  BeatStatus,
  BeatSummaryCounts,
  CreateBeatInput,
  UpdateBeatInput,
} from '../types';

interface BackendBeatDTO {
  id: string;
  beatCode: string;
  name: string;
  area?: string;
  description?: string;
  assignedSalespersonId: string | null;
  assignedSalespersonName?: string;
  status: BackendBeatStatus;
  customerCount: number;
  activeCustomerCount: number;
  totalSalesPaise: number;
  totalOutstandingPaise: number;
  createdAt: string;
  updatedAt: string;
}

interface BackendBeatOptionDTO {
  id: string;
  beatCode: string;
  name: string;
  area?: string;
  assignedSalespersonName?: string;
  status: BackendBeatStatus;
}

interface BackendBeatDetailDTO extends BackendBeatDTO {
  totalCollectedPaise: number;
  customers: Array<{
    id: string;
    customerCode: string;
    name: string;
    phone: string;
    email?: string;
    customerType: 'WHOLESALE' | 'RETAIL';
    address?: string;
    status: 'ACTIVE' | 'INACTIVE';
    openingBalancePaise: number;
    outstandingBalancePaise: number;
    totalSalesPaise: number;
  }>;
}

export const toUiBeatStatus = (s: BackendBeatStatus): BeatStatus =>
  s === 'ACTIVE' ? 'Active' : 'Inactive';

export const toBackendBeatStatus = (s: BeatStatus): BackendBeatStatus =>
  s === 'Active' ? 'ACTIVE' : 'INACTIVE';

const mapBeat = (dto: BackendBeatDTO): Beat => ({
  id: dto.id,
  beatCode: dto.beatCode,
  name: dto.name,
  ...(dto.area ? { area: dto.area } : {}),
  ...(dto.description ? { description: dto.description } : {}),
  assignedSalespersonId: dto.assignedSalespersonId,
  ...(dto.assignedSalespersonName ? { assignedSalespersonName: dto.assignedSalespersonName } : {}),
  status: toUiBeatStatus(dto.status),
  customerCount: dto.customerCount,
  activeCustomerCount: dto.activeCustomerCount,
  totalSalesPaise: dto.totalSalesPaise,
  totalOutstandingPaise: dto.totalOutstandingPaise,
  createdAt: dto.createdAt.slice(0, 10),
  updatedAt: dto.updatedAt.slice(0, 10),
});

export const beatsApi = {
  async listBeats(query?: BeatListQuery): Promise<BeatListResponse> {
    const params: Record<string, string | number> = {};
    if (query?.page) params.page = query.page;
    if (query?.limit) params.limit = query.limit;
    if (query?.search?.trim()) params.search = query.search.trim();
    if (query?.status) params.status = query.status;
    if (query?.assignedSalespersonId) params.assignedSalespersonId = query.assignedSalespersonId;
    if (query?.sortBy) params.sortBy = query.sortBy;
    if (query?.sortOrder) params.sortOrder = query.sortOrder;

    const res = await apiClient.get<
      ApiSuccess<{
        items: BackendBeatDTO[];
        pagination: BeatPaginationMeta;
        summary: BeatSummaryCounts;
      }>
    >('/beats', { params });

    return {
      items: res.data.data.items.map(mapBeat),
      pagination: res.data.data.pagination,
      summary: res.data.data.summary,
    };
  },

  async listBeatOptions(includeInactive = false): Promise<BeatOption[]> {
    const res = await apiClient.get<ApiSuccess<{ items: BackendBeatOptionDTO[] }>>(
      '/beats/options',
      { params: { includeInactive: includeInactive ? 'true' : 'false' } },
    );
    return res.data.data.items.map((d) => ({
      id: d.id,
      beatCode: d.beatCode,
      name: d.name,
      ...(d.area ? { area: d.area } : {}),
      ...(d.assignedSalespersonName ? { assignedSalespersonName: d.assignedSalespersonName } : {}),
      status: toUiBeatStatus(d.status),
    }));
  },

  async listSalespersonOptions(): Promise<BeatSalespersonOption[]> {
    const res =
      await apiClient.get<ApiSuccess<{ items: BeatSalespersonOption[] }>>('/beats/salespersons');
    return res.data.data.items;
  },

  async getBeatDetail(beatId: string): Promise<BeatDetail> {
    const res = await apiClient.get<ApiSuccess<BackendBeatDetailDTO>>(`/beats/${beatId}`);
    const dto = res.data.data;
    return {
      ...mapBeat(dto),
      totalCollectedPaise: dto.totalCollectedPaise,
      customers: dto.customers.map((c) => ({
        id: c.id,
        customerCode: c.customerCode,
        name: c.name,
        phone: c.phone,
        ...(c.email ? { email: c.email } : {}),
        customerType: c.customerType === 'WHOLESALE' ? 'Wholesale' : 'Retail',
        ...(c.address ? { address: c.address } : {}),
        status: c.status === 'ACTIVE' ? 'Active' : 'Inactive',
        openingBalancePaise: c.openingBalancePaise,
        outstandingBalancePaise: c.outstandingBalancePaise,
        totalSalesPaise: c.totalSalesPaise,
      })),
    };
  },

  async createBeat(input: CreateBeatInput): Promise<Beat> {
    const res = await apiClient.post<ApiSuccess<BackendBeatDTO>>('/beats', {
      beatCode: input.beatCode?.trim() || undefined,
      name: input.name,
      area: input.area?.trim() || undefined,
      description: input.description?.trim() || undefined,
      assignedSalespersonId: input.assignedSalespersonId ?? null,
      status: input.status ? toBackendBeatStatus(input.status) : 'ACTIVE',
    });
    return mapBeat(res.data.data);
  },

  async updateBeat(beatId: string, input: UpdateBeatInput): Promise<Beat> {
    const res = await apiClient.patch<ApiSuccess<BackendBeatDTO>>(`/beats/${beatId}`, {
      beatCode: input.beatCode,
      name: input.name,
      area: input.area?.trim() || undefined,
      description: input.description?.trim() || undefined,
      assignedSalespersonId: input.assignedSalespersonId ?? null,
    });
    return mapBeat(res.data.data);
  },

  async setBeatStatus(
    beatId: string,
    status: BeatStatus,
  ): Promise<{ beat: Beat; warning?: string }> {
    const res = await apiClient.patch<ApiSuccess<BackendBeatDTO> & { warning?: string }>(
      `/beats/${beatId}/status`,
      { status: toBackendBeatStatus(status) },
    );
    return {
      beat: mapBeat(res.data.data),
      ...(res.data.warning ? { warning: res.data.warning } : {}),
    };
  },
};
