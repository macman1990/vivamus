import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Moon, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { shiftTypeLabel, tr } from '../lib/formatters';

interface ShiftItem {
  id: number;
  name: string;
  nameAr: string | null;
  shiftType: string;
  startTime: string;
  endTime: string;
  isOvernight: boolean;
  breakMinutes: number;
  graceMinutes: number;
  expectedHours: string;
  overtimeEnabled: boolean;
  overtimeStartAfterMinutes: number;
  applicableDays: number[];
  color: string;
}

export function ShiftsPage() {
  const { lang } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: '',
    nameAr: '',
    shiftType: 'FIXED',
    startTime: '09:00',
    endTime: '17:00',
    breakMinutes: 60,
    graceMinutes: 15,
    expectedHours: 7,
    overtimeEnabled: true,
    overtimeStartAfterMinutes: 30,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['shifts'],
    queryFn: () => apiFetch<{ shifts: ShiftItem[] }>('/api/shifts'),
  });

  const createShift = useMutation({
    mutationFn: () => apiFetch('/api/shifts', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
      setForm({
        name: '',
        nameAr: '',
        shiftType: 'FIXED',
        startTime: '09:00',
        endTime: '17:00',
        breakMinutes: 60,
        graceMinutes: 15,
        expectedHours: 7,
        overtimeEnabled: true,
        overtimeStartAfterMinutes: 30,
      });
    },
  });

  const deleteShift = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/shifts/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shifts'] }),
  });

  const isOvernightPreview = form.endTime <= form.startTime;

  return (
    <div className="grid lg:grid-cols-3 gap-6">
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 h-fit">
        <h3 className="text-sm font-semibold">{tr(lang, 'Create Work Shift', 'إنشاء وردية عمل')}</h3>
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Shift Name (English)', 'اسم الوردية (بالإنجليزية)')}</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={tr(lang, 'Night Operations Shift', 'وردية التشغيل المسائية')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Shift Name (Arabic)', 'اسم الوردية (بالعربية)')}</label>
            <input
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              dir="rtl"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">{tr(lang, 'Shift Type', 'نوع الوردية')}</label>
            <select
              value={form.shiftType}
              onChange={(e) => setForm({ ...form, shiftType: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="FIXED">{shiftTypeLabel('FIXED', lang)}</option>
              <option value="ROTATING">{shiftTypeLabel('ROTATING', lang)}</option>
              <option value="FLEXIBLE">{shiftTypeLabel('FLEXIBLE', lang)}</option>
              <option value="CUSTOM">{shiftTypeLabel('CUSTOM', lang)}</option>
            </select>
            {form.shiftType === 'FLEXIBLE' && (
              <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-1">
                {tr(
                  lang,
                  'Flexible mode waives fixed arrival tardiness and evaluates total net working hours against Net Hrs.',
                  'الوردية المرنة تُلغي غرامة التأخير الصباحي وتقيس الالتزام بناءً على إجمالي ساعات العمل المطلوبة يومياً.',
                )}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-medium mb-1">{tr(lang, 'Start Time', 'وقت البدء')}</label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{tr(lang, 'End Time', 'وقت الانتهاء')}</label>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
          </div>
          {isOvernightPreview && (
            <div className="flex items-center gap-1.5 text-violet-600 dark:text-violet-400">
              <Moon className="w-3.5 h-3.5" />
              <span>{tr(lang, 'Overnight shift (ends next calendar day)', 'وردية ليلية (تنتهي في اليوم التالي)')}</span>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-medium mb-1">{tr(lang, 'Break (m)', 'الراحة (د)')}</label>
              <input
                type="number"
                value={form.breakMinutes}
                onChange={(e) => setForm({ ...form, breakMinutes: Number(e.target.value) })}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{tr(lang, 'Grace (m)', 'السماح (د)')}</label>
              <input
                type="number"
                value={form.graceMinutes}
                onChange={(e) => setForm({ ...form, graceMinutes: Number(e.target.value) })}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{tr(lang, 'Net Hrs', 'صافي الساعات')}</label>
              <input
                type="number"
                step="0.25"
                value={form.expectedHours}
                onChange={(e) => setForm({ ...form, expectedHours: Number(e.target.value) })}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              checked={form.overtimeEnabled}
              onChange={(e) => setForm({ ...form, overtimeEnabled: e.target.checked })}
            />
            <span>
              {lang === 'ar'
                ? `احتساب العمل الإضافي بعد ${form.overtimeStartAfterMinutes} دقيقة`
                : `Enable overtime after ${form.overtimeStartAfterMinutes} min`}
            </span>
          </label>
          <button
            disabled={!form.name || createShift.isPending}
            onClick={() => createShift.mutate()}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Add Shift', 'إضافة الوردية')}</span>
          </button>
        </div>
      </div>

      <div className="lg:col-span-2 space-y-3">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-400">{dict.common.loading}</div>
        ) : (
          (data?.shifts ?? []).map((s) => (
            <div
              key={s.id}
              className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="font-semibold text-sm">{lang === 'ar' ? (s.nameAr || s.name) : s.name}</span>
                  {s.isOvernight && (
                    <span className="text-xs text-violet-600 dark:text-violet-400 inline-flex items-center gap-1">
                      <Moon className="w-3 h-3" /> {tr(lang, 'Overnight', 'ليلية')}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap gap-2">
                  <span dir="ltr">{s.startTime} – {s.endTime}</span>
                  <span>·</span>
                  <span>{shiftTypeLabel(s.shiftType, lang)}</span>
                  <span>·</span>
                  <span>{tr(lang, `Grace ${s.graceMinutes}m`, `سماح ${s.graceMinutes} د`)}</span>
                  <span>·</span>
                  <span>{tr(lang, `Break ${s.breakMinutes}m`, `راحة ${s.breakMinutes} د`)}</span>
                  <span>·</span>
                  <span>{tr(lang, `Expected ${s.expectedHours}h`, `المتوقع ${s.expectedHours} س`)}</span>
                </div>
              </div>
              <button
                onClick={() => deleteShift.mutate(s.id)}
                className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                title={tr(lang, 'Delete shift', 'حذف الوردية')}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
