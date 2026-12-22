import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'sidebar' | 'mobile-bar' | 'sheet';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'hero',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClasses = (() => {
    switch (variant) {
      case 'sidebar':
        return 'w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#12308f] hover:bg-[#1a3eb0] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap';
      case 'mobile-bar':
        return 'inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0b245b] transition-colors cursor-pointer whitespace-nowrap shrink-0';
      case 'sheet':
        return 'w-full flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0b245b] hover:bg-[#091f63] text-sm font-semibold text-white transition-colors cursor-pointer';
      case 'hero':
      default:
        return 'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap';
    }
  })();

  const label = variant === 'mobile-bar' ? 'App' : 'Install App';

  return (
    <>
      <button type="button" onClick={handleClick} className={`${buttonClasses} ${className}`}>
        {variant === 'mobile-bar' ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#0b245b]/10 text-[#0b245b] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Install SV Gurukulam App</h3>
                  <p className="text-xs text-slate-500">Phone par full mobile app ki tarah chalayein</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#0b245b] tabular-nums">1.</span>
                  <span>
                    Safari ke bottom bar me <strong className="inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 inline" /></strong> button par tap karein.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#0b245b] tabular-nums">2.</span>
                  <span>
                    Niche scroll karke <strong>Add to Home Screen</strong> select karein.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#0b245b] tabular-nums">3.</span>
                  <span>
                    Upar right me <strong>Add</strong> tap karein — SV Gurukulam app home screen par aa jayega.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#0b245b] tabular-nums">1.</span>
                  <span>
                    Chrome / browser ke top-right me <strong>Menu (⋮)</strong> icon par tap karein.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#0b245b] tabular-nums">2.</span>
                  <span>
                    <strong>Install App</strong> ya <strong>Add to Home screen</strong> choose karein.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-bold text-[#0b245b] tabular-nums">3.</span>
                  <span>
                    Confirm karein — app bina browser bar ke phone me native app ki tarah open hoga.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#0b245b] text-white text-sm font-semibold hover:bg-[#091f63] transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-4 left-3.5 right-3.5 sm:left-4 sm:right-auto z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Reconnect to sync changes with database.</span>
    </div>
  );
};
