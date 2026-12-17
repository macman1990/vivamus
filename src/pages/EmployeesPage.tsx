import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ExcelJS from 'exceljs';
import { Archive, ChevronLeft, ChevronRight, Download, Plus, RotateCcw, Search, Upload, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, tr } from '../lib/formatters';
import { StatusText } from '../components/StatusText';

export interface EmployeeRow {
  id: number;
  employeeCode: string;
  fullName: string;
  fullNameAr: string | null;
  phone: string | null;
  email: string | null;
  departmentId: number | null;
  departmentName: string;
  departmentNameAr?: string;
  positionId: number | null;
  positionTitle: string;
  positionTitleAr?: string;
  shiftId: number | null;
  shiftName: string;
  shiftNameAr?: string;
  employmentType: string;
  hireDate: string;
  status: string;
  avatarUrl: string | null;
  notes: string | null;
}

export function EmployeesPage() {
  const { lang, user, openEmployeeProfile } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [showModal, setShowModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeRow | null>(null);
  const [formError, setFormError] = useState('');
  const [importNotice, setImportNotice] = useState('');

  const [form, setForm] = useState({
    employeeCode: '',
    fullName: '',
    fullNameAr: '',
    phone: '',
    email: '',
    departmentId: '' as string,
    positionId: '' as string,
    shiftId: '' as string,
    employmentType: 'FULL_TIME',
    hireDate: new Date().toISOString().slice(0, 10),
    status: 'ACTIVE',
    pin: '1234',
    notes: '',
  });

  const { data: empData, isLoading } = useQuery({
    queryKey: ['employees', page, search, deptFilter, statusFilter],
    queryFn: () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
        search,
        departmentId: deptFilter,
        status: statusFilter,
      });
      return apiFetch<{
        employees: EmployeeRow[];
        pagination?: { page: number; limit: number; total: number; totalPages: number };
      }>(`/api/employees?${qs.toString()}`);
    },
  });

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () =>
      apiFetch<{
        departments: Array<{ id: number; name: string; nameAr?: string | null }>;
        positions: Array<{ id: number; title: string; titleAr?: string | null; departmentId: number | null }>;
      }>('/api/departments'),
  });

  const { data: shiftData } = useQuery({
    queryKey: ['shifts'],
    queryFn: () => apiFetch<{ shifts: Array<{ id: number; name: string; nameAr?: string | null }> }>('/api/shifts'),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        positionId: form.positionId ? Number(form.positionId) : null,
        shiftId: form.shiftId ? Number(form.shiftId) : null,
      };
      if (editingEmp) {
        return apiFetch(`/api/employees/${editingEmp.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/employees', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowModal(false);
      setEditingEmp(null);
      setFormError('');
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : tr(lang, 'Save failed', 'تعذر الحفظ'));
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/employees/${id}/archive`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/employees/${id}/reactivate`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const canManage = user?.role === 'SUPER_ADMIN' || user?.role === 'HR_MANAGER';

  const employeesList = empData?.employees ?? [];
  const pagination = empData?.pagination ?? {
    page,
    limit: pageSize,
    total: employeesList.length,
    totalPages: 1,
  };

  const handleExportExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(tr(lang, 'Employees', 'الموظفون'), {
      views: [{ rightToLeft: lang === 'ar' }],
    });
    ws.columns = [
      { header: tr(lang, 'Employee ID', 'الرقم الوظيفي'), key: 'employeeCode', width: 15 },
      { header: tr(lang, 'Full Name (EN)', 'الاسم بالإنجليزية'), key: 'fullName', width: 25 },
      { header: tr(lang, 'Full Name (AR)', 'الاسم بالعربية'), key: 'fullNameAr', width: 25 },
      { header: tr(lang, 'Department', 'القسم'), key: 'departmentDisplay', width: 20 },
      { header: tr(lang, 'Position', 'المسمى الوظيفي'), key: 'positionDisplay', width: 22 },
      { header: tr(lang, 'Shift', 'الوردية'), key: 'shiftDisplay', width: 18 },
      { header: tr(lang, 'Hire Date', 'تاريخ التعيين'), key: 'hireDate', width: 14 },
      { header: tr(lang, 'Status', 'الحالة'), key: 'statusDisplay', width: 14 },
      { header: tr(lang, 'Email', 'البريد الإلكتروني'), key: 'email', width: 28 },
      { header: tr(lang, 'Phone', 'رقم الهاتف'), key: 'phone', width: 18 },
    ];
    for (const e of employeesList) {
      ws.addRow({
        ...e,
        departmentDisplay: lang === 'ar' ? (e.departmentNameAr || e.departmentName) : e.departmentName,
        positionDisplay: lang === 'ar' ? (e.positionTitleAr || e.positionTitle) : e.positionTitle,
        shiftDisplay: lang === 'ar' ? (e.shiftNameAr || e.shiftName) : e.shiftName,
        statusDisplay: (dict.statuses as Record<string, string>)[e.status] ?? e.status,
      });
    }
    ws.getRow(1).font = { bold: true };
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vivamus-employees-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows: Array<Record<string, string>> = [];
      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text();
        const parseCsvLine = (line: string): string[] => {
          const cells: string[] = [];
          let current = '';
          let inQuotes = false;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i]!;
            if (ch === '"') {
              if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
              } else {
                inQuotes = !inQuotes;
              }
            } else if (ch === ',' && !inQuotes) {
              cells.push(current.trim());
              current = '';
            } else {
              current += ch;
            }
          }
          cells.push(current.trim());
          return cells;
        };
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        for (let idx = 1; idx < lines.length; idx++) {
          const cols = parseCsvLine(lines[idx]!);
          const employeeCode = (cols[0] || '').trim();
          const fullName = (cols[1] || '').trim();
          if (employeeCode && fullName) {
            rows.push({
              employeeCode,
              fullName,
              fullNameAr: (cols[2] || '').trim(),
              department: (cols[3] || '').trim(),
              hireDate: (cols[4] || '').trim().slice(0, 10),
              email: (cols[5] || '').trim(),
              phone: (cols[6] || '').trim(),
            });
          }
        }
      } else {
        const wb = new ExcelJS.Workbook();
        const buffer = await file.arrayBuffer();
        await wb.xlsx.load(buffer);
        const ws = wb.worksheets[0];
        if (!ws) return;
        ws.eachRow((row, rowNumber) => {
          if (rowNumber === 1) return;
          const employeeCode = String(row.getCell(1).value ?? '').trim();
          const fullName = String(row.getCell(2).value ?? '').trim();
          if (employeeCode && fullName) {
            rows.push({
              employeeCode,
              fullName,
              fullNameAr: String(row.getCell(3).value ?? '').trim(),
              department: String(row.getCell(4).value ?? '').trim(),
              hireDate: String(row.getCell(7).value ?? '').trim().slice(0, 10),
              email: String(row.getCell(9).value ?? '').trim(),
              phone: String(row.getCell(10).value ?? '').trim(),
            });
          }
        });
      }

      const res = await apiFetch<{ imported: number; skipped: number }>('/api/employees/import', {
        method: 'POST',
        body: JSON.stringify({ employees: rows }),
      });
      setImportNotice(
        lang === 'ar'
          ? `تم استيراد ${res.imported} موظف (تم تخطي ${res.skipped}).`
          : `Imported ${res.imported} employees (${res.skipped} skipped).`,
      );
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    } catch (err) {
      setImportNotice(err instanceof Error ? err.message : tr(lang, 'Import failed', 'فشل استيراد الملف'));
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder={dict.common.search}
              className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
          >
            <option value="ALL">{dict.common.allDepartments}</option>
            {(deptData?.departments ?? []).map((d) => (
              <option key={d.id} value={String(d.id)}>
                {lang === 'ar' ? (d.nameAr || d.name) : d.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
          >
            <option value="ALL">{dict.common.allStatuses}</option>
            <option value="ACTIVE">{dict.statuses.ACTIVE}</option>
            <option value="ON_LEAVE">{dict.statuses.ON_LEAVE}</option>
            <option value="INACTIVE">{dict.statuses.INACTIVE}</option>
            <option value="SUSPENDED">{dict.statuses.SUSPENDED}</option>
            <option value="TERMINATED">{dict.statuses.TERMINATED}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{dict.common.exportExcel}</span>
          </button>
          {canManage && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Import Excel / CSV', 'استيراد Excel / CSV')}</span>
              </button>
              <button
                onClick={() => {
                  setEditingEmp(null);
                  setForm({
                    employeeCode: '',
                    fullName: '',
                    fullNameAr: '',
                    phone: '',
                    email: '',
                    departmentId: deptData?.departments[0]?.id ? String(deptData.departments[0].id) : '',
                    positionId: '',
                    shiftId: shiftData?.shifts[0]?.id ? String(shiftData.shifts[0].id) : '',
                    employmentType: 'FULL_TIME',
                    hireDate: new Date().toISOString().slice(0, 10),
                    status: 'ACTIVE',
                    pin: '1234',
                    notes: '',
                  });
                  setFormError('');
                  setShowModal(true);
                }}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Add Employee', 'إضافة موظف')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {importNotice && (
        <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-700 dark:text-blue-300 flex items-center justify-between">
          <span>{importNotice}</span>
          <button onClick={() => setImportNotice('')} className="text-xs underline">
            {tr(lang, 'Dismiss', 'إغلاق')}
          </button>
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Employee ID', 'الرقم الوظيفي')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Name', 'الاسم')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Department & Role', 'القسم والمسمى الوظيفي')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Shift', 'الوردية')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Hire Date', 'تاريخ التعيين')}</th>
                <th className="text-start px-4 py-3 font-medium">{dict.common.status}</th>
                {canManage && <th className="text-end px-4 py-3 font-medium">{dict.common.actions}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">{dict.common.loading}</td>
                </tr>
              ) : employeesList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">{dict.common.noData}</td>
                </tr>
              ) : (
                employeesList.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-blue-600 dark:text-blue-400">
                      <button onClick={() => openEmployeeProfile(emp.id)} className="hover:underline">
                        {emp.employeeCode}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => openEmployeeProfile(emp.id)} className="font-medium hover:text-blue-600 dark:hover:text-blue-400 text-start">
                        {lang === 'ar' ? (emp.fullNameAr || emp.fullName) : emp.fullName}
                      </button>
                      <div className="text-xs text-slate-400" dir="ltr">{emp.email || emp.phone || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-700 dark:text-slate-200">
                        {lang === 'ar' ? (emp.departmentNameAr || emp.departmentName) : emp.departmentName}
                      </div>
                      <div className="text-slate-400">
                        {lang === 'ar' ? (emp.positionTitleAr || emp.positionTitle) : emp.positionTitle}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {lang === 'ar' ? (emp.shiftNameAr || emp.shiftName) : emp.shiftName}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">{formatDateLocalized(emp.hireDate, lang)}</td>
                    <td className="px-4 py-3"><StatusText status={emp.status} /></td>
                    {canManage && (
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            onClick={() => {
                              setEditingEmp(emp);
                              setForm({
                                employeeCode: emp.employeeCode,
                                fullName: emp.fullName,
                                fullNameAr: emp.fullNameAr || '',
                                phone: emp.phone || '',
                                email: emp.email || '',
                                departmentId: emp.departmentId ? String(emp.departmentId) : '',
                                positionId: emp.positionId ? String(emp.positionId) : '',
                                shiftId: emp.shiftId ? String(emp.shiftId) : '',
                                employmentType: emp.employmentType,
                                hireDate: emp.hireDate,
                                status: emp.status,
                                pin: '',
                                notes: emp.notes || '',
                              });
                              setFormError('');
                              setShowModal(true);
                            }}
                            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {dict.common.edit}
                          </button>
                          {emp.status !== 'TERMINATED' ? (
                            <button
                              onClick={() => archiveMutation.mutate(emp.id)}
                              className="inline-flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400 hover:underline"
                              title={tr(lang, 'Archive employee (preserves attendance history)', 'أرشفة الموظف مع الاحتفاظ بسجل الحضور')}
                            >
                              <Archive className="w-3 h-3" />
                              <span>{tr(lang, 'Archive', 'أرشفة')}</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => reactivateMutation.mutate(emp.id)}
                              className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 hover:underline"
                              title={tr(lang, 'Reactivate archived employee', 'إعادة تفعيل الموظف')}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{tr(lang, 'Reactivate', 'إعادة تفعيل')}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span className="font-mono">
              {tr(lang, `Page ${pagination.page} of ${pagination.totalPages} (${pagination.total} total)`, `صفحة ${pagination.page} من ${pagination.totalPages} (${pagination.total})`)}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {editingEmp
                  ? tr(lang, `Edit Employee (${editingEmp.employeeCode})`, `تعديل بيانات الموظف (${editingEmp.employeeCode})`)
                  : tr(lang, 'Register New Employee', 'تسجيل موظف جديد')}
              </h3>
              <button onClick={() => setShowModal(false)} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Employee ID (auto if blank)', 'الرقم الوظيفي (تلقائي إذا ترك فارغاً)')}</label>
                <input
                  value={form.employeeCode}
                  onChange={(e) => setForm({ ...form, employeeCode: e.target.value.toUpperCase() })}
                  placeholder="VIV-1007"
                  dir="ltr"
                  disabled={Boolean(editingEmp) && user?.role !== 'SUPER_ADMIN'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  {editingEmp
                    ? tr(lang, 'Reset PIN (leave blank to keep)', 'إعادة تعيين الرقم السري (اتركه فارغاً للإبقاء)')
                    : tr(lang, 'Personal PIN (4+ digits)', 'الرقم السري للموظف (4 أرقام فأكثر)')}
                </label>
                <input
                  type="password"
                  value={form.pin}
                  onChange={(e) => setForm({ ...form, pin: e.target.value })}
                  placeholder="••••"
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Full Name (English)', 'الاسم الكامل (بالإنجليزية)')}</label>
                <input
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Full Name (Arabic)', 'الاسم الكامل (بالعربية)')}</label>
                <input
                  value={form.fullNameAr}
                  onChange={(e) => setForm({ ...form, fullNameAr: e.target.value })}
                  dir="rtl"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Email', 'البريد الإلكتروني')}</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Phone', 'رقم الهاتف')}</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Department', 'القسم')}</label>
                <select
                  value={form.departmentId}
                  onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">{tr(lang, 'Unassigned', 'غير محدد')}</option>
                  {(deptData?.departments ?? []).map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {lang === 'ar' ? (d.nameAr || d.name) : d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Job Position', 'المسمى الوظيفي')}</label>
                <select
                  value={form.positionId}
                  onChange={(e) => setForm({ ...form, positionId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">{tr(lang, 'Unassigned', 'غير محدد')}</option>
                  {(deptData?.positions ?? []).map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {lang === 'ar' ? (p.titleAr || p.title) : p.title}
                    </option>
                  ))}
                </select>
              </div>
              {!editingEmp && (
                <div>
                  <label className="block font-medium mb-1">{tr(lang, 'Assigned Shift', 'الوردية المخصصة')}</label>
                  <select
                    value={form.shiftId}
                    onChange={(e) => setForm({ ...form, shiftId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">{tr(lang, 'Select Shift', 'اختر الوردية')}</option>
                    {(shiftData?.shifts ?? []).map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {lang === 'ar' ? (s.nameAr || s.name) : s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Hire Date', 'تاريخ التعيين')}</label>
                <input
                  type="date"
                  value={form.hireDate}
                  onChange={(e) => setForm({ ...form, hireDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">{tr(lang, 'Employment Status', 'حالة التوظيف')}</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="ACTIVE">{dict.statuses.ACTIVE}</option>
                  <option value="INACTIVE">{dict.statuses.INACTIVE}</option>
                  <option value="ON_LEAVE">{dict.statuses.ON_LEAVE}</option>
                  <option value="SUSPENDED">{dict.statuses.SUSPENDED}</option>
                  <option value="TERMINATED">{dict.statuses.TERMINATED}</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
              >
                {dict.common.cancel}
              </button>
              <button
                disabled={!form.fullName.trim() || saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
              >
                {saveMutation.isPending ? dict.common.loading : dict.common.save}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
