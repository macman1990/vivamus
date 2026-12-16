import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Download, FileText, Lock, Printer, Unlock, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import {
  formatDateLocalized,
  formatDurationLocalized,
  formatMonthName,
  formatTimeLocalized,
  tr,
} from '../lib/formatters';
import { StatusText } from '../components/StatusText';

interface DailyCell {
  date: string;
  status: string;
  recordId: number | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  note: string | null;
}

interface EmployeeMonthlyRow {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  fullNameAr: string | null;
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
  cells: DailyCell[];
}

interface MonthlyReportResponse {
  companyName: string;
  companyNameAr?: string;
  year: number;
  month: number;
  daysInMonth: number;
  closing: {
    id: number;
    status: 'CLOSED' | 'REOPENED';
    version: number;
    closedAt: string;
  } | null;
  summary: {
    totalEmployees: number;
    totalScheduledDays: number;
    totalPresentDays: number;
    totalAbsentDays: number;
    totalLateArrivals: number;
    totalLeaveDays: number;
    totalPermissionHours: number;
    totalOvertimeHours: number;
    averageAttendanceRate: number;
    averageLatenessMinutes: number;
  };
  employees: EmployeeMonthlyRow[];
}

const CELL_CODE_MAP: Record<string, { code: string; arCode: string; cls: string }> = {
  PRESENT: { code: 'P', arCode: 'ح', cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300' },
  OVERTIME: { code: 'OT', arCode: 'إض', cls: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300' },
  LATE: { code: 'L', arCode: 'ت', cls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300' },
  EARLY_LEAVE: { code: 'EL', arCode: 'مب', cls: 'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300' },
  ABSENT: { code: 'A', arCode: 'غ', cls: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300' },
  LEAVE: { code: 'LV', arCode: 'إج', cls: 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300' },
  PERMISSION: { code: 'PM', arCode: 'إذ', cls: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300' },
  HOLIDAY: { code: 'H', arCode: 'ع', cls: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300' },
  INCOMPLETE: { code: 'IN', arCode: 'نق', cls: 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200' },
  DAY_OFF: { code: '—', arCode: '—', cls: 'bg-slate-50 dark:bg-slate-900 text-slate-400' },
  NOT_HIRED: { code: '·', arCode: '·', cls: 'bg-transparent text-slate-300 dark:text-slate-700' },
};

export function MonthlyReportsPage() {
  const { lang, user, company, openEmployeeReport } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const now = new Date();

  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [departmentId, setDepartmentId] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [viewMode, setViewMode] = useState<'summary' | 'matrix'>('summary');
  const [inspectedCell, setInspectedCell] = useState<{ employee: EmployeeMonthlyRow; cell: DailyCell } | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [showReopenModal, setShowReopenModal] = useState(false);

  const queryParams = new URLSearchParams({ year: String(year), month: String(month) });
  if (departmentId) queryParams.set('departmentId', departmentId);
  if (shiftId) queryParams.set('shiftId', shiftId);

  const { data, isLoading } = useQuery({
    queryKey: ['monthly-report', year, month, departmentId, shiftId],
    queryFn: () => apiFetch<MonthlyReportResponse>(`/api/reports/monthly?${queryParams.toString()}`),
  });

  const { data: deptData } = useQuery({
    queryKey: ['departments'],
    queryFn: () => apiFetch<{ departments: Array<{ id: number; name: string; nameAr?: string | null }> }>('/api/departments'),
  });

  const { data: shiftData } = useQuery({
    queryKey: ['shifts'],
    queryFn: () => apiFetch<{ shifts: Array<{ id: number; name: string; nameAr?: string | null }> }>('/api/shifts'),
  });

  const closeMonthMutation = useMutation({
    mutationFn: () => apiFetch('/api/reports/close-month', { method: 'POST', body: JSON.stringify({ year, month }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['monthly-report'] }),
  });

  const reopenMonthMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/reports/reopen-month', {
        method: 'POST',
        body: JSON.stringify({ year, month, reason: reopenReason }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['monthly-report'] });
      setShowReopenModal(false);
      setReopenReason('');
    },
  });

  const canClose = user?.role === 'SUPER_ADMIN' || user?.role === 'HR_MANAGER';
  const isClosed = data?.closing?.status === 'CLOSED';

  const handleExportExcel = async () => {
    if (!data) return;
    const wb = new ExcelJS.Workbook();
    const isAr = lang === 'ar';
    const compLabel = isAr ? (data.companyNameAr || data.companyName) : data.companyName;

    const wsSummary = wb.addWorksheet(tr(lang, 'Monthly Summary', 'الملخص الشهري'), {
      views: [{ rightToLeft: isAr }],
    });
    wsSummary.addRow([`${tr(lang, 'Vivamus Attendance — Monthly Report', 'فيفاموس للحضور — التقرير الشهري')} (${compLabel})`]);
    wsSummary.addRow([
      `${tr(lang, 'Period', 'الفترة')}: ${data.year}-${String(data.month).padStart(2, '0')}`,
      `${tr(lang, 'Generated', 'تاريخ الإنشاء')}: ${new Date().toISOString().slice(0, 10)}`,
    ]);
    wsSummary.addRow([]);
    wsSummary.addRow(
      isAr
        ? [
            'الرقم الوظيفي',
            'الاسم',
            'القسم',
            'الوردية',
            'الأيام المجدولة',
            'أيام الحضور',
            'أيام الغياب',
            'أيام التأخير',
            'دقائق التأخير',
            'الخروج المبكر',
            'إجازة سنوية',
            'إجازة مرضية',
            'الأذونات (س)',
            'الإضافي (س)',
            'إجمالي الساعات',
            'نسبة الالتزام %',
          ]
        : [
            'Employee ID',
            'Full Name',
            'Department',
            'Shift',
            'Scheduled',
            'Present',
            'Absent',
            'Late Days',
            'Late (min)',
            'Early Days',
            'Annual Leave',
            'Sick Leave',
            'Permission (h)',
            'Overtime (h)',
            'Worked (h)',
            'Rate %',
          ],
    );
    wsSummary.getRow(4).font = { bold: true };
    for (const r of data.employees) {
      wsSummary.addRow([
        r.employeeCode,
        isAr ? (r.fullNameAr || r.fullName) : r.fullName,
        isAr ? (r.departmentNameAr || r.departmentName) : r.departmentName,
        isAr ? (r.shiftNameAr || r.shiftName) : r.shiftName,
        r.scheduledDays,
        r.presentDays,
        r.absentDays,
        r.lateDays,
        r.totalLateMinutes,
        r.earlyLeaveDays,
        r.annualLeaveDays,
        r.sickLeaveDays,
        r.approvedPermissionHours,
        r.overtimeHours,
        r.totalWorkingHours,
        r.attendanceRate,
      ]);
    }

    const wsMatrix = wb.addWorksheet(tr(lang, 'Attendance Sheet', 'سجل الحضور اليومي'), {
      views: [{ rightToLeft: isAr }],
    });
    const dayHeaders = Array.from({ length: data.daysInMonth }, (_, i) => String(i + 1));
    wsMatrix.addRow([
      tr(lang, 'Employee ID', 'الرقم الوظيفي'),
      tr(lang, 'Employee Name', 'اسم الموظف'),
      ...dayHeaders,
    ]);
    wsMatrix.getRow(1).font = { bold: true };
    for (const r of data.employees) {
      wsMatrix.addRow([
        r.employeeCode,
        isAr ? (r.fullNameAr || r.fullName) : r.fullName,
        ...r.cells.map((c) => {
          const m = CELL_CODE_MAP[c.status];
          return m ? (isAr ? m.arCode : m.code) : c.status;
        }),
      ]);
    }

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vivamus-monthly-report-${data.year}-${String(data.month).padStart(2, '0')}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (!data) return;
    // Standard jsPDF Helvetica font cannot shape Arabic RTL scripts cleanly;
    // Chromium's Print-to-PDF preserves RTL layout and crisp Cairo typography natively.
    if (lang === 'ar') {
      window.print();
      return;
    }
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text(`Vivamus Attendance — ${data.companyName}`, 14, 16);
    doc.setFontSize(10);
    doc.text(
      `Monthly Report: ${data.year}-${String(data.month).padStart(2, '0')}  |  Generated: ${new Date().toISOString().slice(0, 10)}  |  Avg Attendance: ${data.summary.averageAttendanceRate}%`,
      14,
      23,
    );

    autoTable(doc, {
      startY: 30,
      head: [['ID', 'Employee', 'Dept', 'Shift', 'Sched', 'Pres', 'Abs', 'Late(m)', 'Leave', 'Perm(h)', 'OT(h)', 'Hours', 'Rate%']],
      body: data.employees.map((r) => [
        r.employeeCode,
        r.fullName,
        r.departmentName,
        r.shiftName,
        r.scheduledDays,
        r.presentDays,
        r.absentDays,
        r.totalLateMinutes,
        r.annualLeaveDays + r.sickLeaveDays + r.unpaidLeaveDays,
        r.approvedPermissionHours,
        r.overtimeHours,
        r.totalWorkingHours,
        `${r.attendanceRate}%`,
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    doc.save(`vivamus-monthly-report-${data.year}-${String(data.month).padStart(2, '0')}.pdf`);
  };

  const handleExportCsv = () => {
    if (!data) return;
    const isAr = lang === 'ar';
    const headers = isAr
      ? ['الرقم الوظيفي', 'الاسم', 'القسم', 'الوردية', 'المجدولة', 'الحضور', 'الغياب', 'دقائق التأخير', 'ساعات الإضافي', 'إجمالي الساعات', 'النسبة %']
      : ['EmployeeID', 'FullName', 'Department', 'Shift', 'Scheduled', 'Present', 'Absent', 'LateMinutes', 'OvertimeHours', 'TotalHours', 'AttendanceRate'];
    const lines = [
      headers.join(','),
      ...data.employees.map((r) =>
        [
          r.employeeCode,
          `"${(isAr ? (r.fullNameAr || r.fullName) : r.fullName).replace(/"/g, '""')}"`,
          `"${isAr ? (r.departmentNameAr || r.departmentName) : r.departmentName}"`,
          `"${isAr ? (r.shiftNameAr || r.shiftName) : r.shiftName}"`,
          r.scheduledDays,
          r.presentDays,
          r.absentDays,
          r.totalLateMinutes,
          r.overtimeHours,
          r.totalWorkingHours,
          r.attendanceRate,
        ].join(','),
      ),
    ];
    // Prepend UTF-8 BOM so Microsoft Excel detects Arabic UTF-8 correctly
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vivamus-report-${data.year}-${String(data.month).padStart(2, '0')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Filter & Export Bar */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-medium"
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
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">{dict.common.allDepartments}</option>
            {(deptData?.departments ?? []).map((d) => (
              <option key={d.id} value={String(d.id)}>
                {lang === 'ar' ? (d.nameAr || d.name) : d.name}
              </option>
            ))}
          </select>
          <select
            value={shiftId}
            onChange={(e) => setShiftId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">{tr(lang, 'All Shifts', 'كافة الورديات')}</option>
            {(shiftData?.shifts ?? []).map((s) => (
              <option key={s.id} value={String(s.id)}>
                {lang === 'ar' ? (s.nameAr || s.name) : s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{dict.common.exportExcel}</span>
          </button>
          <button
            onClick={handleExportPdf}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>{dict.common.exportPdf}</span>
          </button>
          <button
            onClick={handleExportCsv}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
          >
            CSV
          </button>
          <button
            onClick={() => window.print()}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{dict.common.print}</span>
          </button>
          {canClose && (
            isClosed ? (
              <button
                onClick={() => setShowReopenModal(true)}
                className="px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>{tr(lang, `Reopen Month (v${data?.closing?.version})`, `إعادة فتح الشهر (إصدار ${data?.closing?.version})`)}</span>
              </button>
            ) : (
              <button
                onClick={() => closeMonthMutation.mutate()}
                disabled={closeMonthMutation.isPending}
                className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Close Month', 'إغلاق الشهر')}</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Print Header */}
      {data && (
        <div className="hidden print:block pb-3 border-b border-slate-300">
          <h2 className="text-lg font-bold">
            {tr(lang, 'Vivamus Attendance — Monthly Report', 'فيفاموس للحضور — التقرير الشهري')} ·{' '}
            {lang === 'ar' ? (data.companyNameAr || data.companyName) : data.companyName}
          </h2>
          <p className="text-xs text-slate-600">
            {formatMonthName(data.month, lang)} {data.year}
          </p>
        </div>
      )}

      {/* Company Summary Stats */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Attendance Rate', 'نسبة الالتزام')}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
              {data.summary.averageAttendanceRate}%
            </div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Present Days', 'أيام الحضور')}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums mt-1">{data.summary.totalPresentDays}</div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Absent Days', 'أيام الغياب')}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-rose-600 dark:text-rose-400">{data.summary.totalAbsentDays}</div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Late Arrivals', 'حالات التأخير')}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-amber-600 dark:text-amber-400">{data.summary.totalLateArrivals}</div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Overtime Hours', 'ساعات الإضافي')}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-blue-600 dark:text-blue-400">
              {data.summary.totalOvertimeHours}{tr(lang, 'h', ' س')}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Leave / Perm', 'إجازات / أذونات')}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-violet-600 dark:text-violet-400">
              {data.summary.totalLeaveDays}{tr(lang, 'd', ' ي')} · {data.summary.totalPermissionHours}{tr(lang, 'h', ' س')}
            </div>
          </div>
        </div>
      )}

      {/* View Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          <button
            onClick={() => setViewMode('summary')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${viewMode === 'summary' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}
          >
            {tr(lang, 'Employee Summary Table', 'جدول ملخص الموظفين')}
          </button>
          <button
            onClick={() => setViewMode('matrix')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${viewMode === 'matrix' ? 'bg-white dark:bg-slate-800 shadow-sm text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}
          >
            {tr(lang, 'Monthly Attendance Sheet (Calendar Grid)', 'كشف الحضور الشهري (شبكة الأيام)')}
          </button>
        </div>
        {isClosed && (
          <div className="text-xs font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            <span>{tr(lang, `Period locked (v${data?.closing?.version})`, `الفترة مغلقة (إصدار ${data?.closing?.version})`)}</span>
          </div>
        )}
      </div>

      {/* Report Content */}
      {isLoading ? (
        <div className="p-10 text-center text-xs text-slate-400">{tr(lang, 'Calculating monthly report...', 'جاري احتساب التقرير الشهري...')}</div>
      ) : viewMode === 'summary' ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-start px-3 py-3 font-medium">{tr(lang, 'ID', 'الرقم')}</th>
                  <th className="text-start px-3 py-3 font-medium">{tr(lang, 'Employee', 'الموظف')}</th>
                  <th className="text-start px-3 py-3 font-medium">{tr(lang, 'Dept', 'القسم')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Sched', 'مجدول')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Present', 'حضور')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Absent', 'غياب')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Late (d/m)', 'تأخير (ي/د)')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Early (d/m)', 'مبكر (ي/د)')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Leave (d)', 'إجازة (ي)')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Perm (h)', 'أذونات (س)')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'OT (h)', 'إضافي (س)')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Worked (h)', 'العمل (س)')}</th>
                  <th className="text-end px-3 py-3 font-medium">{tr(lang, 'Rate', 'النسبة')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.employees ?? []).map((r) => (
                  <tr key={r.employeeId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-mono text-blue-600 dark:text-blue-400">
                      <button onClick={() => openEmployeeReport(r.employeeId)} className="hover:underline">
                        {r.employeeCode}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 font-medium">{lang === 'ar' ? (r.fullNameAr || r.fullName) : r.fullName}</td>
                    <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                      {lang === 'ar' ? (r.departmentNameAr || r.departmentName) : r.departmentName}
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums">{r.scheduledDays}</td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{r.presentDays}</td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums text-rose-600 dark:text-rose-400">{r.absentDays}</td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {r.lateDays} / {r.totalLateMinutes}{tr(lang, 'm', 'د')}
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                      {r.earlyLeaveDays} / {r.totalEarlyLeaveMinutes}{tr(lang, 'm', 'د')}
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums">{r.annualLeaveDays + r.sickLeaveDays + r.unpaidLeaveDays}</td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums">{r.approvedPermissionHours}</td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums text-blue-600 dark:text-blue-400">{r.overtimeHours}</td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums font-medium">{r.totalWorkingHours}</td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums font-semibold">{r.attendanceRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-3">
            <span><strong>{tr(lang, 'P', 'ح')}</strong> {dict.statuses.PRESENT}</span>
            <span><strong>{tr(lang, 'L', 'ت')}</strong> {dict.statuses.LATE}</span>
            <span><strong>{tr(lang, 'A', 'غ')}</strong> {dict.statuses.ABSENT}</span>
            <span><strong>{tr(lang, 'LV', 'إج')}</strong> {dict.statuses.ON_LEAVE}</span>
            <span><strong>{tr(lang, 'PM', 'إذ')}</strong> {dict.statuses.PERMISSION}</span>
            <span><strong>{tr(lang, 'H', 'ع')}</strong> {dict.statuses.HOLIDAY}</span>
            <span><strong>{tr(lang, 'OT', 'إض')}</strong> {dict.statuses.OVERTIME}</span>
            <span><strong>{tr(lang, 'IN', 'نق')}</strong> {dict.statuses.INCOMPLETE}</span>
            <span><strong>—</strong> {dict.statuses.DAY_OFF}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-start px-3 py-2 sticky start-0 bg-slate-50 dark:bg-slate-950 font-medium min-w-[160px]">
                    {tr(lang, 'Employee', 'الموظف')}
                  </th>
                  {Array.from({ length: data?.daysInMonth ?? 30 }, (_, i) => i + 1).map((day) => (
                    <th key={day} className="px-1.5 py-2 text-center font-mono tabular-nums min-w-[28px]">
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.employees ?? []).map((r) => (
                  <tr key={r.employeeId}>
                    <td className="px-3 py-2 sticky start-0 bg-white dark:bg-slate-900 border-e border-slate-100 dark:border-slate-800">
                      <div className="font-medium truncate max-w-[150px]">{lang === 'ar' ? (r.fullNameAr || r.fullName) : r.fullName}</div>
                      <div className="font-mono text-[10px] text-slate-400">{r.employeeCode}</div>
                    </td>
                    {r.cells.map((cell) => {
                      const style = CELL_CODE_MAP[cell.status] ?? CELL_CODE_MAP['DAY_OFF']!;
                      return (
                        <td key={cell.date} className="p-0.5 text-center">
                          <button
                            onClick={() => setInspectedCell({ employee: r, cell })}
                            className={`w-7 h-7 rounded font-mono font-medium text-[10px] ${style.cls} hover:ring-1 hover:ring-blue-500`}
                            title={`${cell.date}: ${(dict.statuses as Record<string, string>)[cell.status] ?? cell.status}`}
                          >
                            {lang === 'ar' ? style.arCode : style.code}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cell Inspector Modal */}
      {inspectedCell && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{tr(lang, 'Attendance Cell Detail', 'تفاصيل سجل اليوم')}</h3>
              <button onClick={() => setInspectedCell(null)} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-2">
              <div>
                <strong>{lang === 'ar' ? (inspectedCell.employee.fullNameAr || inspectedCell.employee.fullName) : inspectedCell.employee.fullName}</strong>{' '}
                <span className="font-mono text-slate-400">({inspectedCell.employee.employeeCode})</span>
              </div>
              <div className="font-mono text-slate-500 dark:text-slate-400">{formatDateLocalized(inspectedCell.cell.date, lang)}</div>
              <div className="pt-1"><StatusText status={inspectedCell.cell.status} /></div>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">{tr(lang, 'Check-In', 'الحضور')}</span>
                  <span className="font-mono">{formatTimeLocalized(inspectedCell.cell.checkInAt, lang, company?.timezone)}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">{tr(lang, 'Check-Out', 'الانصراف')}</span>
                  <span className="font-mono">{formatTimeLocalized(inspectedCell.cell.checkOutAt, lang, company?.timezone)}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">{tr(lang, 'Worked', 'ساعات العمل')}</span>
                  <span className="font-mono">{formatDurationLocalized(inspectedCell.cell.workedMinutes, lang)}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">{tr(lang, 'Late / OT', 'التأخير / الإضافي')}</span>
                  <span className="font-mono">
                    {inspectedCell.cell.lateMinutes} {tr(lang, 'm', 'د')} / {inspectedCell.cell.overtimeMinutes} {tr(lang, 'm', 'د')}
                  </span>
                </div>
              </div>
              {inspectedCell.cell.note && (
                <div className="pt-2 text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Note:', 'ملاحظة:')} {inspectedCell.cell.note}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reopen Month Modal */}
      {showReopenModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold">{tr(lang, 'Reopen Closed Month', 'إعادة فتح شهر مغلق')}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                lang,
                'Reopening a closed month preserves previous report versions and logs the reason in the permanent audit trail.',
                'إعادة فتح الشهر المغلق يحتفظ بالنسخ السابقة من التقرير ويوثق السبب في سجل المراجعة الدائم.',
              )}
            </p>
            <textarea
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder={tr(lang, 'Mandatory reason for reopening...', 'سبب إعادة الفتح (إلزامي)...')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowReopenModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs"
              >
                {dict.common.cancel}
              </button>
              <button
                disabled={reopenReason.trim().length < 3 || reopenMonthMutation.isPending}
                onClick={() => reopenMonthMutation.mutate()}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium disabled:opacity-50"
              >
                {tr(lang, 'Confirm Reopen', 'تأكيد إعادة الفتح')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
