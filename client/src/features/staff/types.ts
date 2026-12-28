import type { RoleKey } from '../../types/auth';

export type StaffAccountStatus = 'Active' | 'Inactive';

/**
 * Canonical frontend Staff model derived from existing auth RoleKey definitions.
 * Never includes password hashes, refresh tokens, access tokens, or session secrets.
 */
export interface StaffMember {
  id: string;
  name: string;
  username: string;
  email?: string;
  phone?: string;
  role: RoleKey;
  status: StaffAccountStatus;
  createdAt: string; // YYYY-MM-DD
  updatedAt: string; // YYYY-MM-DD
  lastLoginAt: string | null; // ISO timestamp or null
}

export interface CreateStaffInput {
  name: string;
  username: string;
  email?: string;
  phone?: string;
  role: RoleKey;
}

export interface UpdateStaffInput {
  name: string;
  username: string;
  email?: string;
  phone?: string;
  role: RoleKey;
  status: StaffAccountStatus;
}

export interface CurrentActorContext {
  id?: string;
  username?: string;
}

export interface StaffSummary {
  totalCount: number;
  activeCount: number;
  inactiveCount: number;
  ownerCount: number;
}
