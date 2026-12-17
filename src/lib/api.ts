import { auth } from './firebase';
import { useAppStore } from '../store/useAppStore';

export async function getAuthHeaders(extra?: HeadersInit): Promise<Headers> {
  const state = useAppStore.getState();
  const headers = new Headers(extra);
  headers.set('X-Requested-With', 'VivamusApp');

  if (state.authMode === 'session' && state.sessionToken) {
    headers.set('Authorization', `Bearer ${state.sessionToken}`);
  } else {
    await auth.authStateReady();
    const fbUser = auth.currentUser;
    if (fbUser) {
      const token = await fbUser.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    } else if (state.sessionToken) {
      headers.set('Authorization', `Bearer ${state.sessionToken}`);
    }
  }
  return headers;
}

export async function apiFetch<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = await getAuthHeaders(init.headers);

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    if (res.status === 401) {
      useAppStore.getState().clearAuth();
    }
    const errMsg = (data as { error?: string })?.error || `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export async function publicFetch<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'VivamusApp');
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    const errMsg = (data as { error?: string })?.error || `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}
