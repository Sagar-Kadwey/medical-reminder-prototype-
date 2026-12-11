import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Edit3,
  Eye,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import type { Customer, Order, Purchase } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { EASE_OUT_EXPO, FeedbackBanner } from './MotionPrimitives';

interface CustomersViewProps {
  openNewOnMount?: boolean;
  onResetQuickAction?: () => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  openNewOnMount = false,
  onResetQuickAction,
}) => {
  const { t } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form modal
  const [formOpen, setFormOpen] = useState(openNewOnMount);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [reminderConsent, setReminderConsent] = useState(true);
  const [notes, setNotes] = useState('');
  const [showAdditional, setShowAdditional] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail modal
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
    customer: Customer;
    purchases: Purchase[];
    orders: Order[];
  } | null>(null);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCustomers = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ customers: Customer[] }>(
        `/api/customers${q ? `?search=${encodeURIComponent(q)}` : ''}`,
      );
      setCustomers(res.customers);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  useEffect(() => {
    if (openNewOnMount) {
      openCreateModal();
      onResetQuickAction?.();
    }
  }, [openNewOnMount, onResetQuickAction]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (detailData) setDetailData(null);
        else if (formOpen) setFormOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [detailData, formOpen]);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setFullName('');
    setPhone('');
    setWhatsappNumber('');
    setReminderConsent(true);
    setNotes('');
    setShowAdditional(false);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setFullName(c.fullName);
    setPhone(c.phone);
    setWhatsappNumber(c.whatsappNumber);
    setReminderConsent(c.reminderConsent);
    setNotes(c.notes);
    setShowAdditional(Boolean(c.notes));
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (fullName.trim().length < 2) {
      setFormError('Please enter the customer name (at least 2 characters).');
      return;
    }
    if (phone.trim().length < 6) {
      setFormError('Please enter a valid mobile number (at least 6 digits).');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        phone: phone.trim(),
        whatsappNumber: whatsappNumber.trim() || phone.trim(),
        reminderConsent,
        notes: notes.trim(),
      };
      if (editingCustomer) {
        await apiFetch(`/api/customers/${editingCustomer.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setFormOpen(false);
      setSuccessMsg(
        editingCustomer
          ? `${payload.fullName} updated successfully.`
          : `${payload.fullName} added to your customer list.`,
      );
      await loadCustomers(search);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const openDetails = async (c: Customer) => {
    setDetailLoading(true);
    setDetailData({ customer: c, purchases: [], orders: [] });
    try {
      const res = await apiFetch<{
        customer: Customer;
        purchases: Purchase[];
        orders: Order[];
      }>(`/api/customers/${c.id}`);
      setDetailData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load customer history.');
      setDetailData(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/customers/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadCustomers(search);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete customer.');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = customers.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.fullName.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.whatsappNumber.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
            {t.customers.title}
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">{t.customers.subtitle}</p>
        </div>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.15 }}
          onClick={openCreateModal}
          className="min-h-[44px] px-4 py-2.5 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t.customers.addCustomer}</span>
        </motion.button>
      </div>

      <FeedbackBanner show={Boolean(successMsg)}>
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="font-medium">{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Dismiss success message"
            className="p-1 text-emerald-800 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </FeedbackBanner>

      {/* Easy Search Bar */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4">
        <label htmlFor="customer-search" className="sr-only">
          {t.customers.searchPlaceholder}
        </label>
        <div className="relative max-w-md">
          <Search
            className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            id="customer-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.customers.searchPlaceholder}
            className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl transition-colors focus:outline-none focus:bg-white focus:border-orange-700"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center">
          <Users className="w-8 h-8 text-zinc-400 mx-auto mb-3" aria-hidden="true" />
          <h3 className="font-display text-base font-bold text-zinc-900">
            {t.customers.emptyTitle}
          </h3>
          <p className="text-sm text-zinc-600 mt-1">{t.customers.emptyDesc}</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 min-h-[42px] px-4 py-2 bg-orange-700 hover:bg-orange-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
          >
            {t.customers.addCustomer}
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-zinc-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-50/80 border-b border-zinc-200 text-xs font-semibold text-zinc-700">
                    <th className="px-4 py-3">{t.customers.fullName}</th>
                    <th className="px-4 py-3">{t.customers.phoneNumber}</th>
                    <th className="px-4 py-3">{t.customers.lastPurchase}</th>
                    <th className="px-4 py-3">{t.customers.nextRefillDate}</th>
                    <th className="px-4 py-3 text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-sm">
                  {filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-zinc-900">{c.fullName}</p>
                        <p className="text-xs text-zinc-600 mt-0.5 inline-flex items-center gap-1">
                          {c.reminderConsent ? (
                            <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              WhatsApp {t.common.enabled}
                            </span>
                          ) : (
                            <span className="text-zinc-500 inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" aria-hidden="true" />
                              {t.common.disabled}
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-zinc-800">
                        {c.phone}
                      </td>
                      <td className="px-4 py-3.5">
                        {c.lastPurchase ? (
                          <div>
                            <p className="text-sm font-medium text-zinc-900 truncate max-w-xs">
                              {c.lastPurchase.medicineName}
                            </p>
                            <p className="text-xs font-mono tabular-nums text-zinc-500">
                              {c.lastPurchase.purchaseDate}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-500">
                            {t.customers.noPurchasesYet}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs tabular-nums font-semibold text-zinc-800">
                        {c.nextRefillDate || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetails(c)}
                            className="min-h-[36px] px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.common.viewDetails}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            aria-label={`Edit ${c.fullName}`}
                            className="p-2 text-zinc-600 hover:text-orange-700 hover:bg-orange-50 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            aria-label={`Delete ${c.fullName}`}
                            className="p-2 text-zinc-600 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filtered.map((c) => (
              <motion.div
                key={c.id}
                whileTap={{ scale: 0.99 }}
                className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-base font-bold text-zinc-900">{c.fullName}</p>
                    <p className="text-xs font-mono tabular-nums text-zinc-600 mt-0.5">{c.phone}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      aria-label={`Edit ${c.fullName}`}
                      className="p-2 text-zinc-600 hover:text-orange-700 rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      aria-label={`Delete ${c.fullName}`}
                      className="p-2 text-zinc-600 hover:text-red-700 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-100 text-xs">
                  <div>
                    <span className="text-zinc-500 flex items-center gap-1">
                      <ShoppingBag className="w-3 h-3" aria-hidden="true" />
                      {t.customers.lastPurchase}
                    </span>
                    <p className="font-medium text-zinc-900 mt-0.5 truncate">
                      {c.lastPurchase ? c.lastPurchase.medicineName : t.customers.noPurchasesYet}
                    </p>
                  </div>
                  <div>
                    <span className="text-zinc-500 flex items-center gap-1">
                      <CalendarClock className="w-3 h-3" aria-hidden="true" />
                      {t.customers.nextRefillDate}
                    </span>
                    <p className="font-mono font-semibold text-zinc-900 mt-0.5">
                      {c.nextRefillDate || '—'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openDetails(c)}
                  className="w-full min-h-[42px] px-3 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.common.viewDetails}</span>
                </button>
              </motion.div>
            ))}
          </div>
        </>
      )}

      {/* Clean Short Add / Edit Customer Modal */}
      <AnimatePresence>
        {formOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-modal-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/45 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-6 shadow-xl max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                <h2 id="customer-modal-title" className="font-display text-lg font-bold text-zinc-900">
                  {editingCustomer ? t.customers.editCustomer : t.customers.addCustomer}
                </h2>
                <button
                  type="button"
                  aria-label="Close customer form"
                  onClick={() => setFormOpen(false)}
                  className="p-1.5 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <FeedbackBanner show={Boolean(formError)}>
                <div
                  role="alert"
                  className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium"
                >
                  {formError}
                </div>
              </FeedbackBanner>

              <form onSubmit={handleSave} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="customer-full-name"
                    className="block text-xs font-semibold text-zinc-800 mb-1.5"
                  >
                    {t.customers.fullName}
                  </label>
                  <input
                    id="customer-full-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rajesh Sharma"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl transition-colors focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="customer-phone"
                    className="block text-xs font-semibold text-zinc-800 mb-1.5"
                  >
                    {t.customers.phoneNumber}
                  </label>
                  <input
                    id="customer-phone"
                    type="tel"
                    required
                    minLength={6}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9820145678"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl transition-colors focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="customer-whatsapp"
                    className="block text-xs font-semibold text-zinc-800 mb-1.5"
                  >
                    {t.customers.whatsappNumber}
                  </label>
                  <input
                    id="customer-whatsapp"
                    type="tel"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="Same as mobile number if left blank"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl transition-colors focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>

                <label
                  htmlFor="customer-reminder-consent"
                  className="flex items-start gap-2.5 p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 cursor-pointer hover:border-zinc-300 transition-colors"
                >
                  <input
                    id="customer-reminder-consent"
                    type="checkbox"
                    checked={reminderConsent}
                    onChange={(e) => setReminderConsent(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-orange-700 rounded"
                  />
                  <span className="text-xs text-zinc-800 leading-relaxed font-medium">
                    {t.customers.consentLabel}
                  </span>
                </label>

                {/* Expandable Additional Details */}
                <div className="border-t border-zinc-100 pt-2">
                  <button
                    type="button"
                    aria-expanded={showAdditional}
                    onClick={() => setShowAdditional((prev) => !prev)}
                    className="w-full py-2 flex items-center justify-between text-xs font-semibold text-zinc-700 hover:text-zinc-900 cursor-pointer"
                  >
                    <span>{t.customers.additionalDetails}</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-150 ${
                        showAdditional ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {showAdditional && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.15 }}
                        className="pt-2"
                      >
                        <label
                          htmlFor="customer-notes"
                          className="block text-xs font-semibold text-zinc-800 mb-1.5"
                        >
                          {t.common.notes} (Optional)
                        </label>
                        <textarea
                          id="customer-notes"
                          rows={2}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="e.g., Prefers evening pickup"
                          className="w-full px-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl transition-colors focus:outline-none focus:bg-white focus:border-orange-700"
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="min-h-[42px] px-4 py-2 text-sm font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.98 }}
                    disabled={saving}
                    className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-60 rounded-xl inline-flex items-center gap-2 cursor-pointer"
                  >
                    {saving && (
                      <span
                        className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>{saving ? t.common.loading : 'Save Customer'}</span>
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Customer Detail Modal */}
      {detailData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/45 backdrop-blur-[2px]"
        >
          <div className="bg-white border border-zinc-200 rounded-2xl max-w-2xl w-full p-6 shadow-xl max-h-[88vh] flex flex-col">
            <div className="flex items-start justify-between pb-4 border-b border-zinc-100">
              <div>
                <h2 id="customer-detail-title" className="font-display text-lg font-bold text-zinc-900">
                  {detailData.customer.fullName}
                </h2>
                <p className="text-xs text-zinc-600 font-mono mt-0.5">
                  {detailData.customer.phone} · WhatsApp{' '}
                  {detailData.customer.whatsappNumber || detailData.customer.phone} ·{' '}
                  {detailData.customer.reminderConsent ? t.common.enabled : t.common.disabled}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close customer details"
                onClick={() => setDetailData(null)}
                className="p-1.5 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="py-4 flex-1 overflow-y-auto space-y-6">
              {detailData.customer.notes && (
                <p className="text-xs text-zinc-700 bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                  {detailData.customer.notes}
                </p>
              )}

              <div>
                <h3 className="font-display text-sm font-bold text-zinc-900 mb-2">
                  {t.customers.purchaseHistory}
                </h3>
                {detailLoading ? (
                  <p className="text-xs text-zinc-600">{t.common.loading}</p>
                ) : detailData.purchases.length === 0 ? (
                  <p className="text-xs text-zinc-600">{t.common.noData}</p>
                ) : (
                  <div className="border border-zinc-200 rounded-xl divide-y divide-zinc-100">
                    {detailData.purchases.map((p) => (
                      <div key={p.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-semibold text-zinc-900">{p.medicineName}</p>
                          <p className="text-zinc-600 mt-0.5">
                            Purchased <span className="font-mono">{p.purchaseDate}</span> ·{' '}
                            {p.daysOfSupply}d supply · Refill{' '}
                            <span className="font-mono font-semibold text-zinc-800">
                              {p.refillDate}
                            </span>
                          </p>
                        </div>
                        <span className="font-semibold capitalize text-zinc-800">
                          {p.reminderStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-display text-sm font-bold text-zinc-900 mb-2">
                  {t.customers.orderHistory}
                </h3>
                {detailLoading ? (
                  <p className="text-xs text-zinc-600">{t.common.loading}</p>
                ) : detailData.orders.length === 0 ? (
                  <p className="text-xs text-zinc-600">{t.common.noData}</p>
                ) : (
                  <div className="border border-zinc-200 rounded-xl divide-y divide-zinc-100">
                    {detailData.orders.map((o) => (
                      <div key={o.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-semibold text-zinc-900">
                            {o.items.map((it) => `${it.medicineName} ×${it.quantity}`).join(', ')}
                          </p>
                          <p className="text-zinc-600 font-mono mt-0.5">
                            {new Date(o.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <span className="font-semibold capitalize text-zinc-800">{o.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.customers.deleteConfirmTitle}
        description={t.customers.deleteConfirmDesc}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
