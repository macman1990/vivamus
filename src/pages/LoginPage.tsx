import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  KeyRound,
  LogIn,
  LogOut,
  MonitorSmartphone,
  Moon,
  Shield,
  Sun,
  User,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { publicFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { tr } from '../lib/formatters';
import { enqueueOfflinePunch } from '../lib/offlineQueue';
import { StatusText, formatIsoTime } from '../components/StatusText';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface KioskLookupData {
  employee: {
    id: number;
    companyId: number;
    employeeCode: string;
    fullName: string;
    fullNameAr: string | null;
    avatarUrl: string | null;
  };
  companyName: string;
  companyNameAr?: string;
  timezone: string;
  workDate: string;
  shift: { name: string; nameAr?: string | null; startTime: string; endTime: string } | null;
  todayRecord: {
    id: number;
    checkInAt: string | null;
    checkOutAt: string | null;
    status: string;
  } | null;
}

export function LoginPage({
  onAuthenticated,
  googleSsoEnabled = false,
}: {
  onAuthenticated: () => void;
  googleSsoEnabled?: boolean;
}) {
  const { lang, setLang, theme, setTheme, setSessionToken, isOnline, setOfflineQueueCount } = useAppStore();
  const dict = t(lang);

  const [tab, setTab] = useState<'employee' | 'admin' | 'kiosk'>('employee');
  const [employeeCode, setEmployeeCode] = useState('');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Kiosk state
  const [nowClock, setNowClock] = useState(() => new Date());
  const [kioskData, setKioskData] = useState<KioskLookupData | null>(null);
  const [kioskSuccess, setKioskSuccess] = useState('');

  useEffect(() => {
    const id = setInterval(() => setNowClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const handleEmployeeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await publicFetch<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'employee_pin',
          employeeCode: employeeCode.trim().toUpperCase(),
          secret: pin,
        }),
      });
      setSessionToken(res.token, 'session');
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr(lang, 'Sign-in failed', 'تعذر تسجيل الدخول'));
    } finally {
      setLoading(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await publicFetch<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'email_password',
          email: email.trim(),
          secret: password,
        }),
      });
      setSessionToken(res.token, 'session');
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr(lang, 'Sign-in failed', 'تعذر تسجيل الدخول'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
      setSessionToken(null, 'firebase');
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr(lang, 'Google Sign-In failed', 'تعذر الدخول عبر Google'));
    } finally {
      setLoading(false);
    }
  };

  const handleKioskLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setKioskSuccess('');
    setLoading(true);
    try {
      const data = await publicFetch<KioskLookupData>('/api/kiosk/lookup', {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: employeeCode.trim().toUpperCase(),
          pin,
        }),
      });
      setKioskData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr(lang, 'Employee lookup failed', 'تعذر التحقق من الموظف'));
    } finally {
      setLoading(false);
    }
  };

  const handleKioskPunch = async (action: 'CHECK_IN' | 'CHECK_OUT') => {
    if (!kioskData) return;
    setError('');
    setLoading(true);
    const txId = `kiosk-${kioskData.employee.employeeCode}-${Date.now()}`;
    const nowIso = new Date().toISOString();

    if (!isOnline) {
      const q = enqueueOfflinePunch({
        clientTxId: txId,
        employeeCode: kioskData.employee.employeeCode,
        pin,
        action,
        timestampIso: nowIso,
        mode: 'KIOSK',
      });
      setOfflineQueueCount(q.length);
      setKioskSuccess(
        tr(
          lang,
          'Saved offline. Will synchronize automatically when connection restores.',
          'تم حفظ الحركة محلياً وسيتم إرسالها تلقائياً عند عودة الاتصال.',
        ),
      );
      setLoading(false);
      return;
    }

    try {
      await publicFetch('/api/kiosk/punch', {
        method: 'POST',
        body: JSON.stringify({
          companyId: kioskData.employee.companyId,
          employeeCode: kioskData.employee.employeeCode,
          pin,
          action,
          clientTxId: txId,
          timestampIso: nowIso,
        }),
      });
      const updated = await publicFetch<KioskLookupData>('/api/kiosk/lookup', {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: kioskData.employee.employeeCode,
          pin,
        }),
      });
      setKioskData(updated);
      setKioskSuccess(
        action === 'CHECK_IN'
          ? tr(lang, 'Check-in recorded successfully', 'تم تسجيل الحضور بنجاح')
          : tr(lang, 'Check-out recorded successfully', 'تم تسجيل الانصراف بنجاح'),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : tr(lang, 'Punch failed', 'تعذر تسجيل الحركة'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Architectural Panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-10 bg-slate-950 text-white overflow-hidden">
        <img
          src="/src/assets/images/vivamus_brand_banner_1797430066022.jpg"
          alt="Vivamus enterprise headquarters"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-slate-950/40" />

        <div className="relative z-10 flex items-center justify-between">
          <div>
            <div className="text-xl font-semibold tracking-tight">{dict.brand}</div>
            <div className="text-xs text-slate-300 mt-1">{dict.tagline}</div>
          </div>
        </div>

        <div className="relative z-10 max-w-md flex flex-col gap-4">
          <h2 className="text-3xl font-semibold leading-tight" style={{ textWrap: 'balance' }}>
            {tr(
              lang,
              'Enterprise attendance, shift scheduling, and payroll-ready analytics.',
              'إدارة الحضور والورديات والتقارير الشهرية بدقة مؤسسية',
            )}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            {tr(
              lang,
              'Centralized multi-workstation workforce operations with overnight shift calculations, leave approvals, offline queuing, and Excel/PDF reporting.',
              'نظام موحد يدعم تسجيل الحضور الفوري، حساب الساعات والورديات الليلية، طلبات الإجازات والأذونات، والتصدير المعتمد.',
            )}
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span>{tr(lang, 'Local & Cloud Database', 'قاعدة بيانات محلية وسحابية')}</span>
            <span aria-hidden="true">·</span>
            <span>{tr(lang, 'Offline Sync Ready', 'يعمل بدون إنترنت')}</span>
            <span aria-hidden="true">·</span>
            <span>{tr(lang, 'RBAC Protected', 'صلاحيات محمية')}</span>
          </div>
        </div>
      </div>

      {/* Authentication & Kiosk Workspace */}
      <div className="flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between gap-4">
          <div className="lg:hidden font-semibold text-base text-slate-900 dark:text-white">
            {dict.brand}
          </div>
          <div className="flex items-center gap-2 ms-auto">
            <PWAInstallButton />
            <button
              onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {lang === 'en' ? 'عربي' : 'English'}
            </button>
            <button
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={tr(lang, 'Toggle theme', 'تغيير المظهر')}
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span>{theme === 'light' ? dict.common.darkMode : dict.common.lightMode}</span>
            </button>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-8">
          <div className="mb-6">
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
              {tab === 'kiosk'
                ? dict.kiosk.title
                : tr(lang, 'Sign in to Vivamus Attendance', 'تسجيل الدخول إلى النظام')}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {tab === 'kiosk'
                ? dict.kiosk.subtitle
                : tr(lang, 'Choose your portal login or shared kiosk terminal', 'اختر طريقة الدخول المناسبة لحسابك')}
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg mb-6">
            <button
              onClick={() => { setTab('employee'); setError(''); setKioskData(null); }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                tab === 'employee'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Employee', 'الموظف')}</span>
            </button>
            <button
              onClick={() => { setTab('admin'); setError(''); setKioskData(null); }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                tab === 'admin'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Admin / HR', 'الإدارة')}</span>
            </button>
            <button
              onClick={() => { setTab('kiosk'); setError(''); setKioskData(null); }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                tab === 'kiosk'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MonitorSmartphone className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Kiosk', 'جهاز الحضور')}</span>
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {tab === 'employee' && (
            <form onSubmit={handleEmployeeLogin} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr(lang, 'Employee ID (e.g. VIV-1003)', 'الرقم الوظيفي (مثال: VIV-1003)')}
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  placeholder="VIV-1003"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {dict.kiosk.pin}
                </label>
                <input
                  type="password"
                  required
                  dir="ltr"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <LogIn className="w-4 h-4 rtl:rotate-180" />
                <span>{loading ? dict.common.loading : tr(lang, 'Sign In with Employee ID', 'دخول الموظف')}</span>
              </button>
            </form>
          )}

          {tab === 'admin' && (
            <div className="flex flex-col gap-4">
              {googleSsoEnabled ? (
                <>
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <KeyRound className="w-4 h-4 text-blue-600" />
                    <span>{tr(lang, 'Continue with Google SSO', 'تسجيل الدخول عبر Google SSO')}</span>
                  </button>

                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                    <span>{tr(lang, 'or email & password', 'أو بالبريد الإلكتروني وكلمة المرور')}</span>
                    <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                  </div>
                </>
              ) : (
                <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                  {tr(
                    lang,
                    'Google SSO is disabled by local deployment security policy. Sign in with your provisioned administrator email and password.',
                    'الدخول عبر Google SSO معطّل وفقاً لسياسة الأمان المحلية. يرجى تسجيل الدخول بالبريد الإلكتروني وكلمة المرور.',
                  )}
                </div>
              )}

              <form onSubmit={handleAdminLogin} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr(lang, 'Work Email', 'البريد الإلكتروني للعمل')}
                  </label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@vivamus.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {tr(lang, 'Password', 'كلمة المرور')}
                  </label>
                  <input
                    type="password"
                    required
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <span>{loading ? dict.common.loading : tr(lang, 'Sign In as Administrator', 'دخول الإدارة')}</span>
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>
              </form>
            </div>
          )}

          {tab === 'kiosk' && (
            <div className="flex flex-col gap-4">
              <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {nowClock.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </div>
                  <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5" dir="ltr">
                    {nowClock.toLocaleTimeString('en-GB', { hour12: false })}
                  </div>
                </div>
                <Clock className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>

              {kioskSuccess && (
                <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{kioskSuccess}</span>
                </div>
              )}

              {!kioskData ? (
                <form onSubmit={handleKioskLookup} className="flex flex-col gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {dict.kiosk.employeeId}
                    </label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={employeeCode}
                      onChange={(e) => setEmployeeCode(e.target.value)}
                      placeholder="VIV-1001"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {dict.kiosk.pin}
                    </label>
                    <input
                      type="password"
                      required
                      dir="ltr"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder="••••"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-sm font-medium transition-colors"
                  >
                    {loading ? dict.common.loading : dict.kiosk.lookup}
                  </button>
                </form>
              ) : (
                <div className="p-5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-base font-semibold text-slate-900 dark:text-white">
                        {lang === 'ar' ? (kioskData.employee.fullNameAr || kioskData.employee.fullName) : kioskData.employee.fullName}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {kioskData.employee.employeeCode} · {lang === 'ar' ? (kioskData.shift?.nameAr || kioskData.shift?.name || 'الوردية الافتراضية') : (kioskData.shift?.name ?? 'Standard Shift')}
                      </div>
                    </div>
                    <StatusText status={kioskData.todayRecord?.status ?? 'ABSENT'} />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">{tr(lang, 'Check-In', 'وقت الحضور')}</span>
                      <span className="font-mono font-semibold text-sm text-slate-900 dark:text-white">
                        {formatIsoTime(kioskData.todayRecord?.checkInAt, kioskData.timezone, lang)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">{tr(lang, 'Check-Out', 'وقت الانصراف')}</span>
                      <span className="font-mono font-semibold text-sm text-slate-900 dark:text-white">
                        {formatIsoTime(kioskData.todayRecord?.checkOutAt, kioskData.timezone, lang)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 pt-2">
                    {!kioskData.todayRecord?.checkInAt && (
                      <button
                        onClick={() => handleKioskPunch('CHECK_IN')}
                        disabled={loading}
                        className="w-full py-3 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
                      >
                        <LogIn className="w-4 h-4" />
                        <span>{dict.kiosk.checkIn}</span>
                      </button>
                    )}
                    {kioskData.todayRecord?.checkInAt && !kioskData.todayRecord?.checkOutAt && (
                      <button
                        onClick={() => handleKioskPunch('CHECK_OUT')}
                        disabled={loading}
                        className="w-full py-3 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>{dict.kiosk.checkOut}</span>
                      </button>
                    )}
                    {kioskData.todayRecord?.checkInAt && kioskData.todayRecord?.checkOutAt && (
                      <div className="text-center text-xs font-medium text-emerald-600 dark:text-emerald-400 py-2">
                        {dict.kiosk.alreadyDone}
                      </div>
                    )}
                    <button
                      onClick={() => {
                        setKioskData(null);
                        setEmployeeCode('');
                        setPin('');
                        setKioskSuccess('');
                      }}
                      className="w-full py-2 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      {tr(lang, 'Switch Employee', 'موظف آخر')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>{dict.brand} · v1.0.0</span>
          <span>{dict.tagline}</span>
        </div>
      </div>
    </div>
  );
}
