// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileImage,
  Lock,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  createOrder,
  fetchPrivatePrescriptionUrl,
  listCustomers,
  listOrders,
  updateOrderStatus,
} from '../lib/firestoreStore';
import { buildWhatsAppUrl, renderWhatsAppTemplate } from '../utils/date';
import type { Customer, Order, OrderItem, OrderStatus } from '../types';
import { EASE_OUT_EXPO, FeedbackBanner } from './MotionPrimitives';

interface OrdersViewProps {
  openNewOnMount?: boolean;
  onResetQuickAction?: () => void;
}

const PROGRESSION_STEPS: Array<{ key: Exclude<OrderStatus, 'cancelled'>; labelKey: string }> = [
  { key: 'new', labelKey: 'New' },
  { key: 'confirmed', labelKey: 'Confirmed' },
  { key: 'ready', labelKey: 'Ready' },
  { key: 'delivered', labelKey: 'Delivered' },
];

export const OrdersView: React.FC<OrdersViewProps> = ({
  openNewOnMount = false,
  onResetQuickAction,
}) => {
  const { firebaseUser, store, settings, t } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Step-by-step New Order modal (Steps 1..4)
  const [modalOpen, setModalOpen] = useState(openNewOnMount);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [customerId, setCustomerId] = useState('');
  const [items, setItems] = useState<OrderItem[]>([{ medicineName: '', quantity: 1 }]);
  const [notes, setNotes] = useState('');
  const [prescriptionFile, setPrescriptionFile] = useState<File | null>(null);
  const [prescriptionConsent, setPrescriptionConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Order detail & private prescription modal
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [prescriptionUrl, setPrescriptionUrl] = useState<string | null>(null);
  const [loadingPrescription, setLoadingPrescription] = useState(false);

  const loadData = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const [ordList, custList] = await Promise.all([
        listOrders(firebaseUser.uid),
        listCustomers(firebaseUser.uid),
      ]);
      setOrders(ordList);
      setCustomers(custList);
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to load orders.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (openNewOnMount) {
      openWizard();
      onResetQuickAction?.();
    }
  }, [openNewOnMount, onResetQuickAction]);

  useEffect(() => {
    return () => {
      if (prescriptionUrl) {
        URL.revokeObjectURL(prescriptionUrl);
      }
    };
  }, [prescriptionUrl]);

  const handleCloseDetails = useCallback(() => {
    setPrescriptionUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setSelectedOrder(null);
  }, []);

  useEffect(() => {
    if (!selectedOrder && !modalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedOrder) handleCloseDetails();
        else if (modalOpen) setModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [selectedOrder, modalOpen, handleCloseDetails]);

  const openWizard = () => {
    setStep(1);
    setCustomerId('');
    setItems([{ medicineName: '', quantity: 1 }]);
    setNotes('');
    setPrescriptionFile(null);
    setPrescriptionConsent(false);
    setFormError(null);
    setModalOpen(true);
  };

  const handleAddItemRow = () => {
    setItems((prev) => [...prev, { medicineName: '', quantity: 1 }]);
  };

  const handleRemoveItemRow = (idx: number) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const goNextStep = () => {
    setFormError(null);
    if (step === 1) {
      if (!customerId) {
        setFormError('Please select a customer before continuing.');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      const valid = items.some((i) => i.medicineName.trim().length > 0 && Number(i.quantity) > 0);
      if (!valid) {
        setFormError('Please enter at least one medicine name and quantity.');
        return;
      }
      setStep(3);
    } else if (step === 3) {
      if (prescriptionFile && !prescriptionConsent) {
        setFormError('Please confirm customer consent to store the uploaded prescription image.');
        return;
      }
      setStep(4);
    }
  };

  const handleCreateOrder = async () => {
    if (!firebaseUser) return;
    setFormError(null);
    const validItems = items
      .map((i) => ({ medicineName: i.medicineName.trim(), quantity: Number(i.quantity) }))
      .filter((i) => i.medicineName.length > 0 && i.quantity > 0);

    if (!customerId || validItems.length === 0) {
      setFormError('Please complete customer selection and order items.');
      return;
    }

    if (prescriptionFile && !prescriptionConsent) {
      setFormError('Please confirm customer consent before uploading a prescription image.');
      return;
    }

    setSaving(true);
    try {
      await createOrder(firebaseUser.uid, {
        customerId,
        items: validItems,
        notes,
        prescriptionFile,
        prescriptionConsent,
      });

      setModalOpen(false);
      setSuccessMsg('Order created successfully.');
      await loadData();
    } catch (err: unknown) {
      setFormError(formatFirestoreErrorMessage(err, 'Failed to create order.'));
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    if (!firebaseUser) return;
    try {
      await updateOrderStatus(firebaseUser.uid, orderId, status);
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder({ ...selectedOrder, status });
      }
      await loadData();
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to update order status.'));
    }
  };

  const handleOpenDetails = async (order: Order) => {
    if (!firebaseUser) return;
    if (prescriptionUrl) {
      URL.revokeObjectURL(prescriptionUrl);
      setPrescriptionUrl(null);
    }
    setSelectedOrder(order);
    if (order.prescriptionFileId) {
      setLoadingPrescription(true);
      try {
        const blobUrl = await fetchPrivatePrescriptionUrl(firebaseUser.uid, order.prescriptionFileId);
        setPrescriptionUrl(blobUrl);
      } catch (err: unknown) {
        setError(formatFirestoreErrorMessage(err, 'Failed to load private prescription.'));
      } finally {
        setLoadingPrescription(false);
      }
    }
  };

  const getNotifyReadyUrl = (o: Order): string | null => {
    if (!o.reminderConsent) return null;
    const template =
      settings?.whatsappOrderReadyTemplate ||
      'Hello {customer_name}, your order at {store_name} is now ready for pickup.';
    const message = renderWhatsAppTemplate(template, {
      customer_name: o.customerName || 'Customer',
      store_name: store?.name || 'our pharmacy',
    });
    return buildWhatsAppUrl(o.whatsappNumber || o.customerPhone || '', message);
  };

  const statusLabel = (st: OrderStatus) => {
    switch (st) {
      case 'new':
        return t.orders.statusNew;
      case 'confirmed':
        return t.orders.statusConfirmed;
      case 'ready':
        return t.orders.statusReady;
      case 'delivered':
        return t.orders.statusDelivered;
      case 'cancelled':
        return t.orders.statusCancelled;
    }
  };

  const filtered = orders.filter((o) => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        (o.customerName || '').toLowerCase().includes(q) ||
        o.items.some((i) => i.medicineName.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const tabs: Array<{ key: 'all' | OrderStatus; label: string }> = [
    { key: 'all', label: t.common.all },
    { key: 'new', label: t.orders.statusNew },
    { key: 'confirmed', label: t.orders.statusConfirmed },
    { key: 'ready', label: t.orders.statusReady },
    { key: 'delivered', label: t.orders.statusDelivered },
    { key: 'cancelled', label: t.orders.statusCancelled },
  ];

  const selectedCustomer = customers.find((c) => String(c.id) === customerId);
  const validPreviewItems = items.filter((i) => i.medicineName.trim().length > 0 && Number(i.quantity) > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
            {t.orders.title}
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">{t.orders.subtitle}</p>
        </div>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.15 }}
          onClick={openWizard}
          className="min-h-[44px] px-4 py-2.5 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t.orders.newOrder}</span>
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
            aria-label="Dismiss order notice"
            className="p-1 text-emerald-800 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </FeedbackBanner>

      {/* Filters & Search */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div
          role="group"
          aria-label="Filter orders by status"
          className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-xl"
        >
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={statusFilter === tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.key
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-700 hover:text-zinc-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <label htmlFor="order-search" className="sr-only">
            {t.orders.searchPlaceholder}
          </label>
          <Search
            className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            id="order-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.orders.searchPlaceholder}
            className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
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
            <div key={i} className="h-28 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center">
          <ClipboardList className="w-8 h-8 text-zinc-400 mx-auto mb-3" aria-hidden="true" />
          <h3 className="font-display text-base font-bold text-zinc-900">
            {t.orders.emptyTitle}
          </h3>
          <p className="text-sm text-zinc-600 mt-1">{t.orders.emptyDesc}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((o) => {
            const currentIdx = PROGRESSION_STEPS.findIndex((s) => s.key === o.status);

            return (
              <motion.div
                key={o.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 hover:shadow-sm transition-shadow"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-zinc-900">
                        {o.customerName}
                      </h3>
                      <span className="text-xs font-mono text-zinc-500">
                        #{o.id} · {o.customerPhone}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-800 font-medium">
                      {o.items.map((it) => `${it.medicineName} ×${it.quantity}`).join(', ')}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600">
                      <span className="font-mono">{new Date(o.createdAt).toLocaleDateString()}</span>
                      {o.prescriptionFileId && (
                        <span className="inline-flex items-center gap-1 text-zinc-800 font-medium">
                          <Lock className="w-3 h-3 text-orange-700" aria-hidden="true" />
                          Prescription attached
                        </span>
                      )}
                      {o.notes && <span>· {o.notes}</span>}
                    </div>
                  </div>

                  {/* Status Progression or Separate Cancelled State */}
                  <div className="shrink-0">
                    {o.status === 'cancelled' ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                        <XCircle className="w-4 h-4" aria-hidden="true" />
                        <span>{t.orders.statusCancelled}</span>
                      </div>
                    ) : (
                      <div
                        aria-label="Order progress"
                        className="flex items-center gap-1.5 text-xs"
                      >
                        {PROGRESSION_STEPS.map((st, idx) => {
                          const completed = idx < currentIdx;
                          const active = idx === currentIdx;
                          return (
                            <React.Fragment key={st.key}>
                              <span
                                className={`font-semibold whitespace-nowrap ${
                                  active
                                    ? 'text-orange-700 underline underline-offset-4'
                                    : completed
                                      ? 'text-emerald-700'
                                      : 'text-zinc-400'
                                }`}
                              >
                                {statusLabel(st.key)}
                              </span>
                              {idx < PROGRESSION_STEPS.length - 1 && (
                                <span className="text-zinc-300" aria-hidden="true">
                                  →
                                </span>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Clear Action Buttons */}
                <div className="pt-3 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {o.status === 'new' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(o.id, 'confirmed')}
                        className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-orange-700 hover:bg-orange-800 text-white rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        Confirm Order
                      </button>
                    )}
                    {o.status === 'confirmed' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(o.id, 'ready')}
                        className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-orange-700 hover:bg-orange-800 text-white rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        Mark Ready
                      </button>
                    )}
                    {o.status === 'ready' && (() => {
                      const notifyUrl = getNotifyReadyUrl(o);
                      return (
                        <>
                          {notifyUrl ? (
                            <a
                              href={notifyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={t.orders.notifyReady}
                              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Notify on WhatsApp</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled
                              title={t.refills.consentRequired}
                              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-zinc-200 text-zinc-500 rounded-xl inline-flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                            >
                              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Notify on WhatsApp</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleStatusChange(o.id, 'delivered')}
                            className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl cursor-pointer whitespace-nowrap"
                          >
                            Mark Delivered
                          </button>
                        </>
                      );
                    })()}
                    {(o.status === 'new' || o.status === 'confirmed') && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(o.id, 'cancelled')}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        Cancel Order
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenDetails(o)}
                    className="min-h-[38px] px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.common.viewDetails}</span>
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* 4-Step New Order Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-order-title"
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
              className="bg-white border border-zinc-200 rounded-2xl max-w-lg w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                <div>
                  <h2 id="new-order-title" className="font-display text-lg font-bold text-zinc-900">
                    {t.orders.newOrder}
                  </h2>
                  <p className="text-xs text-zinc-600 mt-0.5">
                    Step {step} of 4
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close new order dialog"
                  onClick={() => setModalOpen(false)}
                  className="p-1.5 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Step Indicator */}
              <div className="grid grid-cols-4 gap-2 py-4 border-b border-zinc-100 text-[11px] font-semibold">
                {[
                  { num: 1, label: 'Customer' },
                  { num: 2, label: 'Details' },
                  { num: 3, label: 'Prescription' },
                  { num: 4, label: 'Save Order' },
                ].map((s) => {
                  const done = step > s.num;
                  const active = step === s.num;
                  return (
                    <div
                      key={s.num}
                      className={`flex items-center gap-1.5 ${
                        active
                          ? 'text-orange-700'
                          : done
                            ? 'text-emerald-700'
                            : 'text-zinc-400'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                          active
                            ? 'bg-orange-700 text-white'
                            : done
                              ? 'bg-emerald-700 text-white'
                              : 'bg-zinc-200 text-zinc-600'
                        }`}
                      >
                        {done ? <Check className="w-3 h-3" aria-hidden="true" /> : s.num}
                      </span>
                      <span className="truncate">{s.label}</span>
                    </div>
                  );
                })}
              </div>

              <FeedbackBanner show={Boolean(formError)}>
                <div role="alert" className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {formError}
                </div>
              </FeedbackBanner>

              <div className="mt-4">
                {step === 1 && (
                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="order-customer-select"
                        className="block text-xs font-semibold text-zinc-800 mb-1.5"
                      >
                        Step 1: {t.orders.selectCustomer}
                      </label>
                      <select
                        id="order-customer-select"
                        value={customerId}
                        onChange={(e) => setCustomerId(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                      >
                        <option value="">-- {t.orders.selectCustomer} --</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.fullName} ({c.phone})
                          </option>
                        ))}
                      </select>
                    </div>
                    {selectedCustomer && (
                      <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 space-y-1">
                        <p className="font-semibold text-zinc-900">{selectedCustomer.fullName}</p>
                        <p className="font-mono">Phone: {selectedCustomer.phone}</p>
                        <p>
                          WhatsApp reminders:{' '}
                          <strong className={selectedCustomer.reminderConsent ? 'text-emerald-700' : 'text-zinc-600'}>
                            {selectedCustomer.reminderConsent ? t.common.enabled : t.common.disabled}
                          </strong>
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold text-zinc-800">
                          Step 2: {t.orders.items}
                        </span>
                        <button
                          type="button"
                          onClick={handleAddItemRow}
                          className="text-xs font-semibold text-orange-700 hover:text-orange-800 cursor-pointer"
                        >
                          + {t.orders.addItem}
                        </button>
                      </div>
                      <div className="space-y-2">
                        {items.map((item, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <label htmlFor={`order-item-name-${idx}`} className="sr-only">
                              Medicine name for item {idx + 1}
                            </label>
                            <input
                              id={`order-item-name-${idx}`}
                              type="text"
                              value={item.medicineName}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, medicineName: e.target.value } : row,
                                  ),
                                )
                              }
                              placeholder="Medicine name"
                              className="flex-1 min-h-[42px] px-3 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                            />
                            <label htmlFor={`order-item-qty-${idx}`} className="sr-only">
                              Quantity for item {idx + 1}
                            </label>
                            <input
                              id={`order-item-qty-${idx}`}
                              type="number"
                              min={1}
                              value={item.quantity}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, quantity: Number(e.target.value) } : row,
                                  ),
                                )
                              }
                              className="w-20 min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                            />
                            {items.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Remove item ${idx + 1}`}
                                onClick={() => handleRemoveItemRow(idx)}
                                className="p-2 text-zinc-600 hover:text-red-700 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="order-notes"
                        className="block text-xs font-semibold text-zinc-800 mb-1.5"
                      >
                        {t.common.notes} (Optional)
                      </label>
                      <textarea
                        id="order-notes"
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Pickup time or packing notes"
                        className="w-full px-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                      />
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="order-prescription-upload"
                        className="block text-xs font-semibold text-zinc-800 mb-1.5"
                      >
                        Step 3: {t.orders.prescriptionImage}
                      </label>
                      <label
                        htmlFor="order-prescription-upload"
                        className="flex items-center gap-3 p-4 rounded-xl border border-dashed border-zinc-400 bg-zinc-50 hover:border-orange-700 cursor-pointer"
                      >
                        <FileImage className="w-5 h-5 text-orange-700 shrink-0" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-zinc-800 truncate">
                            {prescriptionFile
                              ? prescriptionFile.name
                              : 'Tap to upload JPEG, PNG, or WEBP (optional)'}
                          </p>
                          <p className="text-[11px] text-zinc-600 mt-0.5">
                            {t.orders.prescriptionPrivateNote}
                          </p>
                        </div>
                        <input
                          id="order-prescription-upload"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            setPrescriptionFile(file);
                            if (!file) setPrescriptionConsent(false);
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {prescriptionFile && (
                      <label
                        htmlFor="order-prescription-consent"
                        className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-300 cursor-pointer"
                      >
                        <input
                          id="order-prescription-consent"
                          type="checkbox"
                          checked={prescriptionConsent}
                          onChange={(e) => setPrescriptionConsent(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-orange-700 rounded"
                        />
                        <span className="text-xs text-zinc-900 leading-relaxed">
                          Confirm the customer consented to storing this private prescription image.
                        </span>
                      </label>
                    )}
                  </div>
                )}

                {step === 4 && (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-zinc-800">
                      Step 4: Review and Save Order
                    </p>
                    <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2.5 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-600">Customer:</span>
                        <span className="font-semibold text-zinc-900">
                          {selectedCustomer?.fullName || '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-600">Medicines:</span>
                        <span className="font-semibold text-zinc-900 text-right">
                          {validPreviewItems
                            .map((i) => `${i.medicineName} ×${i.quantity}`)
                            .join(', ')}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-600">Prescription:</span>
                        <span className="font-semibold text-zinc-900">
                          {prescriptionFile ? prescriptionFile.name : 'Not attached'}
                        </span>
                      </div>
                      {notes && (
                        <div className="flex justify-between gap-2">
                          <span className="text-zinc-600">Notes:</span>
                          <span className="text-zinc-900 text-right">{notes}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-5 mt-5 border-t border-zinc-100 flex items-center justify-between gap-2.5">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s));
                    }}
                    className="min-h-[42px] px-4 py-2 text-sm font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Back</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[42px] px-4 py-2 text-sm font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                )}

                {step < 4 ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={goNextStep}
                    className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{step === 3 && !prescriptionFile ? 'Skip & Review' : 'Next'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    disabled={saving}
                    onClick={handleCreateOrder}
                    className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-60 rounded-xl inline-flex items-center gap-2 cursor-pointer"
                  >
                    {saving && (
                      <span
                        className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>{saving ? t.common.loading : 'Save Order'}</span>
                  </motion.button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Order Details + Private Prescription Modal */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/45 backdrop-blur-[2px]"
        >
          <div className="bg-white border border-zinc-200 rounded-2xl max-w-xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between pb-3 border-b border-zinc-100">
              <div>
                <h2 id="order-detail-title" className="font-display text-lg font-bold text-zinc-900">
                  Order #{selectedOrder.id} · {selectedOrder.customerName}
                </h2>
                <p className="text-xs font-mono text-zinc-600 mt-0.5">
                  {selectedOrder.customerPhone} ·{' '}
                  {new Date(selectedOrder.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close order details"
                onClick={handleCloseDetails}
                className="p-1.5 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div>
              <p className="text-xs font-semibold text-zinc-700 mb-2">{t.orders.items}</p>
              <div className="border border-zinc-200 rounded-xl divide-y divide-zinc-100">
                {selectedOrder.items.map((item, i) => (
                  <div key={i} className="px-3.5 py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium text-zinc-900">{item.medicineName}</span>
                    <span className="font-mono tabular-nums text-zinc-800">×{item.quantity}</span>
                  </div>
                ))}
              </div>
            </div>

            {selectedOrder.notes && (
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-800">
                {selectedOrder.notes}
              </div>
            )}

            <div>
              <p className="text-xs font-semibold text-zinc-700 mb-2">{t.common.status}</p>
              <div className="flex flex-wrap gap-2">
                {(['new', 'confirmed', 'ready', 'delivered', 'cancelled'] as OrderStatus[]).map(
                  (st) => {
                    const allowedNext: Record<OrderStatus, OrderStatus[]> = {
                      new: ['confirmed', 'ready', 'delivered', 'cancelled'],
                      confirmed: ['ready', 'delivered', 'cancelled'],
                      ready: ['delivered', 'cancelled'],
                      delivered: [],
                      cancelled: [],
                    };
                    const isCurrent = selectedOrder.status === st;
                    const canTransition = allowedNext[selectedOrder.status].includes(st);
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={!canTransition}
                        aria-pressed={isCurrent}
                        onClick={() => handleStatusChange(selectedOrder.id, st)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-xl border ${
                          isCurrent
                            ? 'bg-orange-700 border-orange-700 text-white'
                            : canTransition
                              ? 'bg-white border-zinc-300 text-zinc-800 hover:bg-zinc-50 cursor-pointer'
                              : 'bg-zinc-100 border-zinc-200 text-zinc-400 cursor-not-allowed'
                        }`}
                      >
                        {statusLabel(st)}
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            {selectedOrder.prescriptionFileId && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 mb-2">
                  <Lock className="w-3.5 h-3.5 text-orange-700" aria-hidden="true" />
                  <span>{t.orders.viewPrescription}</span>
                </div>
                {loadingPrescription ? (
                  <div className="h-44 rounded-xl bg-zinc-100 animate-pulse flex items-center justify-center text-xs text-zinc-600">
                    Loading private prescription...
                  </div>
                ) : prescriptionUrl ? (
                  <img
                    src={prescriptionUrl}
                    alt={`Private prescription uploaded for order #${selectedOrder.id} by ${selectedOrder.customerName || 'customer'}`}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-80 object-contain rounded-xl border border-zinc-200 bg-zinc-50"
                  />
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
