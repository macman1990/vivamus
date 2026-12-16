import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { tr } from '../lib/formatters';

interface DeptItem {
  id: number;
  name: string;
  nameAr: string | null;
  code: string;
  description: string | null;
  employeeCount: number;
}

interface PosItem {
  id: number;
  departmentId: number | null;
  title: string;
  titleAr: string | null;
  level: string | null;
}

export function DepartmentsPage() {
  const { lang } = useAppStore();
  const queryClient = useQueryClient();
  const [deptForm, setDeptForm] = useState({ name: '', nameAr: '', code: '', description: '' });
  const [posForm, setPosForm] = useState({ title: '', titleAr: '', departmentId: '', level: 'Mid' });

  const { data } = useQuery({
    queryKey: ['departments'],
    queryFn: () => apiFetch<{ departments: DeptItem[]; positions: PosItem[] }>('/api/departments'),
  });

  const addDept = useMutation({
    mutationFn: () => apiFetch('/api/departments', { method: 'POST', body: JSON.stringify(deptForm) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setDeptForm({ name: '', nameAr: '', code: '', description: '' });
    },
  });

  const delDept = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/departments/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['departments'] }),
  });

  const addPos = useMutation({
    mutationFn: () =>
      apiFetch('/api/positions', {
        method: 'POST',
        body: JSON.stringify({
          ...posForm,
          departmentId: posForm.departmentId ? Number(posForm.departmentId) : null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setPosForm({ title: '', titleAr: '', departmentId: '', level: 'Mid' });
    },
  });

  const delPos = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/positions/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['departments'] }),
  });

  const deptMap = new Map(
    (data?.departments ?? []).map((d) => [d.id, lang === 'ar' ? (d.nameAr || d.name) : d.name]),
  );

  const levelLabels: Record<string, { en: string; ar: string }> = {
    Junior: { en: 'Junior', ar: 'مبتدئ' },
    Mid: { en: 'Mid', ar: 'متوسط الخبرة' },
    Senior: { en: 'Senior', ar: 'أول / خبير' },
    Lead: { en: 'Lead', ar: 'قائد فريق' },
    Manager: { en: 'Manager', ar: 'مدير' },
    Director: { en: 'Director', ar: 'مدير إدارة' },
  };

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      {/* Departments */}
      <div className="space-y-4">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-semibold">{tr(lang, 'Add Department', 'إضافة قسم جديد')}</h3>
          <div className="grid sm:grid-cols-3 gap-2.5 text-xs">
            <input
              placeholder={tr(lang, 'Department Name (EN)', 'اسم القسم (بالإنجليزية)')}
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <input
              placeholder={tr(lang, 'Arabic Name', 'الاسم بالعربية')}
              dir="rtl"
              value={deptForm.nameAr}
              onChange={(e) => setDeptForm({ ...deptForm, nameAr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <input
              placeholder={tr(lang, 'Code (e.g. FIN)', 'الرمز (مثل FIN)')}
              dir="ltr"
              value={deptForm.code}
              onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value.toUpperCase() })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
          <button
            disabled={!deptForm.name || !deptForm.code || addDept.isPending}
            onClick={() => addDept.mutate()}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Create Department', 'إنشاء القسم')}</span>
          </button>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
            {tr(lang, 'Departments', 'الأقسام')} ({data?.departments.length ?? 0})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.departments ?? []).map((d) => (
              <div key={d.id} className="px-5 py-3 flex items-center justify-between text-sm hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div>
                  <div className="font-medium">
                    {lang === 'ar' ? (d.nameAr || d.name) : d.name}{' '}
                    <span className="font-mono text-xs text-slate-400">· {d.code}</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    {d.employeeCount} {tr(lang, 'active employees', 'موظف نشط')}
                  </div>
                </div>
                <button
                  onClick={() => delDept.mutate(d.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  title={tr(lang, 'Delete department', 'حذف القسم')}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Positions */}
      <div className="space-y-4">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-semibold">{tr(lang, 'Add Job Position', 'إضافة مسمى وظيفي')}</h3>
          <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
            <input
              placeholder={tr(lang, 'Job Title (EN)', 'المسمى الوظيفي (بالإنجليزية)')}
              value={posForm.title}
              onChange={(e) => setPosForm({ ...posForm, title: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <input
              placeholder={tr(lang, 'Arabic Title', 'المسمى بالعربية')}
              dir="rtl"
              value={posForm.titleAr}
              onChange={(e) => setPosForm({ ...posForm, titleAr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <select
              value={posForm.departmentId}
              onChange={(e) => setPosForm({ ...posForm, departmentId: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="">{tr(lang, 'Any Department', 'كافة الأقسام')}</option>
              {(data?.departments ?? []).map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {lang === 'ar' ? (d.nameAr || d.name) : d.name}
                </option>
              ))}
            </select>
            <select
              value={posForm.level}
              onChange={(e) => setPosForm({ ...posForm, level: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {Object.entries(levelLabels).map(([val, lbl]) => (
                <option key={val} value={val}>{lang === 'ar' ? lbl.ar : lbl.en}</option>
              ))}
            </select>
          </div>
          <button
            disabled={!posForm.title || addPos.isPending}
            onClick={() => addPos.mutate()}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Create Position', 'إنشاء الوظيفة')}</span>
          </button>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
            {tr(lang, 'Job Positions', 'المسميات الوظيفية')} ({data?.positions.length ?? 0})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.positions ?? []).map((p) => {
              const lvl = p.level && levelLabels[p.level]
                ? (lang === 'ar' ? levelLabels[p.level].ar : levelLabels[p.level].en)
                : (p.level ?? tr(lang, 'Standard', 'قياسي'));
              return (
                <div key={p.id} className="px-5 py-3 flex items-center justify-between text-sm hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <div>
                    <div className="font-medium">{lang === 'ar' ? (p.titleAr || p.title) : p.title}</div>
                    <div className="text-xs text-slate-400">
                      {p.departmentId ? deptMap.get(p.departmentId) : tr(lang, 'Company-wide', 'على مستوى الشركة')} · {lvl}
                    </div>
                  </div>
                  <button
                    onClick={() => delPos.mutate(p.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                    title={tr(lang, 'Delete position', 'حذف الوظيفة')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
