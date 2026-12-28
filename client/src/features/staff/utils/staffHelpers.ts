import { normalizeStaffUsername } from '../schemas/staffSchemas';
import type { CurrentActorContext, StaffMember, StaffSummary } from '../types';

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
