import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { roleLabel, tr } from '../lib/formatters';
import { RoleLabel } from '../components/StatusText';

interface UserRow {
  id: number;
  email: string;
  displayName: string;
  role: string;
  supervisorDepartmentId: number | null;
  isActive: boolean;
  lastLoginAt: string | null;
}

export function UsersPage() {
  const { lang } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    displayName: '',
    email: '',
    role: 'HR_MANAGER',
    password: '',
    supervisorDepartmentId: '',
  });

  const { data } = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<{ users: UserRow[] }>('/api/users'),
  });

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => apiFetch<{ departments: Array<{ id: number; name: string; nameAr?: string | null }> }>('/api/departments'),
  });

  const createUser = useMutation({
    mutationFn: () =>
      apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          supervisorDepartmentId: form.supervisorDepartmentId ? Number(form.supervisorDepartmentId) : null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setForm({ displayName: '', email: '', role: 'HR_MANAGER', password: '', supervisorDepartmentId: '' });
    },
  });

  const toggleActive = useMutation({
    mutationFn: (u: UserRow) =>
      apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: number; role: string }) =>
      apiFetch(`/api/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h3 className="text-sm font-semibold">{tr(lang, 'Create Administrative or Supervisor User', 'إنشاء مستخدم إداري أو مشرف قسم')}</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <input
            placeholder={tr(lang, 'Full Name', 'الاسم الكامل')}
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <input
            type="email"
            placeholder={tr(lang, 'Work Email', 'البريد الإلكتروني للعمل')}
            dir="ltr"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="SUPER_ADMIN">{roleLabel('SUPER_ADMIN', lang)}</option>
            <option value="HR_MANAGER">{roleLabel('HR_MANAGER', lang)}</option>
            <option value="SUPERVISOR">{roleLabel('SUPERVISOR', lang)}</option>
            <option value="EMPLOYEE">{roleLabel('EMPLOYEE', lang)}</option>
          </select>
          <select
            value={form.supervisorDepartmentId}
            onChange={(e) => setForm({ ...form, supervisorDepartmentId: e.target.value })}
            disabled={form.role !== 'SUPERVISOR'}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-40"
          >
            <option value="">{tr(lang, 'Supervisor Dept (optional)', 'قسم المشرف (اختياري)')}</option>
            {(deptData?.departments ?? []).map((d) => (
              <option key={d.id} value={String(d.id)}>
                {lang === 'ar' ? (d.nameAr || d.name) : d.name}
              </option>
            ))}
          </select>
          <input
            type="password"
            placeholder={tr(lang, 'Password (min 6)', 'كلمة المرور (6 أحرف فأكثر)')}
            dir="ltr"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>
        <button
          disabled={!form.displayName || !form.email || form.password.length < 6 || createUser.isPending}
          onClick={() => createUser.mutate()}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{tr(lang, 'Create User', 'إنشاء المستخدم')}</span>
        </button>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'User', 'المستخدم')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Email', 'البريد الإلكتروني')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Role', 'الدور الوظيفي')}</th>
                <th className="text-start px-4 py-3 font-medium">{dict.common.status}</th>
                <th className="text-end px-4 py-3 font-medium">{dict.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.users ?? []).map((u) => (
                <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-medium">{u.displayName}</td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-500 dark:text-slate-400" dir="ltr">{u.email}</td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      onChange={(e) => changeRole.mutate({ id: u.id, role: e.target.value })}
                      className="px-2 py-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
                    >
                      <option value="SUPER_ADMIN">{roleLabel('SUPER_ADMIN', lang)}</option>
                      <option value="HR_MANAGER">{roleLabel('HR_MANAGER', lang)}</option>
                      <option value="SUPERVISOR">{roleLabel('SUPERVISOR', lang)}</option>
                      <option value="EMPLOYEE">{roleLabel('EMPLOYEE', lang)}</option>
                    </select>
                    <div className="mt-1"><RoleLabel role={u.role} /></div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className={u.isActive ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-rose-600 dark:text-rose-400 font-medium'}>
                      {u.isActive ? tr(lang, 'Active', 'نشط') : tr(lang, 'Disabled', 'معطّل')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-end">
                    <button
                      onClick={() => toggleActive.mutate(u)}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {u.isActive ? tr(lang, 'Disable', 'تعطيل') : tr(lang, 'Enable', 'تفعيل')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
