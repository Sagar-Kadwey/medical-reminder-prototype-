import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch, setSessionToken } from '../lib/api';
import { getTranslations, TranslationDict } from '../i18n/translations';
import type { Language, StoreProfile, StoreSettings } from '../types';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  provider: 'password' | 'google';
}

interface AuthContextValue {
  firebaseUser: AuthUser | null;
  loading: boolean;
  store: StoreProfile | null;
  settings: StoreSettings | null;
  language: Language;
  t: TranslationDict;
  authError: string | null;
  profileError: string | null;
  unauthorizedDomain: string | null;
  clearAuthError: () => void;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: (showGlobalLoading?: boolean) => Promise<void>;
  setLanguageLocal: (lang: Language) => void;
}

interface SessionResponse {
  authenticated: boolean;
  user: AuthUser | null;
  store: StoreProfile | null;
  settings: StoreSettings | null;
}

interface AuthMutationResponse {
  user: AuthUser;
  token: string;
  store: StoreProfile | null;
  settings: StoreSettings | null;
}

const LANGUAGE_STORAGE_KEY = 'mr_language_pref';

function readStoredLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'hi' || saved === 'en') {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [store, setStore] = useState<StoreProfile | null>(null);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [language, setLanguage] = useState<Language>(readStoredLanguage);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const passwordSessionActiveRef = useRef(false);

  const setLanguageLocal = useCallback((lang: Language) => {
    setLanguage(lang);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const applyStoreSettings = useCallback(
    (nextStore: StoreProfile | null, nextSettings: StoreSettings | null) => {
      setStore(nextStore);
      setSettings(nextSettings);
      setProfileError(null);
      setAuthError(null);
      setUnauthorizedDomain(null);
      if (nextSettings?.language === 'hi' || nextSettings?.language === 'en') {
        setLanguageLocal(nextSettings.language);
      }
    },
    [setLanguageLocal],
  );

  const loadProfileFromApi = useCallback(async () => {
    setProfileError(null);
    try {
      const data = await apiFetch<{
        store: StoreProfile | null;
        settings: StoreSettings | null;
      }>('/api/me');
      applyStoreSettings(data.store, data.settings);
    } catch (err) {
      console.error('Failed to load profile:', err);
      const message = err instanceof Error ? err.message : 'Failed to verify session with server.';
      setProfileError(message);
      setAuthError(message);
    } finally {
      setLoading(false);
    }
  }, [applyStoreSettings]);

  useEffect(() => {
    let active = true;

    const checkServerSession = async () => {
      try {
        const res = await fetch('/api/auth/session', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (res.ok && active) {
          const data = (await res.json()) as SessionResponse;
          if (data.authenticated && data.user) {
            passwordSessionActiveRef.current = true;
            setFirebaseUser(data.user);
            applyStoreSettings(data.store, data.settings);
            setLoading(false);
            return;
          }
        }
      } catch (err) {
        console.error('Initial session check failed:', err);
      }

      if (active && !passwordSessionActiveRef.current) {
        setFirebaseUser(null);
        setStore(null);
        setSettings(null);
        setProfileError(null);
        setLoading(false);
      }
    };

    void checkServerSession();

    const unsub = onAuthStateChanged(auth, (fbUser: User | null) => {
      if (!active || passwordSessionActiveRef.current) return;
      if (fbUser) {
        setSessionToken(null);
        setFirebaseUser({
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          provider: 'google',
        });
        setLoading(true);
        void loadProfileFromApi();
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [applyStoreSettings, loadProfileFromApi]);

  const refreshProfile = useCallback(
    async (showGlobalLoading = false) => {
      if (showGlobalLoading) {
        setLoading(true);
      }
      await loadProfileFromApi();
    },
    [loadProfileFromApi],
  );

  const mapAuthError = (err: unknown, fallback: string): string => {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
    if (code === 'auth/unauthorized-domain' && typeof window !== 'undefined') {
      setUnauthorizedDomain(window.location.hostname);
    }
    switch (code) {
      case 'auth/popup-closed-by-user':
        return 'Google sign-in popup was closed before completion.';
      case 'auth/cancelled-popup-request':
        return 'Another sign-in popup is already open. Please complete or close it and try again.';
      case 'auth/popup-blocked':
        return 'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.';
      case 'auth/unauthorized-domain':
        return 'Google sign-in is not yet authorized on this preview domain. Use Email & Password above for instant access, or add this domain in Firebase Console.';
      case 'auth/network-request-failed':
        return 'Network error during sign-in. Please check your internet connection and try again.';
      case 'auth/user-disabled':
        return 'This account has been disabled. Contact support for assistance.';
      case 'auth/operation-not-allowed':
        return 'Google sign-in is not enabled on this Firebase project. Use Email & Password above instead.';
      default:
        return code ? `${fallback} (${code})` : fallback;
    }
  };

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setUnauthorizedDomain(null);
  }, []);

  const signInGoogle = async () => {
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      console.error('Google sign-in error:', err);
      setAuthError(mapAuthError(err, 'Google sign-in failed. Please try again.'));
      throw err;
    }
  };

  const signInEmail = async (email: string, password: string) => {
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      const res = await fetch('/api/auth/signin', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email, password }),
      });

      const payload = (await res.json().catch(() => ({}))) as Partial<AuthMutationResponse> & {
        error?: string;
      };
      if (!res.ok || !payload.user || !payload.token) {
        throw new Error(payload.error || 'Invalid email or password.');
      }

      passwordSessionActiveRef.current = true;
      setSessionToken(payload.token);
      setFirebaseUser(payload.user);
      applyStoreSettings(payload.store ?? null, payload.settings ?? null);
      setLoading(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      setAuthError(msg);
      throw err;
    }
  };

  const signUpEmail = async (email: string, password: string) => {
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email, password }),
      });

      const payload = (await res.json().catch(() => ({}))) as Partial<AuthMutationResponse> & {
        error?: string;
      };
      if (!res.ok || !payload.user || !payload.token) {
        throw new Error(payload.error || 'Account creation failed. Please try again.');
      }

      passwordSessionActiveRef.current = true;
      setSessionToken(payload.token);
      setFirebaseUser(payload.user);
      applyStoreSettings(payload.store ?? null, payload.settings ?? null);
      setLoading(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Account creation failed. Please try again.';
      setAuthError(msg);
      throw err;
    }
  };

  const signOut = async () => {
    passwordSessionActiveRef.current = false;
    try {
      await fetch('/api/auth/signout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // ignore signout network errors
    }
    setSessionToken(null);
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore if Firebase was not signed in
    }
    setFirebaseUser(null);
    setStore(null);
    setSettings(null);
    setAuthError(null);
    setProfileError(null);
    setUnauthorizedDomain(null);
  };

  const t = getTranslations(language);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        loading,
        store,
        settings,
        language,
        t,
        authError,
        profileError,
        unauthorizedDomain,
        clearAuthError,
        signInGoogle,
        signInEmail,
        signUpEmail,
        signOut,
        refreshProfile,
        setLanguageLocal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
