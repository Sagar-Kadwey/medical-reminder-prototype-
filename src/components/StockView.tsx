import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Barcode,
  CalendarClock,
  Camera,
  CheckCircle2,
  Edit3,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { addDaysISO, todayISO } from '../utils/date';
import type { Batch, ExpiryCategory, Medicine } from '../types';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ConfirmDialog } from './ConfirmDialog';
import { EASE_OUT_EXPO, FeedbackBanner } from './MotionPrimitives';

interface StockViewProps {
  openBatchOnMount?: boolean;
  initialFilter?: 'all' | 'low_stock' | 'expiring';
  onResetQuickAction?: () => void;
}

export const StockView: React.FC<StockViewProps> = ({
  openBatchOnMount = false,
  initialFilter = 'all',
  onResetQuickAction,
}) => {
  const { t } = useAuth();
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'expiring' | 'low_stock'>(initialFilter);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Simplified Add Medicine modal (creates medicine + initial batch together)
  const [addMedModalOpen, setAddMedModalOpen] = useState(false);
  const [newMedName, setNewMedName] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newBatchNumber, setNewBatchNumber] = useState('');
  const [newBatchQty, setNewBatchQty] = useState(20);
  const [newExpiryDate, setNewExpiryDate] = useState(addDaysISO(todayISO(), 180));
  const [newMinStockQty, setNewMinStockQty] = useState(10);
  const [newUnitPrice, setNewUnitPrice] = useState(0);
  const [savingNewMed, setSavingNewMed] = useState(false);
  const [addFormError, setAddFormError] = useState<string | null>(null);

  // Edit Medicine modal
  const [editMedModalOpen, setEditMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [medName, setMedName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [minStockQty, setMinStockQty] = useState(10);
  const [unitPrice, setUnitPrice] = useState(0);
  const [savingMed, setSavingMed] = useState(false);

  // Add/Edit extra Batch modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [batchMedId, setBatchMedId] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [batchQty, setBatchQty] = useState(10);
  const [expiryDate, setExpiryDate] = useState(todayISO());
  const [savingBatch, setSavingBatch] = useState(false);

  // Return modal
  const [returnTarget, setReturnTarget] = useState<{ batch: Batch; medName: string } | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [savingReturn, setSavingReturn] = useState(false);

  // Barcode scanner target ('search' | 'add_med' | 'edit_med')
  const [scannerTarget, setScannerTarget] = useState<'search' | 'add_med' | 'edit_med' | null>(null);

  // Delete confirm
  const [deleteMedTarget, setDeleteMedTarget] = useState<Medicine | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setStockFilter(initialFilter);
  }, [initialFilter]);

  const loadMedicines = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ medicines: Medicine[] }>('/api/medicines');
      setMedicines(res.medicines);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load medicines.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMedicines();
  }, [loadMedicines]);

  useEffect(() => {
    if (openBatchOnMount && !loading) {
      openAddMedicineModal();
      onResetQuickAction?.();
    }
  }, [openBatchOnMount, loading, onResetQuickAction]);

  useEffect(() => {
    if (!addMedModalOpen && !editMedModalOpen && !batchModalOpen && !returnTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddMedModalOpen(false);
        setEditMedModalOpen(false);
        setBatchModalOpen(false);
        setReturnTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addMedModalOpen, editMedModalOpen, batchModalOpen, returnTarget]);

  const openAddMedicineModal = () => {
    setNewMedName('');
    setNewBarcode('');
    setNewBatchNumber('');
    setNewBatchQty(20);
    setNewExpiryDate(addDaysISO(todayISO(), 180));
    setNewMinStockQty(10);
    setNewUnitPrice(0);
    setAddFormError(null);
    setAddMedModalOpen(true);
  };

  const handleSaveNewMedicineWithBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddFormError(null);

    if (newMedName.trim().length < 2) {
      setAddFormError('Please enter a medicine name.');
      return;
    }
    if (!newBatchNumber.trim()) {
      setAddFormError('Please enter a batch number.');
      return;
    }

    setSavingNewMed(true);
    try {
      const createdRes = await apiFetch<{ medicine: { id: number; name: string } }>('/api/medicines', {
        method: 'POST',
        body: JSON.stringify({
          name: newMedName.trim(),
          barcode: newBarcode.trim(),
          minStockQty: Number(newMinStockQty),
          unitPrice: Number(newUnitPrice) || 0,
        }),
      });

      await apiFetch('/api/batches', {
        method: 'POST',
        body: JSON.stringify({
          medicineId: createdRes.medicine.id,
          batchNumber: newBatchNumber.trim(),
          quantity: Number(newBatchQty),
          expiryDate: newExpiryDate,
          status: 'active',
        }),
      });

      setAddMedModalOpen(false);
      setSuccessMsg(`${createdRes.medicine.name} added to inventory.`);
      await loadMedicines();
    } catch (err: unknown) {
      setAddFormError(err instanceof Error ? err.message : 'Failed to save medicine.');
    } finally {
      setSavingNewMed(false);
    }
  };

  const openEditMedicineModal = (m: Medicine) => {
    setEditingMed(m);
    setMedName(m.name);
    setBarcode(m.barcode);
    setMinStockQty(m.minStockQty);
    setUnitPrice(m.unitPrice);
    setEditMedModalOpen(true);
  };

  const handleUpdateMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMed) return;
    setSavingMed(true);
    setError(null);
    try {
      await apiFetch(`/api/medicines/${editingMed.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: medName,
          barcode,
          minStockQty: Number(minStockQty),
          unitPrice: Number(unitPrice),
        }),
      });
      setEditMedModalOpen(false);
      setSuccessMsg(`${medName} updated.`);
      await loadMedicines();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update medicine.');
    } finally {
      setSavingMed(false);
    }
  };

  const openAddBatchModal = (medicineId: number) => {
    setEditingBatch(null);
    setBatchMedId(String(medicineId));
    setBatchNumber('');
    setBatchQty(10);
    setExpiryDate(addDaysISO(todayISO(), 180));
    setBatchModalOpen(true);
  };

  const openEditBatchModal = (b: Batch) => {
    setEditingBatch(b);
    setBatchMedId(String(b.medicineId));
    setBatchNumber(b.batchNumber);
    setBatchQty(b.quantity);
    setExpiryDate(b.expiryDate);
    setBatchModalOpen(true);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBatch(true);
    setError(null);
    try {
      const payload = {
        medicineId: Number(batchMedId),
        batchNumber,
        quantity: Number(batchQty),
        expiryDate,
        status: editingBatch?.status || 'active',
      };
      if (editingBatch) {
        await apiFetch(`/api/batches/${editingBatch.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/batches', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setBatchModalOpen(false);
      await loadMedicines();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save batch.');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleMarkReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setSavingReturn(true);
    try {
      await apiFetch(`/api/batches/${returnTarget.batch.id}/return-status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'return_to_distributor',
          reason: returnReason || 'Marked from inventory',
        }),
      });
      setReturnTarget(null);
      setReturnReason('');
      await loadMedicines();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to mark batch for return.');
    } finally {
      setSavingReturn(false);
    }
  };

  const confirmDeleteMedicine = async () => {
    if (!deleteMedTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/medicines/${deleteMedTarget.id}`, { method: 'DELETE' });
      setDeleteMedTarget(null);
      await loadMedicines();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete medicine.');
    } finally {
      setDeleting(false);
    }
  };

  const expiryColorClass = (cat?: ExpiryCategory) => {
    switch (cat) {
      case 'expired':
        return 'text-red-700';
      case 'expiring_soon':
        return 'text-orange-700';
      case 'expiring':
        return 'text-amber-800';
      default:
        return 'text-emerald-700';
    }
  };

  const expiryLabel = (cat?: ExpiryCategory) => {
    switch (cat) {
      case 'expired':
        return t.stock.expired;
      case 'expiring_soon':
        return t.stock.expiringSoon;
      case 'expiring':
        return t.stock.expiring;
      default:
        return t.stock.safe;
    }
  };

  const expiringCount = medicines.filter((m) =>
    m.batches.some((b) => b.status === 'active' && b.expiryCategory !== 'safe'),
  ).length;
  const lowStockCount = medicines.filter((m) => m.isLowStock).length;

  const filtered = medicines.filter((m) => {
    if (stockFilter === 'low_stock' && !m.isLowStock) return false;
    if (
      stockFilter === 'expiring' &&
      !m.batches.some((b) => b.status === 'active' && b.expiryCategory !== 'safe')
    ) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.name.toLowerCase().includes(q) ||
        m.barcode.toLowerCase().includes(q) ||
        m.batches.some((b) => b.batchNumber.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
            {t.stock.title}
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">{t.stock.subtitle}</p>
        </div>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.15 }}
          onClick={openAddMedicineModal}
          className="min-h-[44px] px-4 py-2.5 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t.stock.addMedicine}</span>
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
            aria-label="Dismiss stock message"
            className="p-1 text-emerald-800 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </FeedbackBanner>

      {/* 3 Clear Tabs + Search */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-xl"
          role="tablist"
          aria-label="Inventory view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={stockFilter === 'all'}
            onClick={() => setStockFilter('all')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              stockFilter === 'all' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            {t.stock.tabAll} ({medicines.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stockFilter === 'expiring'}
            onClick={() => setStockFilter('expiring')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              stockFilter === 'expiring' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            {t.stock.tabExpiring} ({expiringCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stockFilter === 'low_stock'}
            onClick={() => setStockFilter('low_stock')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              stockFilter === 'low_stock' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            {t.stock.tabLowStock} ({lowStockCount})
          </button>
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-72">
            <label htmlFor="stock-search" className="sr-only">
              {t.stock.searchPlaceholder}
            </label>
            <Search
              className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="stock-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.stock.searchPlaceholder}
              className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerTarget('search')}
            aria-label={t.stock.scanBarcode}
            className="min-h-[42px] px-3 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-4 h-4 text-orange-700" aria-hidden="true" />
            <span className="hidden sm:inline">{t.stock.scanBarcode}</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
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
          <Package className="w-8 h-8 text-zinc-400 mx-auto mb-3" aria-hidden="true" />
          <h3 className="font-display text-base font-bold text-zinc-900">
            {t.stock.emptyTitle}
          </h3>
          <p className="text-sm text-zinc-600 mt-1">{t.stock.emptyDesc}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((m) => {
            const activeBatches = m.batches.filter((b) => b.status === 'active');
            const nearestBatch = activeBatches[0];

            return (
              <motion.div
                key={m.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className="bg-white border border-zinc-200 rounded-2xl overflow-hidden hover:shadow-sm transition-shadow"
              >
                {/* Top-level clear medicine summary (nothing hidden!) */}
                <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="font-display text-base font-bold text-zinc-900">
                        {m.name}
                      </h3>
                      <span
                        className={`text-xs font-semibold inline-flex items-center gap-1 ${
                          m.activeStock === 0
                            ? 'text-red-700'
                            : m.isLowStock
                              ? 'text-orange-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {m.isLowStock && <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />}
                        {m.activeStock === 0
                          ? t.stock.outOfStockBadge
                          : m.isLowStock
                            ? t.stock.lowStockBadge
                            : t.stock.healthyStock}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                      <span className="font-mono font-bold tabular-nums text-zinc-900">
                        {m.activeStock} units in stock
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Min stock: {m.minStockQty}</span>
                      {m.barcode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono inline-flex items-center gap-1">
                            <Barcode className="w-3 h-3" aria-hidden="true" />
                            {m.barcode}
                          </span>
                        </>
                      )}
                      {nearestBatch && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${expiryColorClass(
                              nearestBatch.expiryCategory,
                            )}`}
                          >
                            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                            Earliest expiry: <span className="font-mono">{nearestBatch.expiryDate}</span> (
                            {expiryLabel(nearestBatch.expiryCategory)})
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openAddBatchModal(m.id)}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-orange-50 hover:bg-orange-100 text-orange-800 rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      + Add Batch
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditMedicineModal(m)}
                      aria-label={`Edit ${m.name}`}
                      className="p-2 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteMedTarget(m)}
                      aria-label={`Delete ${m.name}`}
                      className="p-2 text-zinc-600 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Visible Batch Rows — never hidden */}
                {m.batches.length > 0 && (
                  <div className="border-t border-zinc-100 bg-zinc-50/50 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-zinc-200/70 text-zinc-600">
                          <th className="px-4 py-2 font-medium">{t.stock.batchNumber}</th>
                          <th className="px-4 py-2 font-medium">{t.common.quantity}</th>
                          <th className="px-4 py-2 font-medium">{t.stock.expiryDate}</th>
                          <th className="px-4 py-2 font-medium">{t.common.status}</th>
                          <th className="px-4 py-2 text-right">{t.common.actions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {m.batches.map((b) => (
                          <tr key={b.id} className="bg-white/70">
                            <td className="px-4 py-2.5 font-mono font-semibold text-zinc-900">
                              {b.batchNumber}
                            </td>
                            <td className="px-4 py-2.5 font-mono tabular-nums text-zinc-800">
                              {b.quantity}
                            </td>
                            <td className="px-4 py-2.5 font-mono tabular-nums text-zinc-700">
                              {b.expiryDate}
                            </td>
                            <td className="px-4 py-2.5">
                              {b.status === 'active' ? (
                                <span className={`font-semibold ${expiryColorClass(b.expiryCategory)}`}>
                                  {expiryLabel(b.expiryCategory)}
                                </span>
                              ) : (
                                <span className="text-zinc-600 font-medium capitalize">
                                  {b.status.replace(/_/g, ' ')}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditBatchModal(b)}
                                  className="px-2 py-1 text-zinc-700 hover:text-zinc-900 hover:bg-zinc-100 rounded-md cursor-pointer"
                                >
                                  {t.common.edit}
                                </button>
                                {b.status === 'active' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReturnTarget({ batch: b, medName: m.name });
                                      setReturnReason('');
                                    }}
                                    className="px-2 py-1 text-orange-800 hover:bg-orange-50 rounded-md inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  >
                                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                    Return
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Simple Add Medicine Modal (with inline Barcode Scan shortcut + Batch fields) */}
      <AnimatePresence>
        {addMedModalOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-med-modal-title"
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
                <h2 id="add-med-modal-title" className="font-display text-lg font-bold text-zinc-900">
                  {t.stock.addMedicine}
                </h2>
                <button
                  type="button"
                  onClick={() => setAddMedModalOpen(false)}
                  aria-label="Close add medicine modal"
                  className="p-1.5 text-zinc-500 hover:text-zinc-800 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <FeedbackBanner show={Boolean(addFormError)}>
                <div role="alert" className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {addFormError}
                </div>
              </FeedbackBanner>

              <form onSubmit={handleSaveNewMedicineWithBatch} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="add-med-name" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                    {t.stock.medicineName}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="add-med-name"
                      type="text"
                      required
                      minLength={2}
                      value={newMedName}
                      onChange={(e) => setNewMedName(e.target.value)}
                      placeholder="e.g., Metformin 500mg SR"
                      className="flex-1 min-h-[44px] px-3.5 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                    <button
                      type="button"
                      onClick={() => setScannerTarget('add_med')}
                      title="Scan Barcode"
                      aria-label="Scan barcode shortcut"
                      className="min-h-[44px] px-3 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Camera className="w-4 h-4 text-orange-700" aria-hidden="true" />
                      <span className="hidden sm:inline">Scan</span>
                    </button>
                  </div>
                  {newBarcode && (
                    <p className="text-xs font-mono text-emerald-700 mt-1.5 flex items-center justify-between">
                      <span>Barcode: {newBarcode}</span>
                      <button
                        type="button"
                        onClick={() => setNewBarcode('')}
                        className="text-zinc-500 hover:text-zinc-800 underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="add-med-batch" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                      {t.stock.batchNumber}
                    </label>
                    <input
                      id="add-med-batch"
                      type="text"
                      required
                      value={newBatchNumber}
                      onChange={(e) => setNewBatchNumber(e.target.value)}
                      placeholder="MF-2501A"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-med-qty" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                      {t.common.quantity}
                    </label>
                    <input
                      id="add-med-qty"
                      type="number"
                      min={0}
                      required
                      value={newBatchQty}
                      onChange={(e) => setNewBatchQty(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="add-med-expiry" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                      {t.stock.expiryDate}
                    </label>
                    <input
                      id="add-med-expiry"
                      type="date"
                      required
                      value={newExpiryDate}
                      onChange={(e) => setNewExpiryDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-med-min" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                      {t.stock.minStockQty}
                    </label>
                    <input
                      id="add-med-min"
                      type="number"
                      min={0}
                      required
                      value={newMinStockQty}
                      onChange={(e) => setNewMinStockQty(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-med-price" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                      {t.stock.unitPrice}
                    </label>
                    <input
                      id="add-med-price"
                      type="number"
                      min={0}
                      step="0.01"
                      value={newUnitPrice}
                      onChange={(e) => setNewUnitPrice(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAddMedModalOpen(false)}
                    className="min-h-[42px] px-4 py-2 text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.98 }}
                    disabled={savingNewMed}
                    className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-60 rounded-xl inline-flex items-center gap-2 cursor-pointer"
                  >
                    {savingNewMed && (
                      <span
                        className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>{savingNewMed ? t.common.loading : 'Save Medicine'}</span>
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Medicine Modal */}
      {editMedModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-med-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/45 backdrop-blur-[2px]"
        >
          <div className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <h2 id="edit-med-modal-title" className="font-display text-lg font-bold text-zinc-900">
                {t.stock.editMedicine}
              </h2>
              <button
                type="button"
                onClick={() => setEditMedModalOpen(false)}
                aria-label="Close edit medicine modal"
                className="p-1.5 text-zinc-500 hover:text-zinc-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleUpdateMedicine} className="mt-4 space-y-4">
              <div>
                <label htmlFor="edit-med-name" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                  {t.stock.medicineName}
                </label>
                <input
                  id="edit-med-name"
                  type="text"
                  required
                  minLength={2}
                  value={medName}
                  onChange={(e) => setMedName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                />
              </div>

              <div>
                <label htmlFor="edit-med-barcode" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                  {t.stock.barcode}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="edit-med-barcode"
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className="flex-1 min-h-[42px] px-3.5 py-2 text-sm font-mono bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                  <button
                    type="button"
                    onClick={() => setScannerTarget('edit_med')}
                    className="min-h-[42px] px-3 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4 text-orange-700" aria-hidden="true" />
                    Scan
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-med-min" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                    {t.stock.minStockQty}
                  </label>
                  <input
                    id="edit-med-min"
                    type="number"
                    min={0}
                    required
                    value={minStockQty}
                    onChange={(e) => setMinStockQty(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>
                <div>
                  <label htmlFor="edit-med-price" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                    {t.stock.unitPrice}
                  </label>
                  <input
                    id="edit-med-price"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditMedModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingMed}
                  className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {savingMed ? t.common.loading : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Batch Modal */}
      {batchModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/45 backdrop-blur-[2px]"
        >
          <div className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <h2 id="batch-modal-title" className="font-display text-lg font-bold text-zinc-900">
                {editingBatch ? t.stock.editBatch : t.stock.addBatch}
              </h2>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                aria-label="Close batch modal"
                className="p-1.5 text-zinc-500 hover:text-zinc-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveBatch} className="mt-4 space-y-4">
              <div>
                <label htmlFor="batch-medicine" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                  {t.stock.medicineName}
                </label>
                <select
                  id="batch-medicine"
                  required
                  disabled={Boolean(editingBatch)}
                  value={batchMedId}
                  onChange={(e) => setBatchMedId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700 disabled:opacity-70"
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="batch-number" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                  {t.stock.batchNumber}
                </label>
                <input
                  id="batch-number"
                  type="text"
                  required
                  value={batchNumber}
                  onChange={(e) => setBatchNumber(e.target.value)}
                  placeholder="MF-2501A"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="batch-qty" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                    {t.common.quantity}
                  </label>
                  <input
                    id="batch-qty"
                    type="number"
                    min={0}
                    required
                    value={batchQty}
                    onChange={(e) => setBatchQty(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>
                <div>
                  <label htmlFor="batch-expiry" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                    {t.stock.expiryDate}
                  </label>
                  <input
                    id="batch-expiry"
                    type="date"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingBatch}
                  className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 disabled:opacity-60 rounded-xl cursor-pointer"
                >
                  {savingBatch ? t.common.loading : 'Save Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark Return Modal */}
      {returnTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/45 backdrop-blur-[2px]"
        >
          <div className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h3 id="return-modal-title" className="font-display text-base font-bold text-zinc-900">
              {t.returns.markReturn}
            </h3>
            <p className="text-xs text-zinc-600 mt-1">
              {returnTarget.medName} · Batch {returnTarget.batch.batchNumber} (Qty{' '}
              {returnTarget.batch.quantity})
            </p>
            <form onSubmit={handleMarkReturn} className="mt-4 space-y-4">
              <div>
                <label htmlFor="return-reason" className="block text-xs font-semibold text-zinc-800 mb-1.5">
                  {t.returns.reasonLabel}
                </label>
                <input
                  id="return-reason"
                  type="text"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="Near expiry / damaged packaging"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReturnTarget(null)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-xl cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingReturn}
                  className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 rounded-xl cursor-pointer"
                >
                  Confirm Return
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={Boolean(scannerTarget)}
        onClose={() => setScannerTarget(null)}
        onDetected={(code) => {
          if (scannerTarget === 'search') setSearch(code);
          else if (scannerTarget === 'add_med') setNewBarcode(code);
          else if (scannerTarget === 'edit_med') setBarcode(code);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteMedTarget)}
        title="Delete medicine & batches?"
        description="This will remove the medicine and all associated batch records."
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        busy={deleting}
        onConfirm={confirmDeleteMedicine}
        onCancel={() => setDeleteMedTarget(null)}
      />
    </div>
  );
};
