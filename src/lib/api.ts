import type { PermissionKey } from '@pulsefeedback/shared';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const TOKEN_KEY = 'pf_token';
const REFRESH_KEY = 'pf_refresh';

/**
 * The signed-in user as reported by the API (`/api/auth/login`, `/api/auth/me`). The server is the
 * only source of truth: nothing here is derived from, or can be edited into, local storage. The
 * permission list is for showing/hiding UI only — the API re-checks every request.
 */
export interface CurrentUser {
  id: string;
  orgId: string;
  email: string;
  name: string;
  roleId: string;
  roleName: string | null;
  roleKind: 'owner' | 'custom' | 'system' | null;
  locale: string;
  permissions: PermissionKey[];
}

export class AuthRequiredError extends Error {
  constructor(message = 'Please sign in to continue.') {
    super(message);
    this.name = 'AuthRequiredError';
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// ---- in-memory current-user store -------------------------------------------------------------

let currentUser: CurrentUser | null = null;
let currentPermissions: PermissionKey[] = [];
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((l) => l());
}

export function setCurrentUser(next: CurrentUser | null): void {
  currentUser = next;
  currentPermissions = next?.permissions ?? [];
  notify();
}

export function getCurrentUser(): CurrentUser | null {
  return currentUser;
}

/** Kept for existing callers; prefer `setCurrentUser`. */
export function setPermissions(next: PermissionKey[]): void {
  currentPermissions = next;
  if (currentUser) currentUser = { ...currentUser, permissions: next };
  notify();
}

export function getPermissions(): PermissionKey[] {
  return currentPermissions;
}

export function subscribePermissions(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ---- token storage (localStorage; wrapped because it can throw or be absent) -------------------

function readKey(key: string): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeKey(key: string, value: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // storage unavailable (private mode / blocked): the session simply will not persist
  }
}

export function getStoredToken(): string | null {
  return readKey(TOKEN_KEY);
}

function storeTokens(access: string, refresh?: string | null): void {
  writeKey(TOKEN_KEY, access);
  if (refresh) writeKey(REFRESH_KEY, refresh);
}

/** Forgets the session completely: tokens, current user and every permission held in memory. */
export function clearSession(): void {
  writeKey(TOKEN_KEY, null);
  writeKey(REFRESH_KEY, null);
  setCurrentUser(null);
}

// ---- navigation helpers ----------------------------------------------------------------------

let redirecting = false;

export type LoginReason = 'expired' | 'required' | 'signed-out';

export function redirectToLogin(reason: LoginReason): void {
  if (typeof window === 'undefined' || redirecting) return;
  if (window.location.pathname.startsWith('/login')) return;
  redirecting = true;
  const next = window.location.pathname + window.location.search;
  const qs = new URLSearchParams({ reason });
  if (reason !== 'signed-out' && next !== '/') qs.set('next', next);
  // A full navigation (not a client-side push) drops every piece of in-memory UI state, so nothing
  // from the previous account can still be rendered by a cached component.
  window.location.assign(`/login?${qs.toString()}`);
}

/** Only same-site paths are allowed as a post-login destination (no open redirect). */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  if (raw.startsWith('/login')) return '/';
  return raw;
}

// ---- sign in / out ---------------------------------------------------------------------------

export async function signIn(email: string, password: string): Promise<CurrentUser> {
  // Whoever was signed in before is gone before the new credentials are even sent.
  clearSession();
  let res: Response;
  try {
    res = await fetch(`${API}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new ApiError('Could not reach the server. Check that the API is running.', 0);
  }
  if (res.status === 401) throw new ApiError('Invalid email or password', 401);
  if (!res.ok) throw new ApiError('Sign-in failed. Please try again.', res.status);
  const data = (await res.json()) as {
    accessToken: string;
    refreshToken?: string;
    user: CurrentUser;
  };
  storeTokens(data.accessToken, data.refreshToken);
  setCurrentUser(data.user);
  return data.user;
}

export function signOut(): void {
  clearSession();
  if (typeof window !== 'undefined') window.location.assign('/login?reason=signed-out');
}

// ---- token renewal and current-user refresh --------------------------------------------------

let renewing: Promise<string> | null = null;

/**
 * Exchanges the refresh token for a new access token (single flight). If that fails the session is
 * over: it is cleared and the user is sent to the login page.
 */
export function renewAccessToken(): Promise<string> {
  if (renewing) return renewing;
  renewing = (async () => {
    const refreshToken = readKey(REFRESH_KEY);
    if (refreshToken) {
      try {
        const res = await fetch(`${API}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (res.ok) {
          const data = (await res.json()) as { accessToken: string; refreshToken?: string };
          storeTokens(data.accessToken, data.refreshToken);
          return data.accessToken;
        }
      } catch {
        // fall through: treated as an ended session
      }
    }
    clearSession();
    redirectToLogin('expired');
    throw new AuthRequiredError('Your session has expired. Please sign in again.');
  })().finally(() => {
    renewing = null;
  });
  return renewing;
}

export async function getAccessToken(): Promise<string> {
  const token = getStoredToken();
  if (token) return token;
  redirectToLogin('required');
  throw new AuthRequiredError();
}

/**
 * Re-reads the current user (identity, role, permissions) from the server. Returns null if there is
 * no valid session (the user is redirected to sign in). Network errors are thrown, not treated as
 * sign-out, so a brief outage does not log anyone out.
 */
export async function refreshCurrentUser(): Promise<CurrentUser | null> {
  let token = getStoredToken();
  if (!token) {
    redirectToLogin('required');
    return null;
  }
  let res = await fetch(`${API}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    try {
      token = await renewAccessToken();
    } catch {
      return null;
    }
    res = await fetch(`${API}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) {
      clearSession();
      redirectToLogin('expired');
      return null;
    }
  }
  if (!res.ok) throw new ApiError(`Could not load your account (${res.status})`, res.status);
  const me = (await res.json()) as CurrentUser;
  setCurrentUser(me);
  return me;
}

// ---- authenticated requests ------------------------------------------------------------------

export function messageFrom(text: string, status: number): string {
  try {
    const body = JSON.parse(text) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join('; ');
    if (typeof body.message === 'string') return body.message;
  } catch {
    // not JSON — fall through
  }
  return text || `Request failed (${status})`;
}

/**
 * fetch() with the signed-in user's bearer token. A 401 triggers one token renewal and retry; if
 * that fails the session ends. A 403 refreshes the current user in the background, because the
 * usual cause is that their role or permissions changed since the page was loaded.
 */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  let token = await getAccessToken();
  const send = (t: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${t}`);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return fetch(`${API}${path}`, { ...init, headers });
  };

  let res: Response;
  try {
    res = await send(token);
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }
  if (res.status === 401) {
    token = await renewAccessToken();
    res = await send(token);
    if (res.status === 401) {
      clearSession();
      redirectToLogin('expired');
      throw new AuthRequiredError('Your session has expired. Please sign in again.');
    }
  }
  if (res.status === 403) void refreshCurrentUser().catch(() => undefined);
  return res;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(path, init);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ApiError(messageFrom(text, res.status), res.status);
  }
  return res.json() as Promise<T>;
}
