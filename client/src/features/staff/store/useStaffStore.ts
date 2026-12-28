import { create } from 'zustand';
import { INITIAL_STAFF } from '../data/mockStaff';
import { normalizeStaffPhone, normalizeStaffUsername } from '../schemas/staffSchemas';
import type {
  CreateStaffInput,
  CurrentActorContext,
  StaffAccountStatus,
  StaffMember,
  StaffSummary,
  UpdateStaffInput,
} from '../types';

interface StaffMutationResult {
  ok: boolean;
  error?: string;
  field?: 'username' | 'role' | 'status';
  member?: StaffMember;
}

interface StaffStoreState {
  staff: StaffMember[];
  addStaff: (
    input: CreateStaffInput,
    currentActor?: CurrentActorContext | null,
  ) => StaffMutationResult;
  updateStaff: (
    id: string,
    input: UpdateStaffInput,
    currentActor?: CurrentActorContext | null,
  ) => StaffMutationResult;
  setStaffStatus: (
    id: string,
    status: StaffAccountStatus,
    currentActor?: CurrentActorContext | null,
  ) => StaffMutationResult;
  resetStaff: () => void;
}

const cloneInitialStaff = (): StaffMember[] => INITIAL_STAFF.map((s) => ({ ...s }));

const todayIsoDate = (): string => new Date().toISOString().slice(0, 10);

export const isSameActor = (
  member: Pick<StaffMember, 'id' | 'username'>,
  actor?: CurrentActorContext | null,
): boolean => {
  if (!actor) return false;
  if (actor.id && member.id === actor.id) return true;
  if (
    actor.username &&
    normalizeStaffUsername(member.username) === normalizeStaffUsername(actor.username)
  ) {
    return true;
  }
  return false;
};

export const countActiveOwners = (staff: readonly StaffMember[]): number =>
  staff.filter((m) => m.role === 'OWNER' && m.status === 'Active').length;

export const isLastActiveOwner = (
  staff: readonly StaffMember[],
  member: Pick<StaffMember, 'id' | 'role' | 'status'>,
): boolean => {
  if (member.role !== 'OWNER' || member.status !== 'Active') return false;
  return countActiveOwners(staff) <= 1;
};

export const computeStaffSummary = (staff: readonly StaffMember[]): StaffSummary => {
  let activeCount = 0;
  let inactiveCount = 0;
  let ownerCount = 0;

  for (const m of staff) {
    if (m.status === 'Active') activeCount += 1;
    else inactiveCount += 1;
    if (m.role === 'OWNER') ownerCount += 1;
  }

  return {
    totalCount: staff.length,
    activeCount,
    inactiveCount,
    ownerCount,
  };
};

let nextSeq = 1;

export const useStaffStore = create<StaffStoreState>((set, get) => ({
  staff: cloneInitialStaff(),

  addStaff: (input, currentActor) => {
    const username = normalizeStaffUsername(input.username);
    const duplicateInStore = get().staff.some(
      (m) => normalizeStaffUsername(m.username) === username,
    );
    const duplicateCurrentActor =
      currentActor?.username && normalizeStaffUsername(currentActor.username) === username;

    if (duplicateInStore || duplicateCurrentActor) {
      return {
        ok: false,
        field: 'username',
        error: `Username "${username}" is already in use in this business.`,
      };
    }

    const today = todayIsoDate();
    const member: StaffMember = {
      id: `staff-local-${Date.now()}-${nextSeq++}`,
      name: input.name.trim(),
      username,
      email: input.email?.trim() || undefined,
      phone: input.phone?.trim() ? normalizeStaffPhone(input.phone) : undefined,
      role: input.role,
      status: 'Active',
      createdAt: today,
      updatedAt: today,
      lastLoginAt: null,
    };

    set((state) => ({ staff: [member, ...state.staff] }));
    return { ok: true, member };
  },

  updateStaff: (id, input, currentActor) => {
    const list = get().staff;
    const current = list.find((m) => m.id === id);
    if (!current) {
      return { ok: false, error: 'Staff member not found.' };
    }

    const username = normalizeStaffUsername(input.username);
    const duplicate = list.some(
      (m) => m.id !== id && normalizeStaffUsername(m.username) === username,
    );
    if (duplicate) {
      return {
        ok: false,
        field: 'username',
        error: `Another staff member already uses username "${username}".`,
      };
    }

    const editingSelf = isSameActor(current, currentActor);
    if (editingSelf && input.status === 'Inactive') {
      return {
        ok: false,
        field: 'status',
        error: 'You cannot deactivate your own account.',
      };
    }

    if (editingSelf && current.role === 'OWNER' && input.role !== 'OWNER') {
      return {
        ok: false,
        field: 'role',
        error: 'You cannot remove your own OWNER role to prevent accidental lockout.',
      };
    }

    if (isLastActiveOwner(list, current)) {
      if (input.status === 'Inactive') {
        return {
          ok: false,
          field: 'status',
          error: 'The last active Owner account cannot be deactivated.',
        };
      }
      if (input.role !== 'OWNER') {
        return {
          ok: false,
          field: 'role',
          error: 'The last active Owner account cannot be changed to another role.',
        };
      }
    }

    const updated: StaffMember = {
      ...current,
      name: input.name.trim(),
      username,
      email: input.email?.trim() || undefined,
      phone: input.phone?.trim() ? normalizeStaffPhone(input.phone) : undefined,
      role: input.role,
      status: input.status,
      updatedAt: todayIsoDate(),
    };

    set((state) => ({
      staff: state.staff.map((m) => (m.id === id ? updated : m)),
    }));
    return { ok: true, member: updated };
  },

  setStaffStatus: (id, status, currentActor) => {
    const list = get().staff;
    const current = list.find((m) => m.id === id);
    if (!current) {
      return { ok: false, error: 'Staff member not found.' };
    }

    if (status === 'Inactive') {
      if (isSameActor(current, currentActor)) {
        return {
          ok: false,
          field: 'status',
          error: 'You cannot deactivate your own account.',
        };
      }
      if (isLastActiveOwner(list, current)) {
        return {
          ok: false,
          field: 'status',
          error: 'The last active Owner account cannot be deactivated.',
        };
      }
    }

    const updated: StaffMember = {
      ...current,
      status,
      updatedAt: todayIsoDate(),
    };

    set((state) => ({
      staff: state.staff.map((m) => (m.id === id ? updated : m)),
    }));
    return { ok: true, member: updated };
  },

  resetStaff: () => {
    set({ staff: cloneInitialStaff() });
  },
}));
