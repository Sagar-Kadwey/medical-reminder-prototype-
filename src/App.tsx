// Medical Reminder — Firebase Edition (v2.0.0)
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertTriangle, LogOut, RotateCcw } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthView, EmailVerificationView, StoreSetupView } from './components/AuthView';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';

const AppRouter: React.FC = () => {
  const { firebaseUser, loading, store, profileError, refreshProfile, signOut } = useAuth();

  if (loading) {
    return (
      <div role="status" className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 rounded-full border-2 border-zinc-200 border-t-orange-700 animate-spin" aria-hidden="true" />
          <p className="text-xs font-medium text-zinc-600">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthView />;
  }

  if (!firebaseUser.emailVerified) {
    return <EmailVerificationView />;
  }

  if (!store && profileError) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs space-y-4 text-center">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-bold text-zinc-900">
              Could not load your store profile
            </h1>
            <p className="text-xs text-zinc-600 leading-relaxed">{profileError}</p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => refreshProfile(true)}
              className="min-h-[42px] px-4 py-2 bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={signOut}
              className="min-h-[42px] px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-sm font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!store) {
    return <StoreSetupView />;
  }

  return <AppShell />;
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
