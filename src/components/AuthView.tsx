import React, { useState } from 'react';
import { Building2, Check, Copy, Globe, Lock, Mail, MapPin, Phone, Pill } from 'lucide-react';
import { LEGAL_CONFIG, LegalDocKey } from '../config/legal';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import type { Language } from '../types';
import { CookieNoticeBanner } from './CookieNoticeBanner';
import { LegalPagesView } from './LegalPagesView';

const LAST_EMAIL_STORAGE_KEY = 'mr_last_email';

function readStoredEmail(): string {
  try {
    return window.localStorage.getItem(LAST_EMAIL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export const AuthView: React.FC = () => {
  const {
    signInGoogle,
    signInEmail,
    signUpEmail,
    sendResetPassword,
    authError,
    unauthorizedDomain,
    clearAuthError,
    language,
    setLanguageLocal,
    t,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState<string>(readStoredEmail);
  const [rememberEmail, setRememberEmail] = useState<boolean>(true);
  const [password, setPassword] = useState('');
  const [signupConsent, setSignupConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);

  const handleCopyDomain = async () => {
    if (!unauthorizedDomain) return;
    try {
      await navigator.clipboard.writeText(unauthorizedDomain);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleGoogle = async () => {
    setBusy(true);
    setInfoMessage(null);
    setLocalError(null);
    try {
      await signInGoogle();
    } catch {
      // handled in context
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    clearAuthError();

    if (mode === 'signup') {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        setLocalError('Password must be at least 8 characters and include both letters and numbers.');
        return;
      }
      if (!signupConsent) {
        setLocalError('Please accept the Terms & Conditions and Privacy Policy to create an account.');
        return;
      }
    }

    setBusy(true);
    try {
      const trimmedEmail = email.trim();
      try {
        if (rememberEmail && trimmedEmail) {
          window.localStorage.setItem(LAST_EMAIL_STORAGE_KEY, trimmedEmail);
        } else {
          window.localStorage.removeItem(LAST_EMAIL_STORAGE_KEY);
        }
      } catch {
        // ignore storage access issues
      }

      if (mode === 'forgot') {
        await sendResetPassword(trimmedEmail);
        setInfoMessage(t.auth.resetSent);
      } else if (mode === 'signup') {
        await signUpEmail(trimmedEmail, password);
      } else {
        await signInEmail(trimmedEmail, password);
      }
    } catch {
      // handled in context
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col justify-between p-4 sm:p-8">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-700 text-white flex items-center justify-center shadow-xs">
            <Pill className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-zinc-900">
            {t.appName}
          </span>
        </div>

        <div
          role="group"
          aria-label="Language selection"
          className="flex items-center gap-1 p-1 bg-white border border-zinc-200 rounded-xl"
        >
          <button
            type="button"
            onClick={() => setLanguageLocal('en')}
            aria-pressed={language === 'en'}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              language === 'en'
                ? 'bg-orange-700 text-white'
                : 'text-zinc-700 hover:text-zinc-900'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => setLanguageLocal('hi')}
            aria-pressed={language === 'hi'}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              language === 'hi'
                ? 'bg-orange-700 text-white'
                : 'text-zinc-700 hover:text-zinc-900'
            }`}
          >
            हिन्दी
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6 pr-0 lg:pr-6">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-orange-700">{t.appTagline}</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-900 [text-wrap:balance]">
              {t.auth.welcomeTitle}
            </h1>
            <p className="text-base text-zinc-700 leading-relaxed max-w-lg">
              {t.auth.welcomeSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-zinc-200">
            <div>
              <p className="text-sm font-semibold text-zinc-900">Consent-First Refills</p>
              <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                Calculates refill dates from days of supply and enables WhatsApp reminders only for
                opted-in customers.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-zinc-900">Batch &amp; Expiry Control</p>
              <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                Tracks active batches, low-stock alerts, barcode scans, and distributor returns.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 shadow-xs flex flex-col justify-center">
          <button
            type="button"
            onClick={handleGoogle}
            disabled={busy}
            className="w-full min-h-[46px] px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-3 transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12S6.6 21.8 12 21.8c6.9 0 9.6-4.8 9.6-7.3 0-.5-.1-.9-.1-1.3H12z"
              />
            </svg>
            <span>{t.auth.continueGoogle}</span>
          </button>

          <p className="mt-2.5 text-[11px] text-zinc-600 text-center">
            By continuing with Google, you agree to our{' '}
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="font-semibold text-orange-700 hover:text-orange-800 underline cursor-pointer"
            >
              Terms
            </button>{' '}
            and{' '}
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="font-semibold text-orange-700 hover:text-orange-800 underline cursor-pointer"
            >
              Privacy Policy
            </button>
            .
          </p>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-zinc-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-zinc-600 font-medium">{t.auth.emailTab}</span>
            </div>
          </div>

          {(authError || localError) && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2.5"
            >
              <p className="leading-relaxed">{localError || authError}</p>
              {unauthorizedDomain && !localError && (
                <div className="pt-2 border-t border-red-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2 bg-white/80 border border-red-200 rounded-lg px-2.5 py-1.5">
                    <code className="font-mono text-[11px] text-zinc-900 break-all">
                      {unauthorizedDomain}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyDomain}
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-red-100 hover:bg-red-200 text-red-900 rounded-md cursor-pointer"
                    >
                      {copiedDomain ? (
                        <>
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          <span>Copy Domain</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-red-900/90 leading-relaxed">
                    Add this domain under Firebase Console → Authentication → Settings → Authorized
                    domains for Google sign-in, or sign in with Email &amp; Password below.
                  </p>
                </div>
              )}
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
            >
              {infoMessage}
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-zinc-800 mb-1.5"
              >
                {t.auth.emailLabel}
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-zinc-600 absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pharmacy@example.com"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700 transition-colors"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-zinc-800"
                  >
                    {t.auth.passwordLabel}
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        clearAuthError();
                        setLocalError(null);
                        setInfoMessage(null);
                        setMode('forgot');
                      }}
                      className="text-xs text-orange-700 hover:text-orange-800 font-semibold cursor-pointer"
                    >
                      {t.auth.forgotPasswordBtn}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-zinc-600 absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'signup' ? 8 : 6}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'signup'
                        ? 'Min 8 characters with letters & numbers'
                        : 'Minimum 6 characters'
                    }
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700 transition-colors"
                  />
                </div>
              </div>
            )}

            {mode === 'signin' && (
              <label
                htmlFor="remember-email"
                className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer select-none"
              >
                <input
                  id="remember-email"
                  type="checkbox"
                  checked={rememberEmail}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRememberEmail(checked);
                    if (!checked) {
                      try {
                        window.localStorage.removeItem(LAST_EMAIL_STORAGE_KEY);
                      } catch {
                        // ignore storage access issues
                      }
                    }
                  }}
                  className="w-4 h-4 accent-orange-700 rounded"
                />
                <span>Remember my email on this device</span>
              </label>
            )}

            {mode === 'signup' && (
              <label
                htmlFor="signup-consent"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-zinc-50 border border-zinc-300 cursor-pointer"
              >
                <input
                  id="signup-consent"
                  type="checkbox"
                  checked={signupConsent}
                  onChange={(e) => setSignupConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-orange-700 rounded"
                />
                <span className="text-xs text-zinc-800 leading-relaxed">
                  I agree to the{' '}
                  <button
                    type="button"
                    onClick={() => setLegalDoc('terms')}
                    className="font-semibold text-orange-700 underline cursor-pointer"
                  >
                    Terms &amp; Conditions
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => setLegalDoc('privacy')}
                    className="font-semibold text-orange-700 underline cursor-pointer"
                  >
                    Privacy Policy (DPDP Act, 2023)
                  </button>
                  , and consent to processing my store email solely for operating Medical Reminder.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-4 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer"
            >
              {busy
                ? t.common.loading
                : mode === 'forgot'
                  ? 'Send Password Reset Link'
                  : mode === 'signup'
                    ? t.auth.signUpBtn
                    : t.auth.signInBtn}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-zinc-100 text-center">
            {mode === 'signin' ? (
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setLocalError(null);
                  setInfoMessage(null);
                  setPassword('');
                  setMode('signup');
                }}
                className="text-xs font-semibold text-zinc-700 hover:text-orange-700 transition-colors cursor-pointer"
              >
                {t.auth.switchToSignUp}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setLocalError(null);
                  setInfoMessage(null);
                  setPassword('');
                  setMode('signin');
                }}
                className="text-xs font-semibold text-zinc-700 hover:text-orange-700 transition-colors cursor-pointer"
              >
                {t.auth.switchToSignIn}
              </button>
            )}
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto pt-4 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-zinc-600">
        <div>
          <span className="font-semibold text-zinc-800">{LEGAL_CONFIG.productName}</span>
          <span aria-hidden="true"> · </span>
          <span>Administrative pharmacy tool (not medical advice)</span>
        </div>
        <nav aria-label="Legal and compliance links" className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setLegalDoc('privacy')}
            className="hover:text-zinc-900 underline cursor-pointer"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('terms')}
            className="hover:text-zinc-900 underline cursor-pointer"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('cookies')}
            className="hover:text-zinc-900 underline cursor-pointer"
          >
            Cookie Policy
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('refunds')}
            className="hover:text-zinc-900 underline cursor-pointer"
          >
            Refund Policy
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('business')}
            className="hover:text-zinc-900 underline cursor-pointer"
          >
            Business Details
          </button>
        </nav>
      </footer>

      {legalDoc && (
        <LegalPagesView
          activeDoc={legalDoc}
          onSelectDoc={setLegalDoc}
          onClose={() => setLegalDoc(null)}
          isModal
        />
      )}

      <CookieNoticeBanner onOpenCookiePolicy={(doc) => setLegalDoc(doc)} />
    </div>
  );
};

export const StoreSetupView: React.FC = () => {
  const { firebaseUser, refreshProfile, signOut, language, setLanguageLocal, authError, t } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [selectedLang, setSelectedLang] = useState<Language>(language);
  const [storeConsent, setStoreConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!storeConsent) {
      setError('Please confirm the store setup and data processing notice.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/store', {
        method: 'POST',
        body: JSON.stringify({
          name,
          phone,
          address,
          language: selectedLang,
        }),
      });
      setLanguageLocal(selectedLang);
      await refreshProfile();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create store.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-lg w-full bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 shadow-xs">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-700 text-white flex items-center justify-center">
              <Building2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-zinc-900">
                {t.auth.onboardingTitle}
              </h1>
              <p className="text-xs text-zinc-600">{firebaseUser?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="text-xs font-semibold text-zinc-700 hover:text-zinc-900 px-3 py-1.5 rounded-lg hover:bg-zinc-100 cursor-pointer"
          >
            {t.common.signOut}
          </button>
        </div>

        <p className="text-sm text-zinc-700 mb-6">{t.auth.onboardingSubtitle}</p>

        {(error || authError) && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800"
          >
            {error || authError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="store-setup-name"
              className="block text-xs font-semibold text-zinc-800 mb-1.5"
            >
              {t.auth.storeName}
            </label>
            <div className="relative">
              <Building2
                className="w-4 h-4 text-zinc-600 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="store-setup-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Shree Ganesh Medical Store"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="store-setup-phone"
              className="block text-xs font-semibold text-zinc-800 mb-1.5"
            >
              {t.auth.storePhone}
            </label>
            <div className="relative">
              <Phone
                className="w-4 h-4 text-zinc-600 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="store-setup-phone"
                type="tel"
                required
                minLength={6}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98201 12345"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="store-setup-address"
              className="block text-xs font-semibold text-zinc-800 mb-1.5"
            >
              {t.auth.storeAddress}
            </label>
            <div className="relative">
              <MapPin
                className="w-4 h-4 text-zinc-600 absolute left-3.5 top-3.5"
                aria-hidden="true"
              />
              <textarea
                id="store-setup-address"
                required
                minLength={3}
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop 4, Main Market Road, Pune"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm text-zinc-900 bg-zinc-50 border border-zinc-300 rounded-xl focus:outline-none focus:bg-white focus:border-orange-700"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-zinc-800 mb-1.5">
              {t.auth.preferredLanguage}
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={selectedLang === 'en'}
                onClick={() => {
                  setSelectedLang('en');
                  setLanguageLocal('en');
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer ${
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
                onClick={() => {
                  setSelectedLang('hi');
                  setLanguageLocal('hi');
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                  selectedLang === 'hi'
                    ? 'border-orange-700 bg-orange-50 text-orange-800'
                    : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50'
                }`}
              >
                <Globe className="w-4 h-4" aria-hidden="true" />
                हिन्दी
              </button>
            </div>
          </div>

          <label
            htmlFor="store-setup-consent"
            className="flex items-start gap-2.5 p-3 rounded-xl bg-zinc-50 border border-zinc-300 cursor-pointer"
          >
            <input
              id="store-setup-consent"
              type="checkbox"
              checked={storeConsent}
              onChange={(e) => setStoreConsent(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-orange-700 rounded"
            />
            <span className="text-xs text-zinc-800 leading-relaxed">
              I confirm only necessary store details are submitted above and accept the{' '}
              <button
                type="button"
                onClick={() => setLegalDoc('terms')}
                className="font-semibold text-orange-700 underline cursor-pointer"
              >
                Terms
              </button>{' '}
              and{' '}
              <button
                type="button"
                onClick={() => setLegalDoc('privacy')}
                className="font-semibold text-orange-700 underline cursor-pointer"
              >
                Privacy Policy
              </button>
              .
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] mt-2 px-4 py-2.5 bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors cursor-pointer"
          >
            {submitting ? t.common.loading : t.auth.createStoreBtn}
          </button>
        </form>
      </div>

      {legalDoc && (
        <LegalPagesView
          activeDoc={legalDoc}
          onSelectDoc={setLegalDoc}
          onClose={() => setLegalDoc(null)}
          isModal
        />
      )}
    </div>
  );
};
