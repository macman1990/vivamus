import React, { useCallback, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import { apiFetch, publicFetch } from './lib/api';
import { useAppStore, type AuthUser, type CompanyInfo, type CompanySettingsInfo } from './store/useAppStore';
import { clearSyncedFromQueue, getOfflineQueue } from './lib/offlineQueue';
import { AppShell } from './components/AppShell';
import { LoginPage } from './pages/LoginPage';
import { SetupWizardPage } from './pages/SetupWizardPage';
import { DashboardPage } from './pages/DashboardPage';
import { LiveAttendancePage } from './pages/LiveAttendancePage';
import { AttendanceHistoryPage } from './pages/AttendanceHistoryPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { EmployeeProfilePage } from './pages/EmployeeProfilePage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { ShiftsPage } from './pages/ShiftsPage';
import { ShiftAssignmentsPage } from './pages/ShiftAssignmentsPage';
import { LeavesPage } from './pages/LeavesPage';
import { PermissionsPage } from './pages/PermissionsPage';
import { HolidaysPage } from './pages/HolidaysPage';
import { MonthlyReportsPage } from './pages/MonthlyReportsPage';
import { EmployeeReportsPage } from './pages/EmployeeReportsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { UsersPage } from './pages/UsersPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { CompanySettingsPage } from './pages/CompanySettingsPage';
import { SystemSettingsPage } from './pages/SystemSettingsPage';
import { SelfServicePage } from './pages/SelfServicePage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15000,
    },
  },
});

function AppContent() {
  const {
    user,
    sessionToken,
    authMode,
    currentPage,
    setProfile,
    setCurrentPage,
    setTheme,
    setLang,
    theme,
    lang,
    setIsOnline,
    setOfflineQueueCount,
    clearAuth,
  } = useAppStore();

  const [booting, setBooting] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  // Sync theme & RTL/LTR on mount
  useEffect(() => {
    setTheme(theme);
    setLang(lang);
  }, [setTheme, setLang, theme, lang]);

  // Network listeners & auto-sync
  useEffect(() => {
    const syncWhenOnline = async () => {
      setIsOnline(true);
      const queue = getOfflineQueue();
      setOfflineQueueCount(queue.length);
      if (queue.length === 0) return;

      const syncedIds: string[] = [];
      for (const item of queue) {
        if (item.mode === 'KIOSK' && item.employeeCode && item.pin) {
          try {
            await publicFetch('/api/kiosk/punch', {
              method: 'POST',
              body: JSON.stringify({
                employeeCode: item.employeeCode,
                pin: item.pin,
                action: item.action,
                clientTxId: item.clientTxId,
                timestampIso: item.timestampIso,
              }),
            });
            syncedIds.push(item.clientTxId);
          } catch {
            // keep in queue
          }
        }
      }
      if (syncedIds.length > 0) {
        const rem = clearSyncedFromQueue(syncedIds);
        setOfflineQueueCount(rem.length);
      }
    };

    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', syncWhenOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', syncWhenOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setIsOnline, setOfflineQueueCount]);

  const loadAuthenticatedProfile = useCallback(async () => {
    try {
      const me = await apiFetch<{
        user: AuthUser;
        company: CompanyInfo | null;
        settings: CompanySettingsInfo | null;
        employee: Record<string, unknown> | null;
      }>('/api/auth/me');

      setProfile({
        user: me.user,
        company: me.company,
        settings: me.settings,
        employee: me.employee,
      });

      if (!me.company) {
        setNeedsSetup(true);
      } else {
        setNeedsSetup(false);
        if (me.user.role === 'EMPLOYEE') {
          setCurrentPage('self-service');
        } else {
          setCurrentPage('dashboard');
        }
      }
    } catch {
      clearAuth();
    }
  }, [setProfile, setCurrentPage, clearAuth]);

  const checkSetupAndAuth = useCallback(async () => {
    setBooting(true);
    try {
      const status = await publicFetch<{ needsSetup: boolean }>('/api/setup/status');
      setNeedsSetup(status.needsSetup);
      if (!status.needsSetup) {
        await auth.authStateReady();
        if (auth.currentUser || (authMode === 'session' && sessionToken)) {
          await loadAuthenticatedProfile();
        }
      }
    } catch (err) {
      console.error('Boot check failed:', err);
    } finally {
      setBooting(false);
    }
  }, [authMode, sessionToken, loadAuthenticatedProfile]);

  useEffect(() => {
    checkSetupAndAuth();
  }, [checkSetupAndAuth]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && !useAppStore.getState().user && !needsSetup) {
        loadAuthenticatedProfile();
      }
    });
    return () => unsub();
  }, [loadAuthenticatedProfile, needsSetup]);

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        {lang === 'ar' ? 'جاري تهيئة نظام فيفاموس للحضور...' : 'Initializing Vivamus Attendance...'}
      </div>
    );
  }

  if (needsSetup) {
    return (
      <SetupWizardPage
        onCompleted={async () => {
          setNeedsSetup(false);
          await loadAuthenticatedProfile();
        }}
      />
    );
  }

  if (!user) {
    return (
      <LoginPage
        onAuthenticated={async () => {
          await loadAuthenticatedProfile();
        }}
      />
    );
  }

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'live-attendance':
        return <LiveAttendancePage />;
      case 'attendance-history':
        return <AttendanceHistoryPage />;
      case 'employees':
        return <EmployeesPage />;
      case 'employee-profile':
        return <EmployeeProfilePage />;
      case 'departments':
        return <DepartmentsPage />;
      case 'shifts':
        return <ShiftsPage />;
      case 'shift-assignments':
        return <ShiftAssignmentsPage />;
      case 'leaves':
        return <LeavesPage />;
      case 'permissions':
        return <PermissionsPage />;
      case 'holidays':
        return <HolidaysPage />;
      case 'monthly-reports':
        return <MonthlyReportsPage />;
      case 'employee-reports':
        return <EmployeeReportsPage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'users':
        return <UsersPage />;
      case 'audit-logs':
        return <AuditLogsPage />;
      case 'company-settings':
        return <CompanySettingsPage />;
      case 'system-settings':
        return <SystemSettingsPage onRefreshProfile={loadAuthenticatedProfile} />;
      case 'self-service':
        return <SelfServicePage />;
      default:
        return <DashboardPage />;
    }
  };

  return <AppShell>{renderPage()}</AppShell>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppContent />
    </QueryClientProvider>
  );
}
