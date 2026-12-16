import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock, LogIn, LogOut } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { enqueueOfflinePunch } from '../lib/offlineQueue';
import {
  formatDateLocalized,
  formatDurationLocalized,
  formatTimeLocalized,
  tr,
} from '../lib/formatters';
import { StatusText } from '../components/StatusText';

export function SelfServicePage() {
  const { user, company, lang, isOnline, setOfflineQueueCount, setCurrentPage } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');

  const { data: liveData } = useQuery({
    queryKey: ['self-live'],
    queryFn: () =>
      apiFetch<{
        workDate: string;
        timezone: string;
        rows: Array<{
          employeeId: number;
          shiftName: string;
          shiftNameAr?: string;
          checkInAt: string | null;
          checkOutAt: string | null;
          status: string;
          workedMinutes: number;
          lateMinutes: number;
        }>;
      }>('/api/attendance/live'),
  });

  const now = new Date();
  const { data: monthlyData } = useQuery({
    queryKey: ['self-monthly', now.getFullYear(), now.getMonth() + 1],
    enabled: Boolean(user?.employeeId),
    queryFn: () =>
      apiFetch<{
        employees: Array<{
          presentDays: number;
          absentDays: number;
          lateDays: number;
          totalWorkingHours: number;
          attendanceRate: number;
          overtimeHours: number;
        }>;
      }>(`/api/reports/monthly?year=${now.getFullYear()}&month=${now.getMonth() + 1}&employeeId=${user?.employeeId}`),
  });

  const { data: leaveData } = useQuery({
    queryKey: ['leaves'],
    queryFn: () =>
      apiFetch<{
        balances: Array<{
          employeeId: number;
          leaveTypeName: string;
          leaveTypeNameAr?: string;
          remainingDays: number;
          initialDays: string;
        }>;
      }>('/api/leaves'),
  });

  const punchMutation = useMutation({
    mutationFn: async (action: 'CHECK_IN' | 'CHECK_OUT') => {
      const txId = `portal-${user?.employeeId}-${Date.now()}`;
      if (!isOnline) {
        const q = enqueueOfflinePunch({
          clientTxId: txId,
          employeeId: user?.employeeId ?? undefined,
          action,
          timestampIso: new Date().toISOString(),
          mode: 'PORTAL',
        });
        setOfflineQueueCount(q.length);
        return { offlineQueued: true };
      }
      return apiFetch(action === 'CHECK_IN' ? '/api/attendance/check-in' : '/api/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({ clientTxId: txId }),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['self-live'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setNotice(
        (res as { offlineQueued?: boolean }).offlineQueued
          ? tr(lang, 'Saved offline. Will sync automatically when online.', 'تم الحفظ محلياً وسيتم المزامنة تلقائياً عند توفر الاتصال.')
          : tr(lang, 'Attendance timestamp recorded.', 'تم تسجيل وقت الحضور بنجاح.'),
      );
    },
    onError: (err) => setNotice(err instanceof Error ? err.message : tr(lang, 'Unable to record attendance', 'تعذر تسجيل الحضور')),
  });

  const myRow = liveData?.rows.find((r) => r.employeeId === user?.employeeId) ?? liveData?.rows[0];
  const myStats = monthlyData?.employees[0];
  const myBalances = (leaveData?.balances ?? []).filter((b) => b.employeeId === user?.employeeId);
  const compDisplay = lang === 'ar' ? (company?.nameAr || company?.name) : company?.name;
  const shiftDisplay = myRow ? (lang === 'ar' ? (myRow.shiftNameAr || myRow.shiftName) : myRow.shiftName) : tr(lang, 'Assigned Shift', 'الوردية المخصصة');

  return (
    <div className="space-y-6">
      {/* Personal Punch Panel */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {compDisplay} · {formatDateLocalized(liveData?.workDate ?? new Date().toISOString().slice(0, 10), lang)}
          </div>
          <h2 className="text-2xl font-semibold">
            {lang === 'ar' ? `مرحباً، ${user?.displayName}` : `Welcome, ${user?.displayName}`}
          </h2>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-3">
            <span>{shiftDisplay}</span>
            <span>·</span>
            <StatusText status={myRow?.status ?? 'ABSENT'} />
          </div>
          {notice && <div className="text-xs text-blue-600 dark:text-blue-400 pt-1">{notice}</div>}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="text-xs space-y-1 pe-4 border-e border-slate-200 dark:border-slate-800">
            <div>
              <span className="text-slate-500 dark:text-slate-400">{tr(lang, 'Check-In:', 'وقت الحضور:')}</span>{' '}
              <strong className="font-mono">{formatTimeLocalized(myRow?.checkInAt, lang, company?.timezone)}</strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">{tr(lang, 'Check-Out:', 'وقت الانصراف:')}</span>{' '}
              <strong className="font-mono">{formatTimeLocalized(myRow?.checkOutAt, lang, company?.timezone)}</strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">{tr(lang, 'Worked:', 'ساعات العمل:')}</span>{' '}
              <strong className="font-mono">{formatDurationLocalized(myRow?.workedMinutes ?? 0, lang)}</strong>
            </div>
          </div>

          {user?.employeeId ? (
            <div className="flex items-center gap-2">
              {!myRow?.checkInAt && (
                <button
                  onClick={() => punchMutation.mutate('CHECK_IN')}
                  disabled={punchMutation.isPending}
                  className="px-5 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2"
                >
                  <LogIn className="w-4 h-4 rtl:rotate-180" />
                  <span>{dict.kiosk.checkIn}</span>
                </button>
              )}
              {myRow?.checkInAt && !myRow?.checkOutAt && (
                <button
                  onClick={() => punchMutation.mutate('CHECK_OUT')}
                  disabled={punchMutation.isPending}
                  className="px-5 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2"
                >
                  <LogOut className="w-4 h-4 rtl:rotate-180" />
                  <span>{dict.kiosk.checkOut}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(lang, 'Admin account (no linked employee code)', 'حساب إداري (غير مرتبط برقم موظف)')}
            </div>
          )}
        </div>
      </div>

      {/* Monthly Metrics */}
      {myStats && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Attendance Rate', 'نسبة الالتزام')}</div>
            <div className="text-2xl font-semibold font-mono mt-1 text-emerald-600 dark:text-emerald-400">{myStats.attendanceRate}%</div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Present Days', 'أيام الحضور')}</div>
            <div className="text-2xl font-semibold font-mono mt-1">{myStats.presentDays}</div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Late Days', 'أيام التأخير')}</div>
            <div className="text-2xl font-semibold font-mono mt-1 text-amber-600 dark:text-amber-400">{myStats.lateDays}</div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Absences', 'أيام الغياب')}</div>
            <div className="text-2xl font-semibold font-mono mt-1 text-rose-600 dark:text-rose-400">{myStats.absentDays}</div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Total Hours', 'ساعات العمل')}</div>
            <div className="text-2xl font-semibold font-mono mt-1 text-blue-600 dark:text-blue-400">
              {myStats.totalWorkingHours}{tr(lang, 'h', ' س')}
            </div>
          </div>
        </div>
      )}

      {/* Leave Balances & Quick Actions */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-semibold">{tr(lang, 'My Leave Balances', 'أرصدة الإجازات المتاحة')}</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {myBalances.length === 0 ? (
              <div className="py-4 text-slate-400">{tr(lang, 'No leave balances available', 'لا توجد أرصدة إجازات متاحة')}</div>
            ) : (
              myBalances.map((b) => (
                <div key={b.leaveTypeName} className="py-2.5 flex items-center justify-between">
                  <span className="font-medium">{lang === 'ar' ? (b.leaveTypeNameAr || b.leaveTypeName) : b.leaveTypeName}</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {b.remainingDays} / {b.initialDays} {tr(lang, 'days', 'يوم')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-semibold">{tr(lang, 'Quick Self-Service Actions', 'الخدمات الذاتية السريعة')}</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <button
              onClick={() => setCurrentPage('leaves')}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-start space-y-1 transition-colors"
            >
              <CalendarDays className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <div className="font-medium">{tr(lang, 'Request Leave', 'تقديم طلب إجازة')}</div>
              <div className="text-slate-400">{tr(lang, 'Annual, sick, or emergency', 'سنوية، مرضية، أو طارئة')}</div>
            </button>
            <button
              onClick={() => setCurrentPage('permissions')}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-start space-y-1 transition-colors"
            >
              <Clock className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <div className="font-medium">{tr(lang, 'Request Permission', 'تقديم طلب إذن')}</div>
              <div className="text-slate-400">{tr(lang, 'Short late or early leave', 'تأخير صباحي أو انصراف مبكر')}</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
