// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { listReturns, updateBatchReturnStatus } from '../lib/firestoreStore';
import type { BatchStatus, ReturnBatchItem } from '../types';

export const ReturnsView: React.FC = () => {
  const { firebaseUser, settings, t } = useAuth();
  const [returnBatches, setReturnBatches] = useState<ReturnBatchItem[]>([]);
  const [eligibleBatches, setEligibleBatches] = useState<ReturnBatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reasonModal, setReasonModal] = useState<{
    batch: ReturnBatchItem;
    targetStatus: Exclude<BatchStatus, 'active'>;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [updating, setUpdating] = useState(false);
  const [quickUpdatingId, setQuickUpdatingId] = useState<string | null>(null);

  const loadReturns = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listReturns(firebaseUser.uid, settings);
      setReturnBatches(res.returnBatches);
      setEligibleBatches(res.eligibleBatches);
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to load returns.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, settings]);

  useEffect(() => {
    loadReturns();
  }, [loadReturns]);

  useEffect(() => {
    if (!reasonModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !updating) setReasonModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reasonModal, updating]);

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonModal || !firebaseUser) return;
    setUpdating(true);
    try {
      await updateBatchReturnStatus(
        firebaseUser.uid,
        reasonModal.batch.id,
        reasonModal.targetStatus,
        reasonText,
      );
      setReasonModal(null);
      setReasonText('');
      await loadReturns();
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to update batch status.'));
    } finally {
      setUpdating(false);
    }
  };

  const quickUpdateStatus = async (
    batch: ReturnBatchItem,
    status: Exclude<BatchStatus, 'active'>,
  ) => {
    if (quickUpdatingId === batch.id || !firebaseUser) return;
    setQuickUpdatingId(batch.id);
    setError(null);
    try {
      await updateBatchReturnStatus(
        firebaseUser.uid,
        batch.id,
        status,
        batch.returnReason || 'Distributor return processed',
      );
      await loadReturns();
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to update return status.'));
    } finally {
      setQuickUpdatingId(null);
    }
  };

  const formatStatus = (status: BatchStatus) => {
    if (status === 'return_to_distributor') return t.returns.statusReturnToDistributor;
    if (status === 'returned') return t.returns.statusReturned;
    if (status === 'discarded') return t.returns.statusDiscarded;
    return status;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
          {t.returns.title}
        </h1>
        <p className="text-sm text-zinc-600 mt-0.5">{t.returns.subtitle}</p>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-44 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
          <div className="h-44 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
        </div>
      ) : (
        <>
          {/* Expiring / Expired Active Batches Eligible for Return */}
          <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100">
              <h2 className="font-display text-base font-bold text-zinc-900">
                {t.returns.eligibleTitle}
              </h2>
            </div>
            {eligibleBatches.length === 0 ? (
              <p className="p-6 text-center text-sm text-zinc-600">
                No expiring or expired active batches require return right now.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-zinc-50/80 border-b border-zinc-200 text-xs font-semibold text-zinc-600">
                      <th className="px-4 py-3">{t.stock.medicineName}</th>
                      <th className="px-4 py-3">{t.stock.batchNumber}</th>
                      <th className="px-4 py-3">{t.common.quantity}</th>
                      <th className="px-4 py-3">{t.stock.expiryDate}</th>
                      <th className="px-4 py-3 text-right">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {eligibleBatches.map((b) => (
                      <tr key={b.id} className="hover:bg-zinc-50/70">
                        <td className="px-4 py-3 font-medium text-zinc-900">{b.medicineName}</td>
                        <td className="px-4 py-3 font-mono text-xs text-zinc-700">{b.batchNumber}</td>
                        <td className="px-4 py-3 font-mono tabular-nums text-zinc-700">
                          {b.quantity}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          <span
                            className={
                              b.expiryCategory === 'expired'
                                ? 'text-red-600 font-semibold'
                                : 'text-orange-600 font-semibold'
                            }
                          >
                            {b.expiryDate}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setReasonText('');
                                setReasonModal({ batch: b, targetStatus: 'return_to_distributor' });
                              }}
                              className="px-3 py-1.5 text-xs font-semibold bg-orange-700 hover:bg-orange-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
                            >
                              {t.returns.markReturn}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReasonText('');
                                setReasonModal({ batch: b, targetStatus: 'discarded' });
                              }}
                              className="px-3 py-1.5 text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-lg cursor-pointer whitespace-nowrap"
                            >
                              {t.returns.markDiscarded}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Return & Disposal History */}
          <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100">
              <h2 className="font-display text-base font-bold text-zinc-900">
                {t.returns.historyTitle}
              </h2>
            </div>
            {returnBatches.length === 0 ? (
              <div className="p-10 text-center">
                <RotateCcw className="w-8 h-8 text-zinc-500 mx-auto mb-3" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-zinc-900">
                  {t.returns.emptyTitle}
                </h3>
                <p className="text-sm text-zinc-600 mt-1">{t.returns.emptyDesc}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-zinc-50/80 border-b border-zinc-200 text-xs font-semibold text-zinc-600">
                      <th className="px-4 py-3">{t.stock.medicineName}</th>
                      <th className="px-4 py-3">{t.stock.batchNumber}</th>
                      <th className="px-4 py-3">{t.common.quantity}</th>
                      <th className="px-4 py-3">{t.stock.expiryDate}</th>
                      <th className="px-4 py-3">{t.common.status}</th>
                      <th className="px-4 py-3 text-right">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {returnBatches.map((b) => (
                      <tr key={b.id} className="hover:bg-zinc-50/70">
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-zinc-900">{b.medicineName}</p>
                          {b.returnReason && (
                            <p className="text-xs text-zinc-500 mt-0.5">{b.returnReason}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-zinc-700">
                          {b.batchNumber}
                        </td>
                        <td className="px-4 py-3.5 font-mono tabular-nums text-zinc-700">
                          {b.quantity}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-zinc-700">
                          {b.expiryDate}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`text-xs font-semibold ${
                              b.status === 'returned'
                                ? 'text-emerald-700'
                                : b.status === 'discarded'
                                  ? 'text-red-600'
                                  : 'text-orange-600'
                            }`}
                          >
                            {formatStatus(b.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {b.status === 'return_to_distributor' && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={quickUpdatingId === b.id}
                                onClick={() => quickUpdateStatus(b, 'returned')}
                                className="px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                {t.returns.markReturned}
                              </button>
                              <button
                                type="button"
                                disabled={quickUpdatingId === b.id}
                                onClick={() => quickUpdateStatus(b, 'discarded')}
                                className="px-2.5 py-1.5 text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 disabled:opacity-60 text-zinc-700 rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                {t.returns.markDiscarded}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {reasonModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-reason-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/45 backdrop-blur-[2px]"
        >
          <div className="bg-white border border-zinc-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <h3 id="return-reason-title" className="font-display text-base font-bold text-zinc-900">
                {formatStatus(reasonModal.targetStatus)}
              </h3>
              <button
                type="button"
                aria-label="Close return dialog"
                onClick={() => setReasonModal(null)}
                className="p-1.5 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-zinc-600 mt-2">
              {reasonModal.batch.medicineName} · Batch {reasonModal.batch.batchNumber}
            </p>
            <form onSubmit={handleStatusSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="return-reason-input"
                  className="block text-xs font-semibold text-zinc-800 mb-1.5"
                >
                  {t.returns.reasonLabel}
                </label>
                <input
                  id="return-reason-input"
                  type="text"
                  required
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                  placeholder="Expired / near expiry credit note"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReasonModal(null)}
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-800 bg-zinc-100 rounded-xl cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-orange-700 hover:bg-orange-800 rounded-xl cursor-pointer"
                >
                  {updating ? t.common.loading : t.common.confirm}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
