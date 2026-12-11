'use client';

import { useCallback, useEffect, useState } from 'react';
import { getStoredToken, redirectToLogin, refreshCurrentUser } from '@/lib/api';

/**
 * Renders the app only for a verified session. On mount it checks the token against the API
 * (which also loads the user's current role and permissions); with no valid session it sends the
 * visitor to /login — it never signs anyone in on their behalf. It re-verifies whenever the tab
 * regains focus, so a role change made by an administrator shows up without a manual reload.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<'checking' | 'ready' | 'error'>('checking');
  const [message, setMessage] = useState<string | null>(null);

  const verify = useCallback(async () => {
    setState((s) => (s === 'ready' ? s : 'checking'));
    try {
      const user = await refreshCurrentUser();
      if (user) setState('ready'); // null = redirect to /login already under way
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not verify your session.');
      setState((s) => (s === 'ready' ? s : 'error'));
    }
  }, []);

  useEffect(() => {
    if (!getStoredToken()) {
      redirectToLogin('required');
      return;
    }
    void verify();
    const onFocus = () => {
      if (getStoredToken()) void verify();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') onFocus();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [verify]);

  if (state === 'ready') return <>{children}</>;

  return (
    <div className="flex min-h-screen items-center justify-center px-4" aria-busy={state === 'checking'}>
      {state === 'error' ? (
        <div role="alert" className="max-w-sm rounded-2xl border border-line bg-warn-soft p-6 text-center text-sm text-ink">
          <p className="font-medium">We couldn’t verify your session.</p>
          <p className="mt-1 text-ink-muted">{message}</p>
          <button type="button" className="btn btn-secondary mt-4" onClick={() => void verify()}>
            Try again
          </button>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">Checking your session…</p>
      )}
    </div>
  );
}
