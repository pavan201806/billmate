import { useMemo, useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatPaiseToINR } from '../../billing/utils/billingCalculations';
import {
  getCustomerEffectiveInvoiceDuesPaise,
  useInvoicePaymentStore,
} from '../../payments/store/useInvoicePaymentStore';
import { CustomerDetailModal } from '../components/CustomerDetailModal';
import { CustomerFormModal } from '../components/CustomerFormModal';
import { CustomerStatusModal } from '../components/CustomerStatusModal';
import { useCustomerStore } from '../store/useCustomerStore';
import type { CreateCustomerInput, Customer, CustomerType, UpdateCustomerInput } from '../types';

export function CustomersPage() {
  const customers = useCustomerStore((s) => s.customers);
  const invoices = useInvoicePaymentStore((s) => s.invoices);
  const creditAdjustments = useInvoicePaymentStore((s) => s.creditAdjustments);
  const addCustomer = useCustomerStore((s) => s.addCustomer);
  const updateCustomer = useCustomerStore((s) => s.updateCustomer);
  const setCustomerStatus = useCustomerStore((s) => s.setCustomerStatus);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  // Reuse existing RBAC permission ("Create bills & search customers") — no new permission invented.
  const canManageCustomers = hasPermission('billing:create');

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | CustomerType>('All');
  const [balanceFilter, setBalanceFilter] = useState<'All' | 'Due' | 'Settled'>('All');
  const [statusFilter, setStatusFilter] = useState<'Active' | 'Inactive' | 'All'>('Active');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [formState, setFormState] = useState<{ mode: 'add' | 'edit'; customer?: Customer } | null>(
    null,
  );
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [statusTarget, setStatusTarget] = useState<Customer | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const summary = useMemo(() => {
    const active = customers.filter((c) => c.status === 'Active');
    const inactiveCount = customers.length - active.length;
    let wholesale = 0;
    let retail = 0;
    let withDues = 0;
    let totalOutstandingPaise = 0;
    let totalInvoiceDuesNetPaise = 0;

    for (const c of active) {
      if (c.customerType === 'Wholesale') wholesale += 1;
      else retail += 1;
      if (c.outstandingBalancePaise > 0) {
        withDues += 1;
        totalOutstandingPaise += c.outstandingBalancePaise;
      }
      totalInvoiceDuesNetPaise += getCustomerEffectiveInvoiceDuesPaise(
        c.id,
        invoices,
        creditAdjustments,
      );
    }

    return {
      total: active.length,
      inactiveCount,
      wholesale,
      retail,
      withDues,
      totalOutstandingPaise,
      totalInvoiceDuesNetPaise,
    };
  }, [customers, invoices, creditAdjustments]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers
      .filter((customer) => {
        if (statusFilter !== 'All' && customer.status !== statusFilter) return false;
        if (typeFilter !== 'All' && customer.customerType !== typeFilter) return false;
        if (balanceFilter === 'Due' && customer.outstandingBalancePaise <= 0) return false;
        if (balanceFilter === 'Settled' && customer.outstandingBalancePaise > 0) return false;
        if (!q) return true;
        return (
          customer.name.toLowerCase().includes(q) ||
          customer.phone.toLowerCase().includes(q) ||
          customer.customerCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [customers, searchQuery, typeFilter, balanceFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedCustomers = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredCustomers.slice(start, start + pageSize);
  }, [filteredCustomers, safePage, pageSize]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== 'All' ||
    balanceFilter !== 'All' ||
    statusFilter !== 'Active';

  const handleClearFilters = () => {
    setSearchQuery('');
    setTypeFilter('All');
    setBalanceFilter('All');
    setStatusFilter('Active');
    setCurrentPage(1);
  };

  const handleAddSubmit = (input: CreateCustomerInput) => {
    const res = addCustomer(input);
    if (res.ok && res.customer) {
      setFeedbackMessage(
        `Added "${res.customer.name}" (${res.customer.customerCode}) to the customer directory.`,
      );
    }
    return res;
  };

  const handleEditSubmit = (id: string, input: UpdateCustomerInput) => {
    const res = updateCustomer(id, input);
    if (res.ok && res.customer) {
      setFeedbackMessage(`Updated "${res.customer.name}" (${res.customer.customerCode}).`);
    }
    return res;
  };

  const handleConfirmStatusChange = (customer: Customer) => {
    const nextStatus = customer.status === 'Active' ? 'Inactive' : 'Active';
    const res = setCustomerStatus(customer.id, nextStatus);
    if (res.ok) {
      setFeedbackMessage(
        nextStatus === 'Inactive'
          ? `Deactivated "${customer.name}". They are now hidden from POS customer selection.`
          : `Reactivated "${customer.name}". They are now selectable on POS.`,
      );
    }
    setStatusTarget(null);
  };

  return (
    <PageContainer>
      <PageHeader
        title="Customer Management"
        subtitle="Manage wholesale buyers, retail accounts, credit limits, and account profiles"
        actions={
          canManageCustomers ? (
            <button
              type="button"
              onClick={() => {
                setFeedbackMessage(null);
                setFormState({ mode: 'add' });
              }}
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                person_add
              </span>
              <span>Add Customer</span>
            </button>
          ) : undefined
        }
      />

      <div
        role="note"
        className="px-gutter-md py-gutter-sm rounded bg-info-container border border-light-outline-variant text-on-info-container flex items-center gap-gutter-sm"
      >
        <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
          info
        </span>
        <span className="font-body text-body-sm">
          <strong>Client-side directory preview:</strong> Updates sync immediately with New Billing
          (POS) using shared local state. Database persistence is not connected yet.
        </span>
      </div>

      {feedbackMessage && (
        <AlertBanner id="customers-feedback" variant="success">
          {feedbackMessage}
        </AlertBanner>
      )}

      {/* KPI Summary Row */}
      <section
        aria-label="Customer summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md lg:gap-gutter-lg"
      >
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Total Customers
            </span>
            <span className="w-8 h-8 rounded bg-light-primary-tint text-light-primary inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                groups
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-total-customers"
            className="font-headline text-headline-lg text-light-on-surface tabular-nums"
          >
            {summary.total}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {summary.inactiveCount > 0
              ? `Active accounts (${summary.inactiveCount} inactive)`
              : 'Active billing accounts'}
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Wholesale Customers
            </span>
            <span className="w-8 h-8 rounded bg-info-container text-on-info-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                local_shipping
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-wholesale-customers"
            className="font-headline text-headline-lg text-light-on-surface tabular-nums"
          >
            {summary.wholesale}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            B2B trade accounts
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Retail Customers
            </span>
            <span className="w-8 h-8 rounded bg-success-container text-on-success-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                shopping_bag
              </span>
            </span>
          </div>
          <span
            data-testid="kpi-retail-customers"
            className="font-headline text-headline-lg text-light-on-surface tabular-nums"
          >
            {summary.retail}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Counter &amp; credit buyers
          </span>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant">
              Customers with Dues
            </span>
            <span className="w-8 h-8 rounded bg-warning-container text-on-warning-container inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                account_balance_wallet
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-gutter-sm">
            <span
              data-testid="kpi-customers-with-dues"
              className="font-headline text-headline-lg text-on-warning-container tabular-nums"
            >
              {summary.withDues}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums">
              {formatPaiseToINR(summary.totalOutstandingPaise)}
            </span>
          </div>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Accounts with pending balance
            {creditAdjustments.length > 0 && (
              <span className="block text-on-info-container tabular-nums">
                Live invoice dues (net of returns):{' '}
                {formatPaiseToINR(summary.totalInvoiceDuesNetPaise)}
              </span>
            )}
          </span>
        </article>
      </section>

      {/* Customer Directory Card */}
      <section
        aria-labelledby="customer-directory-heading"
        className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm flex flex-col min-w-0 overflow-hidden"
      >
        <div className="p-gutter-md lg:p-gutter-lg border-b border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2
                id="customer-directory-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Customer Directory
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Search by name, phone number, or customer code
              </p>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              Showing {paginatedCustomers.length} of {filteredCustomers.length} customers
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-gutter-sm">
            <div className="sm:col-span-2 lg:col-span-5 relative flex items-center">
              <span
                className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                id="customer-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search by customer name, phone, or code..."
                aria-label="Search customers by name, phone, or code"
                className="w-full pl-9 pr-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by customer type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as 'All' | CustomerType);
                setCurrentPage(1);
              }}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="All">All Types</option>
              <option value="Wholesale">Wholesale</option>
              <option value="Retail">Retail</option>
            </select>

            <select
              aria-label="Filter by balance status"
              value={balanceFilter}
              onChange={(e) => {
                setBalanceFilter(e.target.value as 'All' | 'Due' | 'Settled');
                setCurrentPage(1);
              }}
              className="lg:col-span-3 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="All">All Balances</option>
              <option value="Due">Has Outstanding Dues</option>
              <option value="Settled">Settled (₹0)</option>
            </select>

            <select
              aria-label="Filter by customer status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'Active' | 'Inactive' | 'All');
                setCurrentPage(1);
              }}
              className="lg:col-span-2 px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none"
            >
              <option value="Active">Active Only</option>
              <option value="Inactive">Inactive Only</option>
              <option value="All">All Statuses</option>
            </select>
          </div>

          {hasActiveFilters && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  filter_alt_off
                </span>
                <span>Clear Filters</span>
              </button>
            </div>
          )}
        </div>

        {paginatedCustomers.length === 0 ? (
          <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
            <span
              className="material-symbols-outlined text-[30px] text-light-outline"
              aria-hidden="true"
            >
              groups
            </span>
            <span className="font-label text-label-lg text-light-on-surface">
              No matching customers
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Adjust your search terms or clear active filters.
            </span>
          </div>
        ) : (
          <>
            {/* Desktop / Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[860px]">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Customer Name
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Code
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Phone
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Type
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Credit Limit
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                      Outstanding
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      Status
                    </th>
                    <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right sticky right-0 bg-light-surface-container-low">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {paginatedCustomers.map((customer) => (
                    <tr
                      key={customer.id}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change"
                    >
                      <td className="px-gutter-md py-3">
                        <div className="flex flex-col">
                          <span className="font-label text-label-md text-light-on-surface">
                            {customer.name}
                          </span>
                          {customer.gstin && (
                            <span className="font-mono text-mono-sm text-light-on-surface-variant">
                              GSTIN: {customer.gstin}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                        {customer.customerCode}
                      </td>
                      <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                        {customer.phone}
                      </td>
                      <td className="px-gutter-md py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full font-label text-label-sm ${
                            customer.customerType === 'Wholesale'
                              ? 'bg-info-container text-on-info-container'
                              : 'bg-light-secondary-container text-light-on-secondary-container'
                          }`}
                        >
                          {customer.customerType}
                        </span>
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums text-right whitespace-nowrap">
                        {customer.creditLimitPaise !== undefined
                          ? formatPaiseToINR(customer.creditLimitPaise)
                          : '—'}
                      </td>
                      <td className="px-gutter-md py-3 font-label text-label-md tabular-nums text-right whitespace-nowrap">
                        <span
                          className={
                            customer.outstandingBalancePaise > 0
                              ? 'text-on-warning-container'
                              : 'text-on-success-container'
                          }
                        >
                          {formatPaiseToINR(customer.outstandingBalancePaise)}
                        </span>
                      </td>
                      <td className="px-gutter-md py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                            customer.status === 'Active'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-secondary-container text-light-on-surface-variant'
                          }`}
                        >
                          {customer.status}
                        </span>
                      </td>
                      <td className="px-gutter-md py-3 text-right whitespace-nowrap sticky right-0 bg-light-surface">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingCustomer(customer)}
                            aria-label={`View ${customer.name}`}
                            className="px-2 py-1 rounded text-light-on-surface-variant hover:bg-light-secondary-container font-label text-label-sm"
                          >
                            View
                          </button>
                          {canManageCustomers && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setFeedbackMessage(null);
                                  setFormState({ mode: 'edit', customer });
                                }}
                                aria-label={`Edit ${customer.name}`}
                                className="px-2 py-1 rounded text-light-primary hover:bg-light-primary-tint font-label text-label-sm"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setStatusTarget(customer)}
                                aria-label={`${customer.status === 'Active' ? 'Deactivate' : 'Reactivate'} ${customer.name}`}
                                className={`px-2 py-1 rounded font-label text-label-sm ${
                                  customer.status === 'Active'
                                    ? 'text-light-error hover:bg-light-error-container'
                                    : 'text-on-success-container hover:bg-success-container'
                                }`}
                              >
                                {customer.status === 'Active' ? 'Deactivate' : 'Reactivate'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-light-outline-variant">
              {paginatedCustomers.map((customer) => (
                <article key={customer.id} className="p-gutter-md flex flex-col gap-gutter-sm">
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex flex-col min-w-0">
                      <h3 className="font-label text-label-lg text-light-on-surface">
                        {customer.name}
                      </h3>
                      <span className="font-mono text-mono-sm text-light-primary">
                        {customer.customerCode} • {customer.phone}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                        customer.status === 'Active'
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-light-secondary-container text-light-on-surface-variant'
                      }`}
                    >
                      {customer.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-gutter-xs text-body-sm">
                    <span className="text-light-on-surface-variant">
                      Type:{' '}
                      <strong className="text-light-on-surface">{customer.customerType}</strong>
                    </span>
                    <span className="text-light-on-surface-variant">
                      Outstanding:{' '}
                      <strong
                        className={`tabular-nums ${
                          customer.outstandingBalancePaise > 0
                            ? 'text-on-warning-container'
                            : 'text-on-success-container'
                        }`}
                      >
                        {formatPaiseToINR(customer.outstandingBalancePaise)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                    <button
                      type="button"
                      onClick={() => setViewingCustomer(customer)}
                      className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm"
                    >
                      View
                    </button>
                    {canManageCustomers && (
                      <>
                        <button
                          type="button"
                          onClick={() => setFormState({ mode: 'edit', customer })}
                          className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-primary-tint text-light-on-primary-tint font-label text-label-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setStatusTarget(customer)}
                          className={`px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm ${
                            customer.status === 'Active'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {customer.status === 'Active' ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {/* Pagination Footer */}
        <div className="px-gutter-md lg:px-gutter-lg py-gutter-sm border-t border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-xs">
            <label
              htmlFor="customer-page-size"
              className="font-label text-label-sm text-light-on-surface-variant"
            >
              Rows per page:
            </label>
            <select
              id="customer-page-size"
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2 py-1 rounded bg-light-surface border border-light-outline-variant font-label text-label-sm text-light-on-surface"
            >
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="20">20</option>
            </select>
          </div>

          <div className="flex items-center gap-gutter-sm">
            <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </section>

      {formState && (
        <CustomerFormModal
          mode={formState.mode}
          initialCustomer={formState.customer}
          onClose={() => setFormState(null)}
          onSubmitAdd={handleAddSubmit}
          onSubmitEdit={handleEditSubmit}
        />
      )}

      <CustomerDetailModal
        customer={viewingCustomer}
        canManage={canManageCustomers}
        onClose={() => setViewingCustomer(null)}
        onEdit={(customer) => {
          setViewingCustomer(null);
          setFormState({ mode: 'edit', customer });
        }}
      />

      <CustomerStatusModal
        customer={statusTarget}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmStatusChange}
      />
    </PageContainer>
  );
}
