// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Globe,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { LegalDocKey } from '../config/legal';
import { useAuth } from '../context/AuthContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  deleteEntireStore,
  exportStoreJson,
  seedDemoStoreData,
  updateStoreAndSettings,
} from '../lib/firestoreStore';
import type { Language } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsViewProps {
  onOpenLegal?: (doc: LegalDocKey) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onOpenLegal }) => {
  const { firebaseUser, store, settings, language, setLanguageLocal, refreshProfile, t } = useAuth();

  const [name, setName] = useState(store?.name || '');
  const [phone, setPhone] = useState(store?.phone || '');
  const [address, setAddress] = useState(store?.address || '');
  const [reminderLeadDays, setReminderLeadDays] = useState(settings?.reminderLeadDays ?? 5);
  const [expiringSoonDays, setExpiringSoonDays] = useState(settings?.expiringSoonDays ?? 30);
  const [expiringDays, setExpiringDays] = useState(settings?.expiringDays ?? 60);
  const [whatsappRefillTemplate, setWhatsappRefillTemplate] = useState(
    settings?.whatsappRefillTemplate || '',
  );
  const [whatsappOrderReadyTemplate, setWhatsappOrderReadyTemplate] = useState(
    settings?.whatsappOrderReadyTemplate || '',
  );
  const [selectedLang, setSelectedLang] = useState<Language>(language);

  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingStore, setDeletingStore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (store) {
      setName(store.name);
      setPhone(store.phone);
      setAddress(store.address);
    }
    if (settings) {
      setReminderLeadDays(settings.reminderLeadDays);
      setExpiringSoonDays(settings.expiringSoonDays);
      setExpiringDays(settings.expiringDays);
      setWhatsappRefillTemplate(settings.whatsappRefillTemplate);
      setWhatsappOrderReadyTemplate(settings.whatsappOrderReadyTemplate);
      setSelectedLang(settings.language);
    }
  }, [store, settings]);

  useEffect(() => {
    setSelectedLang(language);
  }, [language]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);
    setSuccess(null);
    if (Number(expiringDays) <= Number(expiringSoonDays)) {
      setError('Early expiry notice (days) must be greater than the Expiring Soon warning (days).');
      return;
    }
    setSaving(true);
    try {
      await updateStoreAndSettings(firebaseUser.uid, {
        name,
        phone,
        address,
        reminderLeadDays: Number(reminderLeadDays),
        expiringSoonDays: Number(expiringSoonDays),
        expiringDays: Number(expiringDays),
        whatsappRefillTemplate,
        whatsappOrderReadyTemplate,
        language: selectedLang,
      });
      setLanguageLocal(selectedLang);
      await refreshProfile();
      setSuccess(t.settings.saveSuccess);
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to save settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSample = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    setError(null);
    setSuccess(null);
    try {
      await seedDemoStoreData(firebaseUser.uid);
      setSuccess(t.common.sampleLoaded);
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to load sample data.'));
    } finally {
      setSeeding(false);
    }
  };

  const handleExportStore = async () => {
    if (!firebaseUser) return;
    setExporting(true);
    setError(null);
    try {
      const data = await exportStoreJson(firebaseUser.uid);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `medical-reminder-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setSuccess('Store data exported as JSON.');
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to export store data.'));
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteStore = async () => {
    if (!firebaseUser) return;
    setDeletingStore(true);
    setError(null);
    try {
      await deleteEntireStore(firebaseUser.uid);
      setDeleteOpen(false);
      await refreshProfile();
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to delete store data.'));
    } finally {
      setDeletingStore(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
          {t.settings.title}
        </h1>
        <p className="text-sm text-zinc-600 mt-0.5">{t.settings.subtitle}</p>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {success && (
        <div role="status" className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Store Profile */}
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-zinc-900">
            {t.settings.profileSection}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="settings-store-name"
                className="block text-xs font-semibold text-zinc-800 mb-1.5"
              >
                {t.auth.storeName}
              </label>
              <input
                id="settings-store-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
              />
            </div>
            <div>
              <label
                htmlFor="settings-store-phone"
                className="block text-xs font-semibold text-zinc-800 mb-1.5"
              >
                {t.auth.storePhone}
              </label>
              <input
                id="settings-store-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="settings-store-address"
              className="block text-xs font-semibold text-zinc-800 mb-1.5"
            >
              {t.auth.storeAddress}
            </label>
            <textarea
              id="settings-store-address"
              rows={2}
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
            />
          </div>
        </div>

        {/* Thresholds & Language */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-zinc-900">
              {t.settings.thresholdsSection}
            </h2>
            <div>
              <label
                htmlFor="settings-lead-days"
                className="block text-xs font-semibold text-zinc-800 mb-1.5"
              >
                {t.settings.leadDaysLabel}
              </label>
              <input
                id="settings-lead-days"
                type="number"
                min={1}
                max={30}
                required
                value={reminderLeadDays}
                onChange={(e) => setReminderLeadDays(Number(e.target.value))}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono tabular-nums text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="settings-soon-days"
                  className="block text-xs font-semibold text-zinc-800 mb-1.5"
                >
                  {t.settings.expiringSoonLabel}
                </label>
                <input
                  id="settings-soon-days"
                  type="number"
                  min={7}
                  max={90}
                  required
                  value={expiringSoonDays}
                  onChange={(e) => setExpiringSoonDays(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono tabular-nums text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-exp-days"
                  className="block text-xs font-semibold text-zinc-800 mb-1.5"
                >
                  {t.settings.expiringLabel}
                </label>
                <input
                  id="settings-exp-days"
                  type="number"
                  min={15}
                  max={180}
                  required
                  value={expiringDays}
                  onChange={(e) => setExpiringDays(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono tabular-nums text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-zinc-900">
              {t.settings.languageSection}
            </h2>
            <div role="group" aria-label="Application language" className="grid grid-cols-2 gap-3">
              <button
                type="button"
                aria-pressed={selectedLang === 'en'}
                onClick={() => setSelectedLang('en')}
                className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                  selectedLang === 'en'
                    ? 'border-orange-700 bg-orange-50 text-orange-800'
                    : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50'
                }`}
              >
                <Globe className="w-4 h-4" aria-hidden="true" />
                English
              </button>
              <button
                type="button"
                aria-pressed={selectedLang === 'hi'}
                onClick={() => setSelectedLang('hi')}
                className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                  selectedLang === 'hi'
                    ? 'border-orange-700 bg-orange-50 text-orange-800'
                    : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50'
                }`}
              >
                <Globe className="w-4 h-4" aria-hidden="true" />
                हिन्दी
              </button>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Changing language updates navigation, dashboard labels, tables, and actions across
              your entire store workspace.
            </p>
          </div>
        </div>

        {/* WhatsApp Templates */}
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-zinc-900">
              {t.settings.templatesSection}
            </h2>
            <p className="text-xs font-mono text-zinc-600 mt-1">{t.settings.templateVarsHint}</p>
          </div>
          <div>
            <label
              htmlFor="settings-refill-tpl"
              className="block text-xs font-semibold text-zinc-800 mb-1.5"
            >
              {t.settings.refillTemplateLabel}
            </label>
            <textarea
              id="settings-refill-tpl"
              rows={3}
              required
              value={whatsappRefillTemplate}
              onChange={(e) => setWhatsappRefillTemplate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
            />
          </div>
          <div>
            <label
              htmlFor="settings-order-tpl"
              className="block text-xs font-semibold text-zinc-800 mb-1.5"
            >
              {t.settings.orderReadyTemplateLabel}
            </label>
            <textarea
              id="settings-order-tpl"
              rows={3}
              required
              value={whatsappOrderReadyTemplate}
              onChange={(e) => setWhatsappOrderReadyTemplate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
            />
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              disabled={seeding}
              onClick={handleLoadSample}
              className="min-h-[42px] px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <Database className="w-4 h-4 text-zinc-700" aria-hidden="true" />
              <span>{seeding ? t.common.loading : t.common.loadSampleData}</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? t.common.loading : 'Save Settings'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* DPDP Data Rights & Erasure Controls */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-zinc-900">
              Data Rights, Export &amp; Erasure (India DPDP Act)
            </h2>
            <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
              Export your store records in portable JSON format or permanently delete your store
              profile and all associated customer, refill, order, prescription, and stock data.
            </p>
          </div>
          {onOpenLegal && (
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="min-h-[38px] px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-orange-700" aria-hidden="true" />
              <span>View Privacy &amp; Business Details</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportStore}
            className="min-h-[42px] px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-xs font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-zinc-700" aria-hidden="true" />
            <span>{exporting ? t.common.loading : 'Export All Store Data (JSON)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="min-h-[42px] px-4 py-2 bg-red-50 hover:bg-red-100 border border-red-200 text-red-800 text-xs font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Delete Store &amp; All Data</span>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Permanently delete store and all records?"
        description="This action cannot be undone. All customers, purchases, refill reminders, orders, private prescriptions, medicines, and batches for this store will be permanently erased."
        confirmLabel="Delete Store Data"
        cancelLabel={t.common.cancel}
        busy={deletingStore}
        onConfirm={handleDeleteStore}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
};
