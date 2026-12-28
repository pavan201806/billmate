import type { AuditCategory } from '../types/auth';

export interface AuditEntryInput {
  businessId: string;
  staffUserId: string | null;
  category: AuditCategory;
  action: string;
  entityType: string;
  entityId?: string | null;
  details: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

const SENSITIVE_KEYS = /password|token|secret|cookie|authorization|hash/i;

export const sanitizeAuditMetadata = (
  metadata: Record<string, unknown> = {},
): Record<string, unknown> => {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEYS.test(key)) {
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      clean[key] = sanitizeAuditMetadata(value as Record<string, unknown>);
    } else {
      clean[key] = value;
    }
  }
  return clean;
};
