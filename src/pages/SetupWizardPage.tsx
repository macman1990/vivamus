import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, Clock, Globe, Moon, Shield, Sun, Users } from 'lucide-react';
import { publicFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { tr } from '../lib/formatters';

const DAYS = [
  { id: 0, en: 'Sun', ar: 'الأحد' },
  { id: 1, en: 'Mon', ar: 'الإثنين' },
  { id: 2, en: 'Tue', ar: 'الثلاثاء' },
  { id: 3, en: 'Wed', ar: 'الأربعاء' },
  { id: 4, en: 'Thu', ar: 'الخميس' },
  { id: 5, en: 'Fri', ar: 'الجمعة' },
  { id: 6, en: 'Sat', ar: 'السبت' },
];

export function SetupWizardPage({ onCompleted }: { onCompleted: () => void }) {
  const { lang, setLang, theme, setTheme, setSessionToken } = useAppStore();
  const dict = t(lang);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    companyName: 'Vivamus Corporation',
    companyNameAr: 'شركة فيفاموس',
    companyEmail: 'hr@vivamus.com',
    companyPhone: '+20 2 2400 1000',
    companyAddress: 'Cairo Business Park, New Cairo, Egypt',
    adminName: 'Vivamus Administrator',
    adminEmail: 'admin@vivamus.com',
    adminPassword: '',
    workingDays: [0, 1, 2, 3, 4],
    standardDailyHours: 8,
    defaultGraceMinutes: 15,
    defaultBreakMinutes: 60,
    timezone: 'Africa/Cairo',
    departmentName: 'Operations',
    departmentNameAr: 'العمليات',
    departmentCode: 'OPS',
    shiftName: 'Morning Shift',
    shiftNameAr: 'الوردية الصباحية',
    shiftStartTime: '09:00',
    shiftEndTime: '17:00',
    loadDemoData: true,
  });

  const toggleDay = (dayId: number) => {
    setForm((prev) => {
      const exists = prev.workingDays.includes(dayId);
      const next = exists ? prev.workingDays.filter((d) => d !== dayId) : [...prev.workingDays, dayId];
      return { ...prev, workingDays: next.length > 0 ? next.sort() : prev.workingDays };
    });
  };

  const handleFinish = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await publicFetch<{ token: string | null }>('/api/setup/initialize', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (res.token) {
        setSessionToken(res.token, 'session');
      }
      onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr(lang, 'Setup failed', 'فشل إتمام التهيئة'));
    } finally {
      setLoading(false);
    }
  };

  const stepLabels = [
    tr(lang, 'Welcome', 'مرحباً'),
    tr(lang, 'Company Profile', 'بيانات الشركة'),
    tr(lang, 'Administrator', 'حساب المدير'),
    tr(lang, 'Working Days', 'أيام العمل'),
    tr(lang, 'Working Hours', 'ساعات العمل'),
    tr(lang, 'Timezone', 'المنطقة الزمنية'),
    tr(lang, 'First Department', 'القسم الأول'),
    tr(lang, 'First Shift', 'الوردية الأولى'),
    tr(lang, 'Finish Setup', 'إنهاء التثبيت'),
  ];

  const inputCls =
    'w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center py-10 px-4">
      <div className="max-w-3xl w-full mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Progress Header */}
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
              {tr(lang, `Step ${step} of 9`, `الخطوة ${step} من 9`)} · {stepLabels[step - 1]}
            </div>
            <h1 className="text-lg font-semibold mt-0.5">
              {tr(lang, 'Vivamus Attendance — First-Time Setup', 'فيفاموس للحضور — معالج الإعداد الأولي')}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {lang === 'en' ? 'عربي' : 'EN'}
            </button>
            <button
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label={dict.common.theme}
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="h-1 bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full bg-blue-600 transition-all duration-200"
            style={{ width: `${(step / 9) * 100}%` }}
          />
        </div>

        <div className="p-6 sm:p-8 min-h-[340px]">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Building2 className="w-6 h-6" />
              </div>
              <h2 className="text-2xl font-semibold">
                {tr(lang, 'Welcome to Vivamus Attendance', 'مرحباً بك في نظام فيفاموس للحضور')}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {tr(
                  lang,
                  'This guided wizard configures your organization profile, database attendance rules, default work schedule, and initial administrative account. You can change any of these policies later from Company Settings.',
                  'يرشدك هذا المعالج لإعداد ملف شركتك وقواعد الحضور وجدول العمل الافتراضي وحساب المدير العام. يمكنك تعديل جميع هذه الإعدادات لاحقاً من إعدادات الشركة.',
                )}
              </p>
              <div className="grid sm:grid-cols-3 gap-3 pt-4">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <Shield className="w-4 h-4 text-blue-600 mb-2" />
                  <div className="text-xs font-semibold">{tr(lang, 'Role-Based Security', 'أمان مبني على الصلاحيات')}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {tr(lang, 'Super Admin, HR, Supervisors & Employee portal', 'مدير أعلى، موارد بشرية، مشرفون وبوابة موظف')}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <Clock className="w-4 h-4 text-blue-600 mb-2" />
                  <div className="text-xs font-semibold">{tr(lang, 'Overnight & Flexible Shifts', 'ورديات ليلية ومرنة')}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {tr(lang, 'Grace periods, breaks, and overtime calculation', 'فترات سماح، استراحات، وحساب العمل الإضافي')}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <Users className="w-4 h-4 text-blue-600 mb-2" />
                  <div className="text-xs font-semibold">{tr(lang, 'Multi-Tenant & Offline', 'متعدد الشركات ويعمل محلياً')}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {tr(lang, 'Works offline via SQLite or synced via PostgreSQL', 'يعمل محلياً عبر SQLite أو سحابياً عبر PostgreSQL')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{tr(lang, 'Create Company Profile', 'إنشاء ملف الشركة')}</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Company Name (English)', 'اسم الشركة (بالإنجليزية)')}</label>
                  <input
                    dir="ltr"
                    value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Company Name (Arabic)', 'اسم الشركة (بالعربية)')}</label>
                  <input
                    value={form.companyNameAr}
                    onChange={(e) => setForm({ ...form, companyNameAr: e.target.value })}
                    dir="rtl"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Contact Email', 'البريد الإلكتروني الرسمي')}</label>
                  <input
                    dir="ltr"
                    value={form.companyEmail}
                    onChange={(e) => setForm({ ...form, companyEmail: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Phone Number', 'رقم الهاتف')}</label>
                  <input
                    dir="ltr"
                    value={form.companyPhone}
                    onChange={(e) => setForm({ ...form, companyPhone: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{tr(lang, 'Headquarters Address', 'عنوان المقر الرئيسي')}</label>
                <input
                  value={form.companyAddress}
                  onChange={(e) => setForm({ ...form, companyAddress: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{tr(lang, 'Configure Administrator Account', 'إعداد حساب المدير العام')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  lang,
                  'Create the primary Super Admin account. You can sign in with this email/password or via Google SSO.',
                  'أنشئ حساب مدير النظام الأعلى. يمكنك تسجيل الدخول باستخدام هذا البريد وكلمة المرور أو عبر Google SSO.',
                )}
              </p>
              <div className="flex flex-col gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Administrator Full Name', 'الاسم الكامل للمدير')}</label>
                  <input
                    value={form.adminName}
                    onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Administrator Email', 'البريد الإلكتروني للمدير')}</label>
                  <input
                    type="email"
                    dir="ltr"
                    value={form.adminEmail}
                    onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Administrator Password (min 6 chars)', 'كلمة مرور المدير (6 أحرف على الأقل)')}</label>
                  <input
                    type="password"
                    dir="ltr"
                    value={form.adminPassword}
                    onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                    placeholder={tr(lang, 'Choose a strong administrator password', 'اختر كلمة مرور قوية للمدير')}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{tr(lang, 'Set Company Working Days', 'تحديد أيام العمل الرسمية')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  lang,
                  'Select standard weekly working days. Unselected days are treated as weekly days off and will not be counted as absences.',
                  'حدد أيام العمل الأسبوعية المعتمدة. الأيام غير المحددة تُعامل كإجازة أسبوعية ولا تُحتسب غياباً.',
                )}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 pt-2">
                {DAYS.map((d) => {
                  const active = form.workingDays.includes(d.id);
                  return (
                    <button
                      type="button"
                      key={d.id}
                      onClick={() => toggleDay(d.id)}
                      className={`py-3 px-2 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {lang === 'ar' ? d.ar : d.en}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{tr(lang, 'Configure Default Working Hours', 'تحديد ساعات العمل الافتراضية')}</h2>
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Standard Daily Hours', 'ساعات العمل اليومية')}</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    dir="ltr"
                    value={form.standardDailyHours}
                    onChange={(e) => setForm({ ...form, standardDailyHours: Number(e.target.value) })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Default Grace Period (min)', 'فترة السماح (دقيقة)')}</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    dir="ltr"
                    value={form.defaultGraceMinutes}
                    onChange={(e) => setForm({ ...form, defaultGraceMinutes: Number(e.target.value) })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Default Break (min)', 'فترة الاستراحة (دقيقة)')}</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    dir="ltr"
                    value={form.defaultBreakMinutes}
                    onChange={(e) => setForm({ ...form, defaultBreakMinutes: Number(e.target.value) })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-blue-600" />
                <h2 className="text-lg font-semibold">{tr(lang, 'Configure Company Timezone', 'تحديد المنطقة الزمنية للشركة')}</h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  lang,
                  'All attendance timestamps, late calculations, and overnight shifts are evaluated safely using this IANA timezone.',
                  'تُحسب جميع أوقات الحضور والتأخير والورديات الليلية بدقة وفقاً لهذه المنطقة الزمنية.',
                )}
              </p>
              <select
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                className={inputCls}
              >
                <option value="Africa/Cairo">{tr(lang, 'Africa/Cairo (UTC+02:00 / EET)', 'القاهرة — Africa/Cairo')}</option>
                <option value="Asia/Riyadh">{tr(lang, 'Asia/Riyadh (UTC+03:00)', 'الرياض — Asia/Riyadh')}</option>
                <option value="Asia/Dubai">{tr(lang, 'Asia/Dubai (UTC+04:00)', 'دبي — Asia/Dubai')}</option>
                <option value="Europe/London">{tr(lang, 'Europe/London (GMT/BST)', 'لندن — Europe/London')}</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
          )}

          {step === 7 && (
            <div className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{tr(lang, 'Create First Department', 'إنشاء القسم الأول')}</h2>
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Department Name (EN)', 'اسم القسم (إنجليزي)')}</label>
                  <input
                    dir="ltr"
                    value={form.departmentName}
                    onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Department Name (Arabic)', 'اسم القسم (عربي)')}</label>
                  <input
                    value={form.departmentNameAr}
                    onChange={(e) => setForm({ ...form, departmentNameAr: e.target.value })}
                    dir="rtl"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Code', 'الرمز')}</label>
                  <input
                    dir="ltr"
                    value={form.departmentCode}
                    onChange={(e) => setForm({ ...form, departmentCode: e.target.value.toUpperCase() })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 8 && (
            <div className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{tr(lang, 'Create First Shift', 'إنشاء الوردية الأولى')}</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Shift Name (EN)', 'اسم الوردية (إنجليزي)')}</label>
                  <input
                    dir="ltr"
                    value={form.shiftName}
                    onChange={(e) => setForm({ ...form, shiftName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Shift Name (Arabic)', 'اسم الوردية (عربي)')}</label>
                  <input
                    value={form.shiftNameAr}
                    onChange={(e) => setForm({ ...form, shiftNameAr: e.target.value })}
                    dir="rtl"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'Start Time', 'وقت البدء')}</label>
                  <input
                    type="time"
                    value={form.shiftStartTime}
                    onChange={(e) => setForm({ ...form, shiftStartTime: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{tr(lang, 'End Time', 'وقت الانتهاء')}</label>
                  <input
                    type="time"
                    value={form.shiftEndTime}
                    onChange={(e) => setForm({ ...form, shiftEndTime: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 9 && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'Ready to Launch Vivamus Attendance', 'النظام جاهز للتشغيل')}
                </h2>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs flex flex-col gap-1.5">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tr(lang, 'Company:', 'الشركة:')}</span>{' '}
                  <strong>{lang === 'ar' ? (form.companyNameAr || form.companyName) : form.companyName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tr(lang, 'Administrator:', 'المدير:')}</span>{' '}
                  <strong>{form.adminName} ({form.adminEmail})</strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tr(lang, 'Timezone:', 'المنطقة الزمنية:')}</span>{' '}
                  <strong className="font-mono">{form.timezone}</strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tr(lang, 'Department & Shift:', 'القسم والوردية:')}</span>{' '}
                  <strong>
                    {lang === 'ar' ? (form.departmentNameAr || form.departmentName) : form.departmentName} ·{' '}
                    {lang === 'ar' ? (form.shiftNameAr || form.shiftName) : form.shiftName} ({form.shiftStartTime} – {form.shiftEndTime})
                  </strong>
                </div>
              </div>
              <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.loadDemoData}
                  onChange={(e) => setForm({ ...form, loadDemoData: e.target.checked })}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <div className="font-medium text-slate-900 dark:text-white">
                    {tr(
                      lang,
                      'Include sample Vivamus evaluation employees & attendance (PIN: 1234)',
                      'إدراج موظفين وسجلات حضور تجريبية للتجربة (الرمز السري: 1234)',
                    )}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {tr(
                      lang,
                      'Recommended for testing. Can be permanently removed with one click in System Settings before production go-live.',
                      'موصى به للتجربة. يمكن حذفه بنقرة واحدة من إعدادات النظام قبل التشغيل الفعلي.',
                    )}
                  </div>
                </div>
              </label>
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <button
            type="button"
            disabled={step === 1 || loading}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium flex items-center gap-1.5 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{tr(lang, 'Back', 'السابق')}</span>
          </button>

          {step < 9 ? (
            <button
              type="button"
              onClick={() => {
                if (step === 3 && (!form.adminPassword || form.adminPassword.length < 6)) {
                  setError(
                    tr(
                      lang,
                      'Please enter an administrator password of at least 6 characters.',
                      'يرجى إدخال كلمة مرور للمدير لا تقل عن 6 أحرف.',
                    ),
                  );
                  return;
                }
                setError('');
                setStep((s) => Math.min(9, s + 1));
              }}
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5"
            >
              <span>{tr(lang, 'Continue', 'متابعة')}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          ) : (
            <button
              type="button"
              disabled={loading}
              onClick={handleFinish}
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {loading
                  ? tr(lang, 'Initializing Database...', 'جاري تهيئة قاعدة البيانات...')
                  : tr(lang, 'Finish Setup & Open Dashboard', 'إنهاء الإعداد وفتح لوحة التحكم')}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
