import type { StaffMember } from '../types';

/**
 * Frontend-only mock staff directory matching the approved Stitch reference.
 * Contains NO passwords, hashes, tokens, or session credentials.
 */
export const INITIAL_STAFF: readonly StaffMember[] = [
  {
    id: 'staff-001',
    name: 'Rajesh Sharma',
    username: 'rajesh.owner',
    email: 'rajesh@sribalajimart.example.com',
    phone: '9845012345',
    role: 'OWNER',
    status: 'Active',
    createdAt: '2026-08-01',
    updatedAt: '2026-12-28',
    lastLoginAt: '2026-12-28T08:45:00.000+05:30',
  },
  {
    id: 'staff-002',
    name: 'Suresh Kumar',
    username: 'suresh.pos1',
    email: 'suresh@sribalajimart.example.com',
    phone: '9880112233',
    role: 'BILLING',
    status: 'Active',
    createdAt: '2026-08-15',
    updatedAt: '2026-12-28',
    lastLoginAt: '2026-12-28T09:02:00.000+05:30',
  },
  {
    id: 'staff-003',
    name: 'Anitha Menon',
    username: 'anitha.pos2',
    email: 'anitha@sribalajimart.example.com',
    phone: '9900223344',
    role: 'BILLING',
    status: 'Active',
    createdAt: '2026-09-02',
    updatedAt: '2026-12-28',
    lastLoginAt: '2026-12-28T09:10:00.000+05:30',
  },
  {
    id: 'staff-004',
    name: 'Mahesh Gowda',
    username: 'mahesh.inv',
    email: 'mahesh@sribalajimart.example.com',
    phone: '9741556677',
    role: 'INVENTORY',
    status: 'Active',
    createdAt: '2026-09-18',
    updatedAt: '2026-12-27',
    lastLoginAt: '2026-12-27T18:30:00.000+05:30',
  },
  {
    id: 'staff-005',
    name: 'Karthik Rao',
    username: 'karthik.pos3',
    phone: '9611334455',
    role: 'BILLING',
    status: 'Inactive',
    createdAt: '2026-10-05',
    updatedAt: '2026-12-14',
    lastLoginAt: '2026-12-14T19:15:00.000+05:30',
  },
];
