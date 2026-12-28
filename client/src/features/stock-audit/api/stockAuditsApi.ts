import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess } from '../../../types/auth';
import type {
  AuditDashboardSummary,
  StockAdjustmentRecord,
  StockAuditItemSnapshot,
  StockAuditRecord,
  StockAuditStatus,
} from '../types';

export type BackendStockAuditStatus = 'DRAFT' | 'COMPLETED' | 'CANCELLED';

interface BackendStockAuditDTO {
  id: string;
  auditReference: string;
  title?: string;
  auditDate: string;
  status: BackendStockAuditStatus;
  notes?: string;
  items: StockAuditItemSnapshot[];
  adjustments: StockAdjustmentRecord[];
  createdBy: string;
  completedBy?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

const toUiStatus = (s: BackendStockAuditStatus): StockAuditStatus =>
  s === 'COMPLETED' ? 'Completed' : s === 'CANCELLED' ? 'Cancelled' : 'Draft';

export const toBackendAuditStatus = (s: StockAuditStatus): BackendStockAuditStatus =>
  s === 'Completed' ? 'COMPLETED' : s === 'Cancelled' ? 'CANCELLED' : 'DRAFT';

const mapAudit = (dto: BackendStockAuditDTO): StockAuditRecord => ({
  ...dto,
  status: toUiStatus(dto.status),
});

export const stockAuditsApi = {
  async listAudits(query?: {
    page?: number;
    limit?: number;
    search?: string;
    fromDate?: string;
    toDate?: string;
    status?: StockAuditStatus;
  }): Promise<{
    items: StockAuditRecord[];
    pagination: { page: number; limit: number; totalItems: number; totalPages: number };
    summary: AuditDashboardSummary;
  }> {
    const params: Record<string, string | number> = {};
    if (query?.page) params.page = query.page;
    if (query?.limit) params.limit = query.limit;
    if (query?.search?.trim()) params.search = query.search.trim();
    if (query?.fromDate) params.fromDate = query.fromDate;
    if (query?.toDate) params.toDate = query.toDate;
    if (query?.status) params.status = toBackendAuditStatus(query.status);

    const res = await apiClient.get<
      ApiSuccess<{
        items: BackendStockAuditDTO[];
        pagination: { page: number; limit: number; totalItems: number; totalPages: number };
        summary: AuditDashboardSummary;
      }>
    >('/stock-audits', { params });
    return {
      items: res.data.data.items.map(mapAudit),
      pagination: res.data.data.pagination,
      summary: res.data.data.summary,
    };
  },

  async createAudit(payload: {
    auditDate: string;
    title?: string;
    notes?: string;
    items: Array<{ productId: string; physicalQuantity: number | null }>;
  }): Promise<StockAuditRecord> {
    const res = await apiClient.post<ApiSuccess<BackendStockAuditDTO>>('/stock-audits', payload);
    return mapAudit(res.data.data);
  },

  async updateDraftAudit(
    id: string,
    payload: {
      auditDate?: string;
      title?: string;
      notes?: string;
      counts: Record<string, number | null>;
    },
  ): Promise<StockAuditRecord> {
    const res = await apiClient.patch<ApiSuccess<BackendStockAuditDTO>>(
      `/stock-audits/${id}`,
      payload,
    );
    return mapAudit(res.data.data);
  },

  async refreshStaleItems(id: string, productIds?: readonly string[]): Promise<StockAuditRecord> {
    const res = await apiClient.post<ApiSuccess<BackendStockAuditDTO>>(
      `/stock-audits/${id}/refresh-stale`,
      { productIds },
    );
    return mapAudit(res.data.data);
  },

  async finalizeAudit(
    id: string,
    payload: { adjustmentDate: string; reason?: string },
    idempotencyKey: string,
  ): Promise<{ audit: StockAuditRecord; replayed: boolean }> {
    const res = await apiClient.post<ApiSuccess<BackendStockAuditDTO>>(
      `/stock-audits/${id}/finalize`,
      payload,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
    return {
      audit: mapAudit(res.data.data),
      replayed: res.headers?.['x-idempotent-replay'] === 'true',
    };
  },

  async cancelAudit(id: string): Promise<StockAuditRecord> {
    const res = await apiClient.post<ApiSuccess<BackendStockAuditDTO>>(
      `/stock-audits/${id}/cancel`,
    );
    return mapAudit(res.data.data);
  },

  async listAdjustments(query?: {
    page?: number;
    limit?: number;
    productId?: string;
    auditId?: string;
  }): Promise<{
    items: StockAdjustmentRecord[];
    pagination: { page: number; limit: number; totalItems: number; totalPages: number };
  }> {
    const res = await apiClient.get<
      ApiSuccess<{
        items: StockAdjustmentRecord[];
        pagination: { page: number; limit: number; totalItems: number; totalPages: number };
      }>
    >('/stock-adjustments', { params: query });
    return res.data.data;
  },
};
