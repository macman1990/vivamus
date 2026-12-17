import React from 'react';
import { WifiOff } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { tr } from '../lib/formatters';

export const OfflineIndicator: React.FC = () => {
  const { isOnline, offlineQueueCount, lang } = useAppStore();

  if (isOnline && offlineQueueCount === 0) return null;
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 start-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {offlineQueueCount > 0
          ? tr(
              lang,
              `Offline Mode — ${offlineQueueCount} punch(es) queued safely`,
              `وضع عدم الاتصال — تم حفظ ${offlineQueueCount} حركة للمزامنة لاحقاً`,
            )
          : tr(
              lang,
              'Offline Mode — Punches will queue locally until LAN server returns',
              'وضع عدم الاتصال — سيتم حفظ الحركات محلياً حتى عودة الخادم',
            )}
      </span>
    </div>
  );
};
