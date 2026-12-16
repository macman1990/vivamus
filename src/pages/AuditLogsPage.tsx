import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { formatDateTimeLocalized, tr } from '../lib/formatters';

interface AuditRow {
  id: number;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export function AuditLogsPage() {
  const { lang, company } = useAppStore();
  const dict = t(lang);
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch<{ logs: AuditRow[] }>('/api/audit-logs'),
  });

  const logs = (data?.logs ?? []).filter(
    (l) =>
      !search ||
      l.actorName.toLowerCase().includes(search.toLowerCase()) ||
      l.action.toLowerCase().includes(search.toLowerCase()) ||
      l.entityType.toLowerCase().includes(search.toLowerCase()) ||
      (l.reason || '').toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
        <div className="relative max-w-xs flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(lang, 'Filter audit trail...', 'بحث في سجل المراجعة...')}
            className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm"
          />
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
          {logs.length} {tr(lang, 'entries', 'سجل')}
        </div>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Timestamp', 'التاريخ والوقت')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Actor', 'المنفذ')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Action', 'الإجراء')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Entity', 'السجل')}</th>
                <th className="text-start px-4 py-3 font-medium">{tr(lang, 'Reason', 'السبب / الملاحظة')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">{dict.common.loading}</td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">{dict.common.noData}</td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400">
                      {formatDateTimeLocalized(l.createdAt, lang, company?.timezone)}
                    </td>
                    <td className="px-4 py-2.5 font-medium">{l.actorName}</td>
                    <td className="px-4 py-2.5 font-mono text-blue-600 dark:text-blue-400" dir="ltr">{l.action}</td>
                    <td className="px-4 py-2.5 font-mono" dir="ltr">{l.entityType} #{l.entityId}</td>
                    <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">{l.reason || '—'}</td>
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
