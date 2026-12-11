'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { SessionStatus } from '@pulsefeedback/shared';
import {
  ATTENTION_LABEL,
  formatDate,
  formatRange,
  plural,
  STATUS_LABEL,
  STATUS_ORDER,
  type Insight,
  type InsightTone,
  type ReportSession,
  type ReportStep,
  type Timeline,
} from '@/lib/campaign-report';

/** One colour language for statuses everywhere: completed green, ongoing blue, scheduled amber. */
export const STATUS_TONE: Record<string, { badge: string; bar: string; dot: string }> = {
  completed: { badge: 'bg-emerald-50 text-emerald-800 ring-emerald-600/25', bar: 'bg-emerald-600', dot: 'bg-emerald-600' },
  ongoing: { badge: 'bg-blue-50 text-blue-800 ring-blue-600/25', bar: 'bg-blue-600', dot: 'bg-blue-600' },
  scheduled: { badge: 'bg-amber-50 text-amber-900 ring-amber-600/25', bar: 'bg-amber-500', dot: 'bg-amber-500' },
  draft: { badge: 'bg-slate-100 text-slate-700 ring-slate-500/25', bar: 'bg-slate-400', dot: 'bg-slate-400' },
  archived: { badge: 'bg-stone-100 text-stone-600 ring-stone-400/30', bar: 'bg-stone-300', dot: 'bg-stone-300' },
};

const FALLBACK_TONE = STATUS_TONE.draft;

export function StatusBadge({ status, className = '' }: { status: string; className?: string }) {
  const tone = STATUS_TONE[status] ?? FALLBACK_TONE;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone.badge} ${className}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function TypeBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md bg-info-soft px-2 py-0.5 text-xs font-medium text-ink-muted ring-1 ring-inset ring-line">
      {children}
    </span>
  );
}

export function ProgressBar({
  percent,
  label,
  tone = 'bg-accent',
  size = 'md',
}: {
  percent: number;
  label: string;
  tone?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const h = size === 'lg' ? 'h-3.5' : size === 'sm' ? 'h-1.5' : 'h-2.5';
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className={`w-full overflow-hidden rounded-full bg-ink/10 ${h}`}
    >
      <div className={`h-full rounded-full transition-[width] duration-500 ${tone}`} style={{ width: `${value}%` }} />
    </div>
  );
}

export function sessionBarTone(s: ReportSession): string {
  return (STATUS_TONE[s.status] ?? FALLBACK_TONE).bar;
}

export function Section({
  title,
  eyebrow,
  children,
  aside,
  id,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  aside?: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="rounded-2xl border border-line bg-bg-elevated p-5 shadow-(--card-shadow) sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          {eyebrow ? (
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">{eyebrow}</p>
          ) : null}
          <h2 className="font-serif text-xl tracking-tight text-ink sm:text-2xl">{title}</h2>
        </div>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-bg px-5 py-8 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      {children ? <p className="mx-auto mt-1 max-w-md text-xs text-ink-muted">{children}</p> : null}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  dot,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  dot?: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-bg-elevated p-4 shadow-(--card-shadow)">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
        {dot ? <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} /> : null}
        {label}
      </p>
      <p className="mt-1.5 text-3xl font-semibold tabular-nums tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

/** Stacked bar of sessions per status plus a legend; every session is in exactly one segment. */
export function StatusDistribution({ counts, total }: { counts: Record<SessionStatus, number>; total: number }) {
  if (total === 0) return <p className="text-sm text-ink-muted">No sessions to chart.</p>;
  const parts = STATUS_ORDER.filter((s) => counts[s] > 0);
  return (
    <div>
      <div
        role="img"
        aria-label={parts.map((s) => `${counts[s]} ${STATUS_LABEL[s].toLowerCase()}`).join(', ')}
        className="flex h-3.5 w-full overflow-hidden rounded-full bg-ink/10"
      >
        {parts.map((s) => (
          <div
            key={s}
            title={`${STATUS_LABEL[s]}: ${counts[s]}`}
            className={`${STATUS_TONE[s].bar} first:rounded-l-full last:rounded-r-full`}
            style={{ width: `${(counts[s] / total) * 100}%` }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-muted">
        {parts.map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${STATUS_TONE[s].dot}`} />
            {STATUS_LABEL[s]}{' '}
            <strong className="font-semibold tabular-nums text-ink">{counts[s]}</strong>
            <span className="tabular-nums">({Math.round((counts[s] / total) * 100)}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ParticipantLine({ s }: { s: ReportSession }) {
  if (s.invited <= 0) return <>No participants invited</>;
  return (
    <>
      <strong className="font-semibold tabular-nums text-ink">{s.completed}</strong> of{' '}
      <span className="tabular-nums">{s.invited}</span> responded
      {s.hasDataIssue ? ' · counts need review' : ''}
    </>
  );
}

/** Card used by the campaign detail page. */
export function SessionCard({ session: s }: { session: ReportSession }) {
  const dates = formatRange(s.startAt, s.endAt);
  return (
    <li className="rounded-xl border border-line bg-bg-elevated p-4 shadow-(--card-shadow) transition-colors hover:border-accent/40">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {s.stepNumber ? (
              <span className="rounded-md bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">
                Step {s.stepNumber}
              </span>
            ) : null}
            <TypeBadge>{s.typeLabel}</TypeBadge>
            <StatusBadge status={s.status} />
            {s.overdue ? (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20">
                Past end date
              </span>
            ) : null}
          </div>
          <h3 className="mt-2 break-words text-base font-semibold leading-snug text-ink">{s.title}</h3>
          {dates ? <p className="mt-0.5 text-xs text-ink-muted">{dates}</p> : null}
        </div>
        <Link href={s.href} className="btn btn-secondary shrink-0">
          View session
        </Link>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <ProgressBar percent={s.percentage} label={`${s.title} response progress`} tone={sessionBarTone(s)} />
        <span className="w-11 shrink-0 text-right text-sm font-semibold tabular-nums text-ink">{s.percentage}%</span>
      </div>
      <p className="mt-1.5 text-xs text-ink-muted">
        <ParticipantLine s={s} />
      </p>
    </li>
  );
}

const STEP_STATE_STYLE: Record<ReportStep['state'], { ring: string; node: string; label: string }> = {
  completed: { ring: 'border-emerald-600/40', node: 'bg-emerald-600 text-white', label: 'Completed' },
  current: { ring: 'border-blue-600 ring-2 ring-blue-600/15', node: 'bg-blue-600 text-white', label: 'In progress' },
  upcoming: { ring: 'border-line', node: 'bg-info-soft text-ink-muted', label: 'Upcoming' },
};

/** Ordered linked-campaign steps: Step 1 → Step 2 → … with each step's session, status and progress. */
export function LinkedSteps({ steps }: { steps: ReportStep[] }) {
  return (
    <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {steps.map((step, i) => {
        const style = STEP_STATE_STYLE[step.state];
        const s = step.session;
        return (
          <li key={step.id} className="relative">
            <div className={`h-full rounded-xl border bg-bg-elevated p-4 ${style.ring}`}>
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${style.node}`}
                >
                  {step.state === 'completed' ? '✓' : step.number}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                    Step {step.number} · {style.label}
                  </p>
                  <h3 className="break-words text-sm font-semibold text-ink">{step.title}</h3>
                </div>
              </div>
              {s ? (
                <div className="mt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge status={s.status} />
                    <span className="text-xs font-semibold tabular-nums text-ink">{s.percentage}%</span>
                  </div>
                  <div className="mt-2">
                    <ProgressBar percent={s.percentage} label={`Step ${step.number} progress`} tone={sessionBarTone(s)} size="sm" />
                  </div>
                  <p className="mt-1.5 truncate text-xs text-ink-muted" title={s.title}>
                    {s.title}
                  </p>
                  <Link href={s.href} className="mt-2 inline-block text-xs font-semibold text-accent hover:underline">
                    View session →
                  </Link>
                </div>
              ) : (
                <p className="mt-3 text-xs text-ink-muted">No session is linked to this step.</p>
              )}
            </div>
            {i < steps.length - 1 ? (
              <span
                aria-hidden="true"
                className="absolute -bottom-3.5 left-1/2 z-10 -translate-x-1/2 text-ink-muted md:hidden"
              >
                ↓
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

const INSIGHT_STYLE: Record<InsightTone, { bar: string; icon: string; mark: string }> = {
  good: { bar: 'border-l-emerald-600', icon: 'text-emerald-700', mark: '✓' },
  info: { bar: 'border-l-blue-600', icon: 'text-blue-700', mark: 'i' },
  warn: { bar: 'border-l-amber-500', icon: 'text-amber-700', mark: '!' },
  neutral: { bar: 'border-l-slate-300', icon: 'text-slate-500', mark: '•' },
};

export function InsightList({ insights }: { insights: Insight[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {insights.map((i) => {
        const st = INSIGHT_STYLE[i.tone];
        return (
          <li key={i.title + i.detail} className={`rounded-lg border border-line border-l-4 bg-bg px-4 py-3 ${st.bar}`}>
            <p className="flex items-start gap-2 text-sm font-semibold text-ink">
              <span aria-hidden="true" className={`mt-px w-4 shrink-0 text-center font-bold ${st.icon}`}>
                {st.mark}
              </span>
              {i.title}
            </p>
            <p className="mt-1 pl-6 text-xs leading-relaxed text-ink-muted">{i.detail}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** Horizontal timeline: one bar per session across the campaign window, with a "now" marker. */
export function TimelineChart({ timeline }: { timeline: Timeline }) {
  return (
    <div>
      <div className="flex justify-between text-[11px] font-medium text-ink-muted">
        <span>{formatDate(timeline.startAt)}</span>
        <span>{formatDate(timeline.endAt)}</span>
      </div>
      <div className="relative mt-2 rounded-lg border border-line bg-bg p-3">
        {timeline.nowPercent !== null ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-2 z-10 border-l border-dashed border-red-500/70"
            style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${timeline.nowPercent / 100})` }}
          >
            <span className="absolute -top-1 left-1 rounded bg-red-500 px-1 text-[9px] font-semibold uppercase text-white">
              Now
            </span>
          </div>
        ) : null}
        <ul className="space-y-2.5 pt-3">
          {timeline.bars.map((b) => (
            <li key={b.id} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,11rem)_1fr]">
              <span className="truncate text-xs font-medium text-ink" title={b.label}>
                {b.label}
              </span>
              <div className="relative h-4 rounded bg-ink/5">
                <div
                  className={`absolute top-0 h-4 rounded ${STATUS_TONE[b.status]?.bar ?? FALLBACK_TONE.bar}`}
                  style={{ left: `${b.left}%`, width: `${Math.min(b.width, 100 - b.left)}%` }}
                  title={`${formatDate(b.startAt)} – ${formatDate(b.endAt)}`}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function AttentionList({ items }: { items: Array<{ session: ReportSession; reasons: ReportSession['attention'] }> }) {
  return (
    <ul className="space-y-2">
      {items.map(({ session, reasons }) => (
        <li
          key={session.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/60 bg-amber-50/60 px-4 py-2.5"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{session.title}</p>
            <p className="text-xs text-amber-900">{reasons.map((r) => ATTENTION_LABEL[r]).join(' · ')}</p>
          </div>
          <Link href={session.href} className="text-xs font-semibold text-accent hover:underline">
            Open session →
          </Link>
        </li>
      ))}
    </ul>
  );
}

export { plural };
