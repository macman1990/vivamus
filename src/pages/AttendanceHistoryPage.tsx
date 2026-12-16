import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateTimeLocalized, syncSourceLabel, tr } from '../lib/formatters';
import { StatusText, formatIsoTime, formatMinutesAsHours } from '../components/StatusText';

interface HistoryRecord {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  employeeNameAr: string;
  departmentName: string;
  departmentNameAr?: string;
  workDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: string;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  syncSource: string;
  isManualOverride: boolean;
  notes: string | null;
}

export function AttendanceHistoryPage() {
  const { lang, company } = useAppStore();
  const dict = t(lang);
  const timeZone = company?.timezone ?? 'Africa/Cairo';

  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 14);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedRecordId, setSelectedRecordId] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['attendance-history', startDate, endDate],
    queryFn: () =>
      apiFetch<{ records: HistoryRecord[] }>(
        `/api/attendance/history?startDate=${startDate}&endDate=${endDate}`,
      ),
  });

  const { data: eventsData } = useQuery({
    queryKey: ['attendance-events', selectedRecordId],
    enabled: Boolean(selectedRecordId),
    queryFn: () =>
      apiFetch<{
        events: Array<{
          id: number;
          eventType: string;
          eventTime: string;
          reason: string | null;
          deviceInfo: string | null;
          originalValue: Record<string, unknown> | null;
          updatedValue: Record<string, unknown> | null;
        }>;
      }>(`/api/attendance/events/${selectedRecordId}`),
  });

  const records = data?.records ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">{dict.common.from}</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">{dict.common.to}</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          {records.length} {tr(lang, 'records', 'سجل')}
        </div>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-start px-4 py-3 font-medium">{dict.common.date}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Employee', 'الموظف')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'In', 'الحضور')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Out', 'الانصراف')}</th>
                <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Worked', 'المدة')}</th>
                <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Late', 'تأخير')}</th>
                <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Overtime', 'إضافي')}</th>
                <th className="text-start px-4 py-3 font-medium">{dict.common.status}</th>
                <th className="text-end px-4 py-3 font-medium">{tr(lang, 'Trail', 'التفاصيل')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-400">
                    {dict.common.loading}
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-400">
                    {dict.common.noData}
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{r.workDate}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{lang === 'ar' ? (r.employeeNameAr || r.employeeName) : r.employeeName}</div>
                      <div className="text-xs font-mono text-slate-400">
                        {r.employeeCode} · {lang === 'ar' ? (r.departmentNameAr || r.departmentName) : r.departmentName}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{formatIsoTime(r.checkInAt, timeZone, lang)}</td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{formatIsoTime(r.checkOutAt, timeZone, lang)}</td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs tabular-nums">{formatMinutesAsHours(r.workedMinutes, lang)}</td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400">
                      {r.lateMinutes}{tr(lang, 'm', ' د')}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400">
                      {r.overtimeMinutes}{tr(lang, 'm', ' د')}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusText status={r.status} />
                      <div className="text-[11px] text-slate-400">{syncSourceLabel(r.syncSource, lang)}</div>
                    </td>
                    <td className="px-4 py-2.5 text-end">
                      <button
                        onClick={() => setSelectedRecordId(r.id)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={tr(lang, 'View event log', 'عرض سجل الأحداث')}
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedRecordId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {tr(lang, 'Attendance Event History', 'سجل حركات وتعديلات السجل')}
              </h3>
              <button onClick={() => setSelectedRecordId(null)} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-col gap-3 max-h-80 overflow-y-auto">
              {(eventsData?.events ?? []).length === 0 ? (
                <div className="text-xs text-slate-400 py-4 text-center">{tr(lang, 'No events logged', 'لا توجد حركات مسجلة')}</div>
              ) : (
                eventsData?.events.map((ev) => (
                  <div key={ev.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex flex-col gap-1">
                    <div className="flex items-center justify-between font-medium">
                      <span>{ev.eventType}</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {formatDateTimeLocalized(ev.eventTime, lang, timeZone)}
                      </span>
                    </div>
                    {ev.deviceInfo && <div className="text-slate-500 dark:text-slate-400">{tr(lang, 'Source:', 'المصدر:')} {ev.deviceInfo}</div>}
                    {ev.reason && <div className="text-amber-600 dark:text-amber-400">{tr(lang, 'Reason:', 'السبب:')} {ev.reason}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
