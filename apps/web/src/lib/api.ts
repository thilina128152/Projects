export class ApiError extends Error {
  constructor(public status: number, message: string, public code: string, public details?: { path: string; message: string }[]) {
    super(message);
  }
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let authVersion = 0;
export const setAccessToken = (t: string | null) => { accessToken = t; authVersion++; };

async function raw(path: string, init: RequestInit & { json?: unknown } = {}) {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return fetch(`/api/v1${path}`, { ...init, headers, credentials: 'include', body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
}

export async function tryRefresh(): Promise<boolean> {
  const version = authVersion;
  refreshing ??= (async () => {
    try {
      const refresh = async () => {
        if (version !== authVersion) return false;
        const res = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' });
        if (!res.ok || version !== authVersion) return false;
        const data = await res.json();
        if (version !== authVersion) return false;
        accessToken = data.accessToken;
        return true;
      };
      return typeof navigator !== 'undefined' && navigator.locks
        ? await navigator.locks.request('taskforge-refresh', refresh)
        : await refresh();
    } catch {
      return false;
    } finally {
      setTimeout(() => { refreshing = null; }, 0);
    }
  })();
  return refreshing;
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const version = authVersion;
  const sessionEndpoint = /^\/auth\/(login|register|refresh|logout)(?:\?|$)/.test(path);
  let res = await raw(path, init);
  if (version !== authVersion) throw new ApiError(409, 'Your account changed. Try again.', 'session_changed');
  if (res.status === 401 && !sessionEndpoint && (await tryRefresh())) res = await raw(path, init);
  if (version !== authVersion) throw new ApiError(409, 'Your account changed. Try again.', 'session_changed');
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const e = body?.error;
    if (res.status === 401 && !sessionEndpoint) window.dispatchEvent(new Event('tf:signed-out'));
    throw new ApiError(res.status, e?.message ?? 'Something went wrong', e?.code ?? 'error', e?.details);
  }
  return body as T;
}

export const get = <T,>(p: string) => api<T>(p);
export const post = <T,>(p: string, json?: unknown) => api<T>(p, { method: 'POST', json: json ?? {} });
export const patch = <T,>(p: string, json: unknown) => api<T>(p, { method: 'PATCH', json });
export const put = <T,>(p: string, json: unknown) => api<T>(p, { method: 'PUT', json });
export const del = <T = void,>(p: string) => api<T>(p, { method: 'DELETE' });
