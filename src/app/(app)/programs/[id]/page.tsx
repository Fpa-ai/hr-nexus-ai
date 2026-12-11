'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { LaunchDialog } from '@/components/campaigns/launch-dialog';
import {
  EmptyState,
  KpiCard,
  LinkedSteps,
  ProgressBar,
  Section,
  SessionCard,
  StatusBadge,
  StatusDistribution,
  STATUS_TONE,
  TypeBadge,
} from '@/components/campaigns/report-ui';
import { buildReportModel, formatDate, formatRange, plural } from '@/lib/campaign-report';
import { useCampaignDetail } from '@/lib/use-campaign-detail';
import { useHasPermission } from '@/lib/use-permissions';

const BOARD_HREF = '/programs?view=board';

function BackLink() {
  return (
    <Link href={BOARD_HREF} className="inline-flex items-center gap-2 text-sm font-medium text-ink-muted transition-colors hover:text-accent">
      <span aria-hidden="true">←</span>
      Back to Campaigns
    </Link>
  );
}

function LoadingState() {
  return (
    <div className="mx-auto w-full max-w-6xl animate-pulse space-y-5" aria-busy="true" aria-label="Loading campaign">
      <div className="h-4 w-40 rounded bg-info-soft" />
      <div className="h-36 rounded-2xl border border-line bg-bg-elevated" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-xl border border-line bg-bg-elevated" />
        ))}
      </div>
      <div className="h-40 rounded-2xl border border-line bg-bg-elevated" />
      <div className="h-64 rounded-2xl border border-line bg-bg-elevated" />
    </div>
  );
}

export default function CampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const campaignId = params?.id;
  const { detail, loading, error, reload, setDetail } = useCampaignDetail(campaignId);
  const canWrite = useHasPermission('campaigns:write');
  const [launchOpen, setLaunchOpen] = useState(false);
  const model = useMemo(() => (detail ? buildReportModel(detail) : null), [detail]);

  if (loading && !detail) return <LoadingState />;

  if (error || !detail || !model) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4">
        <BackLink />
        <div role="alert" className="rounded-2xl border border-amber-300/60 bg-warn-soft px-5 py-4 text-sm text-ink">
          <p className="font-medium">Campaign unavailable</p>
          <p className="mt-1 text-ink-muted">{error ?? 'Campaign not found.'}</p>
          <button type="button" className="btn btn-secondary mt-3" onClick={() => void reload()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const s = model.summary;
  const c = s.statusCounts;
  const range = formatRange(model.startAt, model.endAt);
  const created = formatDate(model.createdAt);
  const canLaunch = canWrite && (model.status === 'draft' || model.status === 'scheduled');
  const pending = s.totalSessions - c.completed - c.archived;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-12">
      <BackLink />

      <header className="rounded-2xl border border-line bg-bg-elevated p-5 shadow-(--card-shadow) sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <TypeBadge>{model.typeLabel}</TypeBadge>
              <StatusBadge status={model.status} />
              {model.type === 'recurring' && model.cadence ? (
                <span className="rounded-md bg-info-soft px-2 py-0.5 text-xs font-medium capitalize text-ink-muted ring-1 ring-inset ring-line">
                  {model.cadence}
                </span>
              ) : null}
            </div>
            <h1 className="mt-3 break-words font-serif text-3xl tracking-tight text-ink sm:text-4xl">{model.title}</h1>
            {model.objective ? (
              <p className="mt-2 max-w-3xl whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">
                {model.objective}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canLaunch ? (
              <button type="button" className="btn btn-secondary" onClick={() => setLaunchOpen(true)}>
                Schedule &amp; launch
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary" onClick={() => void reload()} disabled={loading}>
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
            <Link href={`/programs/${detail.id}/report`} className="btn btn-primary">
              View report
            </Link>
          </div>
        </div>

        <dl className="mt-5 grid gap-x-8 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Start – end</dt>
            <dd className="mt-0.5 font-medium text-ink">{range ?? 'Not scheduled yet'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Created</dt>
            <dd className="mt-0.5 font-medium text-ink">{created ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Created by</dt>
            <dd className="mt-0.5 font-medium text-ink">{model.createdByName || '—'}</dd>
          </div>
          {model.targetAudience ? (
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Target audience</dt>
              <dd className="mt-0.5 font-medium text-ink">{model.targetAudience}</dd>
            </div>
          ) : null}
        </dl>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Total sessions" value={s.totalSessions} />
        <KpiCard label="Completed" value={c.completed} dot={STATUS_TONE.completed.dot} />
        <KpiCard label="Ongoing" value={c.ongoing} dot={STATUS_TONE.ongoing.dot} />
        <KpiCard label="Scheduled" value={c.scheduled} dot={STATUS_TONE.scheduled.dot} />
        <KpiCard label="Not started" value={c.draft} hint="Draft sessions" dot={STATUS_TONE.draft.dot} />
        {c.archived > 0 ? <KpiCard label="Archived" value={c.archived} dot={STATUS_TONE.archived.dot} /> : null}
      </div>

      <Section eyebrow="Progress" title="Overall campaign progress">
        {s.totalSessions === 0 ? (
          <EmptyState title="No sessions yet">Progress appears here once this campaign has child sessions.</EmptyState>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
            <div>
              <div className="flex items-end justify-between gap-3">
                <p className="text-5xl font-semibold tabular-nums tracking-tight text-ink">
                  {s.completionPercent}
                  <span className="text-2xl text-ink-muted">%</span>
                </p>
                <p className="pb-1.5 text-sm text-ink-muted">
                  <strong className="font-semibold text-ink">{c.completed}</strong> of {s.totalSessions} sessions completed
                </p>
              </div>
              <div className="mt-3">
                <ProgressBar percent={s.completionPercent} label="Overall campaign progress" tone="bg-emerald-600" size="lg" />
              </div>
              <p className="mt-3 text-sm text-ink-muted">
                {c.completed === s.totalSessions
                  ? 'Every session in this campaign is complete.'
                  : `${plural(pending, 'session')} still to finish — ${c.ongoing} ongoing, ${c.scheduled} scheduled, ${c.draft} not started.`}
              </p>
              {model.participation ? (
                <div className="mt-4 border-t border-line pt-4">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-ink">Participant response rate</span>
                    <span className="font-semibold tabular-nums text-ink">{model.participation.percentage}%</span>
                  </div>
                  <div className="mt-2">
                    <ProgressBar percent={model.participation.percentage} label="Participant response rate" tone="bg-blue-600" size="sm" />
                  </div>
                  <p className="mt-1.5 text-xs text-ink-muted">
                    {model.participation.invited > 0
                      ? `${model.participation.completed} of ${model.participation.invited} invited participants have completed their session.`
                      : 'No participants have been invited to any session yet.'}
                  </p>
                </div>
              ) : null}
            </div>
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Sessions by status</p>
              <StatusDistribution counts={s.statusCounts} total={s.totalSessions} />
            </div>
          </div>
        )}
      </Section>

      {model.type === 'linked' && model.steps.length > 0 ? (
        <Section
          eyebrow="Linked sequence"
          title="Steps"
          aside={
            <p className="text-xs text-ink-muted">
              {model.currentStepNumber
                ? `Currently at step ${model.currentStepNumber} of ${model.steps.length}`
                : 'All steps completed'}
            </p>
          }
        >
          <LinkedSteps steps={model.steps} />
        </Section>
      ) : null}

      <Section
        eyebrow="Sessions"
        title="Campaign sessions"
        aside={
          s.totalSessions > 0 ? (
            <p className="text-xs text-ink-muted">{plural(s.totalSessions, 'session')} in this campaign</p>
          ) : null
        }
      >
        {model.sessions.length === 0 ? (
          <EmptyState title="No sessions in this campaign yet">
            Child sessions are created with the campaign. If you expected some, try refreshing.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {model.sessions.map((session) => (
              <SessionCard key={session.id} session={session} />
            ))}
          </ul>
        )}
      </Section>

      {launchOpen ? (
        <LaunchDialog
          campaign={detail}
          onClose={() => setLaunchOpen(false)}
          onLaunched={(launched) => {
            setDetail(launched);
            setLaunchOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
