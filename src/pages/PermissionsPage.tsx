import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, permissionTypeLabel, tr } from '../lib/formatters';
import { StatusText } from '../components/StatusText';

interface PermRow {
  id: number;
  employeeCode: string;
  employeeName: string;
  employeeNameAr?: string;
  permissionDate: string;
  permissionType: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  reason: string;
  status: string;
}

export function PermissionsPage() {
  const { lang, user } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    employeeId: '',
    permissionDate: new Date().toISOString().slice(0, 10),
    permissionType: 'PERSONAL',
    startTime: '09:00',
    endTime: '10:30',
    reason: '',
  });
  const [error, setError] = useState('');

  const { data } = useQuery({
    queryKey: ['permissions'],
    queryFn: () => apiFetch<{ permissions: PermRow[] }>('/api/permissions'),
  });

  const { data: empData } = useQuery({
    queryKey: ['employees'],
    enabled: user?.role !== 'EMPLOYEE',
    queryFn: () =>
      apiFetch<{ employees: Array<{ id: number; employeeCode: string; fullName: string; fullNameAr?: string | null }> }>('/api/employees'),
  });

  const createPerm = useMutation({
    mutationFn: () =>
      apiFetch('/api/permissions', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          employeeId: form.employeeId ? Number(form.employeeId) : undefined,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['permissions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setForm({ ...form, reason: '' });
      setError('');
    },
    onError: (err) => setError(err instanceof Error ? err.message : tr(lang, 'Failed to submit', 'تعذر إرسال الطلب')),
  });

  const reviewPerm = useMutation({
    mutationFn: ({ id, status }: { id: number; status: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/api/permissions/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['permissions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const canReview = user?.role === 'SUPER_ADMIN' || user?.role === 'HR_MANAGER' || user?.role === 'SUPERVISOR';

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-semibold">{tr(lang, 'Request Short Permission', 'طلب إذن خروج / تأخير مؤقت')}</h3>
        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          {user?.role !== 'EMPLOYEE' && (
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
          )}
          <select
            value={form.permissionType}
            onChange={(e) => setForm({ ...form, permissionType: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="PERSONAL">{permissionTypeLabel('PERSONAL', lang)}</option>
            <option value="MEDICAL">{permissionTypeLabel('MEDICAL', lang)}</option>
            <option value="LATE_ARRIVAL">{permissionTypeLabel('LATE_ARRIVAL', lang)}</option>
            <option value="EARLY_DEPARTURE">{permissionTypeLabel('EARLY_DEPARTURE', lang)}</option>
            <option value="WORK_ERRAND">{permissionTypeLabel('WORK_ERRAND', lang)}</option>
          </select>
          <input
            type="date"
            value={form.permissionDate}
            onChange={(e) => setForm({ ...form, permissionDate: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
          />
          <input
            type="time"
            value={form.startTime}
            onChange={(e) => setForm({ ...form, startTime: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
          />
          <input
            type="time"
            value={form.endTime}
            onChange={(e) => setForm({ ...form, endTime: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
          />
          <input
            placeholder={tr(lang, 'Reason', 'سبب الإذن')}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>
        <button
          disabled={form.reason.trim().length < 3 || createPerm.isPending}
          onClick={() => createPerm.mutate()}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{tr(lang, 'Submit Permission', 'إرسال طلب الإذن')}</span>
        </button>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Employee', 'الموظف')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Type', 'نوع الإذن')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Date', 'التاريخ')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Window', 'الفترة الزمنية')}</th>
                <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Duration', 'المدة')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Reason', 'السبب')}</th>
                <th className="text-start px-4 py-3 font-medium">{dict.common.status}</th>
                {canReview && <th className="text-end px-4 py-3 font-medium">{dict.common.actions}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.permissions ?? []).length === 0 ? (
                <tr>
                  <td colSpan={canReview ? 8 : 7} className="px-4 py-8 text-center text-xs text-slate-400">
                    {dict.common.noData}
                  </td>
                </tr>
              ) : (
                (data?.permissions ?? []).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium">{lang === 'ar' ? (p.employeeNameAr || p.employeeName) : p.employeeName}</div>
                      <div className="text-xs font-mono text-slate-400">{p.employeeCode}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{permissionTypeLabel(p.permissionType, lang)}</td>
                    <td className="px-4 py-3 font-mono text-xs">{formatDateLocalized(p.permissionDate, lang)}</td>
                    <td className="px-4 py-3 font-mono text-xs" dir="ltr">{p.startTime} – {p.endTime}</td>
                    <td className="px-4 py-3 text-end font-mono text-xs">
                      {p.durationMinutes} {tr(lang, 'm', 'د')}
                    </td>
                    <td className="px-4 py-3 text-xs max-w-xs truncate">{p.reason}</td>
                    <td className="px-4 py-3"><StatusText status={p.status} /></td>
                    {canReview && (
                      <td className="px-4 py-3 text-end">
                        {p.status === 'PENDING' && (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => reviewPerm.mutate({ id: p.id, status: 'APPROVED' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-xs hover:bg-emerald-700"
                            >
                              <Check className="w-3 h-3" /> {dict.common.approve}
                            </button>
                            <button
                              onClick={() => reviewPerm.mutate({ id: p.id, status: 'REJECTED' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white text-xs hover:bg-rose-700"
                            >
                              <X className="w-3 h-3" /> {dict.common.reject}
                            </button>
                          </div>
                        )}
                      </td>
                    )}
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
