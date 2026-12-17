import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  UserCheck,
  UserCog,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAppStore, type PageId } from '../store/useAppStore';
import { t } from '../lib/i18n';
import { roleLabel, tr } from '../lib/formatters';
import { logOutFirebase } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { isPageAllowedForRole } from '../lib/rbac';
import { clearSyncedFromQueue, getOfflineQueue, markQueueItemsFailed } from '../lib/offlineQueue';
import { PWAInstallButton } from './PWAInstallButton';

interface NavGroup {
  labelEn: string;
  labelAr: string;
  items: Array<{
    id: PageId;
    labelKey: keyof ReturnType<typeof t>['nav'];
    icon: React.ComponentType<{ className?: string }>;
    roles: Array<'SUPER_ADMIN' | 'HR_MANAGER' | 'SUPERVISOR' | 'EMPLOYEE'>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelEn: 'Overview',
    labelAr: 'نظرة عامة',
    items: [
      { id: 'dashboard', labelKey: 'dashboard', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'] },
      { id: 'self-service', labelKey: 'selfService', icon: UserCheck, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR', 'EMPLOYEE'] },
      { id: 'live-attendance', labelKey: 'liveAttendance', icon: Activity, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'] },
      { id: 'attendance-history', labelKey: 'attendanceHistory', icon: History, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR', 'EMPLOYEE'] },
    ],
  },
  {
    labelEn: 'Workforce & Shifts',
    labelAr: 'الموظفون والورديات',
    items: [
      { id: 'employees', labelKey: 'employees', icon: Users, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'] },
      { id: 'departments', labelKey: 'departments', icon: Building2, roles: ['SUPER_ADMIN', 'HR_MANAGER'] },
      { id: 'shifts', labelKey: 'shifts', icon: Clock, roles: ['SUPER_ADMIN', 'HR_MANAGER'] },
      { id: 'shift-assignments', labelKey: 'shiftAssignments', icon: CalendarRange, roles: ['SUPER_ADMIN', 'HR_MANAGER'] },
    ],
  },
  {
    labelEn: 'Time Off & Holidays',
    labelAr: 'الإجازات والعطلات',
    items: [
      { id: 'leaves', labelKey: 'leaves', icon: CalendarDays, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR', 'EMPLOYEE'] },
      { id: 'permissions', labelKey: 'permissions', icon: ClipboardCheck, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR', 'EMPLOYEE'] },
      { id: 'holidays', labelKey: 'holidays', icon: CalendarDays, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR', 'EMPLOYEE'] },
    ],
  },
  {
    labelEn: 'Reports & Analytics',
    labelAr: 'التقارير والتحليلات',
    items: [
      { id: 'monthly-reports', labelKey: 'monthlyReports', icon: FileSpreadsheet, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'] },
      { id: 'employee-reports', labelKey: 'employeeReports', icon: BarChart3, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR', 'EMPLOYEE'] },
    ],
  },
  {
    labelEn: 'Administration',
    labelAr: 'الإدارة والنظام',
    items: [
      { id: 'notifications', labelKey: 'notifications', icon: Bell, roles: ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR', 'EMPLOYEE'] },
      { id: 'users', labelKey: 'users', icon: UserCog, roles: ['SUPER_ADMIN'] },
      { id: 'audit-logs', labelKey: 'auditLogs', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'HR_MANAGER'] },
      { id: 'company-settings', labelKey: 'companySettings', icon: Settings, roles: ['SUPER_ADMIN', 'HR_MANAGER'] },
      { id: 'system-settings', labelKey: 'systemSettings', icon: Sliders, roles: ['SUPER_ADMIN'] },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    company,
    currentPage,
    setCurrentPage,
    theme,
    setTheme,
    lang,
    setLang,
    isOnline,
    offlineQueueCount,
    setOfflineQueueCount,
    clearAuth,
  } = useAppStore();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const queryClient = useQueryClient();
  const dict = t(lang);

  useEffect(() => {
    setOfflineQueueCount(getOfflineQueue().length);
  }, [setOfflineQueueCount]);

  useEffect(() => {
    let active = true;
    apiFetch<{ notifications: Array<{ isRead: boolean }> }>('/api/notifications')
      .then((res) => {
        if (active) setUnreadCount(res.notifications.filter((n) => !n.isRead).length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentPage]);

  const handleSyncQueue = async () => {
    const queue = getOfflineQueue();
    if (queue.length === 0) return;
    setSyncing(true);
    try {
      const portalItems = queue.filter((q) => q.mode === 'PORTAL');
      const syncedIds: string[] = [];
      if (portalItems.length > 0) {
        const res = await apiFetch<{ results: Array<{ clientTxId: string; status: string; error?: string }> }>('/api/attendance/sync', {
          method: 'POST',
          body: JSON.stringify({ transactions: portalItems }),
        });
        const failedMap: Record<string, string> = {};
        for (const r of res.results) {
          if (r.status !== 'FAILED') {
            syncedIds.push(r.clientTxId);
          } else {
            failedMap[r.clientTxId] = r.error || 'Sync rejected by server';
          }
        }
        if (Object.keys(failedMap).length > 0) {
          markQueueItemsFailed(failedMap);
        }
      }
      const remaining = clearSyncedFromQueue(syncedIds);
      setOfflineQueueCount(remaining.length);
    } catch {
      // keep queued items for next attempt
    } finally {
      setSyncing(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if already expired
    }
    try {
      await logOutFirebase();
    } catch {
      // ignore if session-only
    }
    queryClient.clear();
    clearAuth();
  };

  const role = user?.role ?? 'EMPLOYEE';

  const currentTitle = (() => {
    for (const g of NAV_GROUPS) {
      const found = g.items.find((i) => i.id === currentPage);
      if (found) return dict.nav[found.labelKey];
    }
    if (currentPage === 'employee-profile') return tr(lang, 'Employee Profile', 'ملف الموظف');
    return dict.brand;
  })();

  const displayCompanyName =
    lang === 'ar' ? (company?.nameAr || company?.name || 'فيفاموس') : (company?.name ?? 'Vivamus');

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 select-none">
      <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold tracking-tight text-white truncate">
            {dict.brand}
          </div>
          <div className="text-xs text-slate-400 truncate mt-0.5">
            {displayCompanyName}
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label={tr(lang, 'Close navigation', 'إغلاق القائمة')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => item.roles.includes(role) && isPageAllowedForRole(role, item.id),
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.labelEn}>
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400">
                {lang === 'ar' ? group.labelAr : group.labelEn}
              </div>
              <div className="flex flex-col gap-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = currentPage === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setCurrentPage(item.id);
                        setMobileOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-600 text-white font-medium'
                          : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{dict.nav[item.labelKey]}</span>
                      </span>
                      {item.id === 'notifications' && unreadCount > 0 && (
                        <span className="text-xs font-mono tabular-nums text-blue-300">
                          {unreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800/80 flex flex-col gap-2">
        <div className="px-2.5 py-2 rounded-lg bg-slate-900/90 border border-slate-800">
          <div className="text-xs font-medium text-white truncate">{user?.displayName}</div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5">
            {roleLabel(user?.role ?? 'EMPLOYEE', lang)}
          </div>
        </div>
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0 rtl:rotate-180" />
          <span>{dict.nav.signOut}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-e border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{sidebarContent}</div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
              aria-label={tr(lang, 'Open menu', 'فتح القائمة')}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                {displayCompanyName}
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-white truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {offlineQueueCount > 0 && (
              <button
                onClick={handleSyncQueue}
                disabled={syncing || !isOnline}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>{dict.common.syncNow} ({offlineQueueCount})</span>
              </button>
            )}

            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              )}
              <span>{isOnline ? dict.common.online : dict.common.offline}</span>
            </div>

            <PWAInstallButton />

            <button
              onClick={() => setCurrentPage('notifications')}
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={dict.nav.notifications}
              title={dict.nav.notifications}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-mono flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              title={tr(lang, 'Switch language', 'تغيير اللغة')}
            >
              {lang === 'en' ? 'عربي' : 'EN'}
            </button>

            <button
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              aria-label={tr(lang, 'Toggle theme', 'تغيير المظهر')}
              title={theme === 'light' ? dict.common.darkMode : dict.common.lightMode}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              <span className="hidden sm:inline">
                {theme === 'light' ? dict.common.darkMode : dict.common.lightMode}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
