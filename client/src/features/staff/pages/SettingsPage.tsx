import { useState } from 'react';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useAuthStore } from '../../auth/store/useAuthStore';
import { AccountSecurityPanel } from '../components/AccountSecurityPanel';

type SettingsTabKey = 'business' | 'security' | 'deferred';

export function SettingsPage() {
  const business = useAuthStore((s) => s.business);
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('business');

  return (
    <PageContainer>
      <PageHeader
        title="Settings"
        subtitle="Business profile details, account security, and upcoming store preferences"
      />

      {/* Section Tabs */}
      <div
        className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md shadow-sm flex items-center gap-gutter-lg overflow-x-auto"
        role="tablist"
        aria-label="Settings sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'business'}
          onClick={() => setActiveTab('business')}
          className={`py-3 border-b-2 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
            activeTab === 'business'
              ? 'border-light-primary text-light-primary'
              : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Business Profile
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
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'deferred'}
          onClick={() => setActiveTab('deferred')}
          className={`py-3 border-b-2 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change ${
            activeTab === 'deferred'
              ? 'border-light-primary text-light-primary'
              : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          Printer &amp; Preferences
        </button>
      </div>

      {activeTab === 'business' && (
        <section
          aria-labelledby="business-profile-heading"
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
                Read-only workspace identity from your current authenticated session.
              </p>
            </div>
            <span className="px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
              Read-only
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Business Name
              </span>
              <span className="font-title text-title-md text-light-on-surface">
                {business?.name ?? 'BillMate Store'}
              </span>
            </div>

            <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Business Code
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface">
                {business?.code ?? '—'}
              </span>
            </div>

            <div className="p-gutter-md rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Account Status
              </span>
              <span className="self-start px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                {business?.status ?? 'ACTIVE'}
              </span>
            </div>
          </div>

          <p className="font-body text-body-sm text-light-on-surface-variant">
            Editing business profile fields, GSTIN registration, and invoice branding requires
            backend business-settings APIs (deferred to a later phase).
          </p>
        </section>
      )}

      {activeTab === 'security' && <AccountSecurityPanel />}

      {activeTab === 'deferred' && (
        <section
          aria-labelledby="deferred-settings-heading"
          className="bg-light-surface border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <h2
            id="deferred-settings-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Thermal Printer, Notifications &amp; App Defaults
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            These configuration areas are planned for backend persistence in a future phase. Save
            controls are intentionally omitted so settings are never misrepresented as persisted.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            {[
              {
                icon: 'print',
                title: 'Thermal Printer',
                desc: '58mm / 80mm receipt templates and auto-print configuration.',
              },
              {
                icon: 'notifications',
                title: 'Notifications',
                desc: 'Low-stock alerts and customer payment reminder delivery.',
              },
              {
                icon: 'tune',
                title: 'Application Defaults',
                desc: 'Invoice numbering series, default tax mode, and rounding rules.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="p-gutter-md rounded bg-light-surface-container-low border border-dashed border-light-outline-variant flex flex-col gap-1.5"
              >
                <span
                  className="material-symbols-outlined text-[22px] text-light-outline"
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span className="font-title text-title-md text-light-on-surface">{item.title}</span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {item.desc}
                </span>
                <span className="self-start mt-1 px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                  Deferred
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </PageContainer>
  );
}
