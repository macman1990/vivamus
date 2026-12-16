import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, holidayTypeLabel, tr } from '../lib/formatters';

interface HolidayRow {
  id: number;
  name: string;
  nameAr: string | null;
  holidayDate: string;
  holidayType: string;
  departmentId: number | null;
  isRecurring: boolean;
}

export function HolidaysPage() {
  const { lang, user } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: '',
    nameAr: '',
    holidayDate: new Date().toISOString().slice(0, 10),
    holidayType: 'OFFICIAL',
    isRecurring: false,
  });

  const { data } = useQuery({
    queryKey: ['holidays'],
    queryFn: () => apiFetch<{ holidays: HolidayRow[] }>('/api/holidays'),
  });

  const createHoliday = useMutation({
    mutationFn: () => apiFetch('/api/holidays', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
      setForm({ ...form, name: '', nameAr: '' });
    },
  });

  const deleteHoliday = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/holidays/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['holidays'] }),
  });

  const canManage = user?.role === 'SUPER_ADMIN' || user?.role === 'HR_MANAGER';

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h3 className="text-sm font-semibold">{tr(lang, 'Add Official Holiday or Special Workday', 'إضافة عطلة رسمية أو يوم عمل خاص')}</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <input
              placeholder={tr(lang, 'Holiday Name (EN)', 'اسم العطلة (بالإنجليزية)')}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <input
              placeholder={tr(lang, 'Arabic Name', 'الاسم بالعربية')}
              dir="rtl"
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <input
              type="date"
              value={form.holidayDate}
              onChange={(e) => setForm({ ...form, holidayDate: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
            <select
              value={form.holidayType}
              onChange={(e) => setForm({ ...form, holidayType: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="OFFICIAL">{holidayTypeLabel('OFFICIAL', lang)}</option>
              <option value="COMPANY">{holidayTypeLabel('COMPANY', lang)}</option>
              <option value="SPECIAL_WORKDAY">{holidayTypeLabel('SPECIAL_WORKDAY', lang)}</option>
            </select>
          </div>
          <button
            disabled={!form.name || createHoliday.isPending}
            onClick={() => createHoliday.mutate()}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Add Calendar Entry', 'إضافة للتقويم')}</span>
          </button>
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
          {tr(lang, 'Company Holiday Calendar', 'تقويم العطلات الرسمية')}
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {(data?.holidays ?? []).length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-400">{dict.common.noData}</div>
          ) : (
            (data?.holidays ?? []).map((h) => (
              <div key={h.id} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div className="flex items-center gap-3">
                  <CalendarDays className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <div>
                    <div className="text-sm font-medium">{lang === 'ar' ? (h.nameAr || h.name) : h.name}</div>
                    <div className="text-xs text-slate-400 font-mono">
                      {formatDateLocalized(h.holidayDate, lang)} · {holidayTypeLabel(h.holidayType, lang)}
                    </div>
                  </div>
                </div>
                {canManage && (
                  <button
                    onClick={() => deleteHoliday.mutate(h.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    title={dict.common.delete}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
