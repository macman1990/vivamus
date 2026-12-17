import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock, KeyRound, LogIn, LogOut, MapPin } from 'lucide-react';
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
  const { user, company, lang, isOnline, setOfflineQueueCount, setCurrentPage, setSessionToken, authMode } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');
  const [currentSecret, setCurrentSecret] = useState('');
  const [newSecret, setNewSecret] = useState('');
  const [confirmSecret, setConfirmSecret] = useState('');
  const [credNotice, setCredNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data: liveData, error: liveError } = useQuery({
    queryKey: ['self-live', user?.employeeId],
    enabled: Boolean(user?.employeeId),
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

  const { data: geoStatus } = useQuery({
    queryKey: ['geofence-status'],
    queryFn: () =>
      apiFetch<{ enabled: boolean; enforceStrict: boolean; radiusMeters: number }>(
        '/api/attendance/geofence-status',
      ),
  });

  const readBrowserCoords = async (): Promise<{
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number;
    warning?: string;
  }> => {
    if (!geoStatus?.enabled) return {};
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return {
        warning: tr(
          lang,
          'Geolocation is unavailable in this browser.',
          'خدمة تحديد الموقع غير متاحة في هذا المتصفح.',
        ),
      };
    }
    return await new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy),
          }),
        (err) => {
          const msg =
            err.code === 1
              ? tr(
                  lang,
                  'Location permission denied (on mobile/LAN, HTTPS is required by browsers).',
                  'تم رفض إذن الموقع الجغرافي (يتطلب المتصفح رابط HTTPS على الشبكة المحلية).',
                )
              : tr(lang, 'Could not determine GPS position.', 'تعذر تحديد الموقع الجغرافي حالياً.');
          resolve({ warning: msg });
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
      );
    });
  };

  const punchMutation = useMutation({
    mutationFn: async (action: 'CHECK_IN' | 'CHECK_OUT') => {
      const txId = `portal-${user?.employeeId}-${Date.now()}`;
      const gps = await readBrowserCoords();
      if (gps.warning && geoStatus?.enforceStrict && isOnline) {
        throw new Error(gps.warning);
      }

      if (!isOnline) {
        const q = enqueueOfflinePunch({
          clientTxId: txId,
          employeeId: user?.employeeId ?? undefined,
          action,
          timestampIso: new Date().toISOString(),
          mode: 'PORTAL',
          latitude: gps.latitude,
          longitude: gps.longitude,
          accuracyMeters: gps.accuracyMeters,
        });
        setOfflineQueueCount(q.length);
        return { offlineQueued: true, gpsWarning: gps.warning };
      }
      return apiFetch<{
        geofence?: { status: string; distanceMeters: number | null };
      }>(action === 'CHECK_IN' ? '/api/attendance/check-in' : '/api/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({
          clientTxId: txId,
          latitude: gps.latitude,
          longitude: gps.longitude,
          accuracyMeters: gps.accuracyMeters,
        }),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['self-live'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      const typed = res as {
        offlineQueued?: boolean;
        gpsWarning?: string;
        geofence?: { status: string; distanceMeters: number | null };
      };
      if (typed.offlineQueued) {
        setNotice(
          tr(
            lang,
            'Saved offline. Will sync automatically when online.',
            'تم الحفظ محلياً وسيتم المزامنة تلقائياً عند توفر الاتصال.',
          ),
        );
      } else if (typed.geofence?.status === 'OUT_OF_RANGE') {
        setNotice(
          tr(
            lang,
            `Attendance recorded with geofence warning (${typed.geofence.distanceMeters}m from office).`,
            `تم التسجيل مع تنبيه النطاق الجغرافي (${typed.geofence.distanceMeters} متر عن المقر).`,
          ),
        );
      } else {
        setNotice(tr(lang, 'Attendance timestamp recorded.', 'تم تسجيل وقت الحضور بنجاح.'));
      }
    },
    onError: (err) => setNotice(err instanceof Error ? err.message : tr(lang, 'Unable to record attendance', 'تعذر تسجيل الحضور')),
  });

  const changeCredMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; token?: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentSecret, newSecret }),
      }),
    onSuccess: (res) => {
      if (res.token && authMode !== 'firebase') {
        setSessionToken(res.token, 'session');
      }
      setCurrentSecret('');
      setNewSecret('');
      setConfirmSecret('');
      setCredNotice({
        type: 'ok',
        text: tr(
          lang,
          user?.role === 'EMPLOYEE'
            ? 'PIN updated successfully. Use your new PIN for future logins and kiosk punches.'
            : 'Password updated successfully across active sessions.',
          user?.role === 'EMPLOYEE'
            ? 'تم تحديث الرمز السري بنجاح. استخدم الرمز الجديد لتسجيل الدخول وجهاز الحضور.'
            : 'تم تحديث كلمة المرور بنجاح.',
        ),
      });
    },
    onError: (err) => {
      setCredNotice({
        type: 'err',
        text: err instanceof Error ? err.message : tr(lang, 'Failed to update credentials', 'تعذر تحديث كلمة المرور'),
      });
    },
  });

  const handleChangeCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    setCredNotice(null);
    if (newSecret !== confirmSecret) {
      setCredNotice({
        type: 'err',
        text: tr(lang, 'New PIN / password confirmation does not match.', 'تأكيد كلمة المرور أو الرمز السري غير متطابق.'),
      });
      return;
    }
    changeCredMutation.mutate();
  };

  const myRow = user?.employeeId
    ? liveData?.rows.find((r) => r.employeeId === user.employeeId) ?? null
    : null;
  const myStats = monthlyData?.employees[0];
  const myBalances = (leaveData?.balances ?? []).filter((b) => b.employeeId === user?.employeeId);
  const compDisplay = lang === 'ar' ? (company?.nameAr || company?.name) : company?.name;
  const shiftDisplay = myRow ? (lang === 'ar' ? (myRow.shiftNameAr || myRow.shiftName) : myRow.shiftName) : tr(lang, 'Assigned Shift', 'الوردية المخصصة');

  return (
    <div className="space-y-6">
      {liveError && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
          {liveError instanceof Error ? liveError.message : tr(lang, 'Unable to load attendance data', 'تعذر تحميل بيانات الحضور')}
        </div>
      )}

      {/* Personal Punch Panel */}
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {compDisplay} · {formatDateLocalized(liveData?.workDate ?? new Date().toISOString().slice(0, 10), lang)}
          </div>
          <h2 className="text-2xl font-semibold">
            {lang === 'ar' ? `مرحباً، ${user?.displayName}` : `Welcome, ${user?.displayName}`}
          </h2>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center flex-wrap gap-3">
            <span>{shiftDisplay}</span>
            <span>·</span>
            <StatusText status={myRow?.status ?? 'ABSENT'} />
            {geoStatus?.enabled && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                  <MapPin className="w-3.5 h-3.5" />
                  {geoStatus.enforceStrict
                    ? tr(lang, `GPS Required (${geoStatus.radiusMeters}m)`, `موقع GPS مطلوب (${geoStatus.radiusMeters}م)`)
                    : tr(lang, `GPS Monitored (${geoStatus.radiusMeters}m)`, `تحقق GPS (${geoStatus.radiusMeters}م)`)}
                </span>
              </>
            )}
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

      {/* Self-Service Security: Change PIN / Password */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h3 className="text-sm font-semibold">
            {user?.role === 'EMPLOYEE'
              ? tr(lang, 'Change Personal PIN', 'تغيير الرمز السري الشخصي (PIN)')
              : tr(lang, 'Change Account Password', 'تغيير كلمة المرور')}
          </h3>
        </div>
        {credNotice && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              credNotice.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
            }`}
          >
            {credNotice.text}
          </div>
        )}
        <form onSubmit={handleChangeCredentials} className="grid sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {user?.role === 'EMPLOYEE' ? tr(lang, 'Current PIN', 'الرمز الحالي') : tr(lang, 'Current Password', 'كلمة المرور الحالية')}
            </label>
            <input
              type="password"
              required
              dir="ltr"
              value={currentSecret}
              onChange={(e) => setCurrentSecret(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {user?.role === 'EMPLOYEE' ? tr(lang, 'New PIN (4+ chars)', 'الرمز الجديد (4 خانات فأكثر)') : tr(lang, 'New Password (6+ chars)', 'كلمة المرور الجديدة')}
            </label>
            <input
              type="password"
              required
              minLength={user?.role === 'EMPLOYEE' ? 4 : 6}
              dir="ltr"
              value={newSecret}
              onChange={(e) => setNewSecret(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono"
            />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {tr(lang, 'Confirm New', 'تأكيد الجديد')}
              </label>
              <input
                type="password"
                required
                dir="ltr"
                value={confirmSecret}
                onChange={(e) => setConfirmSecret(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={changeCredMutation.isPending}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium whitespace-nowrap hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50"
            >
              {changeCredMutation.isPending ? dict.common.loading : tr(lang, 'Update', 'تحديث')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
