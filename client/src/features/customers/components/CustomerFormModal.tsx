import { useEffect, useState, type FormEvent } from 'react';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { beatsApi } from '../../beats/api/beatsApi';
import { BeatFormModal } from '../../beats/components/BeatFormModal';
import type { BeatOption } from '../../beats/types';
import { formatPaiseToINR, parseRupeesToPaise } from '../../billing/utils/billingCalculations';
import { customerFormSchema, editCustomerFormSchema } from '../schemas/customerSchemas';
import type { CreateCustomerInput, Customer, CustomerType, UpdateCustomerInput } from '../types';

interface CustomerMutationResponse {
  ok: boolean;
  error?: string;
  field?: 'customerCode' | 'phone';
}

interface CustomerFormModalProps {
  mode: 'add' | 'edit';
  initialCustomer?: Customer | null;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmitAdd: (
    input: CreateCustomerInput,
  ) => Promise<CustomerMutationResponse> | CustomerMutationResponse;
  onSubmitEdit: (
    id: string,
    input: UpdateCustomerInput,
  ) => Promise<CustomerMutationResponse> | CustomerMutationResponse;
}

const paiseToInputString = (paise: number | undefined): string => {
  if (paise === undefined) return '';
  if (paise % 100 === 0) return String(paise / 100);
  return (paise / 100).toFixed(2);
};

export function CustomerFormModal({
  mode,
  initialCustomer,
  isSubmitting = false,
  onClose,
  onSubmitAdd,
  onSubmitEdit,
}: CustomerFormModalProps) {
  const isEdit = mode === 'edit' && Boolean(initialCustomer);

  const [customerCode, setCustomerCode] = useState(
    isEdit ? (initialCustomer?.customerCode ?? '') : '',
  );
  const [name, setName] = useState(isEdit ? (initialCustomer?.name ?? '') : '');
  const [phone, setPhone] = useState(isEdit ? (initialCustomer?.phone ?? '') : '');
  const [email, setEmail] = useState(isEdit ? (initialCustomer?.email ?? '') : '');
  const [customerType, setCustomerType] = useState<CustomerType>(
    isEdit ? (initialCustomer?.customerType ?? 'Wholesale') : 'Wholesale',
  );
  const [gstin, setGstin] = useState(isEdit ? (initialCustomer?.gstin ?? '') : '');
  const [creditLimit, setCreditLimit] = useState(
    isEdit ? paiseToInputString(initialCustomer?.creditLimitPaise) : '',
  );
  const [openingBalance, setOpeningBalance] = useState('0');
  const [address, setAddress] = useState(isEdit ? (initialCustomer?.address ?? '') : '');
  const [beatId, setBeatId] = useState<string>(isEdit ? (initialCustomer?.beatId ?? '') : '');
  const [beatOptions, setBeatOptions] = useState<BeatOption[]>([]);
  const [showCreateBeat, setShowCreateBeat] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    beatsApi
      .listBeatOptions(false)
      .then((items) => {
        if (active) setBeatOptions(items);
      })
      .catch(() => {
        // Non-blocking: beat remains optional
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting && !showCreateBeat) onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isSubmitting, showCreateBeat]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    if (isEdit && initialCustomer) {
      const parsed = editCustomerFormSchema.safeParse({
        customerCode,
        name,
        phone,
        email,
        customerType,
        address,
        gstin,
        creditLimit,
      });

      if (!parsed.success) {
        const nextErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? 'form');
          if (!nextErrors[key]) {
            nextErrors[key] = issue.message;
          }
        }
        setFieldErrors(nextErrors);
        setErrorMessage(Object.values(nextErrors)[0] ?? 'Please review the highlighted fields.');
        return;
      }

      const creditLimitPaise = parsed.data.creditLimit
        ? (parseRupeesToPaise(parsed.data.creditLimit) ?? undefined)
        : undefined;

      const result = await onSubmitEdit(initialCustomer.id, {
        customerCode: parsed.data.customerCode,
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email,
        customerType: parsed.data.customerType,
        address: parsed.data.address,
        gstin: parsed.data.gstin,
        creditLimitPaise,
        beatId: beatId || null,
      });

      if (!result.ok) {
        setErrorMessage(result.error ?? 'Could not save customer.');
        if (result.field && result.error) {
          setFieldErrors({ [result.field]: result.error });
        }
        return;
      }

      onClose();
      return;
    }

    const parsed = customerFormSchema.safeParse({
      customerCode,
      name,
      phone,
      email,
      customerType,
      address,
      gstin,
      creditLimit,
      openingBalance,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setErrorMessage(Object.values(nextErrors)[0] ?? 'Please review the highlighted fields.');
      return;
    }

    const creditLimitPaise = parsed.data.creditLimit
      ? (parseRupeesToPaise(parsed.data.creditLimit) ?? undefined)
      : undefined;
    const openingBalancePaise = parsed.data.openingBalance
      ? (parseRupeesToPaise(parsed.data.openingBalance) ?? 0)
      : 0;

    const result = await onSubmitAdd({
      customerCode: parsed.data.customerCode,
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      customerType: parsed.data.customerType,
      address: parsed.data.address,
      gstin: parsed.data.gstin,
      creditLimitPaise,
      openingBalancePaise,
      beatId: beatId || null,
    });

    if (!result.ok) {
      setErrorMessage(result.error ?? 'Could not save customer.');
      if (result.field && result.error) {
        setFieldErrors({ [result.field]: result.error });
      }
      return;
    }

    onClose();
  };

  const inputClass = (field: string) =>
    `w-full px-3 py-2 rounded bg-light-surface border ${
      fieldErrors[field]
        ? 'border-light-error focus:border-light-error focus:ring-light-error'
        : 'border-light-outline-variant focus:border-light-primary-container focus:ring-light-primary-container'
    } font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:ring-1 focus:outline-none disabled:opacity-60`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-light-on-surface/50"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-form-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-light-surface border border-light-outline-variant rounded-lg shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
      >
        <div className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <h2
              id="customer-form-title"
              className="font-headline text-headline-md text-light-on-surface"
            >
              {isEdit ? 'Edit Customer' : 'Add New Customer'}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {isEdit
                ? 'Update customer profile details. Opening and outstanding balances are read-only here.'
                : 'Add a wholesale or retail customer to the persistent directory.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close customer form"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {errorMessage && (
          <AlertBanner id="customer-form-error" variant="error">
            {errorMessage}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label htmlFor="cust-name" className="font-label text-label-md text-light-on-surface">
                Customer Name *
              </label>
              <input
                id="cust-name"
                type="text"
                disabled={isSubmitting}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Ravi Stores"
                className={inputClass('name')}
              />
              {fieldErrors.name && (
                <span className="font-body text-label-sm text-light-error">{fieldErrors.name}</span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="cust-code" className="font-label text-label-md text-light-on-surface">
                {isEdit ? 'Customer Code *' : 'Customer Code (Optional)'}
              </label>
              <input
                id="cust-code"
                type="text"
                disabled={isSubmitting}
                value={customerCode}
                onChange={(e) => setCustomerCode(e.target.value.toUpperCase())}
                placeholder={isEdit ? 'CUST-1005' : 'Auto-generated if blank'}
                className={`${inputClass('customerCode')} font-mono uppercase`}
              />
              {fieldErrors.customerCode && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.customerCode}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="cust-phone"
                className="font-label text-label-md text-light-on-surface"
              >
                Phone Number *
              </label>
              <input
                id="cust-phone"
                type="tel"
                disabled={isSubmitting}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className={`${inputClass('phone')} font-mono`}
              />
              {fieldErrors.phone && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.phone}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="cust-type" className="font-label text-label-md text-light-on-surface">
                Customer Type *
              </label>
              <select
                id="cust-type"
                disabled={isSubmitting}
                value={customerType}
                onChange={(e) => setCustomerType(e.target.value as CustomerType)}
                className={inputClass('customerType')}
              >
                <option value="Wholesale">Wholesale</option>
                <option value="Retail">Retail</option>
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="cust-email"
                className="font-label text-label-md text-light-on-surface"
              >
                Email (Optional)
              </label>
              <input
                id="cust-email"
                type="email"
                disabled={isSubmitting}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="accounts@example.com"
                className={inputClass('email')}
              />
              {fieldErrors.email && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.email}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="cust-gstin"
                className="font-label text-label-md text-light-on-surface"
              >
                GSTIN (Optional)
              </label>
              <input
                id="cust-gstin"
                type="text"
                disabled={isSubmitting}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="e.g., 29AABCR1234F1Z5"
                className={`${inputClass('gstin')} font-mono uppercase`}
              />
              {fieldErrors.gstin && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.gstin}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="cust-credit-limit"
                className="font-label text-label-md text-light-on-surface"
              >
                Credit Limit (₹, Optional)
              </label>
              <input
                id="cust-credit-limit"
                type="text"
                inputMode="decimal"
                disabled={isSubmitting}
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="0"
                className={`${inputClass('creditLimit')} tabular-nums`}
              />
              {fieldErrors.creditLimit && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.creditLimit}
                </span>
              )}
            </div>

            {!isEdit && (
              <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                <label
                  htmlFor="cust-opening-balance"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Opening Balance (₹, Optional)
                </label>
                <input
                  id="cust-opening-balance"
                  type="text"
                  inputMode="decimal"
                  disabled={isSubmitting}
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  placeholder="0"
                  className={`${inputClass('openingBalance')} tabular-nums`}
                />
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Recorded separately from future invoice-derived dues and locked after creation.
                </span>
                {fieldErrors.openingBalance && (
                  <span className="font-body text-label-sm text-light-error">
                    {fieldErrors.openingBalance}
                  </span>
                )}
              </div>
            )}

            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="cust-beat"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Beat (Optional)
                </label>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowCreateBeat(true)}
                  className="font-label text-label-sm text-light-primary hover:underline whitespace-nowrap"
                >
                  + New Beat
                </button>
              </div>
              <select
                id="cust-beat"
                disabled={isSubmitting}
                value={beatId}
                onChange={(e) => setBeatId(e.target.value)}
                className={inputClass('beatId')}
              >
                <option value="">Unassigned (No Beat)</option>
                {isEdit &&
                  initialCustomer?.beat &&
                  initialCustomer.beat.status === 'Inactive' &&
                  !beatOptions.some((b) => b.id === initialCustomer.beat!.id) && (
                    <option value={initialCustomer.beat.id}>
                      {initialCustomer.beat.name} ({initialCustomer.beat.beatCode}) — Inactive
                    </option>
                  )}
                {beatOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.beatCode}){b.area ? ` — ${b.area}` : ''}
                  </option>
                ))}
              </select>
              {fieldErrors.beatId && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.beatId}
                </span>
              )}
            </div>

            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label
                htmlFor="cust-address"
                className="font-label text-label-md text-light-on-surface"
              >
                Address (Optional)
              </label>
              <textarea
                id="cust-address"
                rows={2}
                disabled={isSubmitting}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop/Door No, Street, Area, City"
                className={inputClass('address')}
              />
              {fieldErrors.address && (
                <span className="font-body text-label-sm text-light-error">
                  {fieldErrors.address}
                </span>
              )}
            </div>

            {isEdit && initialCustomer && (
              <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                <label
                  htmlFor="cust-outstanding-readonly"
                  className="font-label text-label-md text-light-on-surface"
                >
                  Outstanding Balance (Read-only)
                </label>
                <input
                  id="cust-outstanding-readonly"
                  type="text"
                  readOnly
                  disabled
                  value={formatPaiseToINR(initialCustomer.outstandingBalancePaise)}
                  className="w-full px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-label text-label-md text-light-on-surface-variant cursor-not-allowed tabular-nums"
                />
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Opening balance ({formatPaiseToINR(initialCustomer.openingBalancePaise ?? 0)}) and
                  derived outstanding balances cannot be modified through profile edits.
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-gutter-md py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-gutter-lg py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary font-label text-label-md transition-colors duration-state-change disabled:opacity-60"
            >
              {isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Add Customer'}
            </button>
          </div>
        </form>
      </div>

      {showCreateBeat && (
        <BeatFormModal
          mode="add"
          stacked
          onClose={() => setShowCreateBeat(false)}
          onSaved={(created) => {
            setBeatOptions((prev) => [
              {
                id: created.id,
                beatCode: created.beatCode,
                name: created.name,
                ...(created.area ? { area: created.area } : {}),
                ...(created.assignedSalespersonName
                  ? { assignedSalespersonName: created.assignedSalespersonName }
                  : {}),
                status: created.status,
              },
              ...prev,
            ]);
            setBeatId(created.id);
          }}
        />
      )}
    </div>
  );
}
