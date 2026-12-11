'use client';

import { FormEvent, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type {
  Campaign,
  CampaignDetail,
  CampaignListResponse,
  CampaignType,
  SessionTemplate,
  SessionType,
} from '@pulsefeedback/shared';
import { apiFetch } from '@/lib/api';
import { useHasPermission } from '@/lib/use-permissions';
import { EditSessionLink } from '@/components/sessions/session-actions';
import { useToast } from '@/components/toast';
import { boardState } from '@/lib/campaign-board';
import { describeCampaignError } from '@/lib/campaign-errors';
import { LaunchDialog } from '@/components/campaigns/launch-dialog';
import { LinkedSessionStudio } from '@/components/campaigns/linked-session-studio';
import { StepNameInput } from '@/components/campaigns/step-name-input';
import {
  progressHealth,
  toProgressView,
  toSessionProgressView,
  type ProgressView,
} from '@/lib/campaign-progress';
import {
  buildCampaignPayload,
  CAMPAIGN_TYPE_OPTIONS,
  CADENCES,
  defaultSessionCount,
  MAX_SESSIONS,
  MIN_SESSIONS,
  reconcileTemplateId,
  resizeNames,
  todayLocalDate,
  validateCampaignForm,
  type CampaignFormValues,
  type CampaignTypeOption,
} from '@/lib/campaign-form';
import { describeSchedule, windowLength, type ScheduleTone } from '@/lib/campaign-schedule';

/** Empty-column copy. `hint` is what a user who can create programs is told to do next. */
interface ColumnEmpty {
  title: string;
  hint: string;
}

const COLUMNS: { type: CampaignType; title: string; blurb: string; empty: ColumnEmpty }[] = [
  {
    type: 'recurring',
    title: 'Recurring',
    blurb: 'Repeats on a schedule — daily, weekly, monthly or quarterly.',
    empty: {
      title: 'No recurring programs yet',
      hint: 'Create one to run the same session every day, week, month or quarter.',
    },
  },
  {
    type: 'linked',
    title: 'Linked',
    blurb: 'An ordered sequence where each step leads to the next.',
    empty: {
      title: 'No linked programs yet',
      hint: 'Create one to guide people through a sequence where each step builds on the last.',
    },
  },
  {
    type: 'independent',
    title: 'Independent',
    blurb: 'Several sessions grouped together, with no required order.',
    empty: {
      title: 'No independent programs yet',
      hint: 'Create one to group several sessions that can run side by side.',
    },
  },
];

type FlowView = 'landing' | 'type' | 'form' | 'board';

const LABEL = 'block text-[13px] font-semibold text-ink';
const FIELD =
  'mt-1.5 w-full rounded-2xl border border-line bg-bg px-4 py-3 text-sm text-ink shadow-[inset_0_1px_2px_rgba(28,27,25,0.04)] transition-all placeholder:text-ink-muted/60 hover:border-accent/40 focus:border-accent focus:bg-bg-elevated focus:outline-none focus:ring-4 focus:ring-accent-soft disabled:opacity-60';

function FormSection({
  title,
  hint,
  icon,
  children,
}: {
  title: string;
  hint?: string;
  icon?: string;
  children: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-line bg-bg-elevated p-6 shadow-[0_1px_2px_rgba(28,27,25,0.04),0_12px_32px_-20px_rgba(28,27,25,0.18)] transition-shadow duration-300 hover:shadow-[0_1px_2px_rgba(28,27,25,0.04),0_20px_44px_-22px_rgba(47,93,74,0.28)] sm:p-7">
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-accent to-accent/20 opacity-70"
      />
      <div className="flex items-center gap-3">
        {icon ? (
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-base text-accent ring-1 ring-accent/15"
          >
            {icon}
          </span>
        ) : null}
        <div>
          <h3 className="font-serif text-xl tracking-tight text-ink">{title}</h3>
          {hint ? <p className="text-xs text-ink-muted">{hint}</p> : null}
        </div>
      </div>
      <div className="mt-6 space-y-5">{children}</div>
    </section>
  );
}

const TYPE_BY_VALUE = Object.fromEntries(CAMPAIGN_TYPE_OPTIONS.map((o) => [o.type, o])) as Record<
  CampaignType,
  CampaignTypeOption
>;

const STATUS_GROUPS: {
  key: string;
  title: string;
  blurb: string;
  empty: ColumnEmpty;
  match: (c: Campaign) => boolean;
}[] = [
  {
    key: 'active',
    blurb: 'Programs currently running.',
    title: 'Current / Active',
    empty: { title: 'Nothing running right now', hint: 'Programs appear here once they start.' },
    match: (c) => c.status === 'ongoing',
  },
  {
    key: 'scheduled',
    blurb: 'Queued to start.',
    title: 'Scheduled',
    empty: { title: 'Nothing scheduled', hint: 'Schedule a draft program to queue it up.' },
    match: (c) => c.status === 'scheduled',
  },
  {
    key: 'draft',
    blurb: 'Not launched yet.',
    title: 'Drafts',
    empty: { title: 'No drafts', hint: 'New programs start as drafts until you launch them.' },
    match: (c) => c.status === 'draft',
  },
  {
    key: 'done',
    blurb: 'Finished programs.',
    title: 'Existing / Completed',
    empty: { title: 'Nothing completed yet', hint: 'Finished programs are kept here.' },
    match: (c) => c.status === 'completed' || c.status === 'archived',
  },
];

const STATUS_STYLE: Record<string, string> = {
  ongoing: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  scheduled: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  draft: 'bg-amber-50 text-amber-900 ring-amber-600/20',
  completed: 'bg-accent-soft text-accent ring-accent/20',
  archived: 'bg-info-soft text-ink-muted ring-line',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ring-1 ring-inset ${
        STATUS_STYLE[status] ?? 'bg-info-soft text-ink-muted ring-line'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full bg-current opacity-70 ${
          status === 'ongoing' ? 'animate-pulse' : ''
        }`}
      />
      {status}
    </span>
  );
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
}

function fmtClock(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

const SCHEDULE_TONE: Record<ScheduleTone, { chip: string; bar: string }> = {
  upcoming: { chip: 'bg-sky-50 text-sky-800 ring-sky-600/20', bar: 'bg-sky-400' },
  live: { chip: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20', bar: 'bg-emerald-500' },
  ended: { chip: 'bg-info-soft text-ink-muted ring-line', bar: 'bg-ink-muted/50' },
  muted: { chip: 'bg-amber-50 text-amber-900 ring-amber-600/20', bar: 'bg-amber-400' },
};

/**
 * Horizontal timeline for a card: start dot ── duration ── end dot, with the date and time under
 * each end. For a running campaign the line fills with the share of the window already elapsed.
 */
function ScheduleBlock({ campaign }: { campaign: Campaign }) {
  if (!campaign.startAt || !campaign.endAt) return null;
  const caption = describeSchedule(campaign.status, campaign.startAt, campaign.endAt);
  const tone = caption ? SCHEDULE_TONE[caption.tone] : null;
  const length = windowLength(campaign.startAt, campaign.endAt);
  const fill = caption?.elapsedPercent ?? (campaign.status === 'completed' ? 100 : 0);
  const ended = campaign.status === 'completed';
  return (
    <div className="relative mt-4 rounded-xl border border-line bg-bg-elevated/60 px-4 pb-3 pt-4">
      <div className="relative flex h-4 items-center">
        <span className="absolute inset-x-1.5 h-0.5 rounded-full bg-ink/10" />
        <span
          className={`absolute left-1.5 h-0.5 rounded-full transition-[width] duration-700 ${tone?.bar ?? 'bg-accent'}`}
          style={{ width: `calc((100% - 0.75rem) * ${fill} / 100)` }}
        />
        <span className="relative z-10 h-3 w-3 rounded-full border-2 border-accent bg-accent shadow-[0_0_0_3px_rgba(47,93,74,0.15)]" />
        {length ? (
          <span className="absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-line bg-bg-elevated px-2 py-px text-[10px] font-medium text-ink-muted shadow-sm">
            {length}
          </span>
        ) : null}
        <span
          className={`relative z-10 ml-auto h-3 w-3 rounded-full border-2 ${
            ended ? 'border-ink-muted bg-ink-muted' : 'border-ink-muted/60 bg-bg-elevated'
          }`}
        />
      </div>

      <div className="mt-2.5 flex items-start justify-between gap-3">
        {(
          [
            ['Starts', campaign.startAt, 'text-left'],
            ['Ends', campaign.endAt, 'text-right'],
          ] as const
        ).map(([label, iso, align]) => (
          <div key={label} className={`min-w-0 ${align}`}>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">{label}</p>
            <p className="mt-0.5 text-xs font-semibold text-ink">{fmtDate(iso)}</p>
            <p className="text-[11px] tabular-nums text-ink-muted">{fmtClock(iso)}</p>
          </div>
        ))}
      </div>

      {caption && tone ? (
        <div className="mt-3 flex justify-center border-t border-line/70 pt-2.5">
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${tone.chip}`}>
            <span aria-hidden="true">◷</span>
            {caption.text}
          </span>
        </div>
      ) : null}
    </div>
  );
}

const CADENCE_STYLE: Record<string, { label: string; tone: string; icon: string }> = {
  daily: { label: 'Daily', tone: 'bg-violet-50 text-violet-800 ring-violet-600/20', icon: '◔' },
  weekly: { label: 'Weekly', tone: 'bg-teal-50 text-teal-800 ring-teal-600/20', icon: '▦' },
  monthly: { label: 'Monthly', tone: 'bg-sky-50 text-sky-800 ring-sky-600/20', icon: '◫' },
  quarterly: { label: 'Quarterly', tone: 'bg-amber-50 text-amber-900 ring-amber-600/20', icon: '◩' },
};

function CadenceTag({ cadence }: { cadence: string | null }) {
  const known = cadence ? CADENCE_STYLE[cadence.toLowerCase()] : undefined;
  const label = known?.label ?? cadence ?? 'No schedule';
  const tone = known?.tone ?? 'bg-info-soft text-ink-muted ring-line';
  const icon = known?.icon ?? (cadence ? '↻' : '—');
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ring-1 ring-inset ${tone}`}
    >
      <span aria-hidden="true" className="text-[10px] leading-none opacity-80">
        {icon}
      </span>
      {label}
    </span>
  );
}

/** Participant completion (completed / invited across child sessions), straight from the API. */
function ParticipantProgress({
  view,
  label,
  large = false,
  sessionCount,
}: {
  view: ProgressView | null;
  label: string;
  large?: boolean;
  /** Child sessions in the campaign, to explain an empty rollup. Omit for a single session. */
  sessionCount?: number;
}) {
  if (!view) {
    // The API did not return participant progress at all (not the same as 0%).
    return (
      <p className="text-[11px] text-ink-muted">
        {label} couldn’t be loaded — participant progress was not returned by the server.
      </p>
    );
  }
  const health = progressHealth(view);
  const behind = health === 'behind';
  const note =
    view.invited === 0
      ? sessionCount === 0
        ? 'No sessions in this program yet'
        : sessionCount === undefined
          ? 'No participants invited yet'
          : 'No participants invited yet — sessions may not be launched or have no invitees'
      : view.hasDataIssue
        ? 'Counts need review (completed exceeds invited)'
        : null;
  return (
    <div className="relative overflow-hidden rounded-2xl border border-accent/15 bg-linear-to-br from-accent-soft/70 via-bg-elevated to-bg-elevated p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_8px_20px_-14px_rgba(47,93,74,0.45)]">
      <span aria-hidden="true" className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-emerald-300/25 blur-2xl" />
      <div className="flex items-start justify-between gap-3">
        <div className="relative min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
            {label}
          </p>
          <p
            className={`mt-1.5 bg-clip-text font-bold leading-none tracking-tight tabular-nums text-transparent ${
              behind
                ? 'bg-linear-to-r from-amber-600 to-orange-500'
                : 'bg-linear-to-r from-accent to-emerald-500'
            } ${large ? 'text-5xl' : 'text-4xl'}`}
          >
            {view.percentage}
            <span className="ml-0.5 text-lg font-semibold opacity-70">%</span>
          </p>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={view.percentage}
        className={`relative mt-4 overflow-hidden rounded-full bg-ink/10 shadow-inner ${large ? 'h-3' : 'h-2.5'}`}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-700 ease-out ${
            behind
              ? 'bg-linear-to-r from-amber-400 to-orange-500 shadow-[0_0_12px_rgba(245,158,11,0.6)]'
              : 'bg-linear-to-r from-accent to-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.6)]'
          }`}
          style={{ width: `${view.percentage}%` }}
        />
      </div>

      <div className="relative mt-3.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-bg-elevated px-2.5 py-1 ring-1 ring-inset ring-line">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />
          <strong className="font-semibold tabular-nums text-ink">{view.completed}</strong>{' '}
          completed
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-bg-elevated px-2.5 py-1 ring-1 ring-inset ring-line">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-sky-400" />
          <strong className="font-semibold tabular-nums text-ink">{view.invited}</strong> invited
        </span>
      </div>
      {note ? <p className="mt-2 text-[11px] leading-snug text-ink-muted">{note}</p> : null}
    </div>
  );
}

function CampaignCard({
  campaign,
  onOpen,
}: {
  campaign: Campaign;
  onOpen: (id: string) => void;
}) {
  return (
    <article
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(campaign.id);
        }
      }}
      className="group relative cursor-pointer overflow-hidden rounded-2xl border border-line bg-linear-to-br from-bg-elevated via-bg-elevated to-accent-soft/30 p-5 shadow-(--card-shadow) transition-all duration-300 ease-out hover:-translate-y-1.5 hover:scale-[1.015] hover:border-accent hover:bg-linear-to-br hover:from-accent-soft/60 hover:via-bg-elevated hover:to-bg-elevated hover:shadow-[0_24px_48px_-20px_rgba(47,93,74,0.55)] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      onClick={() => onOpen(campaign.id)}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1 origin-left scale-x-[0.28] bg-linear-to-r from-accent to-emerald-400 transition-transform duration-500 ease-out group-hover:scale-x-100"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-accent/20 opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-100"
      />
      <div className="relative flex items-center justify-between gap-2">
        <StatusBadge status={campaign.status} />
        {campaign.cadence ? <CadenceTag cadence={campaign.cadence} /> : null}
      </div>

      <div className="relative mt-4 flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-accent to-emerald-500 text-lg text-white shadow-[0_8px_18px_-8px_rgba(47,93,74,0.8)] ring-1 ring-inset ring-white/20"
        >
          {TYPE_BY_VALUE[campaign.type]?.icon ?? '◎'}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold leading-snug tracking-tight text-ink transition-colors duration-300 group-hover:text-accent">
            {campaign.title}
          </h3>
          <p className="text-[11px] uppercase tracking-[0.14em] text-ink-muted">
            {TYPE_BY_VALUE[campaign.type]?.label ?? campaign.type}
          </p>
        </div>
      </div>

      <div className="relative mt-5">
        <div className="flex items-end justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-info-soft/70 px-2.5 py-1 text-xs text-ink-muted">
            Sessions{' '}
            <span className="text-sm font-semibold text-ink">
              {campaign.sessionsCompleted}
              <span className="font-normal text-ink-muted">/{campaign.sessionsTotal}</span>
            </span>
          </p>
        </div>
        <div className="mt-4">
          <ParticipantProgress view={toProgressView(campaign.progress)} label="Response rate"
            sessionCount={campaign.sessionsTotal}
          />
        </div>
      </div>

      <ScheduleBlock campaign={campaign} />

      <div className="relative mt-4 flex items-center justify-between gap-3 border-t border-line pt-4 transition-colors duration-300 group-hover:border-accent/30">
        <div className="flex min-w-0 items-center gap-2 text-[11px] text-ink-muted">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10px] font-semibold uppercase text-accent"
          >
            {(campaign.createdByName || '—').charAt(0)}
          </span>
          <span className="truncate">{campaign.createdByName || '—'}</span>
        </div>
        <Link
          href={`/programs/${campaign.id}/report`}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          className="group/btn inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white shadow-[0_6px_16px_-6px_rgba(47,93,74,0.7)] ring-1 ring-inset ring-white/10 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:bg-[#244a3a] hover:shadow-[0_12px_24px_-8px_rgba(47,93,74,0.85)] active:translate-y-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 1.75h5.5L13 5.25v9H4z" />
            <path d="M9.5 1.75v3.5H13M6 8.5h5M6 11h5" />
          </svg>
          View report
          <span
            aria-hidden="true"
            className="transition-transform duration-300 ease-out group-hover/btn:translate-x-1"
          >
            →
          </span>
        </Link>
      </div>
    </article>
  );
}

function BoardColumn({
  title,
  blurb,
  items,
  loading,
  onOpen,
  access,
  empty,
}: {
  title: string;
  blurb: string;
  items: Campaign[];
  loading: boolean;
  onOpen: (id: string) => void;
  /** What the viewer may do — only changes the wording of the empty state. */
  access: 'none' | 'read' | 'write';
  empty: ColumnEmpty;
}) {
  return (
    <section className="flex min-h-60 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-info-soft/40 lg:min-h-[calc(100vh-15rem)]">
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-ink">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />
            {title}
          </h2>
          <p className="mt-1.5 text-xs text-ink-muted">{blurb}</p>
        </div>
        {!loading ? (
          <span className="shrink-0 rounded-full border border-line bg-bg-elevated px-2.5 py-0.5 text-xs font-semibold text-ink">
            {items.length}
          </span>
        ) : null}
      </div>
      <div className="flex-1 space-y-3 px-3 pb-3">
        {loading ? (
          [0, 1].map((i) => (
            <div
              key={i}
              className="animate-pulse rounded-2xl border border-line bg-bg-elevated p-5"
            >
              <div className="h-3 w-16 rounded bg-info-soft" />
              <div className="mt-4 h-4 w-3/4 rounded bg-info-soft" />
              <div className="mt-6 h-1.5 w-full rounded bg-info-soft" />
            </div>
          ))
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-bg-elevated/60 px-4 py-12 text-center">
            <span
              aria-hidden="true"
              className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-lg text-accent"
            >
              ◎
            </span>
            <p className="text-sm font-medium text-ink">
              {access === 'none' ? 'No access to programs' : empty.title}
            </p>
            <p className="mx-auto mt-1 max-w-56 text-xs leading-relaxed text-ink-muted">
              {access === 'none'
                ? 'Ask an administrator for the programs:read permission.'
                : access === 'read'
                  ? 'Programs of this kind created by your team will appear here.'
                  : empty.hint}
            </p>
          </div>
        ) : (
          items.map((c) => <CampaignCard key={c.id} campaign={c} onOpen={onOpen} />)
        )}
      </div>
    </section>
  );
}

/** Shown instead of the columns when the organization has no programs at all. */
function FirstTimeEmpty({ access, onCreate }: { access: 'none' | 'read' | 'write'; onCreate: () => void }) {
  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-3xl border border-dashed border-line bg-info-soft/40 px-6 py-14 sm:py-20">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent-soft blur-3xl"
      />
      <div className="relative w-full max-w-xl text-center">
        <span
          aria-hidden="true"
          className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-linear-to-br from-accent to-emerald-500 text-2xl text-white shadow-[0_12px_28px_-12px_rgba(47,93,74,0.8)] ring-1 ring-inset ring-white/20"
        >
          ◎
        </span>
        <h2 className="mt-6 font-serif text-3xl tracking-tight text-ink sm:text-4xl">
          {access === 'write' ? 'Create your first program' : 'No programs yet'}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-muted sm:text-base">
          {access === 'write'
            ? 'A program groups sessions so you can run them together and track responses and outcomes from one place. Choose how it runs — it takes a couple of minutes.'
            : 'Programs created by your team will appear here. You have view-only access, so ask someone with edit access to create one.'}
        </p>
        {access === 'write' ? (
          <>
            <button type="button" className="btn btn-primary mt-7 px-6" onClick={onCreate}>
              + Create Program
            </button>
            <ul className="mt-8 grid gap-2 text-left sm:grid-cols-3">
              {CAMPAIGN_TYPE_OPTIONS.map((card) => (
                <li key={card.type} className="rounded-xl border border-line bg-bg-elevated/70 px-4 py-3">
                  <p className="flex items-center gap-2 text-sm font-medium text-ink">
                    <span aria-hidden="true" className="text-accent">
                      {card.icon}
                    </span>
                    {card.label}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{card.summary}</p>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** The programs could not be loaded and there is nothing to show yet: say so, and offer a retry. */
function BoardLoadError({
  message,
  retrying,
  onRetry,
}: {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-1 items-center justify-center rounded-3xl border border-amber-300/60 bg-warn-soft/50 px-6 py-14"
    >
      <div className="max-w-md text-center">
        <span
          aria-hidden="true"
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-xl font-semibold text-amber-900 ring-1 ring-amber-600/20"
        >
          !
        </span>
        <h2 className="mt-5 font-serif text-2xl tracking-tight text-ink">We couldn’t load your programs</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">{message}</p>
        <button type="button" className="btn btn-primary mt-6" onClick={onRetry} disabled={retrying}>
          {retrying ? 'Retrying…' : 'Try again'}
        </button>
      </div>
    </div>
  );
}

// useSearchParams needs a Suspense boundary; the fallback is empty because the page body is client-only.
export default function CampaignsPage() {
  return (
    <Suspense fallback={null}>
      <CampaignsBoard />
    </Suspense>
  );
}

function CampaignsBoard() {
  const canEditSessions = useHasPermission('sessions:write');
  const router = useRouter();
  // The campaign detail page links back with ?view=board so HR returns to the board, not the intro.
  const searchParams = useSearchParams();
  const initialView: FlowView = searchParams.get('view') === 'board' ? 'board' : 'landing';
  // Presentation aid, development builds only: /programs?view=board&demo=empty|error|loading
  // previews those board states without touching any data. Ignored entirely in production.
  const demo = process.env.NODE_ENV !== 'production' ? searchParams.get('demo') : null;
  const toast = useToast();
  const [data, setData] = useState<CampaignListResponse | null>(null);
  // Why the last board fetch failed (null when it succeeded). Distinct from "no programs".
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Only the newest fetch may write state, so a slow earlier response can't overwrite a retry.
  const loadSeq = useRef(0);
  // UX only — the API enforces campaigns:read / campaigns:write on every request regardless.
  const canRead = useHasPermission('campaigns:read');
  const canWrite = useHasPermission('campaigns:write');
  const [requestedView, setView] = useState<FlowView>(initialView);
  // Without campaigns:write the create flow (landing / type / form) is never shown, whatever the URL says.
  const view: FlowView = canRead && canWrite ? requestedView : 'board';
  const access: 'none' | 'read' | 'write' = !canRead ? 'none' : canWrite ? 'write' : 'read';
  const state = boardState({ loading, hasData: data !== null, total: data?.items.length ?? 0 });
  const [groupBy, setGroupBy] = useState<'type' | 'status'>('type');
  // Presentation-only: reveals the title field on the landing view.
  const [titleStageOpen, setTitleStageOpen] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [templates, setTemplates] = useState<SessionTemplate[]>([]);

  const [title, setTitle] = useState('');
  const [type, setType] = useState<CampaignType>('independent');
  const [cadence, setCadence] = useState('monthly');
  // Recurring only: last day of the repeat ("YYYY-MM-DD"). Required for a recurring program.
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('');
  const [objective, setObjective] = useState('');
  const [background, setBackground] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [intendedDecision, setIntendedDecision] = useState('');
  const [linkedSteps, setLinkedSteps] = useState<string[]>(['', '']);
  const [masterPrompt, setMasterPrompt] = useState('');
  // Linked only: the plain-language goal AI turns into the Master Prompt. Kept here so
  // stepping back to change the program type does not lose the conversation.
  const [goalDescription, setGoalDescription] = useState('');
  const [sessionType,setSessionType] = useState<SessionType>('survey');
  const [sessionCount, setSessionCount] = useState(defaultSessionCount('independent'));
  const [sessionNames, setSessionNames] = useState<string[]>(['', '']);
  const [sessionTemplateId, setSessionTemplateId] = useState('');
  const [busy, setBusy] = useState(false);
  const creatingRef = useRef(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const load = useCallback(async () => {
    // No campaigns:read: don't call the API at all; the access-denied panel below is shown instead.
    if (!canRead) {
      setLoading(false);
      return;
    }
    const seq = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    if (demo === 'loading') return; // stays on the loading skeleton
    if (demo === 'error' || demo === 'empty') {
      if (demo === 'empty') {
        setData({ items: [], columns: { recurring: [], linked: [], independent: [] } });
      } else {
        setLoadError(describeCampaignError(null, 'load'));
      }
      setLoading(false);
      return;
    }
    try {
      // Templates only feed the create form, so read-only users neither need nor request them
      // (and a missing templates:read must not break the board for them).
      const [board, tpls] = await Promise.all([
        apiFetch<CampaignListResponse>('/api/campaigns'),
        canWrite
          ? apiFetch<{ items: SessionTemplate[] }>('/api/session-templates')
          : Promise.resolve({ items: [] as SessionTemplate[] }),
      ]);
      if (seq !== loadSeq.current) return;
      setData(board);
      setTemplates(tpls.items);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      // Whatever board was already loaded stays on screen; a first-load failure leaves data null.
      setLoadError(describeCampaignError(e, 'load'));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [canRead, canWrite, demo]);

  useEffect(() => {
    void load();
  }, [load]);

  // A card opens the full campaign detail page (sessions, progress, report).
  function openDetail(id: string) {
    router.push(`/programs/${encodeURIComponent(id)}`);
  }

  function selectType(next: CampaignType) {
    if (next === type) return;
    // Type-specific values (session names, linked steps, cadence) are kept so switching back
    // restores them; buildCampaignPayload only sends the fields that belong to the chosen type.
    const count = defaultSessionCount(next);
    setType(next);
    setSessionCount(count);
    setSessionNames((prev) => resizeNames(prev, count));
  }

  function changeSessionCount(n: number) {
    setSessionCount(n);
    setSessionNames((prev) => resizeNames(prev, n));
  }

  function changeSessionType(next: SessionType) {
    setSessionType(next);
    setSessionTemplateId((id) => reconcileTemplateId(templates, next, id));
  }

  const formValues: CampaignFormValues = {
    title,
    type,
    objective,
    background,
    targetAudience,
    intendedDecision,
    cadence,
    recurrenceEndDate,
    linkedSteps,
    masterPrompt,
    sessionType,
    sessionCount,
    sessionNames,
    sessionTemplateId,
  };
  const matchingTemplates = templates.filter((t) => t.sessionType === sessionType);

  function startCreate() {
    setView('landing');
  }

  // Presentation-only: the field stays revealed once a title exists (e.g. on Back).
  const titleStepOpen = titleStageOpen || title.trim().length > 0;

  function revealTitleStep() {
    setTitleStageOpen(true);
    requestAnimationFrame(() => titleInputRef.current?.focus());
  }

  function onTitleContinue(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setView('type');
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    // A ref (not just `busy`) so a double-click can never submit the program twice.
    if (creatingRef.current) return;
    const problem = validateCampaignForm(formValues);
    if (problem) {
      toast.error(problem);
      return;
    }
    creatingRef.current = true;
    setBusy(true);
    let created: CampaignDetail;
    try {
      created = await apiFetch<CampaignDetail>('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify(buildCampaignPayload(formValues)),
      });
    } catch (err) {
      // Nothing was created: stay on the form with every field intact so the user can retry.
      toast.error(describeCampaignError(err, 'create'));
      creatingRef.current = false;
      setBusy(false);
      return;
    }
    try {
      toast.success(`“${created.title}” was created.`);
      setView('board');
      setTitle('');
      setObjective('');
      setBackground('');
      setTargetAudience('');
      setIntendedDecision('');
      setRecurrenceEndDate('');
      setLinkedSteps(['', '']);
      setMasterPrompt('');
      setGoalDescription('');
      setSessionNames(['', '']);
      setDetail(created);
      // The program exists now; a failed refresh is reported by load() itself, never as a failed create.
      await load();
    } finally {
      creatingRef.current = false;
      setBusy(false);
    }
  }

  function openSchedule() {
    setScheduleOpen(true);
  }

  return (
    <div
      className={
        view === 'board'
          ? 'flex min-h-140 flex-col'
          : 'flex flex-col'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <Link
            href="/sessions"
            className="text-left opacity-50 transition-opacity duration-200 hover:opacity-80"
          >
            <p className="font-serif text-2xl text-ink">Sessions</p>
            <p className="mt-0.5 text-xs text-ink-muted">1:1 Discussions · Surveys</p>
          </Link>
          <div>
            <h1 className="font-serif text-3xl tracking-tight text-ink">Programs</h1>
            <p className="mt-0.5 text-xs text-ink-muted">Recurring · Linked · Independent</p>
          </div>
        </div>
        {view === 'board' ? (
          canRead && canWrite ? (
            <button type="button" className="btn btn-primary" onClick={startCreate}>
              + Create Program
            </button>
          ) : (
            <span
              className="rounded-full border border-line bg-info-soft px-3 py-1 text-xs font-medium text-ink-muted"
              title={canRead ? 'You can view programs but not change them.' : 'You have no access to programs.'}
            >
              {canRead ? 'View only' : 'No access'}
            </span>
          )
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => {
              setView('board');
              void load(); // pick up responses submitted since the board was last loaded
            }}>
            View all programs
          </button>
        )}
      </div>

      {!canRead ? (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-info-soft px-4 py-3 text-sm text-ink"
        >
          <span aria-hidden="true" className="font-semibold">
            i
          </span>
          <p>You don&apos;t have permission to view programs. Contact your administrator to request access.</p>
        </div>
      ) : null}

      {/* A refresh failed but a board is already on screen: keep it, say it may be stale, offer retry.
          (A first-load failure gets the full BoardLoadError panel instead.) */}
      {loadError && canRead && data ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-300/60 bg-warn-soft px-4 py-3 text-sm text-ink"
        >
          <span aria-hidden="true" className="font-semibold">
            !
          </span>
          <p className="min-w-0 flex-1">{loadError} The programs below may be out of date.</p>
          <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}>
            {loading ? 'Retrying…' : 'Try again'}
          </button>
        </div>
      ) : null}

      {view === 'landing' ? (
        <div className="flex min-h-[calc(100vh-14rem)] flex-col items-center justify-center py-12">
          <div
            className={`w-full max-w-3xl transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              titleStepOpen ? '-translate-y-2 sm:-translate-y-4' : 'translate-y-0'
            }`}
          >
            <button
              type="button"
              onClick={revealTitleStep}
              aria-expanded={titleStepOpen}
              aria-controls="campaign-title-step"
              className={`group/hero relative block w-full overflow-hidden text-left transition-all duration-500 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg ${
                titleStepOpen
                  ? 'rounded-3xl border border-transparent p-0'
                  : 'rounded-3xl border border-line bg-bg-elevated/60 p-8 shadow-[var(--card-shadow)] hover:-translate-y-1 hover:border-accent/50 hover:bg-accent-soft/25 hover:shadow-[0_32px_70px_-30px_rgba(47,93,74,0.5)] sm:p-10'
              }`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent-soft opacity-0 blur-3xl transition-opacity duration-500 group-hover/hero:opacity-70"
              />

              <span className="relative inline-flex items-center gap-2.5 text-[11px] font-medium uppercase tracking-[0.18em] text-accent">
                <span className="h-px w-6 bg-accent/40 transition-all duration-500 group-hover/hero:w-10" />
                New program
              </span>

              <h2
                className={`relative mt-5 font-serif leading-[1.05] tracking-tight text-ink transition-all duration-500 ease-out ${
                  titleStepOpen
                    ? 'text-4xl sm:text-5xl'
                    : 'text-5xl group-hover/hero:-translate-y-1 group-hover/hero:text-accent sm:text-6xl lg:text-7xl'
                }`}
              >
                Create a program
              </h2>

              <p
                className={`relative mt-5 max-w-2xl leading-relaxed text-ink-muted transition-all duration-500 ease-out ${
                  titleStepOpen
                    ? 'text-base sm:text-lg'
                    : 'text-lg group-hover/hero:-translate-y-0.5 sm:text-xl'
                }`}
              >
                Group sessions into a recurring, linked or independent program, then track every
                cycle, response and outcome from one place.
              </p>

              <span
                className={`relative mt-7 inline-flex items-center gap-3 text-sm font-semibold text-accent transition-all duration-300 ${
                  titleStepOpen ? 'pointer-events-none h-0 opacity-0' : 'opacity-90 group-hover/hero:opacity-100'
                }`}
              >
                Get started
                <span
                  aria-hidden="true"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white shadow-[0_10px_24px_-10px_rgba(47,93,74,0.65)] transition-all duration-300 ease-out group-hover/hero:translate-x-1.5 group-hover/hero:scale-110"
                >
                  →
                </span>
              </span>
            </button>

            <div
              id="campaign-title-step"
              aria-hidden={!titleStepOpen}
              className={`overflow-hidden transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                titleStepOpen
                  ? 'mt-10 max-h-88 translate-y-0 opacity-100'
                  : 'mt-0 max-h-0 translate-y-4 opacity-0'
              }`}
            >
              <form onSubmit={onTitleContinue}>
                <div className="relative">
                  <input
                    id="campaign-title"
                    ref={titleInputRef}
                    tabIndex={titleStepOpen ? undefined : -1}
                    className="peer w-full rounded-2xl border border-line bg-bg-elevated px-5 pb-3.5 pt-7 text-lg text-ink shadow-[0_1px_2px_rgba(28,27,25,0.04)] outline-none transition-all duration-300 placeholder:text-ink-muted/40 placeholder:opacity-0 hover:border-ink-muted/40 hover:shadow-[0_6px_20px_-12px_rgba(28,27,25,0.25)] focus:border-accent focus:shadow-[0_14px_40px_-16px_rgba(47,93,74,0.45)] focus:placeholder:opacity-100 sm:text-xl"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Quarterly Engagement Pulse"
                    required
                  />
                  <label
                    htmlFor="campaign-title"
                    className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-base text-ink-muted transition-all duration-200 ease-out peer-focus:top-3 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:font-medium peer-focus:uppercase peer-focus:tracking-[0.14em] peer-focus:text-accent peer-not-placeholder-shown:top-3 peer-not-placeholder-shown:translate-y-0 peer-not-placeholder-shown:text-[11px] peer-not-placeholder-shown:font-medium peer-not-placeholder-shown:uppercase peer-not-placeholder-shown:tracking-[0.14em] sm:text-lg"
                  >
                    Program title
                  </label>
                </div>

                <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
                  <button
                    type="submit"
                    tabIndex={titleStepOpen ? undefined : -1}
                    className="group/cta inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-accent px-8 py-4 text-base font-medium tracking-tight text-white shadow-[0_12px_32px_-14px_rgba(47,93,74,0.65)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_44px_-14px_rgba(47,93,74,0.75)] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:translate-y-0 active:shadow-[0_8px_24px_-14px_rgba(47,93,74,0.65)] sm:w-auto"
                  >
                    Create Program
                    <span
                      aria-hidden="true"
                      className="transition-transform duration-300 ease-out group-hover/cta:translate-x-1"
                    >
                      →
                    </span>
                  </button>
                  <p className="text-sm text-ink-muted">Step 1 of 3 · Name your program</p>
                </div>
              </form>
            </div>

            <div
              className={`transition-all duration-500 ${
                titleStepOpen ? 'pointer-events-none max-h-0 opacity-0' : 'mt-14 max-h-96 opacity-100'
              }`}
            >
              <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-[var(--card-shadow)] sm:grid-cols-3">
                {CAMPAIGN_TYPE_OPTIONS.map((card) => (
                  <div
                    key={card.type}
                    className="group/type bg-bg-elevated/60 px-5 py-4 transition-colors duration-300 hover:bg-accent-soft/40"
                  >
                    <p className="flex items-center gap-2.5 text-sm font-medium text-ink">
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-base text-accent transition-colors duration-300 group-hover/type:bg-accent group-hover/type:text-white"
                      >
                        {card.icon}
                      </span>
                      {card.label}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-ink-muted">{card.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {view === 'type' ? (
        <div className="mx-auto w-full max-w-6xl px-1 pb-16 pt-12 sm:pt-16">
          <div className="max-w-3xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">
              Step 2 of 3 · Program type
            </p>
            <h2 className="mt-4 font-serif text-4xl leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-6xl">
              Choose a program type
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-ink-muted sm:text-xl">
              How should{' '}
              <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-medium text-ink">
                {title}
              </span>{' '}
              run? Pick the structure that fits — you can tailor the details next.
            </p>
          </div>

          <fieldset className="mt-10">
            <legend className="sr-only">Program type</legend>
            <div role="radiogroup" aria-label="Program type" className="grid gap-4 md:grid-cols-3">
              {CAMPAIGN_TYPE_OPTIONS.map((card) => {
                const selected = type === card.type;
                return (
                  <label
                    key={card.type}
                    className={`group relative flex cursor-pointer flex-col rounded-3xl border-2 p-6 transition-all duration-200 ease-out focus-within:ring-2 focus-within:ring-accent/40 focus-within:ring-offset-2 focus-within:ring-offset-bg hover:border-accent/60 sm:p-7 ${
                      selected
                        ? 'border-accent bg-accent-soft/50 shadow-[0_20px_50px_-28px_rgba(47,93,74,0.45)]'
                        : 'border-line bg-bg-elevated shadow-(--card-shadow)'
                    }`}
                  >
                    <input
                      type="radio"
                      name="campaign-type"
                      value={card.type}
                      checked={selected}
                      onChange={() => selectType(card.type)}
                      className="sr-only"
                    />
                    <span className="flex items-center justify-between">
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl text-2xl transition-colors duration-200 ${
                          selected ? 'bg-accent text-white' : 'bg-accent-soft text-accent'
                        }`}
                      >
                        {card.icon}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                          selected ? 'border-accent bg-accent text-white' : 'border-line text-transparent'
                        }`}
                      >
                        ✓
                      </span>
                    </span>
                    <span className="mt-5 font-serif text-2xl tracking-tight text-ink">
                      {card.label}
                    </span>
                    <span className="mt-2 text-sm leading-relaxed text-ink">{card.summary}</span>
                    <span className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
                      {card.example}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="mt-10 flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-secondary" onClick={() => setView('landing')}>
              ← Back
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setView('form')}>
              Continue with {TYPE_BY_VALUE[type].label} →
            </button>
          </div>
        </div>
      ) : null}

      {view === 'board' && canRead && state === 'error' ? (
        <div className="mt-5 flex min-h-0 flex-1 flex-col">
          <BoardLoadError
            message={loadError ?? describeCampaignError(null, 'load')}
            retrying={loading}
            onRetry={() => void load()}
          />
        </div>
      ) : null}

      {view === 'board' && canRead && state === 'empty' ? (
        <div className="mt-5 flex min-h-0 flex-1 flex-col">
          <FirstTimeEmpty access={access} onCreate={startCreate} />
        </div>
      ) : null}

      {view === 'board' && (!canRead || state === 'loading' || state === 'ready') ? (
        <div className="mt-5 flex min-h-0 flex-1 flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
            <span className="font-medium uppercase tracking-[0.14em] text-ink-muted">Group by</span>
            <div className="inline-flex rounded-xl border border-line bg-bg p-1 shadow-(--card-shadow)">
              {(['type', 'status'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroupBy(g)}
                  className={`rounded-lg px-4 py-1.5 capitalize transition-all duration-200 ${
                    groupBy === g
                      ? 'bg-accent font-medium text-white shadow-sm'
                      : 'text-ink-muted hover:bg-accent-soft/60 hover:text-ink'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
            </div>
            {!loading && canRead ? (
              <p className="text-ink-muted">
                <span className="font-semibold text-ink">{data?.items.length ?? 0}</span>{' '}
                {(data?.items.length ?? 0) === 1 ? 'program' : 'programs'}
              </p>
            ) : null}
          </div>
          <div className="flex flex-1 flex-col gap-5 lg:flex-row lg:items-stretch">
            {groupBy === 'status'
              ? STATUS_GROUPS.map((grp) => (
                  <BoardColumn
                    key={grp.key}
                    title={grp.title}
                    blurb={grp.blurb}
                    items={(data?.items ?? []).filter(grp.match)}
                    loading={loading}
                    onOpen={openDetail}
                    access={access}
                    empty={grp.empty}
                  />
                ))
              : COLUMNS.map((col) => (
                  <BoardColumn
                    key={col.type}
                    title={col.title}
                    blurb={col.blurb}
                    items={data?.columns[col.type] ?? []}
                    loading={loading}
                    onOpen={openDetail}
                    access={access}
                    empty={col.empty}
                  />
                ))}
          </div>
        </div>
      ) : null}

      {view === 'form' ? (
        <div className="mx-auto mt-6 w-full max-w-3xl px-1 pb-16">
          <form onSubmit={onCreate} className="space-y-5">
            {/* Header */}
            <div className="relative overflow-hidden rounded-3xl border border-accent/20 bg-gradient-to-br from-accent-soft via-bg-elevated to-bg-elevated p-6 shadow-[0_24px_60px_-34px_rgba(47,93,74,0.45)] sm:p-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl"
              />
              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">
                    Step 3 of 3 · Program details
                  </p>
                  <h2 className="mt-2 font-serif text-4xl tracking-tight text-ink sm:text-5xl">
                    Create program
                  </h2>
                  <p className="mt-1.5 text-sm text-ink-muted">
                    Spawns child sessions and rolls progress up to the board.
                  </p>
                </div>
                <div className="flex items-center gap-3 rounded-2xl border border-accent/25 bg-bg-elevated/80 py-2 pl-2 pr-4 shadow-sm backdrop-blur">
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent/70 text-xl text-white shadow-md"
                  >
                    {TYPE_BY_VALUE[type].icon}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{TYPE_BY_VALUE[type].label}</p>
                    <button
                      type="button"
                      className="text-xs font-medium text-accent underline-offset-2 hover:underline"
                      onClick={() => setView('type')}
                      disabled={busy}
                    >
                      Change type
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Basics */}
            <FormSection icon="✎" title="The basics" hint="What this program is and what it should achieve.">
              <div>
                <label className={LABEL} htmlFor="p-title">
                  Title
                </label>
                <input
                  id="p-title"
                  className={FIELD}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Quarterly Engagement Pulse"
                  required
                />
              </div>
              <div>
                <label className={LABEL} htmlFor="p-objective">
                  Program objective
                </label>
                <textarea
                  id="p-objective"
                  className={FIELD}
                  rows={2}
                  maxLength={1000}
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  placeholder="What do you want this program to achieve?"
                  required
                />
              </div>
            </FormSection>

            {/* Context */}
            <FormSection icon="◎" title="Context" hint="Optional, but helps AI and your team understand the why.">
              <div>
                <label className={LABEL} htmlFor="p-background">
                  Background / reason
                </label>
                <textarea
                  id="p-background"
                  className={FIELD}
                  rows={3}
                  maxLength={4000}
                  value={background}
                  onChange={(e) => setBackground(e.target.value)}
                  placeholder="Why is this program being run now?"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={LABEL} htmlFor="p-audience">
                    Target audience
                  </label>
                  <input
                    id="p-audience"
                    className={FIELD}
                    maxLength={300}
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    placeholder="e.g. Engineering team, new joiners"
                  />
                </div>
                <div>
                  <label className={LABEL} htmlFor="p-decision">
                    Intended decision
                  </label>
                  <input
                    id="p-decision"
                    className={FIELD}
                    maxLength={2000}
                    value={intendedDecision}
                    onChange={(e) => setIntendedDecision(e.target.value)}
                    placeholder="What will this feedback inform?"
                  />
                </div>
              </div>
            </FormSection>

            {/* Session setup */}
            <FormSection icon="⚙" title="Session setup" hint="How each session is run.">
              <div>
                <span className={LABEL}>Session type</span>
                <div role="radiogroup" aria-label="Session type" className="mt-2 inline-flex rounded-2xl border border-line bg-bg p-1 shadow-[inset_0_1px_2px_rgba(28,27,25,0.05)]">
                  {(
                    [
                      ['survey', 'Survey'],
                      ['one_on_one', '1:1 conversation'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={sessionType === value}
                      onClick={() => changeSessionType(value)}
                      className={`rounded-xl px-5 py-2 text-sm transition-all duration-200 ${
                        sessionType === value
                          ? 'bg-gradient-to-br from-accent to-accent/80 font-medium text-white shadow-md'
                          : 'text-ink-muted hover:bg-accent-soft/60 hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {type === 'recurring' ? (
                <div>
                  <span className={LABEL}>Cadence</span>
                  <div role="radiogroup" aria-label="Cadence" className="mt-1.5 flex flex-wrap gap-2">
                    {CADENCES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={cadence === c}
                        onClick={() => setCadence(c)}
                        className={`rounded-full border px-4 py-1.5 text-sm capitalize transition-all duration-200 ${
                          cadence === c
                            ? 'border-accent bg-accent text-white shadow-md shadow-accent/20'
                            : 'border-line bg-bg text-ink-muted hover:border-accent/50 hover:text-ink'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-muted">The session repeats on this schedule.</p>
                  <div className="mt-4">
                    <label className={LABEL} htmlFor="p-recurrence-end">
                      Repeat until
                    </label>
                    <input
                      id="p-recurrence-end"
                      type="date"
                      className={`${FIELD} sm:max-w-xs`}
                      min={todayLocalDate()}
                      value={recurrenceEndDate}
                      onChange={(e) => setRecurrenceEndDate(e.target.value)}
                      required
                      aria-describedby="recurrence-end-help"
                    />
                    <p id="recurrence-end-help" className="mt-1.5 text-[11px] text-ink-muted">
                      The last day the program repeats. It must be today or later.
                    </p>
                  </div>
                </div>
              ) : null}

              {type === 'independent' ? (
                <div>
                  <label className={LABEL} htmlFor="p-count">
                    Number of sessions
                  </label>
                  <div className="mt-1.5 inline-flex items-center overflow-hidden rounded-xl border border-line bg-bg">
                    <button
                      type="button"
                      aria-label="Fewer sessions"
                      className="h-9 w-9 text-lg text-ink-muted transition-colors hover:bg-accent-soft/60 hover:text-ink disabled:opacity-40"
                      disabled={sessionCount <= MIN_SESSIONS}
                      onClick={() => changeSessionCount(sessionCount - 1)}
                    >
                      −
                    </button>
                    <input
                      id="p-count"
                      type="number"
                      min={MIN_SESSIONS}
                      max={MAX_SESSIONS}
                      step={1}
                      className="h-9 w-14 border-x border-line bg-transparent text-center text-sm text-ink focus:outline-none"
                      value={sessionCount}
                      onChange={(e) => {
                        const n = Math.trunc(Number(e.target.value));
                        if (Number.isFinite(n))
                          changeSessionCount(Math.min(MAX_SESSIONS, Math.max(MIN_SESSIONS, n)));
                      }}
                    />
                    <button
                      type="button"
                      aria-label="More sessions"
                      className="h-9 w-9 text-lg text-ink-muted transition-colors hover:bg-accent-soft/60 hover:text-ink disabled:opacity-40"
                      disabled={sessionCount >= MAX_SESSIONS}
                      onClick={() => changeSessionCount(sessionCount + 1)}
                    >
                      +
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-muted">
                    Each runs on its own, side by side, not as a sequence.
                  </p>
                  <div className="mt-3 space-y-2.5">
                    {Array.from({ length: sessionCount }, (_, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent"
                        >
                          {i + 1}
                        </span>
                        <input
                          aria-label={`Session ${i + 1} name`}
                          className={FIELD}
                          value={sessionNames[i] ?? ''}
                          maxLength={200}
                          required
                          onChange={(e) => {
                            const next = [...sessionNames];
                            next[i] = e.target.value;
                            setSessionNames(next);
                          }}
                          placeholder={i === 0 ? 'Employee Satisfaction Survey' : `Session ${i + 1} name`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div>
                <label className={LABEL} htmlFor="p-template">
                  Outline template <span className="font-normal">(optional)</span>
                </label>
                <select
                  id="p-template"
                  className={FIELD}
                  value={sessionTemplateId}
                  onChange={(e) => setSessionTemplateId(e.target.value)}
                  disabled={matchingTemplates.length === 0}
                  aria-describedby="template-help"
                >
                  <option value="">Blank outline</option>
                  {matchingTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <p id="template-help" className="mt-1.5 text-[11px] text-ink-muted">
                  {matchingTemplates.length === 0
                    ? `No ${sessionType === 'survey' ? 'survey' : '1:1'} templates available. A blank outline will be used.`
                    : 'Only templates matching the chosen session type are listed.'}
                </p>
              </div>
            </FormSection>

            {type === 'linked' ? (
              <>
                <LinkedSessionStudio
                  title={title}
                  objective={objective}
                  targetAudience={targetAudience}
                  sessionType={sessionType}
                  masterPrompt={masterPrompt}
                  onMasterPromptChange={setMasterPrompt}
                  description={goalDescription}
                  onDescriptionChange={setGoalDescription}
                  disabled={busy}
                />

                <FormSection
                  icon="⛓"
                  title="Linked sequence"
                  hint="Steps run in order and each can build on the previous session. Blank steps are skipped."
                >
                  <ol className="relative space-y-3">
                    {linkedSteps.map((step, i) => (
                      <li key={i} className="relative flex items-start gap-3">
                        {i < linkedSteps.length - 1 ? (
                          <span
                            aria-hidden="true"
                            className="absolute left-4 top-10 h-[calc(100%-1.5rem)] w-0.5 rounded bg-gradient-to-b from-accent/40 to-line"
                          />
                        ) : null}
                        <span
                          aria-hidden="true"
                          className="relative z-10 mt-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-accent/70 text-xs font-semibold text-white shadow-md ring-4 ring-accent-soft"
                        >
                          {i + 1}
                        </span>
                        <StepNameInput
                          value={step}
                          onChange={(v) => {
                            const next = [...linkedSteps];
                            next[i] = v;
                            setLinkedSteps(next);
                          }}
                          placeholder={i === 0 ? 'Step 1 name, or click ✨ to generate' : `Step ${i + 1}`}
                          withAi={i === 0}
                          masterPrompt={masterPrompt}
                          description={goalDescription}
                          title={title}
                          objective={objective}
                          sessionType={sessionType}
                          disabled={busy}
                        />
                        {linkedSteps.length > 1 ? (
                          <button
                            type="button"
                            className="shrink-0 rounded-lg px-2 py-2 text-xs text-ink-muted transition-colors hover:bg-red-50 hover:text-red-600"
                            onClick={() => setLinkedSteps(linkedSteps.filter((_, idx) => idx !== i))}
                          >
                            Remove
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                  <button
                    type="button"
                    className="w-full rounded-2xl border-2 border-dashed border-accent/30 py-3 text-sm font-medium text-accent transition-all hover:border-accent hover:bg-accent-soft/50"
                    onClick={() => setLinkedSteps([...linkedSteps, ''])}
                  >
                    + Add step
                  </button>
                </FormSection>
              </>
            ) : null}

            {/* Actions */}
            <div className="sticky bottom-3 z-10 flex items-center justify-between gap-2 rounded-2xl border border-line bg-bg-elevated/85 p-3 pl-5 shadow-[0_18px_40px_-18px_rgba(28,27,25,0.35)] backdrop-blur-xl">
              <p className="hidden text-xs text-ink-muted sm:block">Nothing is saved until you create the program.</p>
              <div className="flex gap-2">
                <button type="button" className="btn btn-secondary" onClick={() => setView('type')} disabled={busy}>
                  Back
                </button>
                <button type="submit" className="btn btn-primary shadow-md shadow-accent/25" disabled={busy}>
                  {busy ? 'Saving program…' : 'Create program →'}
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : null}

      {detail ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-bg-elevated p-6 shadow-xl sm:p-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-xs uppercase tracking-wide text-ink-muted">{detail.type}</p>
                  <StatusBadge status={detail.status} />
                </div>
                <h2 className="font-serif text-2xl text-ink">{detail.title}</h2>
                <p className="mt-1 text-sm text-ink-muted">
                  {detail.sessionsCompleted}/{detail.sessionsTotal} sessions complete
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Link href={`/programs/${detail.id}`} className="btn btn-secondary">
                  Full details
                </Link>
                <Link href={`/programs/${detail.id}/report`} className="btn btn-secondary">
                  View report
                </Link>
                <button type="button" className="btn btn-secondary" onClick={() => setDetail(null)}>
                  Close
                </button>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-line bg-bg p-4">
              <ParticipantProgress
                view={toProgressView(detail.progress)}
                label="Overall response rate"
                sessionCount={detail.sessions.length}
                large
              />
            </div>

            <h3 className="mt-6 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Sessions
            </h3>
            <div className="mt-2 space-y-2">
              {detail.sessions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-3.5 py-6 text-center text-sm text-ink-muted">
                  No sessions in this program yet.
                </p>
              ) : null}
              {detail.sessions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-line bg-bg px-3.5 py-3 transition-colors hover:border-accent/40"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{s.title}</p>
                      <p className="text-[11px] capitalize text-ink-muted">{s.status}</p>
                    </div>
                    {canWrite ? (
                     <EditSessionLink
                       canEdit={canEditSessions}
                       href={`/sessions/create/${s.id}/${s.wizardStep}`}
                       className="shrink-0 text-xs font-medium text-accent underline"
                     >
                       Open
                     </EditSessionLink>
                    ) : null}
                  </div>
                  <div className="mt-2">
                    <ParticipantProgress
                      view={toSessionProgressView(
                        detail.sessionProgress?.find((p) => p.sessionId === s.id),
                      )}
                      label="Response rate"
                    />
                  </div>
                </div>
              ))}
            </div>

            {canWrite && (detail.status === 'draft' || detail.status === 'scheduled') ? (
              <div className="mt-6 flex justify-end">
                <button type="button" className="btn btn-primary" onClick={openSchedule} disabled={busy}>
                  Schedule & launch
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {canWrite && detail && scheduleOpen ? (
        <LaunchDialog
          campaign={detail}
          onClose={() => setScheduleOpen(false)}
          onLaunched={async (launched) => {
            // The returned detail carries the backend-resolved status (scheduled or ongoing).
            setDetail(launched);
            setScheduleOpen(false);
            await load();
          }}
        />
      ) : null}
    </div>
  );
}
