import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Copy, Database, Download, FolderArchive, Globe, KeyRound, Moon, RefreshCw, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { tr } from '../lib/formatters';

interface LicenseValidation {
  valid: boolean;
  mode: 'OFFLINE_STANDALONE' | 'OFFLINE_SIGNED' | 'ONLINE_SERVER';
  status: string;
  tier: string;
  deviceId: string;
  licenseKeyMasked: string | null;
  expiresAt: string | null;
  maxEmployees: number | null;
  offlineReady: boolean;
  licenseServerConfigured: boolean;
  message: string;
}

interface SystemData {
  company: {
    id: number;
    name: string;
    nameAr?: string | null;
    subscriptionTier: string;
    licenseStatus: string;
    isDemoData: boolean;
  };
  companies: Array<{
    id: number;
    name: string;
    nameAr?: string | null;
    slug: string;
    subscriptionTier: string;
    licenseStatus: string;
    timezone: string;
    isDemoData: boolean;
  }>;
  databaseEngine?: 'sqlite' | 'postgresql';
  licenseServerConfigured: boolean;
  licenseValidation?: LicenseValidation | null;
}

export function SystemSettingsPage({ onRefreshProfile }: { onRefreshProfile: () => void }) {
  const { lang, setLang, theme, setTheme } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [licenseInput, setLicenseInput] = useState('');
  const [copiedDevice, setCopiedDevice] = useState(false);

  const { data } = useQuery({
    queryKey: ['system-settings'],
    queryFn: () => apiFetch<SystemData>('/api/settings/system'),
  });

  const seedDemo = useMutation({
    mutationFn: () => apiFetch('/api/admin/seed-demo', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      setErrorMsg('');
      setNotice(tr(lang, 'Sample Vivamus demo employees & attendance seeded.', 'تم تحميل البيانات التجريبية النموذجية بنجاح.'));
    },
  });

  const purgeDemo = useMutation({
    mutationFn: () => apiFetch('/api/admin/purge-demo', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      setErrorMsg('');
      setNotice(tr(lang, 'All demo records removed. System is clean for production operation.', 'تم حذف جميع البيانات التجريبية وتجهيز النظام للتشغيل الفعلي.'));
    },
  });

  const switchCompany = useMutation({
    mutationFn: (companyId: number) =>
      apiFetch('/api/companies/switch', { method: 'POST', body: JSON.stringify({ companyId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onRefreshProfile();
      setErrorMsg('');
      setNotice(tr(lang, 'Active company tenant switched.', 'تم التبديل إلى حساب الشركة المحدد.'));
    },
  });

  const verifyLicense = useMutation({
    mutationFn: () => apiFetch<{ ok: boolean; licenseValidation: LicenseValidation }>('/api/settings/license/verify', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['system-settings'] });
      setErrorMsg('');
      setNotice(tr(lang, 'Offline license check completed successfully.', 'تم التحقق من الترخيص محلياً بنجاح دون الحاجة للإنترنت.'));
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    },
  });

  const activateSignedKey = useMutation({
    mutationFn: (payload: { mode: 'STANDALONE' | 'SIGNED_KEY'; licenseKey?: string }) =>
      apiFetch<{ ok: boolean; licenseValidation: LicenseValidation }>('/api/settings/license/activate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['system-settings'] });
      setErrorMsg('');
      setLicenseInput('');
      setNotice(
        vars.mode === 'STANDALONE'
          ? tr(lang, 'Switched to Offline Standalone Single-PC license mode.', 'تم التفعيل بوضع الترخيص المحلي المستقل للجهاز الواحد.')
          : tr(lang, 'Offline signed license key activated successfully.', 'تم تفعيل مفتاح الترخيص الموقّع محلياً بنجاح.'),
      );
    },
    onError: (err: Error) => {
      setNotice('');
      setErrorMsg(err.message);
    },
  });

  const handleCopyDeviceId = async () => {
    const id = data?.licenseValidation?.deviceId;
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      setCopiedDevice(true);
      setTimeout(() => setCopiedDevice(false), 2000);
    } catch {
      // Clipboard optional
    }
  };

  const handleDownloadBackup = async () => {
    const backup = await apiFetch<Record<string, unknown>>('/api/admin/backup');
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vivamus-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(tr(lang, 'Full company database backup downloaded.', 'تم تنزيل النسخة الاحتياطية الكاملة لقاعدة البيانات.'));
  };

  const dbEngineLabel = data?.databaseEngine === 'sqlite'
    ? tr(lang, 'Standalone Local SQLite (Offline Ready)', 'قاعدة بيانات SQLite محلية مستقلة (يعمل دون إنترنت)')
    : tr(lang, 'Central PostgreSQL Database', 'قاعدة بيانات PostgreSQL المركزية');

  const lic = data?.licenseValidation;
  const licenseModeLabel =
    lic?.mode === 'ONLINE_SERVER'
      ? tr(lang, 'Central Server Sync', 'مزامنة خادم مركزي')
      : lic?.mode === 'OFFLINE_SIGNED'
        ? tr(lang, 'Signed Offline Certificate', 'شهادة ترخيص موقعة دون إنترنت')
        : tr(lang, 'Offline Standalone (Single PC)', 'ترخيص محلي مستقل (جهاز واحد)');

  return (
    <div className="max-w-4xl space-y-6">
      {notice && (
        <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-700 dark:text-blue-300">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Theme & Language Preferences */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-semibold">{tr(lang, 'Display Theme & Language', 'المظهر ولغة التطبيق')}</h3>
        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-2 text-slate-600 dark:text-slate-300">{dict.common.theme}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`flex-1 py-2 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  theme === 'light'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{dict.common.lightMode}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`flex-1 py-2 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  theme === 'dark'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>{dict.common.darkMode}</span>
              </button>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-2 text-slate-600 dark:text-slate-300">{dict.common.language}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`flex-1 py-2 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  lang === 'en'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>English (LTR)</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`flex-1 py-2 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  lang === 'ar'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>العربية (RTL)</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Database & Backup + Source Code Package */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold">{dbEngineLabel}</h3>
          </div>
          <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
            {data?.databaseEngine === 'sqlite' ? 'SQLite' : 'PostgreSQL'}
          </span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr(
            lang,
            'Export a complete JSON snapshot of company employees, shifts, attendance records, leaves, permissions, and holidays for archival or migration, or download the complete source code package to build the Windows desktop installer.',
            'قم بتصدير نسخة احتياطية كاملة بصيغة JSON لبيانات الموظفين والورديات وسجلات الحضور والإجازات والعطلات، أو تنزيل حزمة الشيفرة المصدرية الكاملة لبناء برنامج سطح المكتب لنظام ويندوز.',
          )}
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleDownloadBackup}
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Export Company Backup (.json)', 'تصدير نسخة احتياطية (.json)')}</span>
          </button>
          <a
            href="/api/downloads/source-zip"
            download="vivamus-attendance-source.zip"
            className="px-4 py-2 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <FolderArchive className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Download Complete Source Code (.zip)', 'تنزيل الشيفرة المصدرية الكاملة (.zip)')}</span>
          </a>
          <button
            onClick={() => seedDemo.mutate()}
            disabled={seedDemo.isPending}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {tr(lang, 'Load Demo Data (Evaluation)', 'تحميل البيانات التجريبية')}
          </button>
          <button
            onClick={() => purgeDemo.mutate()}
            disabled={purgeDemo.isPending}
            className="px-4 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Purge Demo Data for Production', 'حذف البيانات التجريبية للإنتاج')}</span>
          </button>
        </div>
      </div>

      {/* Offline Licensing & Multi-Tenant Architecture */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold">{tr(lang, 'Offline License Validation & Multi-Company Architecture', 'التحقق من الترخيص دون إنترنت وتعدد الشركات')}</h3>
          </div>
          <button
            type="button"
            onClick={() => verifyLicense.mutate()}
            disabled={verifyLicense.isPending}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${verifyLicense.isPending ? 'animate-spin' : ''}`} />
            <span>{tr(lang, 'Re-Verify Locally', 'إعادة التحقق محلياً')}</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr(
            lang,
            'Operates 100% offline with local validation—no external license server (LICENSE_SERVER_URL) or internet connection is required.',
            'يعمل بالكامل دون اتصال بالإنترنت عبر التحقق المحلي للترخيص — لا حاجة لخادم تراخيص خارجي أو اتصال بالشبكة.',
          )}
        </p>

        <div className="grid sm:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'Subscription Tier', 'فئة الاشتراك')}</div>
            <div className="font-mono font-semibold mt-1">{lic?.tier ?? data?.company?.subscriptionTier ?? 'ENTERPRISE'}</div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'License Status', 'حالة الترخيص')}</div>
            <div className={`font-mono font-semibold mt-1 ${(lic?.status ?? data?.company?.licenseStatus) === 'ACTIVE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {lic?.status ?? data?.company?.licenseStatus ?? 'ACTIVE'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'Validation Mode', 'وضع التحقق')}</div>
            <div className="font-semibold mt-1">{licenseModeLabel}</div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'PC Device ID', 'معرّف الجهاز')}</div>
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="font-mono font-semibold truncate">{lic?.deviceId ?? '—'}</span>
              {lic?.deviceId && (
                <button
                  type="button"
                  onClick={handleCopyDeviceId}
                  title={tr(lang, 'Copy Device ID', 'نسخ معرّف الجهاز')}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                >
                  {copiedDevice ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Optional Signed Offline Key Activation */}
        <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium">
            <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{tr(lang, 'Offline License Key Activation (Optional)', 'تفعيل مفتاح ترخيص موقّع دون إنترنت (اختياري)')}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              dir="ltr"
              placeholder="VIV1.<payload>.<signature>"
              className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-mono"
            />
            <button
              type="button"
              disabled={!licenseInput.trim() || activateSignedKey.isPending}
              onClick={() => activateSignedKey.mutate({ mode: 'SIGNED_KEY', licenseKey: licenseInput.trim() })}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium"
            >
              {tr(lang, 'Activate Offline Key', 'تفعيل المفتاح محلياً')}
            </button>
            <button
              type="button"
              disabled={activateSignedKey.isPending}
              onClick={() => activateSignedKey.mutate({ mode: 'STANDALONE' })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {tr(lang, 'Use Local Standalone Mode', 'استخدام الترخيص المحلي المستقل')}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <div className="text-xs font-medium mb-2">{tr(lang, 'Registered Company Tenants', 'الشركات المسجلة في النظام')}</div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {(data?.companies ?? []).map((c) => (
              <div key={c.id} className="px-4 py-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <div>
                    <div className="font-medium">{lang === 'ar' ? (c.nameAr || c.name) : c.name}</div>
                    <div className="font-mono text-slate-400">{c.slug} · {c.timezone}</div>
                  </div>
                </div>
                {c.id === data?.company?.id ? (
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">{tr(lang, 'Current Tenant', 'الشركة النشطة')}</span>
                ) : (
                  <button
                    onClick={() => switchCompany.mutate(c.id)}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {tr(lang, 'Switch Tenant', 'التبديل لهذه الشركة')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
