'use client';

export interface ApiResponse<T> {
  data?: T;
  error?: string;
  status: number;
}

export interface BootstrapCompany {
  id: string;
  code: string;
  name: string;
}

export interface BootstrapStatus {
  initialized: boolean;
  requiresBootstrapToken: boolean;
  installation?: {
    id: string;
    name: string;
  };
  companies?: BootstrapCompany[];
}

export interface SessionTiming {
  id: string;
  createdAt: string;
  expiresAt: string;
  maxExpiresAt: string;
  idleTimeoutSeconds: number;
  idleWarningSeconds: number;
  serverNow: string;
}

export interface SessionContext {
  user: {
    id: string;
    username: string;
    mfaEnabled: boolean;
  };
  installationId: string;
  companyId: string;
  installation: {
    id: string;
    name: string;
  };
  company: {
    id: string;
    code: string;
    name: string;
    mfaRequired?: boolean;
  } | null;
  companies: Array<{
    id: string;
    code: string;
    name: string;
    isActive: boolean;
  }>;
  roles: Array<{
    id: string;
    name: string;
    isSystem: boolean;
  }>;
  permissions: string[];
  isAdministrator: boolean;
  session: SessionTiming | null;
}

export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<ApiResponse<T>> {
  try {
    const headers = new Headers(options.headers || {});
    if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }

    const res = await fetch(endpoint, {
      ...options,
      headers,
      credentials: 'same-origin',
      cache: options.cache ?? 'no-store',
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await res.json() : null;

    if (!res.ok) {
      const rawMessage = data?.message || data?.error || `HTTP error ${res.status}`;
      const errorMsg = Array.isArray(rawMessage) ? rawMessage.join(', ') : String(rawMessage);
      return { error: errorMsg, status: res.status };
    }

    return { data: data as T, status: res.status };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Network request failed';
    return { error: errorMsg, status: 0 };
  }
}

export async function getCsrfToken(): Promise<{ token?: string; error?: string; status: number }> {
  const res = await apiFetch<{ csrfToken?: string }>('/api/auth/csrf', {
    method: 'GET',
    cache: 'no-store',
  });
  if (!res.data?.csrfToken) {
    return {
      error: res.error || 'Could not obtain a security token. Refresh and try again.',
      status: res.status,
    };
  }
  return { token: res.data.csrfToken, status: res.status };
}

export async function apiMutate<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<ApiResponse<T>> {
  const csrf = await getCsrfToken();
  if (!csrf.token) {
    return {
      error: csrf.error || 'Unable to obtain CSRF security token.',
      status: csrf.status,
    };
  }

  const headers = new Headers(options.headers || {});
  headers.set('x-mfc-csrf', csrf.token);

  return apiFetch<T>(endpoint, {
    ...options,
    headers,
  });
}

export function extractErrorMessage(err: unknown, fallback = 'Request failed.'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}
