import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Globe, Moon, Save, Sun } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { tr } from '../lib/formatters';

const DAYS = [
  { id: 0, en: 'Sun', ar: 'الأحد' },
  { id: 1, en: 'Mon', ar: 'الاثنين' },
  { id: 2, en: 'Tue', ar: 'الثلاثاء' },
  { id: 3, en: 'Wed', ar: 'الأربعاء' },
  { id: 4, en: 'Thu', ar: 'الخميس' },
  { id: 5, en: 'Fri', ar: 'الجمعة' },
  { id: 6, en: 'Sat', ar: 'السبت' },
];

export function CompanySettingsPage() {
  const { lang, setLang, theme, setTheme } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [savedMsg, setSavedMsg] = useState('');
  const [form, setForm] = useState({
    name: '',
    nameAr: '',
    email: '',
    phone: '',
    address: '',
    timezone: 'Africa/Cairo',
    workingDays: [0, 1, 2, 3, 4] as number[],
    standardDailyHours: 8,
    defaultGraceMinutes: 15,
    defaultBreakMinutes: 60,
    overtimeThresholdMinutes: 30,
    overtimeMultiplier: 1.5,
    maxMonthlyPermissionHours: 8,
    monthlyClosingDay: 28,
    requireReasonForCorrection: true,
    kioskEnabled: true,
  });

  const { data } = useQuery({
    queryKey: ['company-settings'],
    queryFn: () =>
      apiFetch<{
        company: Record<string, string | null>;
        settings: Record<string, unknown>;
      }>('/api/settings/company'),
  });

  useEffect(() => {
    if (data?.company && data?.settings) {
      setForm({
        name: data.company['name'] || '',
        nameAr: data.company['nameAr'] || '',
        email: data.company['email'] || '',
        phone: data.company['phone'] || '',
        address: data.company['address'] || '',
        timezone: data.company['timezone'] || 'Africa/Cairo',
        workingDays: (data.settings['workingDays'] as number[]) || [0, 1, 2, 3, 4],
        standardDailyHours: Number(data.settings['standardDailyHours'] ?? 8),
        defaultGraceMinutes: Number(data.settings['defaultGraceMinutes'] ?? 15),
        defaultBreakMinutes: Number(data.settings['defaultBreakMinutes'] ?? 60),
        overtimeThresholdMinutes: Number(data.settings['overtimeThresholdMinutes'] ?? 30),
        overtimeMultiplier: Number(data.settings['overtimeMultiplier'] ?? 1.5),
        maxMonthlyPermissionHours: Number(data.settings['maxMonthlyPermissionHours'] ?? 8),
        monthlyClosingDay: Number(data.settings['monthlyClosingDay'] ?? 28),
        requireReasonForCorrection: Boolean(data.settings['requireReasonForCorrection'] ?? true),
        kioskEnabled: Boolean(data.settings['kioskEnabled'] ?? true),
      });
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => apiFetch('/api/settings/company', { method: 'PATCH', body: JSON.stringify(form) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['company-settings'] });
      setSavedMsg(tr(lang, 'Company policies saved to database.', 'تم حفظ سياسات الشركة في قاعدة البيانات بنجاح.'));
    },
  });

  const toggleDay = (id: number) => {
    setForm((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(id)
        ? prev.workingDays.filter((d) => d !== id)
        : [...prev.workingDays, id].sort(),
    }));
  };

  return (
    <div className="max-w-4xl space-y-6">
      {savedMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* Interface Appearance & Language Preference */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-semibold">{tr(lang, 'Interface Theme & Language', 'مظهر الواجهة ولغة العرض')}</h3>
        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-2 text-slate-600 dark:text-slate-300">{dict.common.theme}</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`flex-1 py-2.5 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  theme === 'light'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Sun className="w-4 h-4" />
                <span>{dict.common.lightMode}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`flex-1 py-2.5 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  theme === 'dark'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Moon className="w-4 h-4" />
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
                className={`flex-1 py-2.5 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  lang === 'en'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>English (LTR)</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`flex-1 py-2.5 px-3 rounded-lg border flex items-center justify-center gap-2 font-medium transition-colors ${
                  lang === 'ar'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>العربية (RTL)</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
        <h3 className="text-sm font-semibold">{tr(lang, 'Company Profile & Localization', 'ملف الشركة والمنطقة الزمنية')}</h3>
        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Company Name (English)', 'اسم الشركة (بالإنجليزية)')}</label>
            <input
              value={form.name}
              dir="ltr"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Company Name (Arabic)', 'اسم الشركة (بالعربية)')}</label>
            <input
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              dir="rtl"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Contact Email', 'البريد الإلكتروني للتواصل')}</label>
            <input
              value={form.email}
              dir="ltr"
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Timezone', 'المنطقة الزمنية')}</label>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="Africa/Cairo">{tr(lang, 'Africa/Cairo (Egypt)', 'القاهرة (Africa/Cairo)')}</option>
              <option value="Asia/Riyadh">{tr(lang, 'Asia/Riyadh (Saudi Arabia)', 'الرياض (Asia/Riyadh)')}</option>
              <option value="Asia/Dubai">{tr(lang, 'Asia/Dubai (UAE)', 'دبي (Asia/Dubai)')}</option>
              <option value="Europe/London">{tr(lang, 'Europe/London (UK)', 'لندن (Europe/London)')}</option>
              <option value="UTC">UTC</option>
            </select>
          </div>
        </div>
      </div>

      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
        <h3 className="text-sm font-semibold">{tr(lang, 'Attendance, Overtime & Permission Policies', 'سياسات الحضور والعمل الإضافي والأذونات')}</h3>
        <div>
          <label className="block text-xs font-medium mb-2">{tr(lang, 'Standard Working Days', 'أيام العمل الأسبوعية المعتمدة')}</label>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d) => (
              <button
                type="button"
                key={d.id}
                onClick={() => toggleDay(d.id)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  form.workingDays.includes(d.id)
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                {lang === 'ar' ? d.ar : d.en}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Standard Daily Hours', 'ساعات العمل اليومية')}</label>
            <input
              type="number"
              step="0.5"
              value={form.standardDailyHours}
              onChange={(e) => setForm({ ...form, standardDailyHours: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Default Grace Period (min)', 'فترة السماح للتأخير (دقيقة)')}</label>
            <input
              type="number"
              value={form.defaultGraceMinutes}
              onChange={(e) => setForm({ ...form, defaultGraceMinutes: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Default Break (min)', 'مدة الاستراحة (دقيقة)')}</label>
            <input
              type="number"
              value={form.defaultBreakMinutes}
              onChange={(e) => setForm({ ...form, defaultBreakMinutes: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Overtime Threshold (min)', 'حد احتساب الإضافي (دقيقة)')}</label>
            <input
              type="number"
              value={form.overtimeThresholdMinutes}
              onChange={(e) => setForm({ ...form, overtimeThresholdMinutes: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Max Monthly Permissions (h)', 'الحد الشهري للأذونات (ساعة)')}</label>
            <input
              type="number"
              value={form.maxMonthlyPermissionHours}
              onChange={(e) => setForm({ ...form, maxMonthlyPermissionHours: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Monthly Closing Day', 'يوم الإغلاق الشهري')}</label>
            <input
              type="number"
              min={1}
              max={31}
              value={form.monthlyClosingDay}
              onChange={(e) => setForm({ ...form, monthlyClosingDay: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
        </div>

        <button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>{tr(lang, 'Save Company Settings', 'حفظ إعدادات الشركة')}</span>
        </button>
      </div>
    </div>
  );
}
