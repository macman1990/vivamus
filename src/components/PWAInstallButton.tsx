import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useAppStore } from '../store/useAppStore';
import { tr } from '../lib/formatters';

export const PWAInstallButton: React.FC = () => {
  const { lang } = useAppStore();
  const { isInstallable, isInstalled, isIOS, isElectronDesktop, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || isElectronDesktop) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
        title={tr(lang, 'Install as App', 'تثبيت كتطبيق')}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">{tr(lang, 'Install App', 'تثبيت التطبيق')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-medium hover:bg-blue-100/70 transition-colors whitespace-nowrap"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">{tr(lang, 'Install on iOS', 'تثبيت على آيفون')}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'Install on iPhone / iPad', 'التثبيت على iPhone / iPad')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-2 list-decimal ps-4 leading-relaxed">
                <li>
                  {tr(
                    lang,
                    'Tap the Share button in the Safari toolbar.',
                    'اضغط على زر المشاركة (Share) في شريط سفاري.',
                  )}
                </li>
                <li>
                  {tr(
                    lang,
                    'Scroll down and select "Add to Home Screen".',
                    'مرّر للأسفل واختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).',
                  )}
                </li>
                <li>
                  {tr(
                    lang,
                    'Tap "Add" to launch Vivamus Attendance like a native mobile app.',
                    'اضغط على "إضافة" لتشغيل النظام كتطبيق مباشر على الهاتف.',
                  )}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-lg bg-slate-100 dark:bg-slate-800 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                {tr(lang, 'Close', 'إغلاق')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
