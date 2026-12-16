import React from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  MinusCircle,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDurationLocalized, formatTimeLocalized, roleLabel } from '../lib/formatters';

export function StatusText({ status }: { status: string }) {
  const lang = useAppStore((s) => s.lang);
  const dict = t(lang);
  const label = (dict.statuses as Record<string, string>)[status] ?? status;

  switch (status) {
    case 'PRESENT':
    case 'APPROVED':
    case 'ACTIVE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    case 'LATE':
    case 'EARLY_LEAVE':
    case 'PENDING':
    case 'INCOMPLETE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    case 'ABSENT':
    case 'REJECTED':
    case 'SUSPENDED':
    case 'TERMINATED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    case 'OVERTIME':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    case 'ON_LEAVE':
    case 'LEAVE':
    case 'PERMISSION':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 dark:text-violet-400 whitespace-nowrap">
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    case 'HOLIDAY':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
          <MinusCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
  }
}

export function formatMinutesAsHours(minutes: number, lang?: 'en' | 'ar'): string {
  const activeLang = lang ?? useAppStore.getState().lang;
  return formatDurationLocalized(minutes, activeLang);
}

export function formatIsoTime(
  iso: string | Date | null | undefined,
  timeZone?: string,
  lang?: 'en' | 'ar',
): string {
  const activeLang = lang ?? useAppStore.getState().lang;
  return formatTimeLocalized(iso, activeLang, timeZone);
}

export function RoleLabel({ role }: { role: string }) {
  const lang = useAppStore((s) => s.lang);
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
      <ShieldAlert className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
      <span>{roleLabel(role, lang)}</span>
    </span>
  );
}
