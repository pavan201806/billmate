import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import type { RoleKey } from '../../../types/auth';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatInvoiceDateTime } from '../../billing-history/utils/billingHistoryUtils';
import { staffApi, type BackendStaffDTO } from '../api/staffApi';
import { AccountSecurityPanel } from '../components/AccountSecurityPanel';
import { RolePermissionsMatrix } from '../components/RolePermissionsMatrix';
import { StaffDetailModal } from '../components/StaffDetailModal';
import { StaffFormModal } from '../components/StaffFormModal';
import { StaffStatusModal } from '../components/StaffStatusModal';
import { ROLE_BADGE_CLASSES, ROLE_KEYS, ROLE_LABELS } from '../constants/rolePermissions';
import { computeStaffSummary, isLastActiveOwner, isSameActor } from '../utils/staffHelpers';
import type { StaffAccountStatus, StaffMember } from '../types';

const mapStaffDto = (dto: BackendStaffDTO): StaffMember => ({
  id: dto.id,
  name: dto.fullName,
  username: dto.username,
  ...(dto.email ? { email: dto.email } : {}),
  phone: dto.phone,
  role: dto.role,
  status: dto.status === 'ACTIVE' ? 'Active' : 'Inactive',
  createdAt: dto.createdAt,
  updatedAt: dto.updatedAt,
  lastLoginAt: dto.lastLoginAt ?? null,
});

type StaffTabKey = 'directory' | 'security';

export function StaffManagementPage() {
  const user = useAuthStore((s) => s.user);
  const business = useAuthStore((s) => s.business);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canManageStaff = hasPermission('admin:staff_settings');

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const loadStaff = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await staffApi.listStaff({ page: 1, limit: 100 });
      setStaff(res.items.map(mapStaffDto));
    } catch (err) {
      setLoadError(extractApiError(err).message);
    }
  }, []);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff, reloadToken]);

  const [activeTab, setActiveTab] = useState<StaffTabKey>('directory');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | RoleKey>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StaffAccountStatus>('ALL');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [viewingMember, setViewingMember] = useState<StaffMember | null>(null);
  const [statusTarget, setStatusTarget] = useState<{
    member: StaffMember;
    nextStatus: StaffAccountStatus;
  } | null>(null);

  const currentActor = useMemo(
    () => (user ? { id: user.id, username: user.username } : null),
    [user],
  );

  const summary = useMemo(() => computeStaffSummary(staff), [staff]);

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return staff.filter((member) => {
      if (roleFilter !== 'ALL' && member.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && member.status !== statusFilter) return false;
      if (!q) return true;
      return (
        member.name.toLowerCase().includes(q) ||
        member.username.toLowerCase().includes(q) ||
        (member.email?.toLowerCase().includes(q) ?? false) ||
        (member.phone?.includes(q) ?? false)
      );
    });
  }, [staff, searchQuery, roleFilter, statusFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || roleFilter !== 'ALL' || statusFilter !== 'ALL';

  const clearFilters = () => {
    setSearchQuery('');
    setRoleFilter('ALL');
    setStatusFilter('ALL');
  };

  return (
    <PageContainer>
      <PageHeader
        title="Staff Management & Roles"
        subtitle={`Manage counter operators, inventory supervisors, and role capabilities${business?.name ? ` for ${business.name}` : ''}`}
        actions={
          canManageStaff && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                person_add
              </span>
              <span className="font-label text-label-lg">Add New Staff</span>
            </button>
          )
        }
      />

      {/* Preview mock data notice */}
      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center justify-between gap-gutter-sm flex-wrap"
      >
        <div className="flex items-center gap-gutter-sm">
          <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
            info
          </span>
          <span className="font-body text-body-sm">
            <strong>Live staff directory:</strong> Accounts persist in MongoDB with Argon2id hashing
            and immediate session revocation on deactivation.
          </span>
        </div>
        {toastMessage && (
          <span
            role="status"
            data-testid="staff-toast"
            className="font-label text-label-sm bg-success-container text-on-success-container px-gutter-sm py-0.5 rounded-full"
          >
            {toastMessage}
          </span>
        )}
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="staff-load-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => setReloadToken((n) => n + 1)}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Section Tabs */}
      <div
        className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md shadow-sm flex items-center gap-gutter-lg overflow-x-auto"
        role="tablist"
        aria-label="Staff management sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'directory'}
          onClick={() => setActiveTab('directory')}
          className={`py-3 border-b-2 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
            activeTab === 'directory'
              ? 'border-light-primary text-light-primary'
              : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Staff &amp; Roles
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'security'}
          onClick={() => setActiveTab('security')}
          className={`py-3 border-b-2 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
            activeTab === 'security'
              ? 'border-light-primary text-light-primary'
              : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Account &amp; Security
        </button>
      </div>

      {activeTab === 'directory' ? (
        <div className="flex flex-col gap-gutter-lg">
          {/* KPI Summary Cards */}
          <section
            aria-label="Staff summary"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md"
          >
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Total Staff
                </span>
                <span className="w-8 h-8 rounded bg-light-primary-tint text-light-on-primary-tint inline-flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    badge
                  </span>
                </span>
              </div>
              <span
                data-testid="kpi-staff-total"
                className="font-headline text-headline-md text-light-on-surface tabular-nums"
              >
                {summary.totalCount}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Directory records
              </span>
            </div>

            <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Active Staff
                </span>
                <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    verified_user
                  </span>
                </span>
              </div>
              <span
                data-testid="kpi-staff-active"
                className="font-headline text-headline-md text-on-success-container tabular-nums"
              >
                {summary.activeCount}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Enabled operator profiles
              </span>
            </div>

            <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Inactive Staff
                </span>
                <span className="w-8 h-8 rounded bg-light-surface-container text-light-on-surface-variant inline-flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    person_off
                  </span>
                </span>
              </div>
              <span
                data-testid="kpi-staff-inactive"
                className="font-headline text-headline-md text-light-on-surface tabular-nums"
              >
                {summary.inactiveCount}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Deactivated accounts
              </span>
            </div>

            <div className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Owners / Admins
                </span>
                <span className="w-8 h-8 rounded bg-info-container text-on-info-container inline-flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    admin_panel_settings
                  </span>
                </span>
              </div>
              <span
                data-testid="kpi-staff-owners"
                className="font-headline text-headline-md text-light-on-surface tabular-nums"
              >
                {summary.ownerCount}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Accounts with OWNER role
              </span>
            </div>
          </section>

          {/* Staff Directory Table & Filters */}
          <section
            aria-label="Staff directory"
            className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
          >
            <div className="p-gutter-lg border-b border-light-outline-variant flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex flex-col gap-0.5">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Staff Directory
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Search, filter, view, edit, or deactivate staff accounts.
                  </p>
                </div>
                <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                  Showing {filteredStaff.length} of {staff.length} staff
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end">
                <div className="md:col-span-5 relative">
                  <label htmlFor="staff-search" className="sr-only">
                    Search staff by name, username, email, or phone
                  </label>
                  <span
                    className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    id="staff-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, username, email, phone..."
                    className="w-full pl-9 pr-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:bg-light-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label htmlFor="staff-role-filter" className="sr-only">
                    Filter staff by role
                  </label>
                  <select
                    id="staff-role-filter"
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as 'ALL' | RoleKey)}
                    className="w-full px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:bg-light-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                  >
                    <option value="ALL">All Roles</option>
                    {ROLE_KEYS.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="staff-status-filter" className="sr-only">
                    Filter staff by status
                  </label>
                  <select
                    id="staff-status-filter"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'ALL' | StaffAccountStatus)}
                    className="w-full px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:bg-light-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                <div className="md:col-span-2 flex justify-end">
                  <button
                    type="button"
                    onClick={clearFilters}
                    disabled={!hasActiveFilters}
                    className="w-full md:w-auto px-gutter-md py-2 rounded bg-light-surface border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    Clear Filters
                  </button>
                </div>
              </div>
            </div>

            {filteredStaff.length === 0 ? (
              <div className="p-gutter-xl text-center flex flex-col items-center gap-1">
                <span
                  className="material-symbols-outlined text-[28px] text-light-outline"
                  aria-hidden="true"
                >
                  person_search
                </span>
                <p className="font-label text-label-md text-light-on-surface">
                  No staff members match your filters
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Adjust the search term, role filter, or status filter.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop / Tablet Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse" aria-label="Staff Directory">
                    <thead>
                      <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                        <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                          Staff Name
                        </th>
                        <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                          Username
                        </th>
                        <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                          Contact
                        </th>
                        <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                          Role
                        </th>
                        <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                          Status
                        </th>
                        <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                          Last Login
                        </th>
                        <th className="py-3 px-gutter-md font-label text-label-md text-light-on-surface-variant text-right whitespace-nowrap">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {filteredStaff.map((member) => {
                        const isSelf = isSameActor(member, currentActor);
                        const lastOwner = isLastActiveOwner(staff, member);
                        const deactivateBlocked = isSelf || lastOwner;

                        return (
                          <tr key={member.id} className="hover:bg-light-surface-container-low">
                            <td className="py-3 px-gutter-md">
                              <div className="flex items-center gap-2">
                                <span className="font-title text-title-md text-light-on-surface">
                                  {member.name}
                                </span>
                                {isSelf && (
                                  <span className="px-2 py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm">
                                    You
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-gutter-md font-mono text-mono-sm text-light-on-surface-variant">
                              {member.username}
                            </td>
                            <td className="py-3 px-gutter-md">
                              <div className="flex flex-col">
                                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                                  {member.phone ?? '—'}
                                </span>
                                {member.email && (
                                  <span className="font-body text-body-sm text-light-on-surface-variant truncate max-w-[200px]">
                                    {member.email}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-gutter-md">
                              <span
                                className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${ROLE_BADGE_CLASSES[member.role]}`}
                              >
                                {ROLE_LABELS[member.role]}
                              </span>
                            </td>
                            <td className="py-3 px-gutter-md">
                              <span
                                className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${
                                  member.status === 'Active'
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-light-surface-container text-light-on-surface-variant'
                                }`}
                              >
                                {member.status}
                              </span>
                            </td>
                            <td className="py-3 px-gutter-md font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                              {member.lastLoginAt
                                ? formatInvoiceDateTime(member.lastLoginAt)
                                : 'Never'}
                            </td>
                            <td className="py-3 px-gutter-md text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-gutter-sm">
                                <button
                                  type="button"
                                  onClick={() => setViewingMember(member)}
                                  aria-label={`View ${member.name}`}
                                  className="font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface hover:underline"
                                >
                                  View
                                </button>
                                {canManageStaff && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setEditingMember(member)}
                                      aria-label={`Edit ${member.name}`}
                                      className="font-label text-label-md text-light-primary hover:underline"
                                    >
                                      Edit
                                    </button>
                                    {member.status === 'Active' ? (
                                      <button
                                        type="button"
                                        disabled={deactivateBlocked}
                                        title={
                                          isSelf
                                            ? 'You cannot deactivate your own account'
                                            : lastOwner
                                              ? 'Cannot deactivate the last active Owner'
                                              : 'Deactivate staff member'
                                        }
                                        onClick={() =>
                                          setStatusTarget({ member, nextStatus: 'Inactive' })
                                        }
                                        aria-label={`Deactivate ${member.name}`}
                                        className="font-label text-label-md text-light-error hover:underline disabled:text-light-outline disabled:no-underline disabled:cursor-not-allowed"
                                      >
                                        Deactivate
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setStatusTarget({ member, nextStatus: 'Active' })
                                        }
                                        aria-label={`Reactivate ${member.name}`}
                                        className="font-label text-label-md text-on-success-container hover:underline"
                                      >
                                        Reactivate
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-light-outline-variant">
                  {filteredStaff.map((member) => {
                    const isSelf = isSameActor(member, currentActor);
                    const lastOwner = isLastActiveOwner(staff, member);
                    const deactivateBlocked = isSelf || lastOwner;

                    return (
                      <div key={member.id} className="p-gutter-md flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-title text-title-md text-light-on-surface truncate">
                                {member.name}
                              </span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 rounded-full bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm">
                                  You
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant">
                              @{member.username}
                            </span>
                          </div>
                          <span
                            className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                              member.status === 'Active'
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-light-surface-container text-light-on-surface-variant'
                            }`}
                          >
                            {member.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${ROLE_BADGE_CLASSES[member.role]}`}
                          >
                            {ROLE_LABELS[member.role]}
                          </span>
                          {member.phone && (
                            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                              {member.phone}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-gutter-md pt-1 border-t border-light-outline-variant">
                          <button
                            type="button"
                            onClick={() => setViewingMember(member)}
                            className="font-label text-label-md text-light-on-surface-variant"
                          >
                            View
                          </button>
                          {canManageStaff && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingMember(member)}
                                className="font-label text-label-md text-light-primary"
                              >
                                Edit
                              </button>
                              {member.status === 'Active' ? (
                                <button
                                  type="button"
                                  disabled={deactivateBlocked}
                                  onClick={() =>
                                    setStatusTarget({ member, nextStatus: 'Inactive' })
                                  }
                                  className="font-label text-label-md text-light-error disabled:text-light-outline"
                                >
                                  Deactivate
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setStatusTarget({ member, nextStatus: 'Active' })}
                                  className="font-label text-label-md text-on-success-container"
                                >
                                  Reactivate
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          {/* Canonical Role & Permission Matrix */}
          <RolePermissionsMatrix />
        </div>
      ) : (
        <AccountSecurityPanel />
      )}

      {/* Modals */}
      {showAddModal && (
        <StaffFormModal
          mode="add"
          staffList={staff}
          currentActor={currentActor}
          onClose={() => setShowAddModal(false)}
          onSuccess={(msg) => {
            setToastMessage(msg);
            setReloadToken((n) => n + 1);
          }}
        />
      )}

      {editingMember && (
        <StaffFormModal
          mode="edit"
          member={editingMember}
          staffList={staff}
          currentActor={currentActor}
          onClose={() => setEditingMember(null)}
          onSuccess={(msg) => {
            setToastMessage(msg);
            setReloadToken((n) => n + 1);
          }}
        />
      )}

      {viewingMember && (
        <StaffDetailModal
          member={viewingMember}
          isCurrentUser={isSameActor(viewingMember, currentActor)}
          onClose={() => setViewingMember(null)}
        />
      )}

      {statusTarget && (
        <StaffStatusModal
          member={statusTarget.member}
          staffList={staff}
          nextStatus={statusTarget.nextStatus}
          currentActor={currentActor}
          onClose={() => setStatusTarget(null)}
          onSuccess={(msg) => {
            setToastMessage(msg);
            setReloadToken((n) => n + 1);
          }}
        />
      )}
    </PageContainer>
  );
}
