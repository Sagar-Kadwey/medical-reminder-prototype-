// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useEffect } from 'react';
import {
  Building2,
  Cookie,
  FileText,
  ReceiptIndianRupee,
  ShieldCheck,
  X,
} from 'lucide-react';
import { LEGAL_CONFIG, LegalDocKey } from '../config/legal';

interface LegalPagesViewProps {
  activeDoc: LegalDocKey;
  onSelectDoc: (doc: LegalDocKey) => void;
  onClose?: () => void;
  isModal?: boolean;
}

export const LegalPagesView: React.FC<LegalPagesViewProps> = ({
  activeDoc,
  onSelectDoc,
  onClose,
  isModal = false,
}) => {
  useEffect(() => {
    if (!isModal || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isModal, onClose]);

  const tabs: Array<{
    id: LegalDocKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'privacy', label: 'Privacy Policy (DPDP)', icon: ShieldCheck },
    { id: 'terms', label: 'Terms & Conditions', icon: FileText },
    { id: 'cookies', label: 'Cookie Policy', icon: Cookie },
    { id: 'refunds', label: 'Refund Policy', icon: ReceiptIndianRupee },
    { id: 'business', label: 'Business Details', icon: Building2 },
  ];

  const content = (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
            Legal, Privacy &amp; Compliance
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">
            Effective Date: {LEGAL_CONFIG.effectiveDate} · Applicable Law: India (DPDP Act, 2023)
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal policies"
            className="min-h-[42px] px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Close</span>
          </button>
        )}
      </div>

      {/* Document Tabs */}
      <div
        role="tablist"
        aria-label="Legal documents"
        className="flex flex-wrap items-center gap-1.5 p-1.5 bg-zinc-100 rounded-xl"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeDoc === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectDoc(tab.id)}
              className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-700 hover:text-zinc-900'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${active ? 'text-orange-700' : 'text-zinc-600'}`}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Document Body */}
      <article className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 space-y-6 text-sm text-zinc-700 leading-relaxed">
        {activeDoc === 'privacy' && (
          <>
            <header className="space-y-1 border-b border-zinc-100 pb-4">
              <h2 className="font-display text-xl font-bold text-zinc-900">
                Privacy Policy &amp; India DPDP Act, 2023 Notice
              </h2>
              <p className="text-xs text-zinc-600">
                Last updated: {LEGAL_CONFIG.effectiveDate}
              </p>
            </header>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                1. Roles Under India&apos;s Digital Personal Data Protection Act, 2023 (DPDP Act)
              </h3>
              <p>
                {LEGAL_CONFIG.productName} provides software for small medical store owners to
                manage customer records, medicine refill dates, orders, and batch inventory.
                When a pharmacy owner enters patient or customer information, the{' '}
                <strong>pharmacy owner acts as the Data Fiduciary</strong> responsible for obtaining
                lawful consent from their customers, and {LEGAL_CONFIG.productName} acts as a{' '}
                <strong>Data Processor</strong> isolating each store&apos;s records in an
                authenticated workspace.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                2. Data Minimization — Only Necessary Data Collected
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Store Owner Account Data:</strong> Email address, authentication ID,
                  store name, store phone number, and store address — used strictly to
                  authenticate your account, isolate your store database, and format pharmacy
                  messages.
                </li>
                <li>
                  <strong>Customer Records (Entered by Store):</strong> Full name, phone number,
                  optional WhatsApp number, reminder consent flag, notes, purchase dates, days of
                  supply, and order line items — used strictly for refill calculation and pickup
                  coordination.
                </li>
                <li>
                  <strong>Private Prescription Images (Optional):</strong> Uploaded JPEG, PNG, or
                  WEBP files stored privately per store and accessible only to your authenticated
                  store account. We do not expose prescription images on public URLs.
                </li>
                <li>
                  <strong>No Advertising Profiles or Data Sales:</strong> We do not collect device
                  advertising IDs, sell personal data, or run third-party behavioral ad networks.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                3. Purpose Limitation &amp; Verifiable Consent
              </h3>
              <p>
                WhatsApp refill and order-ready links are enabled only when a customer&apos;s
                explicit reminder consent flag is turned on. Messages are opened via{' '}
                <span className="font-mono text-xs">wa.me</span> links so the pharmacy owner reviews
                and sends each message manually. We never send automated background marketing
                messages.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                4. Data Principal Rights (Access, Correction, Erasure &amp; Withdrawal)
              </h3>
              <p>
                Under the DPDP Act, 2023, individuals have the right to access, correct, and erase
                their personal data and withdraw consent at any time. Store owners can edit or
                delete individual customer, purchase, or medicine records directly in the
                application, withdraw a customer&apos;s reminder consent with one click, export all
                store data in JSON format from Settings, or permanently delete their entire store
                workspace and associated records from Settings.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                5. Third-Party Infrastructure &amp; Grievance Redressal
              </h3>
              <p>
                Authentication is handled by Firebase Authentication (Google), application data is
                stored in PostgreSQL, and web fonts are loaded from Google Fonts. For privacy
                requests or DPDP grievances, contact our Grievance Officer at{' '}
                <span className="font-mono text-xs text-zinc-900">
                  {LEGAL_CONFIG.grievanceOfficerEmail}
                </span>
                .
              </p>
            </section>
          </>
        )}

        {activeDoc === 'terms' && (
          <>
            <header className="space-y-1 border-b border-zinc-100 pb-4">
              <h2 className="font-display text-xl font-bold text-zinc-900">
                Terms &amp; Conditions
              </h2>
              <p className="text-xs text-zinc-600">
                Last updated: {LEGAL_CONFIG.effectiveDate}
              </p>
            </header>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                1. Administrative Software Only — No Medical Advice
              </h3>
              <p>
                {LEGAL_CONFIG.productName} is strictly an administrative, inventory, and
                appointment/refill reminder utility for retail pharmacies. It does{' '}
                <strong>not</strong> provide medical advice, clinical decision support, diagnosis,
                or automated prescription validation. Reminder messages must never instruct
                patients to start, stop, or alter any medication or dosage.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                2. Pharmacy Licensing &amp; Regulatory Compliance
              </h3>
              <p>
                You represent that you operate a duly licensed pharmacy or authorized healthcare
                establishment and remain solely responsible for compliance with applicable
                pharmacy laws (including India&apos;s Drugs and Cosmetics Act, 1940 and Rules,
                1945, Schedule H/H1/X dispensing rules, and pharmacist verification requirements).
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                3. Customer Consent &amp; Lawful Use
              </h3>
              <p>
                You agree to record customer personal details and prescription images only after
                informing the customer and obtaining required consent, and to use WhatsApp reminder
                links strictly for opted-in customers.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                4. Limitation of Liability &amp; Governing Law
              </h3>
              <p>
                The software is provided &ldquo;as is&rdquo; without warranties of uninterrupted
                availability. To the maximum extent permitted by law, {LEGAL_CONFIG.operatorName}{' '}
                is not liable for dispensing errors, missed manual reminders, expired stock sold in
                error, or indirect damages. These terms are governed by the laws of India, with
                courts in {LEGAL_CONFIG.jurisdiction} having exclusive jurisdiction.
              </p>
            </section>
          </>
        )}

        {activeDoc === 'cookies' && (
          <>
            <header className="space-y-1 border-b border-zinc-100 pb-4">
              <h2 className="font-display text-xl font-bold text-zinc-900">
                Cookie &amp; Browser Storage Policy
              </h2>
              <p className="text-xs text-zinc-600">
                Last updated: {LEGAL_CONFIG.effectiveDate}
              </p>
            </header>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                1. No Advertising or Behavioral Tracking Cookies
              </h3>
              <p>
                {LEGAL_CONFIG.productName} does <strong>not</strong> use Google Analytics, Meta
                Pixel, advertising cookies, or cross-site behavioral tracking scripts. All
                charts on the Analytics screen are computed directly from your own store&apos;s
                database records.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                2. Strictly Necessary Authentication &amp; Preference Storage
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Firebase Auth Session Storage (Strictly Necessary):</strong> Firebase
                  Authentication uses browser IndexedDB / storage to maintain your active sign-in
                  session securely. Authentication tokens sent to the backend are held in memory.
                </li>
                <li>
                  <strong>Notice Dismissal Preference:</strong> Browser local storage stores a
                  simple boolean flag when you dismiss the storage notice banner so it does not
                  repeat on every reload.
                </li>
                <li>
                  <strong>Third-Party Font Requests:</strong> Typography assets load from Google
                  Fonts (`fonts.googleapis.com`), which receives standard HTTP request headers
                  (such as IP address) when fetching font files, without setting ad tracking
                  cookies.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                3. Do You Need Cookie Consent Here?
              </h3>
              <p>
                Because we use only strictly necessary session storage to keep you signed in and
                zero marketing or third-party analytics cookies, an intrusive opt-in cookie
                banner is not legally triggered; we display a transparent informational notice
                instead. If you add Google Analytics, Meta Pixel, or ad embeds in the future, you
                must update this policy and block non-essential scripts until explicit opt-in
                consent is given.
              </p>
            </section>
          </>
        )}

        {activeDoc === 'refunds' && (
          <>
            <header className="space-y-1 border-b border-zinc-100 pb-4">
              <h2 className="font-display text-xl font-bold text-zinc-900">
                Refund &amp; Cancellation Policy
              </h2>
              <p className="text-xs text-zinc-600">
                Last updated: {LEGAL_CONFIG.effectiveDate}
              </p>
            </header>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                1. Software Access &amp; Subscription Cancellation
              </h3>
              <p>
                {LEGAL_CONFIG.productName} currently provides store workspace access with no
                in-app payment gateway active. If paid subscription tiers are introduced in the
                future, you may cancel your subscription at any time before the next billing
                cycle to avoid future charges.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                2. Paid Plan Refund Eligibility (When Applicable)
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Full refund within <strong>7 calendar days</strong> of an initial paid
                  subscription purchase or accidental duplicate charge.
                </li>
                <li>
                  Approved refunds are processed back to the original payment method within 7–10
                  business days.
                </li>
                <li>
                  Requests can be emailed to{' '}
                  <span className="font-mono text-xs text-zinc-900">
                    {LEGAL_CONFIG.supportEmail}
                  </span>{' '}
                  with your store email and transaction reference.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-base font-bold text-zinc-900">
                3. Retail Medicine Sales &amp; Patient Refunds
              </h3>
              <p>
                {LEGAL_CONFIG.productName} does not process retail payments or sell medicines to
                patients. Any refund or return of medicines purchased at a physical pharmacy
                counter is governed solely by that individual pharmacy&apos;s return policy and
                applicable pharmaceutical regulations.
              </p>
            </section>
          </>
        )}

        {activeDoc === 'business' && (
          <>
            <header className="space-y-1 border-b border-zinc-100 pb-4">
              <h2 className="font-display text-xl font-bold text-zinc-900">
                Business &amp; Grievance Officer Details
              </h2>
              <p className="text-xs text-zinc-600">
                Required transparency disclosures under Consumer Protection &amp; DPDP Act rules
              </p>
            </header>

            {LEGAL_CONFIG.isPlaceholderOperatorDetails && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900">
                <strong>Pre-Launch Action Required:</strong> Replace the placeholder entity name,
                registered address, support email, and Grievance Officer contact in{' '}
                <span className="font-mono">src/config/legal.ts</span> with your real business
                details before publishing publicly.
              </div>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <dt className="text-xs font-semibold text-zinc-600">Application Name</dt>
                <dd className="text-sm font-bold text-zinc-900 mt-1">
                  {LEGAL_CONFIG.productName}
                </dd>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <dt className="text-xs font-semibold text-zinc-600">Operating Entity</dt>
                <dd className="text-sm font-semibold text-zinc-900 mt-1">
                  {LEGAL_CONFIG.operatorName}
                </dd>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <dt className="text-xs font-semibold text-zinc-600">Registered Office Address</dt>
                <dd className="text-sm text-zinc-900 mt-1">{LEGAL_CONFIG.registeredAddress}</dd>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <dt className="text-xs font-semibold text-zinc-600">Support Contact</dt>
                <dd className="text-sm font-mono text-zinc-900 mt-1">
                  {LEGAL_CONFIG.supportEmail}
                </dd>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <dt className="text-xs font-semibold text-zinc-600">
                  DPDP Grievance Officer
                </dt>
                <dd className="text-sm text-zinc-900 mt-1">
                  {LEGAL_CONFIG.grievanceOfficerName} ·{' '}
                  <span className="font-mono text-xs">{LEGAL_CONFIG.grievanceOfficerEmail}</span>
                </dd>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <dt className="text-xs font-semibold text-zinc-600">Governing Jurisdiction</dt>
                <dd className="text-sm text-zinc-900 mt-1">{LEGAL_CONFIG.jurisdiction}</dd>
              </div>
            </dl>
          </>
        )}
      </article>
    </div>
  );

  if (!isModal) {
    return content;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Legal and Privacy Policies"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-[2px]"
    >
      <div className="bg-[#F7F8FA] border border-zinc-200 rounded-2xl max-w-4xl w-full p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        {content}
      </div>
    </div>
  );
};
