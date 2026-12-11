import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { getTranslations, TranslationDict } from '../i18n/translations';
import type { Language, StoreProfile, StoreSettings } from '../types';

interface AuthContextValue {
  firebaseUser: User | null;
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
  sendResetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: (showGlobalLoading?: boolean) => Promise<void>;
  setLanguageLocal: (lang: Language) => void;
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
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [store, setStore] = useState<StoreProfile | null>(null);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [language, setLanguage] = useState<Language>(readStoredLanguage);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);

  const setLanguageLocal = useCallback((lang: Language) => {
    setLanguage(lang);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const loadProfile = useCallback(async (user: User | null) => {
    if (!user) {
      setStore(null);
      setSettings(null);
      setProfileError(null);
      setLoading(false);
      return;
    }
    setProfileError(null);
    try {
      const data = await apiFetch<{
        store: StoreProfile | null;
        settings: StoreSettings | null;
      }>('/api/me');
      setStore(data.store);
      setSettings(data.settings);
      setProfileError(null);
      setAuthError(null);
      setUnauthorizedDomain(null);
      if (data.settings?.language === 'hi' || data.settings?.language === 'en') {
        setLanguageLocal(data.settings.language);
      }
    } catch (err) {
      console.error('Failed to load profile:', err);
      const message = err instanceof Error ? err.message : 'Failed to verify session with server.';
      setProfileError(message);
      setAuthError(message);
    } finally {
      setLoading(false);
    }
  }, [setLanguageLocal]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setLoading(true);
      loadProfile(user);
    });
    return () => unsub();
  }, [loadProfile]);

  const refreshProfile = useCallback(async (showGlobalLoading = false) => {
    if (auth.currentUser) {
      if (showGlobalLoading) {
        setLoading(true);
      }
      await loadProfile(auth.currentUser);
    }
  }, [loadProfile]);

  const mapAuthError = (err: unknown, fallback: string): string => {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
    if (code === 'auth/unauthorized-domain' && typeof window !== 'undefined') {
      setUnauthorizedDomain(window.location.hostname);
    }
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password. Please check your credentials and try again.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Try signing in instead.';
      case 'auth/weak-password':
        return 'Password is too weak. Use at least 8 characters including letters and numbers.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/too-many-requests':
        return 'Too many failed attempts. Please wait a few minutes before trying again.';
      case 'auth/popup-closed-by-user':
        return 'Google sign-in popup was closed before completion.';
      case 'auth/cancelled-popup-request':
        return 'Another sign-in popup is already open. Please complete or close it and try again.';
      case 'auth/popup-blocked':
        return 'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.';
      case 'auth/unauthorized-domain':
        return `This domain (${typeof window !== 'undefined' ? window.location.hostname : ''}) is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.`;
      case 'auth/account-exists-with-different-credential':
        return 'An account already exists with this email using a different sign-in method. Sign in with email/password first.';
      case 'auth/network-request-failed':
        return 'Network error during sign-in. Please check your internet connection and try again.';
      case 'auth/user-disabled':
        return 'This account has been disabled. Contact support for assistance.';
      case 'auth/operation-not-allowed':
        return 'This sign-in method is not enabled yet. Enable Google or Email/Password sign-in in Firebase Console.';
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
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err: unknown) {
      setAuthError(mapAuthError(err, 'Email sign-in failed. Please try again.'));
      throw err;
    }
  };

  const signUpEmail = async (email: string, password: string) => {
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      await createUserWithEmailAndPassword(auth, email, password);
    } catch (err: unknown) {
      setAuthError(mapAuthError(err, 'Account creation failed. Please try again.'));
      throw err;
    }
  };

  const sendResetPassword = async (email: string) => {
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err: unknown) {
      setAuthError(mapAuthError(err, 'Password reset failed. Please try again.'));
      throw err;
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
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
        sendResetPassword,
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
