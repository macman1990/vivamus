import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BarChart3, Calendar, Mail, Phone } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, formatDurationLocalized, formatTimeLocalized, tr } from '../lib/formatters';
import { StatusText } from '../components/StatusText';
import type { EmployeeRow } from './EmployeesPage';

export function EmployeeProfilePage() {
  const { lang, selectedEmployeeId, setCurrentPage, openEmployeeReport, company } = useAppStore();
  const dict = t(lang);
  const timeZone = company?.timezone ?? 'Africa/Cairo';

  const { data: empData } = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiFetch<{ employees: EmployeeRow[] }>('/api/employees'),
  });

  const employee = empData?.employees.find((e) => e.id === selectedEmployeeId) ?? empData?.employees[0] ?? null;

  const { data: historyData } = useQuery({
    queryKey: ['employee-history', employee?.id],
    enabled: Boolean(employee?.id),
    queryFn: () =>
      apiFetch<{
        records: Array<{
          id: number;
          workDate: string;
          checkInAt: string | null;
          checkOutAt: string | null;
          workedMinutes: number;
          lateMinutes: number;
          overtimeMinutes: number;
          status: string;
        }>;
      }>(`/api/attendance/history?employeeId=${employee!.id}`),
  });

  const { data: leaveData } = useQuery({
    queryKey: ['leaves'],
    queryFn: () =>
      apiFetch<{
        balances: Array<{
          employeeId: number;
          leaveTypeName: string;
          leaveTypeNameAr?: string;
          initialDays: string;
          usedDays: string;
          remainingDays: number;
        }>;
      }>('/api/leaves'),
  });

  if (!employee) {
    return (
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
        {tr(lang, 'Select an employee from the directory to view their profile.', 'اختر موظفاً من دليل الموظفين لعرض ملفه الشخصي.')}
      </div>
    );
  }

  const empBalances = (leaveData?.balances ?? []).filter((b) => b.employeeId === employee.id);
  const displayName = lang === 'ar' ? (employee.fullNameAr || employee.fullName) : employee.fullName;
  const displayDept = lang === 'ar' ? (employee.departmentNameAr || employee.departmentName) : employee.departmentName;
  const displayPos = lang === 'ar' ? (employee.positionTitleAr || employee.positionTitle) : employee.positionTitle;
  const displayShift = lang === 'ar' ? (employee.shiftNameAr || employee.shiftName) : employee.shiftName;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => setCurrentPage('employees')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
        >
          <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
          <span>{tr(lang, 'Back to Employees', 'العودة إلى قائمة الموظفين')}</span>
        </button>
        <button
          onClick={() => openEmployeeReport(employee.id)}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5"
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>{tr(lang, 'View Monthly Employee Report', 'عرض التقرير الشهري للموظف')}</span>
        </button>
      </div>

      {/* Profile Header */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          {employee.avatarUrl ? (
            <img
              src={employee.avatarUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
            />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-lg font-semibold">
              {employee.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-semibold">{displayName}</h2>
              <StatusText status={employee.status} />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
              <span className="font-mono text-blue-600 dark:text-blue-400">{employee.employeeCode}</span>
              <span>·</span>
              <span>{displayDept}</span>
              <span>·</span>
              <span>{displayPos}</span>
              <span>·</span>
              <span>{displayShift}</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
          <div className="flex items-center gap-2">
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span dir="ltr">{employee.email || '—'}</span>
          </div>
          <div className="flex items-center gap-2">
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono" dir="ltr">{employee.phone || '—'}</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>
              {tr(lang, 'Hired', 'تاريخ التعيين')}: <span className="font-mono">{formatDateLocalized(employee.hireDate, lang)}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Leave Balances */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {empBalances.map((bal) => (
          <div key={bal.leaveTypeName} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? (bal.leaveTypeNameAr || bal.leaveTypeName) : bal.leaveTypeName}
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums mt-1.5 text-slate-900 dark:text-white">
              {bal.remainingDays}{' '}
              <span className="text-xs font-normal text-slate-400">
                / {bal.initialDays} {tr(lang, 'd', 'يوم')}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Attendance History */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold">{tr(lang, 'Individual Attendance History', 'سجل الحضور الفردي')}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-start px-4 py-2.5 font-medium">{tr(lang, 'Date', 'التاريخ')}</th>
                <th className="text-start px-4 py-2.5 font-medium">{tr(lang, 'Check-In', 'الحضور')}</th>
                <th className="text-start px-4 py-2.5 font-medium">{tr(lang, 'Check-Out', 'الانصراف')}</th>
                <th className="text-end px-4 py-2.5 font-medium">{tr(lang, 'Worked', 'ساعات العمل')}</th>
                <th className="text-end px-4 py-2.5 font-medium">{tr(lang, 'Late', 'التأخير')}</th>
                <th className="text-end px-4 py-2.5 font-medium">{tr(lang, 'OT', 'الإضافي')}</th>
                <th className="text-start px-4 py-2.5 font-medium">{dict.common.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(historyData?.records ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-400">
                    {tr(lang, 'No attendance records yet', 'لا توجد سجلات حضور بعد')}
                  </td>
                </tr>
              ) : (
                historyData!.records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs">{formatDateLocalized(r.workDate, lang)}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{formatTimeLocalized(r.checkInAt, lang, timeZone)}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{formatTimeLocalized(r.checkOutAt, lang, timeZone)}</td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs">{formatDurationLocalized(r.workedMinutes, lang)}</td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs text-amber-600 dark:text-amber-400">
                      {r.lateMinutes} {tr(lang, 'm', 'د')}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs text-blue-600 dark:text-blue-400">
                      {r.overtimeMinutes} {tr(lang, 'm', 'د')}
                    </td>
                    <td className="px-4 py-2.5"><StatusText status={r.status} /></td>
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
