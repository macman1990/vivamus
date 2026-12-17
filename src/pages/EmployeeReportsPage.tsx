import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, formatMonthName, tr } from '../lib/formatters';
import { StatusText } from '../components/StatusText';

export function EmployeeReportsPage() {
  const { lang, user, selectedEmployeeId } = useAppStore();
  const dict = t(lang);
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [employeeId, setEmployeeId] = useState<string>(
    selectedEmployeeId ? String(selectedEmployeeId) : user?.employeeId ? String(user.employeeId) : '',
  );

  const { data: empData } = useQuery({
    queryKey: ['employees'],
    enabled: user?.role !== 'EMPLOYEE',
    queryFn: () =>
      apiFetch<{ employees: Array<{ id: number; employeeCode: string; fullName: string; fullNameAr?: string | null }> }>('/api/employees'),
  });

  const targetEmp =
    user?.role === 'EMPLOYEE'
      ? user.employeeId
        ? String(user.employeeId)
        : ''
      : employeeId || (empData?.employees[0]?.id ? String(empData.employees[0].id) : '');

  const { data } = useQuery({
    queryKey: ['employee-monthly-report', year, month, targetEmp],
    enabled: Boolean(targetEmp || user?.employeeId),
    queryFn: () =>
      apiFetch<{
        employees: Array<{
          employeeCode: string;
          fullName: string;
          fullNameAr?: string | null;
          departmentName: string;
          departmentNameAr?: string;
          shiftName: string;
          shiftNameAr?: string;
          scheduledDays: number;
          presentDays: number;
          absentDays: number;
          lateDays: number;
          totalLateMinutes: number;
          earlyLeaveDays: number;
          totalEarlyLeaveMinutes: number;
          annualLeaveDays: number;
          sickLeaveDays: number;
          unpaidLeaveDays: number;
          approvedPermissionHours: number;
          overtimeHours: number;
          totalWorkingHours: number;
          attendanceRate: number;
          cells: Array<{ date: string; status: string; workedMinutes: number; lateMinutes: number; overtimeMinutes: number }>;
        }>;
      }>(`/api/reports/monthly?year=${year}&month=${month}${targetEmp ? `&employeeId=${targetEmp}` : ''}`),
  });

  const row = data?.employees[0];

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
        {user?.role !== 'EMPLOYEE' && (
          <select
            value={targetEmp}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-w-[220px]"
          >
            {(empData?.employees ?? []).map((e) => (
              <option key={e.id} value={String(e.id)}>
                {e.employeeCode} · {lang === 'ar' ? (e.fullNameAr || e.fullName) : e.fullName}
              </option>
            ))}
          </select>
        )}
        <select
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        >
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <option key={m} value={m}>
              {formatMonthName(m, lang)}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="w-24 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
        />
      </div>

      {row ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Attendance Rate', 'نسبة الالتزام')}</div>
              <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">{row.attendanceRate}%</div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Present / Sched', 'الحضور / المجدول')}</div>
              <div className="text-2xl font-semibold font-mono tabular-nums mt-1">{row.presentDays} / {row.scheduledDays}</div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Absent Days', 'أيام الغياب')}</div>
              <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-rose-600 dark:text-rose-400">{row.absentDays}</div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Total Late', 'إجمالي التأخير')}</div>
              <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-amber-600 dark:text-amber-400">
                {row.totalLateMinutes}{tr(lang, 'm', ' د')}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Overtime Hours', 'ساعات الإضافي')}</div>
              <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-blue-600 dark:text-blue-400">
                {row.overtimeHours}{tr(lang, 'h', ' س')}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Total Worked', 'إجمالي ساعات العمل')}</div>
              <div className="text-2xl font-semibold font-mono tabular-nums mt-1">
                {row.totalWorkingHours}{tr(lang, 'h', ' س')}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold">
                {lang === 'ar' ? (row.fullNameAr || row.fullName) : row.fullName}{' '}
                <span className="font-mono text-xs text-slate-400">({row.employeeCode})</span>
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar' ? (row.departmentNameAr || row.departmentName) : row.departmentName} ·{' '}
                {lang === 'ar' ? (row.shiftNameAr || row.shiftName) : row.shiftName}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-start px-4 py-2.5 font-medium">{tr(lang, 'Date', 'التاريخ')}</th>
                    <th className="text-start px-4 py-2.5 font-medium">{dict.common.status}</th>
                    <th className="text-end px-4 py-2.5 font-medium">{tr(lang, 'Worked (min)', 'العمل (دقيقة)')}</th>
                    <th className="text-end px-4 py-2.5 font-medium">{tr(lang, 'Late (min)', 'التأخير (دقيقة)')}</th>
                    <th className="text-end px-4 py-2.5 font-medium">{tr(lang, 'Overtime (min)', 'الإضافي (دقيقة)')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {row.cells.map((c) => (
                    <tr key={c.date} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2 font-mono tabular-nums">{formatDateLocalized(c.date, lang)}</td>
                      <td className="px-4 py-2"><StatusText status={c.status} /></td>
                      <td className="px-4 py-2 text-end font-mono tabular-nums">{c.workedMinutes}</td>
                      <td className="px-4 py-2 text-end font-mono tabular-nums text-amber-600 dark:text-amber-400">{c.lateMinutes}</td>
                      <td className="px-4 py-2 text-end font-mono tabular-nums text-blue-600 dark:text-blue-400">{c.overtimeMinutes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="p-8 text-center text-xs text-slate-400">
          {tr(lang, 'Select an employee to view their detailed report.', 'اختر موظفاً لعرض تقريره الشهري المفصل.')}
        </div>
      )}
    </div>
  );
}
