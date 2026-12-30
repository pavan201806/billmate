import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { extractApiError } from '../../../lib/apiClient';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { formatInvoiceDateTime } from '../../billing-history/utils/billingHistoryUtils';
import { staffApi, type AuditLogDTO, type BusinessSettingsDTO } from '../api/staffApi';
import { AccountSecurityPanel } from '../components/AccountSecurityPanel';

type SettingsTabKey = 'business' | 'security' | 'preferences' | 'audit';

export function SettingsPage() {
  const business = useAuthStore((s) => s.business);
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('business');

  const [bizData, setBizData] = useState<BusinessSettingsDTO | null>(null);
  const [name, setName] = useState(business?.name ?? '');
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm' | 'A4'>('80mm');
  const [autoPrint, setAutoPrint] = useState(false);
  const [lowStockAlerts, setLowStockAlerts] = useState(true);
  const [paymentDueAlerts, setPaymentDueAlerts] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ variant: 'success' | 'error'; text: string } | null>(
    null,
  );

  const [auditLogs, setAuditLogs] = useState<AuditLogDTO[]>([]);
  const [auditCategory, setAuditCategory] = useState<'ALL' | AuditLogDTO['category']>('ALL');
  const [auditError, setAuditError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoadError(null);
    try {
      const dto = await staffApi.getBusinessSettings();
      setBizData(dto);
      setName(dto.name);
      setPhone(dto.phone ?? '');
      setEmail(dto.email ?? '');
      setLegalName(dto.settings.legalName ?? '');
      setGstin(dto.settings.gstin ?? '');
      setAddress(dto.settings.address ?? '');
      setPaperWidth(dto.settings.printerPaperWidth);
      setAutoPrint(dto.settings.autoPrintReceipt);
      setLowStockAlerts(dto.settings.notifications.lowStockEnabled);
      setPaymentDueAlerts(dto.settings.notifications.paymentDueEnabled);
    } catch (err) {
      setLoadError(extractApiError(err).message);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (activeTab !== 'audit') return;
    setAuditError(null);
    void staffApi
      .listAuditLogs({
        page: 1,
        limit: 25,
        category: auditCategory === 'ALL' ? undefined : auditCategory,
      })
      .then((res) => setAuditLogs(res.items))
      .catch((err) => setAuditError(extractApiError(err).message));
  }, [activeTab, auditCategory]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      const updated = await staffApi.updateBusinessSettings({
        name: name.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        settings: {
          legalName: legalName.trim() || undefined,
          gstin: gstin.trim() || undefined,
          address: address.trim() || undefined,
          printerPaperWidth: paperWidth,
          autoPrintReceipt: autoPrint,
          notifications: {
            lowStockEnabled: lowStockAlerts,
            paymentDueEnabled: paymentDueAlerts,
          },
        },
      });
      setBizData(updated);
      const currentBusiness = useAuthStore.getState().business;
      if (currentBusiness && currentBusiness.id === updated.id) {
        useAuthStore.setState({
          business: {
            ...currentBusiness,
            name: updated.name,
            phone: updated.phone,
            legalName: updated.settings.legalName,
            gstin: updated.settings.gstin,
            address: updated.settings.address,
            printerPaperWidth: updated.settings.printerPaperWidth,
          },
        });
      }
      setFeedback({ variant: 'success', text: 'Business settings saved to the database.' });
    } catch (err) {
      setFeedback({ variant: 'error', text: extractApiError(err).message });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Settings"
        subtitle="Business profile details, account security, printer preferences, and audit logs"
      />

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex-1 min-w-[200px]">
            <AlertBanner id="settings-load-error" variant="error">
              {loadError}
            </AlertBanner>
          </div>
          <button
            type="button"
            onClick={() => void loadSettings()}
            className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary-tint whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {feedback && (
        <AlertBanner id="settings-feedback" variant={feedback.variant}>
          {feedback.text}
        </AlertBanner>
      )}

      {/* Section Tabs */}
      <div
        className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md shadow-sm flex items-center gap-gutter-lg overflow-x-auto"
        role="tablist"
        aria-label="Settings sections"
      >
        {(
          [
            ['business', 'Business Profile'],
            ['security', 'Account & Security'],
            ['preferences', 'Printer & Preferences'],
            ['audit', 'Audit Logs'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`py-3 border-b-2 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
              activeTab === key
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'business' && (
        <form
          onSubmit={handleSave}
          className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
            <div>
              <h2
                id="business-profile-heading"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Business Profile
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Business Code:{' '}
                <span className="font-mono">{bizData?.code ?? business?.code ?? '—'}</span> •
                Status: {bizData?.status ?? business?.status ?? 'ACTIVE'}
              </p>
            </div>
            <button
              type="submit"
              disabled={isSaving}
              className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary disabled:opacity-60 font-label text-label-md"
            >
              {isSaving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Display Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Legal Name</span>
              <input
                type="text"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">GSTIN</span>
              <input
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="29ABCDE1234F1Z5"
                className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Business Phone</span>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-md">Address</span>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm"
              />
            </label>
          </div>
        </form>
      )}

      {activeTab === 'security' && <AccountSecurityPanel />}

      {activeTab === 'preferences' && (
        <form
          onSubmit={handleSave}
          className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Thermal Printer &amp; Notification Defaults
            </h2>
            <button
              type="submit"
              disabled={isSaving}
              className="px-gutter-md py-2 rounded bg-light-primary-container text-light-on-primary-container hover:bg-light-primary disabled:opacity-60 font-label text-label-md"
            >
              {isSaving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Receipt Paper Width</span>
              <select
                value={paperWidth}
                onChange={(e) => setPaperWidth(e.target.value as '58mm' | '80mm' | 'A4')}
                className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm"
              >
                <option value="58mm">58mm Thermal</option>
                <option value="80mm">80mm Thermal</option>
                <option value="A4">A4 Full Page</option>
              </select>
            </label>
            <div className="flex flex-col gap-2 pt-2">
              <label className="inline-flex items-center gap-2 font-body text-body-sm">
                <input
                  type="checkbox"
                  checked={autoPrint}
                  onChange={(e) => setAutoPrint(e.target.checked)}
                />
                Auto-print receipt after checkout
              </label>
              <label className="inline-flex items-center gap-2 font-body text-body-sm">
                <input
                  type="checkbox"
                  checked={lowStockAlerts}
                  onChange={(e) => setLowStockAlerts(e.target.checked)}
                />
                Enable low-stock alerts
              </label>
              <label className="inline-flex items-center gap-2 font-body text-body-sm">
                <input
                  type="checkbox"
                  checked={paymentDueAlerts}
                  onChange={(e) => setPaymentDueAlerts(e.target.checked)}
                />
                Enable payment-due reminders
              </label>
            </div>
          </div>
        </form>
      )}

      {activeTab === 'audit' && (
        <section className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm flex flex-col overflow-hidden">
          <div className="p-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Immutable Audit Log
            </h2>
            <select
              aria-label="Filter audit logs by category"
              value={auditCategory}
              onChange={(e) => setAuditCategory(e.target.value as 'ALL' | AuditLogDTO['category'])}
              className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-body text-body-sm"
            >
              <option value="ALL">All Categories</option>
              <option value="AUTH">Auth</option>
              <option value="STAFF">Staff</option>
              <option value="BILLING">Billing</option>
              <option value="PAYMENT">Payment</option>
              <option value="INVENTORY">Inventory</option>
              <option value="SETTINGS">Settings</option>
            </select>
          </div>
          {auditError && (
            <div className="p-gutter-md">
              <AlertBanner id="audit-logs-error" variant="error">
                {auditError}
              </AlertBanner>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Time</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Category</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Action</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                    >
                      No audit events found.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-gutter-md py-2 font-body text-body-sm whitespace-nowrap tabular-nums">
                        {formatInvoiceDateTime(log.createdAt)}
                      </td>
                      <td className="px-gutter-md py-2 font-label text-label-sm">{log.category}</td>
                      <td className="px-gutter-md py-2 font-mono text-mono-sm">{log.action}</td>
                      <td className="px-gutter-md py-2 font-body text-body-sm">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </PageContainer>
  );
}
