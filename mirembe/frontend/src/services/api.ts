import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import i18n from '@/i18n';
import type { ApiData, ApiErrorBody, FieldIssue, Paged, RefreshResponse } from '@/types/api';

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || '/api';

/**
 * The single HTTP client. The access token lives in memory only; the refresh token is an
 * HttpOnly cookie the browser sends to /api/auth/* (withCredentials).
 */
export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 20_000,
  headers: { 'Content-Type': 'application/json' },
});

// ---------------- Access token (memory only) ----------------
let accessToken: string | null = null;
export const getAccessToken = () => accessToken;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

type SessionListener = () => void;
const expiredListeners = new Set<SessionListener>();
/** Subscribe to "the session has ended and could not be refreshed". Returns an unsubscribe function. */
export function onSessionExpired(listener: SessionListener) {
  expiredListeners.add(listener);
  return () => void expiredListeners.delete(listener);
}

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  config.headers['Accept-Language'] = i18n.language ?? 'en';
  return config;
});

// ---------------- Silent refresh ----------------
// Many requests can fail with 401 at once when the token expires; they all wait on one refresh.
let refreshing: Promise<string> | null = null;

export function refreshAccessToken(): Promise<string> {
  refreshing ??= axios
    .post<ApiData<RefreshResponse>>(`${API_BASE_URL}/auth/refresh`, null, { withCredentials: true })
    .then((res) => {
      setAccessToken(res.data.data.accessToken);
      return res.data.data.accessToken;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

interface RetriableConfig extends InternalAxiosRequestConfig { _retried?: boolean }
const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout'];

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError<ApiErrorBody>) => {
    const config = error.config as RetriableConfig | undefined;
    const isAuthCall = NO_REFRESH.some((p) => config?.url?.includes(p));
    if (error.response?.status === 401 && config && !config._retried && !isAuthCall && accessToken) {
      config._retried = true;
      try {
        const token = await refreshAccessToken();
        config.headers.Authorization = `Bearer ${token}`;
        return api(config);
      } catch {
        setAccessToken(null);
        expiredListeners.forEach((l) => l());
      }
    }
    throw toApiError(error);
  },
);

// ---------------- Errors ----------------
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly fieldErrors: Record<string, string> = {},
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  get isNetwork() { return this.code === 'NETWORK_ERROR'; }
  get isValidation() { return this.code === 'VALIDATION_ERROR'; }
  get isUnauthorized() { return this.status === 401; }
  get isForbidden() { return this.status === 403; }
  get isNotFound() { return this.status === 404; }
  get isConflict() { return this.status === 409; }
}

function toApiError(error: AxiosError<ApiErrorBody>): ApiError {
  if (!error.response) {
    return new ApiError('We could not reach Mirembe. Check your connection and try again.', 0, 'NETWORK_ERROR');
  }
  const body = error.response.data?.error;
  const fieldErrors: Record<string, string> = {};
  if (body?.code === 'VALIDATION_ERROR' && Array.isArray(body.details)) {
    for (const issue of body.details as FieldIssue[]) {
      if (issue.path && !fieldErrors[issue.path]) fieldErrors[issue.path] = issue.message;
    }
  }
  const status = error.response.status;
  const fallback = status === 429 ? 'Too many requests. Please wait a moment and try again.' : status >= 500 ? 'Something went wrong on our side. Please try again.' : 'The request could not be completed.';
  return new ApiError(body?.message ?? fallback, status, body?.code ?? `HTTP_${status}`, fieldErrors, body?.details);
}

/** Human-readable message for any thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}

// ---------------- Unwrapping helpers ----------------
export const data = <T>(res: AxiosResponse<ApiData<T>>): T => res.data.data;
export const paged = <T>(res: AxiosResponse<Paged<T>>): Paged<T> => res.data;

/** Drops empty values so they are not sent as query parameters. */
export function cleanParams<T extends object>(params?: T): Partial<T> | undefined {
  if (!params) return undefined;
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v]),
  ) as Partial<T>;
}
