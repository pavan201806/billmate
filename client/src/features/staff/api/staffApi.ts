import { apiClient } from '../../../lib/apiClient';
import type { ApiSuccess, RoleKey } from '../../../types/auth';

export interface BackendStaffDTO {
  id: string;
  fullName: string;
  username: string;
  email?: string;
  phone: string;
  role: RoleKey;
  roleName: string;
  status: 'ACTIVE' | 'INACTIVE';
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessSettingsDTO {
  id: string;
  name: string;
  code: string;
  email?: string;
  phone?: string;
  status: 'ACTIVE' | 'SUSPENDED';
  settings: {
    idleTimeoutMinutes: number;
    rememberTerminalHours: number;
    legalName?: string;
    gstin?: string;
    address?: string;
    stateCode?: string;
    invoicePrefix: string;
    purchasePrefix: string;
    returnPrefix: string;
    refundPrefix: string;
    auditPrefix: string;
    currency: 'INR';
    printerPaperWidth: '58mm' | '80mm' | 'A4';
    autoPrintReceipt: boolean;
    notifications: {
      lowStockEnabled: boolean;
      paymentDueEnabled: boolean;
    };
    allowBillingStockNegative: false;
  };
  updatedAt: string;
}

export interface AuditLogDTO {
  id: string;
  staffUserId: string | null;
  category: 'AUTH' | 'STAFF' | 'BILLING' | 'PAYMENT' | 'INVENTORY' | 'SETTINGS';
  action: string;
  entityType: string;
  entityId: string | null;
  details: string;
  metadata: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

export const staffApi = {
  async listStaff(params?: {
    page?: number;
    limit?: number;
    search?: string;
    role?: RoleKey;
    status?: 'ACTIVE' | 'INACTIVE';
  }) {
    const res = await apiClient.get<
      ApiSuccess<{
        items: BackendStaffDTO[];
        pagination: { page: number; limit: number; totalItems: number; totalPages: number };
      }>
    >('/staff', { params });
    return res.data.data;
  },

  async createStaff(payload: {
    fullName: string;
    username: string;
    email?: string;
    phone: string;
    role: RoleKey;
    temporaryPassword?: string;
  }) {
    const res = await apiClient.post<ApiSuccess<BackendStaffDTO>>('/staff', payload);
    return res.data.data;
  },

  async updateStaff(
    id: string,
    payload: { fullName?: string; email?: string; phone?: string; role?: RoleKey },
  ) {
    const res = await apiClient.patch<ApiSuccess<BackendStaffDTO>>(`/staff/${id}`, payload);
    return res.data.data;
  },

  async setStaffStatus(id: string, status: 'ACTIVE' | 'INACTIVE') {
    const res = await apiClient.patch<ApiSuccess<BackendStaffDTO>>(`/staff/${id}/status`, {
      status,
    });
    return res.data.data;
  },

  async getBusinessSettings() {
    const res = await apiClient.get<ApiSuccess<BusinessSettingsDTO>>('/settings/business');
    return res.data.data;
  },

  async updateBusinessSettings(payload: Record<string, unknown>) {
    const res = await apiClient.patch<ApiSuccess<BusinessSettingsDTO>>(
      '/settings/business',
      payload,
    );
    return res.data.data;
  },

  async listAuditLogs(params?: {
    page?: number;
    limit?: number;
    category?: AuditLogDTO['category'];
    action?: string;
    fromDate?: string;
    toDate?: string;
  }) {
    const res = await apiClient.get<
      ApiSuccess<{
        items: AuditLogDTO[];
        pagination: { page: number; limit: number; totalItems: number; totalPages: number };
      }>
    >('/audit-logs', { params });
    return res.data.data;
  },
};
