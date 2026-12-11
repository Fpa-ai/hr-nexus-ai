'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { FeedbackSession, SessionListResponse } from '@pulsefeedback/shared';
import { apiFetch } from '@/lib/api';
import { useHasPermission } from '@/lib/use-permissions';

type MetricTone = 'info' | 'accent' | 'warn';

type Metric = {
  label: string;
  value: string;
  hint: string;
  tone: MetricTone;
};

function deriveHome(sessions: FeedbackSession[]) {
  const byStatus = {
    draft: sessions.filter((s) => s.status === 'draft'),
    scheduled: sessions.filter((s) => s.status === 'scheduled'),
    ongoing: sessions.filter((s) => s.status === 'ongoing'),
    completed: sessions.filter((s) => s.status === 'completed'),
  };

  const responsesCollected = sessions.reduce((sum, s) => sum + (s.progress?.completed ?? 0), 0);
  const needsAttention = sessions.filter(
    (s) =>
      s.progress?.health === 'behind' ||
      (s.status === 'ongoing' &&
        s.endAt != null &&
        new Date(s.endAt).getTime() < Date.now()),
  ).length;

  const metrics: Metric[] = [
    {
      label: 'Active sessions',
      value: String(byStatus.ongoing.length),
      hint: '1:1 and surveys running',
      tone: 'info',
    },
    {
      label: 'Responses collected',
      value: String(responsesCollected),
      hint: 'Across open & completed sessions',
      tone: 'accent',
    },
    {
      label: 'Drafts',
      value: String(byStatus.draft.length),
      hint: 'Not launched yet',
      tone: 'info',
    },
    {
      label: 'Needs attention',
      value: String(needsAttention),
      hint: 'Behind schedule or overdue',
      tone: 'warn',
    },
  ];

  const pipeline = [
    { label: 'Draft', count: byStatus.draft.length },
    { label: 'Scheduled', count: byStatus.scheduled.length },
    { label: 'Collecting', count: byStatus.ongoing.length },
    { label: 'Reported', count: byStatus.completed.length },
  ];

  return { metrics, pipeline, total: sessions.length };
}

export default function TodayPage() {
  const canCreate = useHasPermission('sessions:write');
  const [sessions, setSessions] = useState<FeedbackSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<SessionListResponse>('/api/sessions');
        if (!cancelled) setSessions(data.items);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load home metrics');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const { metrics, pipeline, total } = useMemo(() => deriveHome(sessions), [sessions]);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-ink-muted">{today}</p>
          <h1 className="mt-1 font-serif text-4xl font-bold tracking-tight text-ink">Today</h1>
          <p className="mt-2 max-w-2xl text-ink-muted">
            Run 1:1 discussions and surveys, wrap them in programs, and let AI draft session
            prompts — then approve before anything launches.
          </p>
        </div>
        {canCreate ? (
          <Link href="/sessions/create" className="btn btn-primary">
            + Create session
          </Link>
        ) : null}
      </div>

      {error ? (
        <p className="mt-6 rounded-2xl border border-line bg-warn-soft px-4 py-3 text-sm text-ink">
          {error}
        </p>
      ) : null}

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((m) => (
          <div
            key={m.label}
            className={`rounded-3xl border border-line/80 p-4 shadow-[var(--card-shadow)] backdrop-blur-sm ${
              m.tone === 'accent'
                ? 'bg-accent-soft/90'
                : m.tone === 'warn'
                  ? 'bg-warn-soft/90'
                  : 'bg-white/75'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">{m.label}</p>
            <p className="mt-2 font-serif text-3xl font-bold text-ink">
              {loading ? '—' : m.value}
            </p>
            <p className="mt-1 text-sm text-ink-muted">{m.hint}</p>
          </div>
        ))}
      </div>

      <section className="surface-card mt-8 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-2xl font-bold text-ink">Your pipeline</h2>
          <p className="text-sm text-ink-muted">
            {loading ? 'Loading…' : `${total} sessions · Design → Invite → Collect → Report`}
          </p>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-info-soft">
          <div className="h-full w-full rounded-full bg-[linear-gradient(90deg,#2f6bff_0%,#22d3ee_45%,#a855f7_75%,#1c2436_100%)] opacity-90" />
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-4">
          {pipeline.map((step) => (
            <div key={step.label}>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">{step.label}</p>
              <p className="mt-1 font-serif text-3xl font-bold text-ink">
                {loading ? '—' : step.count}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <section className="surface-card p-5">
          <h2 className="font-serif text-2xl font-bold text-ink">Quick actions</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Jump into sessions, create a new one, or open programs.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {canCreate ? (
              <Link href="/sessions/create" className="btn btn-primary">
                + Create session
              </Link>
            ) : null}
            <Link href="/sessions" className="btn btn-secondary">
              View sessions
            </Link>
            <Link href="/programs" className="btn btn-secondary">
              Programs
            </Link>
          </div>
        </section>

        <section className="surface-card p-5">
          <h2 className="font-serif text-2xl font-bold text-ink">Live from seed</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Metrics pull from <code className="rounded-lg bg-info-soft px-1.5 py-0.5">GET /api/sessions</code>
            . Sign in with a development test account (see{' '}
            <code className="rounded-lg bg-info-soft px-1.5 py-0.5">docs/rbac-dev-testing.md</code>).
          </p>
        </section>
      </div>
    </div>
  );
}
