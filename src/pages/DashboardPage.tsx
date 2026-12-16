import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, CalendarDays, Clock, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateLocalized, getChartTooltipStyle, tr } from '../lib/formatters';
import { StatusText, formatIsoTime } from '../components/StatusText';

interface DashboardResponse {
  companyName: string;
  companyNameAr?: string;
  timezone: string;
  today: string;
  stats: {
    totalEmployees: number;
    presentToday: number;
    absentToday: number;
    lateToday: number;
    onLeaveToday: number;
    currentlyWorking: number;
    checkedOutToday: number;
    incompleteCount: number;
  };
  weeklyTrend: Array<{ date: string; present: number; late: number; absent: number }>;
  departmentStats: Array<{ departmentId: number; name: string; nameAr: string; total: number; present: number; rate: number }>;
  recentActivity: Array<{
    id: number;
    employeeCode: string;
    employeeName: string;
    employeeNameAr: string;
    departmentName: string;
    departmentNameAr?: string;
    checkInAt: string | null;
    checkOutAt: string | null;
    status: string;
    lateMinutes: number;
  }>;
  notCheckedOut: Array<{
    id: number;
    employeeId: number;
    employeeCode: string;
    employeeName: string;
    employeeNameAr?: string;
    checkInAt: string;
    status: string;
  }>;
  pendingApprovals: {
    leaves: number;
    permissions: number;
  };
}

export function DashboardPage() {
  const { lang, theme, setCurrentPage, user } = useAppStore();
  const dict = t(lang);
  const tooltipStyle = getChartTooltipStyle(theme);
  const axisTickColor = theme === 'dark' ? '#94a3b8' : '#64748b';

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch<DashboardResponse>('/api/dashboard'),
    refetchInterval: 30000,
  });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">
        {error instanceof Error ? error.message : tr(lang, 'Unable to load dashboard data', 'تعذر تحميل بيانات لوحة التحكم')}
      </div>
    );
  }

  const statCards = [
    { label: dict.dashboard.totalEmployees, value: data.stats.totalEmployees, tone: 'text-slate-900 dark:text-white' },
    { label: dict.dashboard.presentToday, value: data.stats.presentToday, tone: 'text-emerald-600 dark:text-emerald-400' },
    { label: dict.dashboard.absentToday, value: data.stats.absentToday, tone: 'text-rose-600 dark:text-rose-400' },
    { label: dict.dashboard.lateToday, value: data.stats.lateToday, tone: 'text-amber-600 dark:text-amber-400' },
    { label: dict.dashboard.onLeave, value: data.stats.onLeaveToday, tone: 'text-violet-600 dark:text-violet-400' },
    { label: dict.dashboard.currentlyWorking, value: data.stats.currentlyWorking, tone: 'text-blue-600 dark:text-blue-400' },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            {dict.dashboard.welcome}
          </h2>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
            <span>{lang === 'ar' ? (data.companyNameAr || data.companyName) : data.companyName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatDateLocalized(data.today, lang)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{data.timezone}</span>
            <span aria-hidden="true">·</span>
            <span>{user?.displayName}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCurrentPage('live-attendance')}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{dict.nav.liveAttendance}</span>
          </button>
          <button
            onClick={() => setCurrentPage('monthly-reports')}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
          >
            {dict.nav.monthlyReports}
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{card.label}</div>
            <div className={`text-2xl font-semibold font-mono tabular-nums mt-2 ${card.tone}`}>
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Alerts / Pending Summary Row */}
      {(data.pendingApprovals.leaves > 0 || data.pendingApprovals.permissions > 0 || data.stats.incompleteCount > 0) && (
        <div className="grid sm:grid-cols-3 gap-4">
          <button
            onClick={() => setCurrentPage('leaves')}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors flex items-center justify-between text-start"
          >
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Pending Leave Requests', 'طلبات إجازة معلقة')}
              </div>
              <div className="text-lg font-semibold font-mono tabular-nums mt-0.5 text-amber-600 dark:text-amber-400">
                {data.pendingApprovals.leaves}
              </div>
            </div>
            <CalendarDays className="w-5 h-5 text-slate-400" />
          </button>
          <button
            onClick={() => setCurrentPage('permissions')}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors flex items-center justify-between text-start"
          >
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Pending Permission Requests', 'طلبات أذونات معلقة')}
              </div>
              <div className="text-lg font-semibold font-mono tabular-nums mt-0.5 text-violet-600 dark:text-violet-400">
                {data.pendingApprovals.permissions}
              </div>
            </div>
            <Users className="w-5 h-5 text-slate-400" />
          </button>
          <button
            onClick={() => setCurrentPage('attendance-history')}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors flex items-center justify-between text-start"
          >
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Prior Missing Check-Outs', 'سجلات بدون انصراف (سابقة)')}
              </div>
              <div className="text-lg font-semibold font-mono tabular-nums mt-0.5 text-rose-600 dark:text-rose-400">
                {data.stats.incompleteCount}
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-slate-400 rtl:rotate-180" />
          </button>
        </div>
      )}

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{dict.dashboard.weeklyTrend}</h3>
            <span className="text-xs text-slate-400">{tr(lang, 'Last 7 Days', 'آخر 7 أيام')}</span>
          </div>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weeklyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#334155' : '#cbd5e1'} opacity={0.4} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: axisTickColor }} tickFormatter={(v: string) => v.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: axisTickColor }} allowDecimals={false} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="present" name={dict.statuses.PRESENT} fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="late" name={dict.statuses.LATE} fill="#D97706" radius={[4, 4, 0, 0]} />
                <Bar dataKey="absent" name={dict.statuses.ABSENT} fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{dict.dashboard.deptComparison}</h3>
            <span className="text-xs text-slate-400">{tr(lang, 'Attendance %', 'نسبة الحضور %')}</span>
          </div>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.departmentStats} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#334155' : '#cbd5e1'} opacity={0.4} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: axisTickColor }} />
                <YAxis
                  type="category"
                  dataKey={lang === 'ar' ? 'nameAr' : 'name'}
                  width={130}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="rate" name={tr(lang, 'Attendance %', 'نسبة الحضور %')} fill="#16A34A" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tables */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold">{dict.dashboard.recentActivity}</h3>
            <button
              onClick={() => setCurrentPage('live-attendance')}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
            >
              {tr(lang, 'View All', 'عرض الكل')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-start px-4 py-2.5 font-medium">{tr(lang, 'ID', 'الرقم')}</th>
                  <th className="text-start px-4 py-2.5 font-medium">{tr(lang, 'Employee', 'الموظف')}</th>
                  <th className="text-start px-4 py-2.5 font-medium">{tr(lang, 'In', 'الحضور')}</th>
                  <th className="text-start px-4 py-2.5 font-medium">{tr(lang, 'Out', 'الانصراف')}</th>
                  <th className="text-start px-4 py-2.5 font-medium">{dict.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentActivity.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-400">
                      {dict.common.noData}
                    </td>
                  </tr>
                ) : (
                  data.recentActivity.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">{row.employeeCode}</td>
                      <td className="px-4 py-2.5 font-medium">
                        <div>{lang === 'ar' ? (row.employeeNameAr || row.employeeName) : row.employeeName}</div>
                        <div className="text-xs text-slate-400">
                          {lang === 'ar' ? (row.departmentNameAr || row.departmentName) : row.departmentName}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                        {formatIsoTime(row.checkInAt, data.timezone, lang)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                        {formatIsoTime(row.checkOutAt, data.timezone, lang)}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusText status={row.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold">{dict.dashboard.notCheckedOut}</h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.notCheckedOut.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-400">
                {tr(lang, 'All checked-in staff have clocked out', 'جميع الموظفين أنهوا مناوباتهم')}
              </div>
            ) : (
              data.notCheckedOut.map((item) => (
                <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">
                      {lang === 'ar' ? (item.employeeNameAr || item.employeeName) : item.employeeName}
                    </div>
                    <div className="text-xs font-mono text-slate-400">{item.employeeCode}</div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {formatIsoTime(item.checkInAt, data.timezone, lang)}
                    </div>
                    <StatusText status={item.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
