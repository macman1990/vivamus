import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Edit3, Search, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { discardQueueItem, getOfflineQueue } from '../lib/offlineQueue';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { tr } from '../lib/formatters';
import { StatusText, formatIsoTime, formatMinutesAsHours } from '../components/StatusText';

interface LiveRow {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  fullNameAr: string | null;
  departmentId: number | null;
  departmentName: string;
  departmentNameAr?: string;
  recordId: number | null;
  workDate: string;
  shiftName: string;
  shiftNameAr?: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: string;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  isManualOverride: boolean;
}

export function LiveAttendancePage() {
  const { lang, user, openEmployeeProfile } = useAppStore();
  const dict = t(lang);
  const queryClient = useQueryClient();

  const { setOfflineQueueCount } = useAppStore();
  const [dateFilter, setDateFilter] = useState(() => new Date().toISOString().slice(0, 10));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [editingRow, setEditingRow] = useState<LiveRow | null>(null);
  const [editStatus, setEditStatus] = useState('PRESENT');
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState('');
  const [failedQueueItems, setFailedQueueItems] = useState(() =>
    getOfflineQueue().filter((item) => Boolean(item.lastError)),
  );

  const { data, isLoading } = useQuery({
    queryKey: ['attendance-live', dateFilter],
    queryFn: () => apiFetch<{ workDate: string; timezone: string; rows: LiveRow[] }>(`/api/attendance/live?date=${dateFilter}`),
  });

  const { data: exceptionsData } = useQuery({
    queryKey: ['attendance-exceptions'],
    enabled: user?.role === 'SUPER_ADMIN' || user?.role === 'HR_MANAGER' || user?.role === 'SUPERVISOR',
    queryFn: () =>
      apiFetch<{
        exceptions: Array<{
          id: number;
          employeeCode: string;
          employeeName: string;
          employeeNameAr?: string;
          workDate: string;
          exceptionType: string;
          notes: string | null;
        }>;
      }>('/api/attendance/exceptions'),
  });

  const correctMutation = useMutation({
    mutationFn: async (payload: { recordId: number; status: string; reason: string }) => {
      return apiFetch(`/api/attendance/${payload.recordId}/correct`, {
        method: 'PATCH',
        body: JSON.stringify({ status: payload.status, reason: payload.reason }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendance-live'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setEditingRow(null);
      setEditReason('');
      setEditError('');
    },
    onError: (err) => {
      setEditError(err instanceof Error ? err.message : tr(lang, 'Update failed', 'تعذر حفظ التعديل'));
    },
  });

  const canCorrect = user?.role === 'SUPER_ADMIN' || user?.role === 'HR_MANAGER' || user?.role === 'SUPERVISOR';

  const rows = (data?.rows ?? []).filter((r) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !search ||
      r.fullName.toLowerCase().includes(q) ||
      (r.fullNameAr || '').toLowerCase().includes(q) ||
      r.employeeCode.toLowerCase().includes(q) ||
      r.departmentName.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.common.search}
              className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
            />
          </div>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm font-mono"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
          >
            <option value="ALL">{dict.common.allStatuses}</option>
            <option value="PRESENT">{dict.statuses.PRESENT}</option>
            <option value="LATE">{dict.statuses.LATE}</option>
            <option value="INCOMPLETE">{dict.statuses.INCOMPLETE}</option>
            <option value="ABSENT">{dict.statuses.ABSENT}</option>
            <option value="ON_LEAVE">{dict.statuses.ON_LEAVE}</option>
            <option value="OVERTIME">{dict.statuses.OVERTIME}</option>
          </select>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          {rows.length} {tr(lang, 'employees', 'موظف')}
        </div>
      </div>

      {failedQueueItems.length > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{tr(lang, `${failedQueueItems.length} Failed Offline Sync Punch(es)`, `${failedQueueItems.length} حركة محلية فشل مزامنتها`)}</span>
          </div>
          <div className="space-y-1.5 text-xs">
            {failedQueueItems.map((item) => (
              <div key={item.clientTxId} className="flex items-center justify-between gap-2 bg-white/80 dark:bg-slate-900/80 px-3 py-2 rounded-lg">
                <div>
                  <span className="font-mono font-semibold">{item.employeeCode || `#${item.employeeId}`}</span>
                  {' · '}
                  <span>{item.action}</span>
                  {' · '}
                  <span className="text-rose-600 dark:text-rose-400">{item.lastError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const remaining = discardQueueItem(item.clientTxId);
                    setOfflineQueueCount(remaining.length);
                    setFailedQueueItems(remaining.filter((q) => Boolean(q.lastError)));
                  }}
                  className="p-1 text-slate-400 hover:text-rose-600"
                  title={tr(lang, 'Discard failed item', 'حذف الحركة الفاشلة')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {(exceptionsData?.exceptions.length ?? 0) > 0 && (
        <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {tr(
                lang,
                `${exceptionsData!.exceptions.length} Attendance Exception(s) Requiring Review (Last 30 Days)`,
                `${exceptionsData!.exceptions.length} مخالفة/استثناء حضور يتطلب المراجعة (آخر 30 يوماً)`,
              )}
            </span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {exceptionsData!.exceptions.slice(0, 6).map((ex) => (
              <div key={ex.id} className="px-3 py-2 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-amber-200/70 dark:border-amber-900/40">
                <div className="font-medium flex items-center justify-between gap-2">
                  <span className="truncate">{lang === 'ar' ? (ex.employeeNameAr || ex.employeeName) : ex.employeeName}</span>
                  <span className="font-mono text-[11px] text-slate-500">{ex.workDate}</span>
                </div>
                <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5 truncate">
                  {ex.exceptionType === 'OFFLINE_TIMESTAMP_MISMATCH'
                    ? tr(lang, 'Offline sync timestamp variance', 'فارق توقيت مزامنة دون إنترنت')
                    : ex.exceptionType === 'GEOFENCE_WARNING'
                      ? tr(lang, 'Geofence radius warning', 'تنبيه النطاق الجغرافي')
                      : tr(lang, 'Missing check-out punch', 'انصراف غير مسجل')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'ID', 'الرقم')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Employee', 'الموظف')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Shift', 'الوردية')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Check-In', 'الحضور')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Check-Out', 'الانصراف')}</th>
                <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Worked', 'الساعات')}</th>
                <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Late (m)', 'تأخير (د)')}</th>
                <th className="text-end px-4 py-3 font-medium">{tr(lang, 'OT (m)', 'إضافي (د)')}</th>
                <th className="text-start px-4 py-3 font-medium">{dict.common.status}</th>
                {canCorrect && <th className="text-end px-4 py-3 font-medium">{dict.common.actions}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-xs text-slate-400">
                    {dict.common.loading}
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-xs text-slate-400">
                    {dict.common.noData}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.employeeId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">{r.employeeCode}</td>
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => openEmployeeProfile(r.employeeId)}
                        className="font-medium text-start hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                      >
                        {lang === 'ar' ? (r.fullNameAr || r.fullName) : r.fullName}
                      </button>
                      <div className="text-xs text-slate-400">
                        {lang === 'ar' ? (r.departmentNameAr || r.departmentName) : r.departmentName}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                      {lang === 'ar' ? (r.shiftNameAr || r.shiftName) : r.shiftName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                      {formatIsoTime(r.checkInAt, data?.timezone, lang)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                      {formatIsoTime(r.checkOutAt, data?.timezone, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs tabular-nums">
                      {r.workedMinutes > 0 ? formatMinutesAsHours(r.workedMinutes, lang) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400">
                      {r.lateMinutes > 0 ? r.lateMinutes : '0'}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400">
                      {r.overtimeMinutes > 0 ? r.overtimeMinutes : '0'}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusText status={r.status} />
                      {r.isManualOverride && (
                        <div className="text-[11px] text-slate-400">{tr(lang, 'Manual override', 'تعديل يدوي')}</div>
                      )}
                    </td>
                    {canCorrect && (
                      <td className="px-4 py-2.5 text-end">
                        {r.recordId ? (
                          <button
                            onClick={() => {
                              setEditingRow(r);
                              setEditStatus(r.status);
                              setEditReason('');
                              setEditError('');
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            title={tr(lang, 'Correct attendance record', 'تصحيح سجل الحضور')}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Correction Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {tr(lang, 'Manual Attendance Correction', 'تصحيح سجل الحضور يدوياً')}
              </h3>
              <button onClick={() => setEditingRow(null)} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? (editingRow.fullNameAr || editingRow.fullName) : editingRow.fullName} ({editingRow.employeeCode}) · {editingRow.workDate}
            </div>
            {editError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
                {editError}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1">{tr(lang, 'Updated Status', 'الحالة الجديدة')}</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              >
                <option value="PRESENT">{dict.statuses.PRESENT}</option>
                <option value="LATE">{dict.statuses.LATE}</option>
                <option value="EARLY_LEAVE">{dict.statuses.EARLY_LEAVE}</option>
                <option value="OVERTIME">{dict.statuses.OVERTIME}</option>
                <option value="PERMISSION">{dict.statuses.PERMISSION}</option>
                <option value="ON_LEAVE">{dict.statuses.ON_LEAVE}</option>
                <option value="ABSENT">{dict.statuses.ABSENT}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {tr(lang, 'Reason for Modification (Audit Trail)', 'سبب التعديل (يُسجل في سجل التدقيق)')}
              </label>
              <textarea
                rows={3}
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder={tr(lang, 'Explain why this attendance record is being modified...', 'اكتب سبب تعديل سجل الحضور...')}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEditingRow(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium"
              >
                {dict.common.cancel}
              </button>
              <button
                disabled={editReason.trim().length < 3 || correctMutation.isPending}
                onClick={() =>
                  editingRow.recordId &&
                  correctMutation.mutate({
                    recordId: editingRow.recordId,
                    status: editStatus,
                    reason: editReason.trim(),
                  })
                }
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
              >
                {dict.common.save}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
