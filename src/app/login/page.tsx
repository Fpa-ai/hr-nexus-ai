'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { safeNextPath, signIn } from '@/lib/api';

const REASONS: Record<string, string> = {
  expired: 'Your session has expired or was ended. Please sign in again.',
  required: 'Please sign in to continue.',
  'signed-out': 'You have been signed out.',
};

function LoginForm() {
  const params = useSearchParams();
  const reason = params.get('reason');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      // Full navigation (not router.push): the app shell starts from a clean slate for this account.
      window.location.assign(safeNextPath(params.get('next')));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(47,107,255,0.22),transparent_42%),radial-gradient(circle_at_80%_10%,rgba(168,85,247,0.16),transparent_40%),radial-gradient(circle_at_70%_80%,rgba(34,211,238,0.14),transparent_45%)]"
      />
      <form
        onSubmit={onSubmit}
        className="glass-card relative w-full max-w-md p-8"
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#2f6bff,#22d3ee)] shadow-[0_10px_24px_-12px_rgba(47,107,255,0.9)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M4 19V9M10 19V5M16 19v-7M22 19V11" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </span>
          <div>
            <p className="font-serif text-2xl font-bold tracking-tight text-ink">HR Nexus AI</p>
            <p className="text-sm text-ink-muted">HR dashboard sign in</p>
          </div>
        </div>

        {reason && REASONS[reason] && !error ? (
          <p role="status" className="mt-4 rounded-2xl bg-info-soft px-3 py-2 text-sm text-ink-muted">
            {REASONS[reason]}
          </p>
        ) : null}

        <label className="mt-6 block text-sm font-medium text-ink-muted">
          Email
          <input
            className="mt-1 w-full rounded-2xl border border-line bg-white/80 px-3 py-2.5 text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            autoComplete="username"
            required
          />
        </label>

        <label className="mt-4 block text-sm font-medium text-ink-muted">
          Password
          <input
            className="mt-1 w-full rounded-2xl border border-line bg-white/80 px-3 py-2.5 text-ink outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type="password"
            autoComplete="current-password"
            required
          />
        </label>

        {error ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={loading}
          className="btn btn-primary mt-6 w-full disabled:opacity-60"
        >
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
