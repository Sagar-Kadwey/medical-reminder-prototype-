// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  BarChart3,
  BellRing,
  ClipboardList,
  FileSpreadsheet,
  Globe,
  Home,
  LogOut,
  Menu,
  Package,
  Pill,
  RotateCcw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { LegalDocKey } from '../config/legal';
import { useAuth } from '../context/AuthContext';
import { updateLanguageSetting } from '../lib/firestoreStore';
import type { NavSection } from '../types';
import { AnalyticsView } from './AnalyticsView';
import { CookieNoticeBanner } from './CookieNoticeBanner';
import { CsvImportView } from './CsvImportView';
import { CustomersView } from './CustomersView';
import { DashboardView } from './DashboardView';
import { LegalPagesView } from './LegalPagesView';
import { EASE_OUT_EXPO, PageTransition } from './MotionPrimitives';
import { OrdersView } from './OrdersView';
import { RefillsView } from './RefillsView';
import { ReturnsView } from './ReturnsView';
import { SettingsView } from './SettingsView';
import { StockView } from './StockView';

export const AppShell: React.FC = () => {
  const { firebaseUser, store, language, setLanguageLocal, refreshProfile, signOut, t } = useAuth();
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocKey>('privacy');
  const [quickAction, setQuickAction] = useState<
    'add_customer' | 'add_order' | 'add_batch' | null
  >(null);
  const [stockFilterIntent, setStockFilterIntent] = useState<'all' | 'low_stock' | 'expiring'>('all');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMoreOpen]);

  const primaryNavItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: Home },
    { id: 'customers', label: t.nav.customers, icon: Users },
    { id: 'refills', label: t.nav.refills, icon: BellRing },
    { id: 'orders', label: t.nav.orders, icon: ClipboardList },
    { id: 'stock', label: t.nav.stock, icon: Package },
  ];

  const moreNavItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'returns', label: t.nav.returns, icon: RotateCcw },
    { id: 'analytics', label: t.nav.analytics, icon: BarChart3 },
    { id: 'import', label: t.nav.import, icon: FileSpreadsheet },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const handleQuickAction = (action: 'add_customer' | 'add_order' | 'add_batch') => {
    setQuickAction(action);
    if (action === 'add_customer') setActiveNav('customers');
    else if (action === 'add_order') setActiveNav('orders');
    else if (action === 'add_batch') {
      setStockFilterIntent('all');
      setActiveNav('stock');
    }
  };

  const navigateTo = (section: NavSection, stockFilter?: 'all' | 'low_stock' | 'expiring') => {
    if (section === 'stock') {
      setStockFilterIntent(stockFilter || 'all');
    }
    setActiveNav(section);
    setMobileMoreOpen(false);
  };

  const openLegalSection = (doc: LegalDocKey) => {
    setActiveLegalDoc(doc);
    navigateTo('legal');
  };

  const toggleLanguage = () => {
    const nextLang = language === 'en' ? 'hi' : 'en';
    setLanguageLocal(nextLang);
    if (!firebaseUser) return;
    void updateLanguageSetting(firebaseUser.uid, nextLang)
      .then(() => refreshProfile(false))
      .catch(() => {
        // local preference already saved
      });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F7F8FA] flex flex-col lg:flex-row">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-orange-700 focus:text-white focus:rounded-xl focus:text-xs focus:font-semibold"
        >
          Skip to main content
        </a>

        {/* Desktop Sidebar */}
        <aside
          aria-label="Primary navigation"
          className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-zinc-200 z-30"
        >
          <div className="h-16 px-5 flex items-center gap-2.5 border-b border-zinc-100">
            <div className="w-8 h-8 rounded-xl bg-orange-700 text-white flex items-center justify-center shrink-0">
              <Pill className="w-4 h-4" aria-hidden="true" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-zinc-900 truncate">
              {t.appName}
            </span>
          </div>

          <nav className="flex-1 px-3 py-4 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-1">
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigateTo(item.id)}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-orange-50 text-orange-800 font-semibold'
                        : 'text-zinc-700 hover:bg-zinc-100/80 hover:text-zinc-900'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-orange-700' : 'text-zinc-600'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <div className="pt-4 mt-4 border-t border-zinc-100">
                <p className="px-3.5 pb-1.5 text-xs font-semibold text-zinc-500">
                  {t.nav.more}
                </p>
                <div className="space-y-1">
                  {moreNavItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeNav === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        onClick={() => navigateTo(item.id)}
                        className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-orange-50 text-orange-800 font-semibold'
                            : 'text-zinc-700 hover:bg-zinc-100/80 hover:text-zinc-900'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${active ? 'text-orange-700' : 'text-zinc-600'}`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </nav>

          <div className="p-3 border-t border-zinc-100 space-y-2">
            <div className="px-3 py-2">
              <p className="text-xs font-semibold text-zinc-900 truncate">{store?.name}</p>
              <p className="text-[11px] text-zinc-600 truncate">{firebaseUser?.email}</p>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-zinc-700 hover:text-red-700 hover:bg-red-50 flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.common.signOut}</span>
            </button>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
          {/* Top Header */}
          <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur-sm border-b border-zinc-200 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-orange-700 text-white flex items-center justify-center shrink-0 lg:hidden">
                <Pill className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="font-display text-sm sm:text-base font-bold text-zinc-900 truncate">
                {store?.name || t.appName}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleLanguage}
                aria-label={language === 'en' ? 'Switch language to Hindi' : 'Switch language to English'}
                className="min-h-[38px] px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5 text-orange-700" aria-hidden="true" />
                <span>{language === 'en' ? 'EN / हिं' : 'हिं / EN'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                className="hidden sm:inline-flex min-h-[38px] px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Settings className="w-3.5 h-3.5 text-zinc-700" aria-hidden="true" />
                <span>{t.nav.settings}</span>
              </button>
            </div>
          </header>

          {/* Main Viewport */}
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-8 max-w-6xl w-full mx-auto"
          >
            <PageTransition pageKey={activeNav}>
              {activeNav === 'dashboard' && (
                <DashboardView
                  onNavigate={navigateTo}
                  onQuickAction={handleQuickAction}
                />
              )}
              {activeNav === 'customers' && (
                <CustomersView
                  openNewOnMount={quickAction === 'add_customer'}
                  onResetQuickAction={() => setQuickAction(null)}
                />
              )}
              {activeNav === 'refills' && <RefillsView />}
              {activeNav === 'orders' && (
                <OrdersView
                  openNewOnMount={quickAction === 'add_order'}
                  onResetQuickAction={() => setQuickAction(null)}
                />
              )}
              {activeNav === 'stock' && (
                <StockView
                  openBatchOnMount={quickAction === 'add_batch'}
                  initialFilter={stockFilterIntent}
                  onResetQuickAction={() => setQuickAction(null)}
                />
              )}
              {activeNav === 'returns' && <ReturnsView />}
              {activeNav === 'analytics' && <AnalyticsView />}
              {activeNav === 'import' && <CsvImportView />}
              {activeNav === 'settings' && (
                <SettingsView onOpenLegal={(doc) => openLegalSection(doc)} />
              )}
              {activeNav === 'legal' && (
                <LegalPagesView activeDoc={activeLegalDoc} onSelectDoc={setActiveLegalDoc} />
              )}
            </PageTransition>
          </main>

          {/* Accessible Legal Footer */}
          <footer className="px-4 sm:px-6 lg:px-8 py-4 pb-24 lg:pb-6 max-w-6xl w-full mx-auto border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-600">
            <span>
              {t.appName} · Store data is isolated per account
            </span>
            <nav aria-label="Footer legal links" className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => openLegalSection('privacy')}
                className="hover:text-zinc-900 underline cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => openLegalSection('terms')}
                className="hover:text-zinc-900 underline cursor-pointer"
              >
                Terms
              </button>
              <button
                type="button"
                onClick={() => openLegalSection('cookies')}
                className="hover:text-zinc-900 underline cursor-pointer"
              >
                Cookie Policy
              </button>
              <button
                type="button"
                onClick={() => openLegalSection('refunds')}
                className="hover:text-zinc-900 underline cursor-pointer"
              >
                Refund Policy
              </button>
              <button
                type="button"
                onClick={() => openLegalSection('business')}
                className="hover:text-zinc-900 underline cursor-pointer"
              >
                Business Details
              </button>
            </nav>
          </footer>
        </div>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-zinc-200 grid grid-cols-5 items-center px-1"
        >
          {[
            { id: 'dashboard' as NavSection, label: t.nav.dashboard, icon: Home },
            { id: 'refills' as NavSection, label: t.nav.refills, icon: BellRing },
            { id: 'orders' as NavSection, label: t.nav.orders, icon: ClipboardList },
            { id: 'stock' as NavSection, label: t.nav.stock, icon: Package },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateTo(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer ${
                  active ? 'text-orange-700' : 'text-zinc-600'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-semibold truncate max-w-[64px]">
                  {item.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            aria-expanded={mobileMoreOpen}
            onClick={() => setMobileMoreOpen(true)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer ${
              ['customers', 'returns', 'analytics', 'import', 'settings', 'legal'].includes(activeNav)
                ? 'text-orange-700'
                : 'text-zinc-600'
            }`}
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
            <span className="text-[10px] font-semibold">{t.nav.more}</span>
          </button>
        </nav>

        {/* Mobile More Drawer */}
        <AnimatePresence>
          {mobileMoreOpen && (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="More navigation options"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileMoreOpen(false)}
              className="lg:hidden fixed inset-0 z-50 bg-zinc-950/40 backdrop-blur-[2px] flex items-end"
            >
              <motion.div
                initial={{ y: 40, opacity: 0.8 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-white rounded-t-3xl p-5 space-y-3 shadow-xl"
              >
                <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
                  <div>
                    <p className="font-display text-sm font-bold text-zinc-900">{store?.name}</p>
                    <p className="text-xs text-zinc-600">{firebaseUser?.email}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close navigation menu"
                    onClick={() => setMobileMoreOpen(false)}
                    className="p-2 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'customers' as NavSection, label: t.nav.customers, icon: Users },
                    ...moreNavItems,
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = activeNav === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-sm font-semibold flex items-center gap-2.5 cursor-pointer ${
                          active
                            ? 'bg-orange-50 border-orange-400 text-orange-800'
                            : 'bg-zinc-50 border-zinc-200 text-zinc-800'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={signOut}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-red-50 text-red-800 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>{t.common.signOut}</span>
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <CookieNoticeBanner onOpenCookiePolicy={(doc) => openLegalSection(doc)} />
      </div>
    </MotionConfig>
  );
};
