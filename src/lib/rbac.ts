import type { AuthUser, PageId } from '../store/useAppStore';

export type RoleName = AuthUser['role'];

export const ROLE_ALLOWED_PAGES: Record<RoleName, ReadonlySet<PageId>> = {
  SUPER_ADMIN: new Set<PageId>([
    'dashboard',
    'self-service',
    'live-attendance',
    'attendance-history',
    'employees',
    'employee-profile',
    'departments',
    'shifts',
    'shift-assignments',
    'leaves',
    'permissions',
    'holidays',
    'monthly-reports',
    'employee-reports',
    'notifications',
    'users',
    'audit-logs',
    'company-settings',
    'system-settings',
  ]),
  HR_MANAGER: new Set<PageId>([
    'dashboard',
    'self-service',
    'live-attendance',
    'attendance-history',
    'employees',
    'employee-profile',
    'departments',
    'shifts',
    'shift-assignments',
    'leaves',
    'permissions',
    'holidays',
    'monthly-reports',
    'employee-reports',
    'notifications',
    'audit-logs',
    'company-settings',
  ]),
  SUPERVISOR: new Set<PageId>([
    'dashboard',
    'self-service',
    'live-attendance',
    'attendance-history',
    'employees',
    'employee-profile',
    'leaves',
    'permissions',
    'holidays',
    'monthly-reports',
    'employee-reports',
    'notifications',
  ]),
  EMPLOYEE: new Set<PageId>([
    'self-service',
    'attendance-history',
    'leaves',
    'permissions',
    'holidays',
    'employee-reports',
    'notifications',
  ]),
};

export function getDefaultPageForRole(role: RoleName): PageId {
  return role === 'EMPLOYEE' ? 'self-service' : 'dashboard';
}

export function isPageAllowedForRole(role: RoleName, page: PageId): boolean {
  const allowed = ROLE_ALLOWED_PAGES[role];
  if (!allowed) return false;
  return allowed.has(page);
}

export function resolveAuthorizedPage(role: RoleName | undefined, requestedPage: PageId): PageId {
  if (!role) return 'login';
  if (isPageAllowedForRole(role, requestedPage)) {
    return requestedPage;
  }
  return getDefaultPageForRole(role);
}
