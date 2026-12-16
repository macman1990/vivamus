import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, tr } from '../lib/formatters';

export function ShiftAssignmentsPage() {
  const { lang } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    employeeId: '',
    shiftId: '',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveTo: '',
    isTemporary: false,
  });

  const { data: shiftData } = useQuery({
    queryKey: ['shifts'],
    queryFn: () =>
      apiFetch<{
        shifts: Array<{ id: number; name: string; nameAr?: string | null; startTime: string; endTime: string }>;
        assignments: Array<{
          id: number;
          employeeId: number;
          employeeCode: string;
          employeeName: string;
          employeeNameAr?: string;
          shiftName: string;
          shiftNameAr?: string;
          shiftStartTime: string;
          shiftEndTime: string;
          effectiveFrom: string;
          effectiveTo: string | null;
          isTemporary: boolean;
        }>;
      }>('/api/shifts'),
  });

  const { data: empData } = useQuery({
    queryKey: ['employees'],
    queryFn: () =>
      apiFetch<{ employees: Array<{ id: number; employeeCode: string; fullName: string; fullNameAr?: string | null }> }>('/api/employees'),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/shift-assignments', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: Number(form.employeeId),
          shiftId: Number(form.shiftId),
          effectiveFrom: form.effectiveFrom,
          effectiveTo: form.effectiveTo || null,
          isTemporary: form.isTemporary,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/shift-assignments/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shifts'] }),
  });

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-semibold">{tr(lang, 'Assign Shift to Employee', 'تعيين وردية لموظف')}</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <select
            value={form.employeeId}
            onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">{tr(lang, 'Select Employee', 'اختر الموظف')}</option>
            {(empData?.employees ?? []).map((e) => (
              <option key={e.id} value={String(e.id)}>
                {e.employeeCode} · {lang === 'ar' ? (e.fullNameAr || e.fullName) : e.fullName}
              </option>
            ))}
          </select>
          <select
            value={form.shiftId}
            onChange={(e) => setForm({ ...form, shiftId: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">{tr(lang, 'Select Shift', 'اختر الوردية')}</option>
            {(shiftData?.shifts ?? []).map((s) => (
              <option key={s.id} value={String(s.id)}>
                {lang === 'ar' ? (s.nameAr || s.name) : s.name} ({s.startTime}–{s.endTime})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={form.effectiveFrom}
            onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
          />
          <input
            type="date"
            value={form.effectiveTo}
            onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })}
            placeholder={tr(lang, 'End date (optional)', 'تاريخ الانتهاء (اختياري)')}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
          />
          <button
            disabled={!form.employeeId || !form.shiftId || assignMutation.isPending}
            onClick={() => assignMutation.mutate()}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Assign', 'تعيين')}</span>
          </button>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <input
            type="checkbox"
            checked={form.isTemporary}
            onChange={(e) => setForm({ ...form, isTemporary: e.target.checked })}
          />
          <span>{tr(lang, 'Mark as temporary shift rotation', 'تعيين كوردية مناوبة مؤقتة')}</span>
        </label>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Employee', 'الموظف')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Shift', 'الوردية')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Hours', 'الساعات')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Effective From', 'تاريخ السريان')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Type', 'النوع')}</th>
                <th className="text-end px-4 py-3 font-medium">{dict.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(shiftData?.assignments ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-400">{dict.common.noData}</td>
                </tr>
              ) : (
                (shiftData?.assignments ?? []).map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium">{lang === 'ar' ? (a.employeeNameAr || a.employeeName) : a.employeeName}</div>
                      <div className="text-xs font-mono text-slate-400">{a.employeeCode}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">{lang === 'ar' ? (a.shiftNameAr || a.shiftName) : a.shiftName}</td>
                    <td className="px-4 py-3 font-mono text-xs" dir="ltr">{a.shiftStartTime} – {a.shiftEndTime}</td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {formatDateLocalized(a.effectiveFrom, lang)}
                      {a.effectiveTo ? ` ← ${formatDateLocalized(a.effectiveTo, lang)}` : ''}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {a.isTemporary ? tr(lang, 'Temporary', 'مؤقتة') : tr(lang, 'Permanent', 'دائمة')}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        onClick={() => deleteMutation.mutate(a.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                        title={dict.common.delete}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
