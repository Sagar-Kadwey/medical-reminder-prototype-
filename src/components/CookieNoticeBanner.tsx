// Medical Reminder — Firebase Edition (v2.0.0)
import React, { useEffect, useState } from 'react';
import { Cookie, X } from 'lucide-react';
import type { LegalDocKey } from '../config/legal';

interface CookieNoticeBannerProps {
  onOpenCookiePolicy: (doc: LegalDocKey) => void;
}

const DISMISS_KEY = 'mr_storage_notice_ack_v1';

export const CookieNoticeBanner: React.FC<CookieNoticeBannerProps> = ({
  onOpenCookiePolicy,
}) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const ack = window.localStorage.getItem(DISMISS_KEY);
      if (!ack) setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage failure
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <aside
      aria-label="Storage and privacy notice"
      className="fixed bottom-20 lg:bottom-4 left-4 right-4 lg:left-auto lg:right-6 lg:max-w-md z-40 bg-white border border-zinc-300 rounded-2xl p-4 shadow-lg"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center shrink-0">
          <Cookie className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0 text-xs text-zinc-700 leading-relaxed">
          <p className="font-semibold text-zinc-900">Essential Session Storage Only</p>
          <p className="mt-1">
            We use strictly necessary browser storage for sign-in sessions and store zero
            advertising or third-party tracking cookies.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenCookiePolicy('cookies')}
              className="font-semibold text-orange-700 hover:text-orange-800 underline cursor-pointer"
            >
              Read Cookie Policy
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white font-semibold rounded-lg cursor-pointer"
            >
              Acknowledge
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss storage notice"
          className="p-1.5 text-zinc-600 hover:text-zinc-900 rounded-lg cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
};
