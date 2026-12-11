import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type ApiModule = typeof import('./api');

const owner = {
  id: 'u1',
  orgId: 'o1',
  email: 'owner@x.test',
  name: 'Owner One',
  roleId: 'r1',
  roleName: 'Owner',
  roleKind: 'owner',
  locale: 'en',
  permissions: ['users:read', 'roles:write'],
};
const employee = { ...owner, id: 'u2', email: 'emp@x.test', name: 'Emp Two', roleName: 'Employee', roleKind: 'system', permissions: ['sessions:read'] };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let store: Map<string, string>;
let assign: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;
let api: ApiModule;

beforeEach(async () => {
  store = new Map();
  assign = vi.fn();
  fetchMock = vi.fn();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    location: { pathname: '/settings', search: '?tab=roles', assign },
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.resetModules();
  api = await import('./api');
});

describe('signIn', () => {
  it('stores the tokens and exposes the signed-in user and permissions', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { accessToken: 'A1', refreshToken: 'R1', user: owner }));
    const user = await api.signIn('owner@x.test', 'pw');
    expect(user.email).toBe('owner@x.test');
    expect(store.get('pf_token')).toBe('A1');
    expect(store.get('pf_refresh')).toBe('R1');
    expect(api.getCurrentUser()?.roleName).toBe('Owner');
    expect(api.getPermissions()).toEqual(['users:read', 'roles:write']);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/auth\/login$/);
    expect(JSON.parse(init.body as string)).toEqual({ email: 'owner@x.test', password: 'pw' });
  });

  it('reports bad credentials and leaves nobody signed in', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { message: 'Invalid credentials' }));
    await expect(api.signIn('a@x.test', 'wrong')).rejects.toThrow('Invalid email or password');
    expect(store.size).toBe(0);
    expect(api.getCurrentUser()).toBeNull();
  });

  it('reports an unreachable server clearly', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('failed'));
    await expect(api.signIn('a@x.test', 'pw')).rejects.toThrow(/Could not reach the server/);
  });
});

describe('switching accounts', () => {
  it('forgets the previous account before the new credentials are even sent', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { accessToken: 'A1', refreshToken: 'R1', user: owner }));
    await api.signIn('owner@x.test', 'pw');
    expect(api.getPermissions()).toContain('roles:write');

    let seenDuringRequest: { user: unknown; perms: string[]; token: string | undefined } | null = null;
    fetchMock.mockImplementationOnce(async () => {
      seenDuringRequest = { user: api.getCurrentUser(), perms: api.getPermissions(), token: store.get('pf_token') };
      return json(201, { accessToken: 'A2', refreshToken: 'R2', user: employee });
    });
    await api.signIn('emp@x.test', 'pw');

    expect(seenDuringRequest).toEqual({ user: null, perms: [], token: undefined });
    expect(api.getCurrentUser()?.email).toBe('emp@x.test');
    expect(api.getPermissions()).toEqual(['sessions:read']); // nothing carried over from the Owner
    expect(store.get('pf_token')).toBe('A2');
  });

  it('a failed sign-in as the second account does not leave the first one signed in', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { accessToken: 'A1', refreshToken: 'R1', user: owner }));
    await api.signIn('owner@x.test', 'pw');
    fetchMock.mockResolvedValueOnce(json(401, {}));
    await expect(api.signIn('emp@x.test', 'bad')).rejects.toThrow();
    expect(store.size).toBe(0);
    expect(api.getCurrentUser()).toBeNull();
    expect(api.getPermissions()).toEqual([]);
  });
});

describe('signOut', () => {
  it('clears tokens, user and permissions, and navigates to the login page', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { accessToken: 'A1', refreshToken: 'R1', user: owner }));
    await api.signIn('owner@x.test', 'pw');
    const seen: number[] = [];
    api.subscribePermissions(() => seen.push(1));
    api.signOut();
    expect(store.size).toBe(0);
    expect(api.getCurrentUser()).toBeNull();
    expect(api.getPermissions()).toEqual([]);
    expect(seen.length).toBeGreaterThan(0); // subscribed components re-render
    expect(assign).toHaveBeenCalledWith('/login?reason=signed-out');
  });
});

describe('session handling', () => {
  it('never signs anyone in on its own: no token means redirect to login and an error', async () => {
    await expect(api.getAccessToken()).rejects.toBeInstanceOf(api.AuthRequiredError);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign.mock.calls[0][0]).toMatch(/^\/login\?reason=required&next=/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a 401 triggers one refresh and a retry with the new token', async () => {
    store.set('pf_token', 'OLD');
    store.set('pf_refresh', 'R1');
    fetchMock
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(201, { accessToken: 'NEW', refreshToken: 'R2' }))
      .mockResolvedValueOnce(json(200, { ok: true }));
    const res = await api.apiFetch<{ ok: boolean }>('/api/users');
    expect(res.ok).toBe(true);
    expect(store.get('pf_token')).toBe('NEW');
    expect((fetchMock.mock.calls[2][1] as RequestInit).headers).toBeInstanceOf(Headers);
    expect(((fetchMock.mock.calls[2][1] as RequestInit).headers as Headers).get('Authorization')).toBe('Bearer NEW');
  });

  it('an unrenewable session ends: storage cleared, user gone, redirected to login', async () => {
    store.set('pf_token', 'OLD');
    store.set('pf_refresh', 'BAD');
    fetchMock.mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(401, {}));
    await expect(api.apiFetch('/api/users')).rejects.toBeInstanceOf(api.AuthRequiredError);
    expect(store.size).toBe(0);
    expect(api.getCurrentUser()).toBeNull();
    expect(assign.mock.calls[0][0]).toMatch(/^\/login\?reason=expired/);
  });

  it('a 403 refreshes the current user so changed permissions show up', async () => {
    store.set('pf_token', 'T');
    fetchMock
      .mockResolvedValueOnce(json(403, { message: 'Missing required permission' }))
      .mockResolvedValueOnce(json(200, { ...employee, permissions: [] }));
    await expect(api.apiFetch('/api/users')).rejects.toMatchObject({ status: 403, message: 'Missing required permission' });
    await vi.waitFor(() => expect(api.getCurrentUser()?.email).toBe('emp@x.test'));
    expect(api.getPermissions()).toEqual([]);
  });

  it('refreshCurrentUser surfaces a network failure without signing the user out', async () => {
    store.set('pf_token', 'T');
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(api.refreshCurrentUser()).rejects.toThrow();
    expect(store.get('pf_token')).toBe('T');
    expect(assign).not.toHaveBeenCalled();
  });

  it('API error bodies are shown as the message, not raw JSON', async () => {
    store.set('pf_token', 'T');
    fetchMock.mockResolvedValueOnce(json(400, { message: ['name too short', 'bad grants'] }));
    await expect(api.apiFetch('/api/x')).rejects.toMatchObject({ message: 'name too short; bad grants', status: 400 });
  });
});

describe('safeNextPath', () => {
  it('allows only same-site paths', async () => {
    expect(api.safeNextPath('/settings?tab=roles')).toBe('/settings?tab=roles');
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)', '', null, undefined, '/login?x=1']) {
      expect(api.safeNextPath(bad as string | null)).toBe('/');
    }
  });
});

describe('no hardcoded credentials in the dashboard source', () => {
  it('contains no seeded email, default password, or auto-login', () => {
    const root = join(__dirname, '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name)) files.push(p);
      }
    };
    walk(root);
    const offenders = files.filter((f) => /password123|admin@hrnexusai\.local/.test(readFileSync(f, 'utf8')));
    expect(offenders.map((f) => relative(root, f))).toEqual([]);
  });
});
