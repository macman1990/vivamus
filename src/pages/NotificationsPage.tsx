import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { formatDateTimeLocalized, tr } from '../lib/formatters';

interface NotificationRow {
  id: number;
  title: string;
  titleAr: string | null;
  message: string;
  messageAr: string | null;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export function NotificationsPage() {
  const { lang, company } = useAppStore();
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch<{ notifications: NotificationRow[] }>('/api/notifications'),
  });

  const markRead = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllRead = useMutation({
    mutationFn: () => apiFetch('/api/notifications/read-all', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const rows = data?.notifications ?? [];
  const unreadCount = rows.filter((r) => !r.isRead).length;

  const categoryLabel = (cat: string) => {
    const map: Record<string, { en: string; ar: string }> = {
      LEAVE: { en: 'LEAVE', ar: 'إجازات' },
      PERMISSION: { en: 'PERMISSION', ar: 'أذونات' },
      ATTENDANCE: { en: 'ATTENDANCE', ar: 'حضور' },
      SYSTEM: { en: 'SYSTEM', ar: 'النظام' },
    };
    const found = map[cat];
    return found ? (lang === 'ar' ? found.ar : found.en) : cat;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {lang === 'ar' ? `${unreadCount} إشعار غير مقروء` : `${unreadCount} unread notifications`}
        </div>
        <button
          onClick={() => markAllRead.mutate()}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <CheckCheck className="w-3.5 h-3.5" />
          <span>{tr(lang, 'Mark All Read', 'تحديد الكل كمقروء')}</span>
        </button>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">{tr(lang, 'No notifications yet', 'لا توجد إشعارات حتى الآن')}</div>
        ) : (
          rows.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${
                !n.isRead ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell className={`w-4 h-4 mt-0.5 shrink-0 ${n.isRead ? 'text-slate-400' : 'text-blue-600 dark:text-blue-400'}`} />
                <div>
                  <div className="text-sm font-medium">{lang === 'ar' ? (n.titleAr || n.title) : n.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === 'ar' ? (n.messageAr || n.message) : n.message}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono mt-1">
                    {categoryLabel(n.category)} · {formatDateTimeLocalized(n.createdAt, lang, company?.timezone)}
                  </div>
                </div>
              </div>
              {!n.isRead && (
                <button
                  onClick={() => markRead.mutate(n.id)}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                >
                  {tr(lang, 'Mark read', 'تحديد كمقروء')}
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
