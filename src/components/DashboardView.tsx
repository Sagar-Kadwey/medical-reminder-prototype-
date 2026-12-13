// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Database,
  PackageMinus,
  Plus,
  ShoppingBag,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { getDashboardData, seedDemoStoreData } from '../lib/firestoreStore';
import type { DashboardData, NavSection } from '../types';
import {
  AnimatedNumber,
  FeedbackBanner,
  StaggerGrid,
  StaggerItem,
} from './MotionPrimitives';

interface DashboardViewProps {
  onNavigate: (section: NavSection, stockFilter?: 'all' | 'low_stock' | 'expiring') => void;
  onQuickAction: (action: 'add_customer' | 'add_order' | 'add_batch') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onQuickAction,
}) => {
  const { firebaseUser, store, settings, t } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [seedSuccess, setSeedSuccess] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getDashboardData(firebaseUser.uid, settings);
      setData(res);
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to load dashboard.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, settings]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleSeedDemo = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    setError(null);
    setSeedSuccess(null);
    try {
      await seedDemoStoreData(firebaseUser.uid);
      setSeedSuccess(t.common.sampleLoaded);
      await loadDashboard();
    } catch (err: unknown) {
      setError(formatFirestoreErrorMessage(err, 'Failed to load sample data.'));
    } finally {
      setSeeding(false);
    }
  };

  const ownerName =
    firebaseUser?.displayName?.trim() ||
    store?.name?.trim() ||
    'Store Owner';

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-20 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-32 bg-white border border-zinc-200 rounded-2xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 bg-white border border-zinc-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="p-6 bg-white border border-red-200 rounded-2xl text-sm text-red-700 flex items-center justify-between gap-4"
      >
        <span>{error}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-700 font-medium rounded-xl cursor-pointer"
        >
          {t.common.refresh}
        </button>
      </div>
    );
  }

  const isStoreEmpty =
    data &&
    data.summary.totalCustomers === 0 &&
    (data.summary.totalMedicines ?? 0) === 0 &&
    data.summary.pendingOrders === 0 &&
    data.summary.expiringBatches === 0 &&
    data.summary.lowStockMedicines === 0 &&
    data.upcomingRefills.length === 0 &&
    data.recentOrders.length === 0;

  const waitingOrders = (data?.recentOrders || []).filter((o) =>
    ['new', 'confirmed', 'ready'].includes(o.status),
  );
  const upcomingRefills = data?.upcomingRefills || [];
  const expiringBatches = data?.expiringBatches || [];
  const lowStockAlerts = data?.lowStockAlerts || [];

  const hasAnyTasks =
    upcomingRefills.length > 0 ||
    waitingOrders.length > 0 ||
    expiringBatches.length > 0 ||
    lowStockAlerts.length > 0;

  const summaryCards: Array<{
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    iconBg: string;
    nav: NavSection;
    stockFilter?: 'all' | 'low_stock' | 'expiring';
  }> = [
    {
      label: t.dashboard.refillsDue,
      value: data?.summary.refillsDue ?? 0,
      icon: BellRing,
      accent: (data?.summary.refillsDue ?? 0) > 0 ? 'text-orange-700' : 'text-zinc-900',
      iconBg: 'bg-orange-50 text-orange-700',
      nav: 'refills',
    },
    {
      label: t.dashboard.pendingOrders,
      value: data?.summary.pendingOrders ?? 0,
      icon: ClipboardList,
      accent: (data?.summary.pendingOrders ?? 0) > 0 ? 'text-sky-800' : 'text-zinc-900',
      iconBg: 'bg-sky-50 text-sky-700',
      nav: 'orders',
    },
    {
      label: t.dashboard.expiringBatches,
      value: data?.summary.expiringBatches ?? 0,
      icon: CalendarClock,
      accent: (data?.summary.expiringBatches ?? 0) > 0 ? 'text-amber-800' : 'text-zinc-900',
      iconBg: 'bg-amber-50 text-amber-800',
      nav: 'stock',
      stockFilter: 'expiring',
    },
    {
      label: t.dashboard.lowStockMedicines,
      value: data?.summary.lowStockMedicines ?? 0,
      icon: PackageMinus,
      accent: (data?.summary.lowStockMedicines ?? 0) > 0 ? 'text-red-700' : 'text-zinc-900',
      iconBg: 'bg-red-50 text-red-700',
      nav: 'stock',
      stockFilter: 'low_stock',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Welcoming Header + Prominent Quick Actions */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 [text-wrap:balance]">
            {t.dashboard.greetingPrefix}, {ownerName}!
          </h1>
          <p className="text-sm sm:text-base text-zinc-600 mt-1">
            {t.dashboard.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.15 }}
            onClick={() => onQuickAction('add_customer')}
            className="min-h-[44px] px-4 py-2.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4 text-orange-700" aria-hidden="true" />
            <span>{t.dashboard.addCustomer}</span>
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.15 }}
            onClick={() => onQuickAction('add_batch')}
            className="min-h-[44px] px-4 py-2.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 text-orange-700" aria-hidden="true" />
            <span>{t.dashboard.addBatch}</span>
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={{ duration: 0.15 }}
            onClick={() => onQuickAction('add_order')}
            className="min-h-[44px] px-5 py-2.5 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            <span>{t.dashboard.addOrder}</span>
          </motion.button>
        </div>
      </div>

      <FeedbackBanner show={Boolean(seedSuccess)}>
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-900 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{seedSuccess}</span>
        </div>
      </FeedbackBanner>

      {/* 4 Primary Summary Cards */}
      <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <StaggerItem key={card.label}>
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                transition={{ duration: 0.16 }}
                onClick={() => onNavigate(card.nav, card.stockFilter)}
                className="w-full h-full text-left bg-white border border-zinc-200 hover:border-orange-400 hover:shadow-sm rounded-2xl p-5 transition-all cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-zinc-700">
                    {card.label}
                  </span>
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                </div>
                <p className={`mt-4 font-display text-3xl font-bold tabular-nums ${card.accent}`}>
                  <AnimatedNumber value={card.value} />
                </p>
              </motion.button>
            </StaggerItem>
          );
        })}
      </StaggerGrid>

      {/* Today's Tasks */}
      <section aria-labelledby="todays-tasks-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="todays-tasks-heading" className="font-display text-lg font-bold text-zinc-900">
            {t.dashboard.todaysTasks}
          </h2>
        </div>

        {!hasAnyTasks ? (
          <div className="bg-white border border-zinc-200 rounded-2xl p-8 sm:p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-4">
              {isStoreEmpty ? (
                <Database className="w-6 h-6 text-orange-700" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              )}
            </div>
            <h3 className="font-display text-lg font-bold text-zinc-900">
              {t.dashboard.allCaughtUpTitle}
            </h3>
            <p className="text-sm text-zinc-600 mt-1.5 max-w-md mx-auto leading-relaxed">
              {isStoreEmpty ? t.dashboard.emptyStoreDesc : t.dashboard.allCaughtUpDesc}
            </p>
            {isStoreEmpty && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  disabled={seeding}
                  onClick={handleSeedDemo}
                  className="min-h-[44px] px-5 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  {seeding ? t.common.loading : t.common.loadSampleData}
                </motion.button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Customers Due for Refill */}
            {upcomingRefills.length > 0 && (
              <motion.div
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className="bg-white border border-zinc-200 rounded-2xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                    <h3 className="font-display text-base font-bold text-zinc-900">
                      {t.dashboard.upcomingRefills}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('refills')}
                      className="text-xs font-semibold text-orange-700 hover:text-orange-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{t.dashboard.viewAll}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="divide-y divide-zinc-100 mt-1">
                    {upcomingRefills.slice(0, 4).map((item) => (
                      <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-zinc-900 truncate">
                            {item.customerName}
                          </p>
                          <p className="text-xs text-zinc-600 truncate mt-0.5">
                            {item.medicineName}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-mono tabular-nums font-semibold text-zinc-900">
                            {item.refillDate}
                          </p>
                          <p
                            className={`text-xs font-medium mt-0.5 ${
                              item.reminderStatus === 'reminded'
                                ? 'text-sky-700'
                                : 'text-orange-700'
                            }`}
                          >
                            {item.reminderStatus === 'reminded'
                              ? t.refills.filterReminded
                              : t.refills.filterDueSoon}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* Orders Waiting to be Completed */}
            {waitingOrders.length > 0 && (
              <motion.div
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className="bg-white border border-zinc-200 rounded-2xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                    <h3 className="font-display text-base font-bold text-zinc-900">
                      {t.dashboard.recentOrders}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="text-xs font-semibold text-orange-700 hover:text-orange-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{t.dashboard.viewAll}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="divide-y divide-zinc-100 mt-1">
                    {waitingOrders.slice(0, 4).map((o) => (
                      <div key={o.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-zinc-900 truncate">
                            {o.customerName}
                          </p>
                          <p className="text-xs text-zinc-600 truncate mt-0.5">
                            {o.items.map((it) => `${it.medicineName} ×${it.quantity}`).join(', ')}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-orange-700 capitalize shrink-0">
                          {o.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* Medicines Approaching Expiry */}
            {expiringBatches.length > 0 && (
              <motion.div
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className="bg-white border border-zinc-200 rounded-2xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                    <h3 className="font-display text-base font-bold text-zinc-900">
                      {t.dashboard.expiringSoonTitle}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('stock', 'expiring')}
                      className="text-xs font-semibold text-orange-700 hover:text-orange-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{t.dashboard.viewAll}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="divide-y divide-zinc-100 mt-1">
                    {expiringBatches.slice(0, 4).map((b) => (
                      <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-zinc-900 truncate">
                            {b.medicineName}
                          </p>
                          <p className="text-xs font-mono text-zinc-600 truncate mt-0.5">
                            {b.batchNumber} · Qty {b.quantity}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-mono tabular-nums text-zinc-900">
                            {b.expiryDate}
                          </p>
                          <p
                            className={`text-xs font-semibold mt-0.5 ${
                              b.expiryCategory === 'expired'
                                ? 'text-red-700'
                                : b.expiryCategory === 'expiring_soon'
                                  ? 'text-orange-700'
                                  : 'text-amber-800'
                            }`}
                          >
                            {b.expiryCategory === 'expired'
                              ? t.stock.expired
                              : b.expiryCategory === 'expiring_soon'
                                ? t.stock.expiringSoon
                                : t.stock.expiring}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* Medicines Running Low */}
            {lowStockAlerts.length > 0 && (
              <motion.div
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className="bg-white border border-zinc-200 rounded-2xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                    <h3 className="font-display text-base font-bold text-zinc-900">
                      {t.dashboard.lowStockTitle}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('stock', 'low_stock')}
                      className="text-xs font-semibold text-orange-700 hover:text-orange-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{t.dashboard.viewAll}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="divide-y divide-zinc-100 mt-1">
                    {lowStockAlerts.slice(0, 4).map((m) => (
                      <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-zinc-900 truncate">
                            {m.name}
                          </p>
                          <p className="text-xs text-zinc-600 tabular-nums mt-0.5">
                            In stock: {m.availableQty} · Min: {m.minStockQty}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 shrink-0">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          {m.availableQty === 0 ? t.stock.outOfStockBadge : t.stock.lowStockBadge}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
