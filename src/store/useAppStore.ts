import { create } from 'zustand';

export type PageId =
  | 'login'
  | 'setup'
  | 'dashboard'
  | 'live-attendance'
  | 'attendance-history'
  | 'employees'
  | 'employee-profile'
  | 'departments'
  | 'shifts'
  | 'shift-assignments'
  | 'leaves'
  | 'permissions'
  | 'holidays'
  | 'monthly-reports'
  | 'employee-reports'
  | 'notifications'
  | 'users'
  | 'audit-logs'
  | 'company-settings'
  | 'system-settings'
  | 'self-service';

export interface AuthUser {
  userId: number;
  uid: string;
  email: string;
  displayName: string;
  role: 'SUPER_ADMIN' | 'HR_MANAGER' | 'SUPERVISOR' | 'EMPLOYEE';
  companyId: number | null;
  employeeId: number | null;
  supervisorDepartmentId: number | null;
}

export interface CompanyInfo {
  id: number;
  name: string;
  nameAr: string | null;
  slug: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  timezone: string;
  subscriptionTier: string;
  licenseStatus: string;
  setupCompleted: boolean;
  isDemoData: boolean;
}

export interface CompanySettingsInfo {
  workingDays: number[];
  standardDailyHours: string;
  defaultGraceMinutes: number;
  defaultBreakMinutes: number;
  overtimeThresholdMinutes: number;
  overtimeMultiplier: string;
  maxMonthlyPermissionHours: number;
  monthlyClosingDay: number;
  requireReasonForCorrection: boolean;
  kioskEnabled: boolean;
}

interface AppState {
  sessionToken: string | null;
  authMode: 'firebase' | 'session' | null;
  user: AuthUser | null;
  company: CompanyInfo | null;
  settings: CompanySettingsInfo | null;
  employee: Record<string, unknown> | null;
  currentPage: PageId;
  selectedEmployeeId: number | null;
  theme: 'light' | 'dark';
  lang: 'en' | 'ar';
  isOnline: boolean;
  offlineQueueCount: number;

  setSessionToken: (token: string | null, mode: 'firebase' | 'session' | null) => void;
  setProfile: (data: {
    user: AuthUser | null;
    company: CompanyInfo | null;
    settings: CompanySettingsInfo | null;
    employee: Record<string, unknown> | null;
  }) => void;
  setCurrentPage: (page: PageId) => void;
  openEmployeeProfile: (employeeId: number) => void;
  openEmployeeReport: (employeeId: number) => void;
  setTheme: (theme: 'light' | 'dark') => void;
  setLang: (lang: 'en' | 'ar') => void;
  setIsOnline: (online: boolean) => void;
  setOfflineQueueCount: (count: number) => void;
  clearAuth: () => void;
}

const savedTheme: 'light' | 'dark' =
  typeof window !== 'undefined' && localStorage.getItem('vivamus_theme') === 'dark' ? 'dark' : 'light';
const savedLang: 'en' | 'ar' =
  typeof window !== 'undefined' && localStorage.getItem('vivamus_lang') === 'ar' ? 'ar' : 'en';

if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('dark', savedTheme === 'dark');
  document.documentElement.style.colorScheme = savedTheme;
  document.documentElement.dir = savedLang === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = savedLang;
}

export const useAppStore = create<AppState>((set) => ({
  sessionToken: null,
  authMode: null,
  user: null,
  company: null,
  settings: null,
  employee: null,
  currentPage: 'dashboard',
  selectedEmployeeId: null,
  theme: savedTheme,
  lang: savedLang,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  offlineQueueCount: 0,

  setSessionToken: (sessionToken, authMode) => set({ sessionToken, authMode }),
  setProfile: ({ user, company, settings, employee }) =>
    set((state) => ({
      user,
      company,
      settings,
      employee,
      currentPage:
        user?.role === 'EMPLOYEE' && state.currentPage === 'dashboard'
          ? 'self-service'
          : state.currentPage,
    })),
  setCurrentPage: (currentPage) => set({ currentPage }),
  openEmployeeProfile: (selectedEmployeeId) =>
    set({ selectedEmployeeId, currentPage: 'employee-profile' }),
  openEmployeeReport: (selectedEmployeeId) =>
    set({ selectedEmployeeId, currentPage: 'employee-reports' }),
  setTheme: (theme) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('vivamus_theme', theme);
      document.documentElement.classList.toggle('dark', theme === 'dark');
      document.documentElement.style.colorScheme = theme;
    }
    set({ theme });
  },
  setLang: (lang) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('vivamus_lang', lang);
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      document.documentElement.lang = lang;
    }
    set({ lang });
  },
  setIsOnline: (isOnline) => set({ isOnline }),
  setOfflineQueueCount: (offlineQueueCount) => set({ offlineQueueCount }),
  clearAuth: () =>
    set({
      sessionToken: null,
      authMode: null,
      user: null,
      company: null,
      settings: null,
      employee: null,
      currentPage: 'login',
    }),
}));
