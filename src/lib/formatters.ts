import type { Lang } from './i18n';

export function tr(lang: Lang, en: string, ar: string): string {
  return lang === 'ar' ? ar : en;
}

export function roleLabel(role: string, lang: Lang): string {
  const map: Record<string, { en: string; ar: string }> = {
    SUPER_ADMIN: { en: 'Super Admin', ar: 'مدير النظام الأعلى' },
    HR_MANAGER: { en: 'HR Manager', ar: 'مدير الموارد البشرية' },
    SUPERVISOR: { en: 'Supervisor', ar: 'مشرف قسم' },
    EMPLOYEE: { en: 'Employee', ar: 'موظف' },
  };
  const found = map[role];
  if (!found) return role;
  return lang === 'ar' ? found.ar : found.en;
}

export function permissionTypeLabel(type: string, lang: Lang): string {
  const map: Record<string, { en: string; ar: string }> = {
    PERSONAL: { en: 'Personal Permission', ar: 'إذن شخصي' },
    MEDICAL: { en: 'Medical Appointment', ar: 'موعد طبي' },
    LATE_ARRIVAL: { en: 'Late Arrival Permission', ar: 'إذن تأخير صباحي' },
    EARLY_DEPARTURE: { en: 'Early Departure Permission', ar: 'إذن انصراف مبكر' },
    WORK_ERRAND: { en: 'Temporary Work Absence', ar: 'مأمورية عمل مؤقتة' },
  };
  const found = map[type];
  return found ? (lang === 'ar' ? found.ar : found.en) : type.replace(/_/g, ' ');
}

export function holidayTypeLabel(type: string, lang: Lang): string {
  const map: Record<string, { en: string; ar: string }> = {
    OFFICIAL: { en: 'Official Holiday', ar: 'عطلة رسمية' },
    COMPANY: { en: 'Company Holiday', ar: 'عطلة الشركة' },
    SPECIAL_WORKDAY: { en: 'Special Working Day', ar: 'يوم عمل خاص' },
  };
  const found = map[type];
  return found ? (lang === 'ar' ? found.ar : found.en) : type.replace(/_/g, ' ');
}

export function shiftTypeLabel(type: string, lang: Lang): string {
  const map: Record<string, { en: string; ar: string }> = {
    FIXED: { en: 'Fixed', ar: 'ثابتة' },
    ROTATING: { en: 'Rotating', ar: 'متناوبة' },
    FLEXIBLE: { en: 'Flexible', ar: 'مرنة' },
    CUSTOM: { en: 'Custom Weekly', ar: 'أسبوعية مخصصة' },
  };
  const found = map[type];
  return found ? (lang === 'ar' ? found.ar : found.en) : type;
}

export function syncSourceLabel(source: string, lang: Lang): string {
  const map: Record<string, { en: string; ar: string }> = {
    ONLINE: { en: 'Online Portal', ar: 'البوابة المباشرة' },
    KIOSK: { en: 'Kiosk Terminal', ar: 'جهاز الحضور' },
    OFFLINE_SYNC: { en: 'Offline Sync', ar: 'مزامنة محلية' },
    MANUAL: { en: 'Manual Override', ar: 'تعديل يدوي' },
  };
  const found = map[source];
  return found ? (lang === 'ar' ? found.ar : found.en) : source;
}

export function formatMonthName(month: number, lang: Lang): string {
  const dt = new Date(Date.UTC(2026, month - 1, 1));
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'long',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDateLocalized(dateStr: string, lang: Lang): string {
  if (!dateStr) return '—';
  const dt = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDateTimeLocalized(
  iso: string | Date | null | undefined,
  lang: Lang,
  timeZone?: string,
): string {
  if (!iso) return '—';
  const dt = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: timeZone || 'Africa/Cairo',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: lang === 'ar',
  }).format(dt);
}

export function formatTimeLocalized(
  iso: string | Date | null | undefined,
  lang: Lang,
  timeZone?: string,
): string {
  if (!iso) return '—';
  const dt = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    timeZone: timeZone || 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: lang === 'ar',
  }).format(dt);
}

export function formatDurationLocalized(minutes: number, lang: Lang): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (lang === 'ar') {
    return `${String(h).padStart(2, '0')} س ${String(m).padStart(2, '0')} د`;
  }
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

export function getChartTooltipStyle(theme: 'light' | 'dark') {
  return {
    contentStyle: {
      backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
      borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
      borderRadius: '0.5rem',
      color: theme === 'dark' ? '#f1f5f9' : '#0f172a',
      fontSize: '12px',
    },
    itemStyle: {
      color: theme === 'dark' ? '#e2e8f0' : '#0f172a',
    },
    labelStyle: {
      color: theme === 'dark' ? '#94a3b8' : '#475569',
      marginBottom: '4px',
    },
  };
}
