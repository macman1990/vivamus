import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, tr } from '../lib/formatters';
import { StatusText } from '../components/StatusText';

interface LeaveReq {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  employeeNameAr?: string;
  leaveTypeName: string;
  leaveTypeNameAr?: string;
  startDate: string;
  endDate: string;
  totalDays: string;
  reason: string;
  status: string;
}

export function LeavesPage() {
  const { lang, user } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'requests' | 'balances'>('requests');
  const [form, setForm] = useState({
    employeeId: '',
    leaveTypeId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [formError, setFormError] = useState('');

  const { data } = useQuery({
    queryKey: ['leaves'],
    queryFn: () =>
      apiFetch<{
        leaveTypes: Array<{ id: number; name: string; nameAr?: string | null; defaultAnnualDays: number }>;
        requests: LeaveReq[];
        balances: Array<{
          id: number;
          employeeCode: string;
          employeeName: string;
          employeeNameAr?: string;
          leaveTypeName: string;
          leaveTypeNameAr?: string;
          initialDays: string;
          usedDays: string;
          remainingDays: number;
        }>;
      }>('/api/leaves'),
  });

  const { data: empData } = useQuery({
    queryKey: ['employees'],
    enabled: user?.role !== 'EMPLOYEE',
    queryFn: () =>
      apiFetch<{ employees: Array<{ id: number; employeeCode: string; fullName: string; fullNameAr?: string | null }> }>('/api/employees'),
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/leaves/requests', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: form.employeeId ? Number(form.employeeId) : undefined,
          leaveTypeId: Number(form.leaveTypeId || data?.leaveTypes[0]?.id),
          startDate: form.startDate,
          endDate: form.endDate,
          reason: form.reason,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setForm({ ...form, reason: '' });
      setFormError('');
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : tr(lang, 'Request failed', 'فشل إرسال الطلب')),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      apiFetch(`/api/leaves/requests/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const canReview = user?.role === 'SUPER_ADMIN' || user?.role === 'HR_MANAGER' || user?.role === 'SUPERVISOR';

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-semibold">{tr(lang, 'Submit Leave Request', 'تقديم طلب إجازة')}</h3>
        {formError && (
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
            {formError}
          </div>
        )}
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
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
            value={form.leaveTypeId}
            onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            {(data?.leaveTypes ?? []).map((lt) => (
              <option key={lt.id} value={String(lt.id)}>
                {lang === 'ar' ? (lt.nameAr || lt.name) : lt.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={form.startDate}
            onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
          />
          <input
            type="date"
            value={form.endDate}
            onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
          />
          <input
            placeholder={tr(lang, 'Reason for leave', 'سبب الإجازة')}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>
        <button
          disabled={form.reason.trim().length < 3 || submitMutation.isPending}
          onClick={() => submitMutation.mutate()}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{tr(lang, 'Submit Leave Request', 'إرسال الطلب')}</span>
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        <button
          onClick={() => setTab('requests')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${tab === 'requests' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}
        >
          {tr(lang, 'Leave Requests', 'طلبات الإجازات')}
        </button>
        <button
          onClick={() => setTab('balances')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${tab === 'balances' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}
        >
          {tr(lang, 'Leave Balances', 'أرصدة الإجازات')}
        </button>
      </div>

      {tab === 'requests' ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Employee', 'الموظف')}</th>
                  <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Type', 'النوع')}</th>
                  <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Period', 'الفترة')}</th>
                  <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Days', 'الأيام')}</th>
                  <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Reason', 'السبب')}</th>
                  <th className="text-start px-4 py-3 font-medium">{dict.common.status}</th>
                  <th className="text-end px-4 py-3 font-medium">{dict.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.requests ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-400">{dict.common.noData}</td>
                  </tr>
                ) : (
                  data!.requests.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-medium">{lang === 'ar' ? (r.employeeNameAr || r.employeeName) : r.employeeName}</div>
                        <div className="text-xs font-mono text-slate-400">{r.employeeCode}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">{lang === 'ar' ? (r.leaveTypeNameAr || r.leaveTypeName) : r.leaveTypeName}</td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {formatDateLocalized(r.startDate, lang)} – {formatDateLocalized(r.endDate, lang)}
                      </td>
                      <td className="px-4 py-3 text-end font-mono text-xs">{r.totalDays}</td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">{r.reason}</td>
                      <td className="px-4 py-3"><StatusText status={r.status} /></td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {r.status === 'PENDING' && canReview && (
                            <>
                              <button
                                onClick={() => reviewMutation.mutate({ id: r.id, status: 'APPROVED' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-xs hover:bg-emerald-700"
                              >
                                <Check className="w-3 h-3" /> {dict.common.approve}
                              </button>
                              <button
                                onClick={() => reviewMutation.mutate({ id: r.id, status: 'REJECTED' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white text-xs hover:bg-rose-700"
                              >
                                <X className="w-3 h-3" /> {dict.common.reject}
                              </button>
                            </>
                          )}
                          {r.status === 'PENDING' && user?.role === 'EMPLOYEE' && (
                            <button
                              onClick={() => reviewMutation.mutate({ id: r.id, status: 'CANCELLED' })}
                              className="text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                            >
                              {dict.common.cancel}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Employee', 'الموظف')}</th>
                  <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Leave Type', 'نوع الإجازة')}</th>
                  <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Initial', 'الرصيد السنوي')}</th>
                  <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Used', 'المستخدم')}</th>
                  <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Remaining', 'المتبقي')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.balances ?? []).map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      <span className="font-medium">{lang === 'ar' ? (b.employeeNameAr || b.employeeName) : b.employeeName}</span>{' '}
                      <span className="font-mono text-xs text-slate-400">({b.employeeCode})</span>
                    </td>
                    <td className="px-4 py-2.5 text-xs">{lang === 'ar' ? (b.leaveTypeNameAr || b.leaveTypeName) : b.leaveTypeName}</td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs">{b.initialDays}</td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs text-amber-600 dark:text-amber-400">{b.usedDays}</td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">{b.remainingDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
