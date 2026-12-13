// Medical Reminder — Firebase Edition (v2.0.0)
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  auth,
  firebaseProjectId,
  formatFirestoreErrorMessage,
  googleAuthProvider,
} from '../lib/firebase';
import { getStoreContext } from '../lib/firestoreStore';
import { getTranslations, TranslationDict } from '../i18n/translations';
import type { AuthUser, Language, StoreProfile, StoreSettings } from '../types';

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
  emailProviderDisabled: boolean;
  clearAuthError: () => void;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadVerification: () => Promise<boolean>;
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

function toAuthUser(fbUser: User): AuthUser {
  const isGoogle = fbUser.providerData.some((p) => p.providerId === 'google.com');
  return {
    uid: fbUser.uid,
    email: fbUser.email,
    displayName: fbUser.displayName,
    emailVerified: isGoogle || fbUser.emailVerified,
    provider: isGoogle ? 'google' : 'password',
  };
}

function formatReadableProfileError(err: unknown): string {
  return formatFirestoreErrorMessage(err, 'Failed to load store profile from database.');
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
  const [emailProviderDisabled, setEmailProviderDisabled] = useState(false);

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
      setEmailProviderDisabled(false);
      if (nextSettings?.language === 'hi' || nextSettings?.language === 'en') {
        setLanguageLocal(nextSettings.language);
      }
    },
    [setLanguageLocal],
  );

  const loadStoreForUid = useCallback(
    async (uid: string) => {
      setProfileError(null);
      try {
        const ctx = await getStoreContext(uid);
        applyStoreSettings(ctx.store, ctx.settings);
      } catch (err) {
        console.error('Failed to load store profile:', err);
        setProfileError(formatReadableProfileError(err));
      } finally {
        setLoading(false);
      }
    },
    [applyStoreSettings],
  );

  useEffect(() => {
    let active = true;

    const unsub = onAuthStateChanged(auth, (fbUser: User | null) => {
      if (!active) return;

      if (!fbUser) {
        setFirebaseUser(null);
        setStore(null);
        setSettings(null);
        setProfileError(null);
        setLoading(false);
        return;
      }

      const mapped = toAuthUser(fbUser);
      setFirebaseUser(mapped);

      if (!mapped.emailVerified) {
        setStore(null);
        setSettings(null);
        setProfileError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      void loadStoreForUid(fbUser.uid);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [loadStoreForUid]);

  const refreshProfile = useCallback(
    async (showGlobalLoading = false) => {
      const current = auth.currentUser;
      if (!current) {
        setStore(null);
        setSettings(null);
        setLoading(false);
        return;
      }
      const mapped = toAuthUser(current);
      if (!mapped.emailVerified) {
        setLoading(false);
        return;
      }
      if (showGlobalLoading) {
        setLoading(true);
      }
      await loadStoreForUid(current.uid);
    },
    [loadStoreForUid],
  );

  const mapAuthError = (err: unknown, context: 'google' | 'email', fallback: string): string => {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
    if (code === 'auth/unauthorized-domain' && typeof window !== 'undefined') {
      setUnauthorizedDomain(window.location.hostname);
    }
    if (code === 'auth/operation-not-allowed' && context === 'email') {
      setEmailProviderDisabled(true);
      return `Email & Password sign-in is not yet enabled in Firebase Console for project "${firebaseProjectId}". Enable it under Authentication -> Sign-in method, or use Continue with Google below.`;
    }
    switch (code) {
      case 'auth/popup-closed-by-user':
        return 'Google sign-in popup was closed before completion.';
      case 'auth/cancelled-popup-request':
        return 'Another sign-in popup is already open. Please complete or close it and try again.';
      case 'auth/popup-blocked':
        return 'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.';
      case 'auth/unauthorized-domain':
        return `This domain (${typeof window !== 'undefined' ? window.location.hostname : 'preview'}) is not yet listed under Authorized Domains in Firebase Authentication.`;
      case 'auth/network-request-failed':
        return 'Network error during sign-in. Please check your internet connection and try again.';
      case 'auth/user-disabled':
        return 'This account has been disabled. Contact support for assistance.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password. Please check your credentials and try again.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Switch to Sign in or use Continue with Google.';
      case 'auth/weak-password':
        return 'Password is too weak. Please choose a stronger password (at least 8 characters with letters and numbers).';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a few minutes and try again.';
      case 'auth/account-exists-with-different-credential':
        return 'An account already exists with this email using another sign-in method. Try signing in with Email & Password or Google.';
      case 'auth/operation-not-allowed':
        return 'Google sign-in is not enabled on this Firebase project.';
      default:
        return code ? `${fallback} (${code})` : fallback;
    }
  };

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setUnauthorizedDomain(null);
    setEmailProviderDisabled(false);
  }, []);

  const signInGoogle = async () => {
    clearAuthError();
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      console.error('Google sign-in error:', err);
      setAuthError(mapAuthError(err, 'google', 'Google sign-in failed. Please try again.'));
      throw err;
    }
  };

  const signInEmail = async (email: string, password: string) => {
    clearAuthError();
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err: unknown) {
      console.error('Email sign-in error:', err);
      setAuthError(mapAuthError(err, 'email', 'Sign-in failed. Please try again.'));
      throw err;
    }
  };

  const signUpEmail = async (email: string, password: string) => {
    clearAuthError();
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      try {
        await sendEmailVerification(cred.user);
      } catch (verifyErr) {
        console.warn('Could not send initial verification email:', verifyErr);
      }
    } catch (err: unknown) {
      console.error('Account creation error:', err);
      setAuthError(mapAuthError(err, 'email', 'Account creation failed. Please try again.'));
      throw err;
    }
  };

  const sendPasswordReset = async (email: string) => {
    clearAuthError();
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: unknown) {
      console.error('Password reset error:', err);
      setAuthError(mapAuthError(err, 'email', 'Failed to send password reset email.'));
      throw err;
    }
  };

  const resendVerificationEmail = async () => {
    clearAuthError();
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err: unknown) {
      setAuthError(mapAuthError(err, 'email', 'Could not resend verification email.'));
      throw err;
    }
  };

  const reloadVerification = async (): Promise<boolean> => {
    clearAuthError();
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    const updated = toAuthUser(current);
    setFirebaseUser(updated);
    if (updated.emailVerified) {
      setLoading(true);
      await loadStoreForUid(current.uid);
      return true;
    }
    return false;
  };

  const signOut = async () => {
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore if already signed out
    }
    setFirebaseUser(null);
    setStore(null);
    setSettings(null);
    clearAuthError();
    setProfileError(null);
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
        emailProviderDisabled,
        clearAuthError,
        signInGoogle,
        signInEmail,
        signUpEmail,
        sendPasswordReset,
        resendVerificationEmail,
        reloadVerification,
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
