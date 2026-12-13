// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  MessageCircle,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  createPurchase,
  deletePurchase,
  listCustomers,
  listPurchases,
  updatePurchaseStatus,
} from '../lib/firestoreStore';
import {
  addDaysISO,
  buildWhatsAppUrl,
  renderWhatsAppTemplate,
  todayISO,
} from '../utils/date';
import type { Customer, Purchase, ReminderStatus } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { EASE_OUT_EXPO, FeedbackBanner } from './MotionPrimitives';

type RefillTab = 'due_soon' | 'overdue' | 'reminded';

export const RefillsView: React.FC = () => {
  const { firebaseUser, store, settings, t } = useAuth();
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [activeTab, setActiveTab] = useState<RefillTab>('due_soon');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [whatsappBanner, setWhatsappBanner] = useState<string | null>(null);

  // Confirmation step before opening WhatsApp
  const [confirmTarget, setConfirmTarget] = useState<{
    purchase: Purchase;
    message: string;
    waUrl: string;
  } | null>(null);
  const [sendingReminder, setSendingReminder] = useState(false);

  // Record purchase modal
  const [modalOpen, setModalOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [medicineName, setMedicineName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [purchaseDate, setPurchaseDate] = useState(todayISO());
  const [daysOfSupply, setDaysOfSupply] = useState(30);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Purchase | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [pRes, custList] = await Promise.all([
        listPurchases(firebaseUser.uid, settings),
        listCustomers(firebaseUser.uid),
      ]);
      setPurchases(pRes.purchases);
      setCustomers(custList);
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to load refill reminders.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, settings]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!modalOpen && !confirmTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmTarget(null);
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, confirmTarget]);

  const previewRefillDate = useMemo(() => {
    try {
      const days = Number(daysOfSupply);
      if (!purchaseDate || !Number.isInteger(days) || days < 1) return '—';
      return addDaysISO(purchaseDate, days);
    } catch {
      return '—';
    }
  }, [purchaseDate, daysOfSupply]);

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSaving(true);
    setFormError(null);
    try {
      await createPurchase(firebaseUser.uid, {
        customerId,
        medicineName,
        quantity: Number(quantity),
        purchaseDate,
        daysOfSupply: Number(daysOfSupply),
        notes,
      });
      setModalOpen(false);
      setMedicineName('');
      setQuantity(1);
      setDaysOfSupply(30);
      setNotes('');
      await loadData();
    } catch (err: unknown) {
      setFormError(formatFirestoreErrorMessage(err, 'Failed to save purchase.'));
    } finally {
      setSaving(false);
    }
  };

  const prepareWhatsAppReminder = (p: Purchase) => {
    if (!p.reminderConsent) return;
    setError(null);

    const template =
      settings?.whatsappRefillTemplate ||
      'Hello {customer_name}, this is a friendly reminder from {store_name}. Your refill for {medicine_name} is due around {refill_date}.';

    const message = renderWhatsAppTemplate(template, {
      customer_name: p.customerName || 'Customer',
      medicine_name: p.medicineName,
      refill_date: p.refillDate,
      store_name: store?.name || 'our pharmacy',
    });

    const targetNumber = p.whatsappNumber || p.customerPhone || '';
    const waUrl = buildWhatsAppUrl(targetNumber, message);
    if (!waUrl) {
      setError('Customer does not have a valid WhatsApp phone number.');
      return;
    }

    setConfirmTarget({ purchase: p, message, waUrl });
  };

  const confirmSendWhatsApp = () => {
    if (!confirmTarget || sendingReminder || !firebaseUser) return;
    const purchaseId = confirmTarget.purchase.id;
    setSendingReminder(true);
    setConfirmTarget(null);
    setWhatsappBanner(t.refills.whatsappOpenedBanner);

    void (async () => {
      try {
        await updatePurchaseStatus(firebaseUser.uid, purchaseId, 'reminded');
        await loadData();
      } catch (err: unknown) {
        setError(formatFirestoreErrorMessage(err, 'Failed to update reminder status.'));
      } finally {
        setSendingReminder(false);
      }
    })();
  };

  const handleUpdateStatus = async (p: Purchase, status: ReminderStatus) => {
    if (!firebaseUser) return;
    try {
      await updatePurchaseStatus(firebaseUser.uid, p.id, status);
      await loadData();
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to update status.'));
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || !firebaseUser) return;
    setDeleting(true);
    try {
      await deletePurchase(firebaseUser.uid, deleteTarget.id);
      setDeleteTarget(null);
      await loadData();
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to delete record.'));
    } finally {
      setDeleting(false);
    }
  };

  const dueSoonList = purchases.filter(
    (p) => p.reminderStatus === 'due' && !p.isOverdue,
  );
  const overdueList = purchases.filter(
    (p) => p.reminderStatus === 'due' && Boolean(p.isOverdue),
  );
  const remindedList = purchases.filter((p) => p.reminderStatus === 'reminded');

  const tabItems =
    activeTab === 'due_soon'
      ? dueSoonList
      : activeTab === 'overdue'
        ? overdueList
        : remindedList;

  const filtered = tabItems.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (p.customerName || '').toLowerCase().includes(q) ||
      p.medicineName.toLowerCase().includes(q) ||
      (p.customerPhone || '').toLowerCase().includes(q)
    );
  });

  const tabs: Array<{ key: RefillTab; label: string; count: number }> = [
    { key: 'due_soon', label: t.refills.filterDueSoon, count: dueSoonList.length },
    { key: 'overdue', label: t.refills.filterOverdue, count: overdueList.length },
    { key: 'reminded', label: t.refills.filterReminded, count: remindedList.length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
            {t.refills.title}
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">{t.refills.subtitle}</p>
        </div>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.15 }}
          onClick={() => {
            setFormError(null);
            setModalOpen(true);
          }}
          className="min-h-[44px] px-4 py-2.5 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t.refills.recordPurchase}</span>
        </motion.button>
      </div>

      {/* WhatsApp Sent Guidance Banner */}
      <FeedbackBanner show={Boolean(whatsappBanner)}>
        <div
          role="status"
          className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-950 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="font-medium">{whatsappBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setWhatsappBanner(null)}
            aria-label="Dismiss reminder notice"
            className="p-1 text-emerald-800 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </FeedbackBanner>

      {/* 3 Simple Tabs + Search */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-xl"
          role="tablist"
          aria-label="Refill status filter"
        >
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.key
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <label htmlFor="refills-search" className="sr-only">
            {t.common.search}
          </label>
          <Search
            className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            id="refills-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer or medicine..."
            className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-44 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center">
          <BellRing className="w-8 h-8 text-zinc-400 mx-auto mb-3" aria-hidden="true" />
          <h3 className="font-display text-base font-bold text-zinc-900">
            {t.refills.emptyTitle}
          </h3>
          <p className="text-sm text-zinc-600 mt-1">{t.refills.emptyDesc}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((p) => {
            const daysDiff = p.daysUntilRefill ?? 0;
            const timingLabel =
              daysDiff < 0
                ? `${t.refills.overdue} by ${Math.abs(daysDiff)}d`
                : daysDiff === 0
                  ? t.refills.dueToday
                  : `${t.refills.dueIn} ${daysDiff}d`;

            return (
              <motion.div
                key={p.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className="bg-white border border-zinc-200 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:shadow-sm transition-shadow"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-bold text-zinc-900 truncate">
                        {p.customerName}
                      </h3>
                      <p className="text-xs font-mono text-zinc-600 mt-0.5">
                        {p.whatsappNumber || p.customerPhone}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        p.reminderStatus === 'reminded'
                          ? 'text-sky-700'
                          : daysDiff < 0
                            ? 'text-red-700'
                            : 'text-orange-700'
                      }`}
                    >
                      {p.reminderStatus === 'reminded'
                        ? t.refills.filterReminded
                        : timingLabel}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-zinc-100 space-y-1.5">
                    <p className="text-sm font-semibold text-zinc-900">{p.medicineName}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-600">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
                        {t.refills.refillDate}:{' '}
                        <strong className="font-mono tabular-nums text-zinc-900">
                          {p.refillDate}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Qty {p.quantity}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-zinc-100">
                  {!p.reminderConsent && (
                    <p className="text-xs font-medium text-amber-800 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.refills.consentRequired}</span>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <motion.button
                      type="button"
                      whileTap={p.reminderConsent ? { scale: 0.98 } : undefined}
                      disabled={!p.reminderConsent}
                      onClick={() => prepareWhatsAppReminder(p)}
                      className="flex-1 min-h-[42px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:bg-zinc-200 disabled:text-zinc-500 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{t.refills.sendReminder}</span>
                    </motion.button>

                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(p, 'purchased')}
                      className="min-h-[42px] px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      {t.refills.markPurchased}
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label={`Delete refill record for ${p.customerName}`}
                      className="p-2 text-zinc-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Confirmation Step Before Opening WhatsApp */}
      <AnimatePresence>
        {confirmTarget && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="wa-confirm-title"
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
              className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                <h2 id="wa-confirm-title" className="font-display text-base font-bold text-zinc-900">
                  Confirm WhatsApp Reminder
                </h2>
                <button
                  type="button"
                  onClick={() => setConfirmTarget(null)}
                  aria-label="Close confirmation"
                  className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-2 text-xs text-zinc-700">
                <p>
                  Send reminder to <strong className="text-zinc-900">{confirmTarget.purchase.customerName}</strong> (
                  <span className="font-mono">{confirmTarget.purchase.whatsappNumber || confirmTarget.purchase.customerPhone}</span>):
                </p>
                <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-800 leading-relaxed">
                  {confirmTarget.message}
                </div>
                <p className="text-zinc-600">
                  WhatsApp will open in a new tab with this message ready. Tap <strong>Send</strong> inside WhatsApp to deliver it.
                </p>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmTarget(null)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <a
                  href={confirmTarget.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={confirmSendWhatsApp}
                  className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl inline-flex items-center gap-2 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Open WhatsApp</span>
                </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Record Purchase Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="record-purchase-title"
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
              className="bg-white border border-zinc-200 rounded-2xl max-w-lg w-full p-6 shadow-xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                <h2 id="record-purchase-title" className="font-display text-lg font-bold text-zinc-900">
                  {t.refills.recordPurchase}
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close purchase modal"
                  className="p-1.5 text-zinc-500 hover:text-zinc-800 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <FeedbackBanner show={Boolean(formError)}>
                <div role="alert" className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              </FeedbackBanner>

              <form onSubmit={handleRecordPurchase} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="refill-customer" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                    {t.orders.selectCustomer}
                  </label>
                  <select
                    id="refill-customer"
                    required
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                  >
                    <option value="">-- {t.orders.selectCustomer} --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="refill-medicine" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                    {t.refills.medicineName}
                  </label>
                  <input
                    id="refill-medicine"
                    type="text"
                    required
                    minLength={2}
                    value={medicineName}
                    onChange={(e) => setMedicineName(e.target.value)}
                    placeholder="Metformin 500mg SR"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="refill-qty" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                      {t.common.quantity}
                    </label>
                    <input
                      id="refill-qty"
                      type="number"
                      min={1}
                      required
                      value={quantity}
                      onChange={(e) => setQuantity(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="refill-date" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                      {t.refills.purchaseDate}
                    </label>
                    <input
                      id="refill-date"
                      type="date"
                      required
                      value={purchaseDate}
                      onChange={(e) => setPurchaseDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="refill-days" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                      {t.refills.daysOfSupply}
                    </label>
                    <input
                      id="refill-days"
                      type="number"
                      min={1}
                      max={365}
                      required
                      value={daysOfSupply}
                      onChange={(e) => setDaysOfSupply(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-between text-xs">
                  <span className="font-medium text-orange-950">{t.refills.refillDate}:</span>
                  <span className="font-mono font-bold text-orange-800 tabular-nums">
                    {previewRefillDate}
                  </span>
                </div>

                <div>
                  <label htmlFor="refill-notes" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                    {t.common.notes} (Optional)
                  </label>
                  <input
                    id="refill-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional pack note"
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[42px] px-4 py-2 text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.98 }}
                    disabled={saving}
                    className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-60 rounded-xl cursor-pointer"
                  >
                    {saving ? t.common.loading : 'Save Purchase'}
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete purchase record?"
        description="This will remove the purchase and its scheduled refill reminder."
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
