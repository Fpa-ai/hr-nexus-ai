'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AttentionList,
  EmptyState,
  InsightList,
  KpiCard,
  LinkedSteps,
  ProgressBar,
  Section,
  SessionCard,
  sessionBarTone,
  StatusBadge,
  StatusDistribution,
  STATUS_TONE,
  TimelineChart,
  TypeBadge,
} from '@/components/campaigns/report-ui';
import { buildReportModel, formatDate, formatRange, plural, type ReportModel } from '@/lib/campaign-report';
import { useCampaignDetail } from '@/lib/use-campaign-detail';

const PROMPT_PREVIEW_CHARS = 900;

function DownloadButton({ model }: { model: ReportModel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Loaded on demand: the PDF library is only needed when someone actually downloads.
      const { downloadCampaignReportPdf } = await import('@/lib/campaign-report-pdf');
      await downloadCampaignReportPdf(model);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not generate the PDF.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button type="button" className="btn btn-primary gap-2" onClick={() => void download()} disabled={busy}>
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
        </svg>
        {busy ? 'Preparing PDF…' : 'Download Report'}
      </button>
      {error ? (
        <p role="alert" className="max-w-xs text-xs text-red-600">
          PDF failed: {error}
        </p>
      ) : null}
    </div>
  );
}

function MasterPrompt({ text }: { text: string }) {
  const long = text.length > PROMPT_PREVIEW_CHARS;
  const [open, setOpen] = useState(!long);
  const shown = open ? text : `${text.slice(0, PROMPT_PREVIEW_CHARS).trimEnd()}…`;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
        Original Master Prompt <span className="font-normal normal-case tracking-normal">(as saved with the campaign)</span>
      </p>
      <div className="mt-2 rounded-xl border border-line bg-bg p-4">
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{shown}</p>
        {long ? (
          <button type="button" className="mt-3 text-xs font-semibold text-accent hover:underline" onClick={() => setOpen((v) => !v)}>
            {open ? 'Show less' : `Show full prompt (${text.length.toLocaleString()} characters)`}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ContextItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-bg px-4 py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{value}</dd>
    </div>
  );
}

function BreakdownTable({ model }: { model: ReportModel }) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-176 border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              <th className="py-2 pr-3 font-semibold">#</th>
              <th className="py-2 pr-3 font-semibold">Session</th>
              <th className="py-2 pr-3 font-semibold">Type</th>
              <th className="py-2 pr-3 font-semibold">Status</th>
              <th className="w-56 py-2 pr-3 font-semibold">Progress</th>
              <th className="py-2 pr-3 font-semibold">Dates</th>
              <th className="py-2 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {model.sessions.map((s, i) => (
              <tr key={s.id} className="border-b border-line/70 align-top last:border-0">
                <td className="py-3 pr-3 tabular-nums text-ink-muted">{s.stepNumber ?? i + 1}</td>
                <td className="max-w-xs py-3 pr-3">
                  <p className="break-words font-medium text-ink">{s.title}</p>
                  {s.stepTitle ? <p className="text-xs text-ink-muted">Step: {s.stepTitle}</p> : null}
                </td>
                <td className="py-3 pr-3 text-ink-muted">{s.typeLabel}</td>
                <td className="py-3 pr-3">
                  <StatusBadge status={s.status} />
                  {s.overdue ? <p className="mt-1 text-[11px] font-medium text-red-700">Past end date</p> : null}
                </td>
                <td className="py-3 pr-3">
                  <div className="flex items-center gap-2">
                    <ProgressBar percent={s.percentage} label={`${s.title} progress`} tone={sessionBarTone(s)} size="sm" />
                    <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-ink">{s.percentage}%</span>
                  </div>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    {s.invited > 0 ? `${s.completed} of ${s.invited} responded` : 'No participants invited'}
                  </p>
                </td>
                <td className="py-3 pr-3 text-xs text-ink-muted">{formatRange(s.startAt, s.endAt) ?? '—'}</td>
                <td className="py-3 text-right">
                  <Link href={s.href} className="text-xs font-semibold text-accent hover:underline">
                    Open session
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {model.sessions.map((s) => (
          <SessionCard key={s.id} session={s} />
        ))}
      </ul>
    </>
  );
}

export default function CampaignReportPage() {
  const params = useParams<{ id: string }>();
  const campaignId = params?.id;
  const { detail, loading, error, reload } = useCampaignDetail(campaignId);
  const model = useMemo(() => (detail ? buildReportModel(detail) : null), [detail]);

  const backLink = (
    <Link
      href={campaignId ? `/programs/${encodeURIComponent(campaignId)}` : '/programs?view=board'}
      className="inline-flex items-center gap-2 text-sm font-medium text-ink-muted transition-colors hover:text-accent"
    >
      <span aria-hidden="true">←</span>
      Back to campaign
    </Link>
  );

  if (loading && !detail) {
    return (
      <div className="mx-auto w-full max-w-5xl animate-pulse space-y-5" aria-busy="true" aria-label="Loading report">
        <div className="h-4 w-40 rounded bg-info-soft" />
        <div className="h-40 rounded-2xl border border-line bg-bg-elevated" />
        <div className="h-48 rounded-2xl border border-line bg-bg-elevated" />
        <div className="h-64 rounded-2xl border border-line bg-bg-elevated" />
      </div>
    );
  }

  if (error || !detail || !model) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-4">
        {backLink}
        <div role="alert" className="rounded-2xl border border-amber-300/60 bg-warn-soft px-5 py-4 text-sm text-ink">
          <p className="font-medium">Campaign report unavailable</p>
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
  const period = formatRange(model.startAt, model.endAt);
  const generated = formatDate(model.generatedAt, true);
  const bucketMax = Math.max(1, ...model.progressBuckets.map((b) => b.count));
  const BUCKET_TONE: Record<string, string> = { none: 'bg-slate-300', low: 'bg-amber-500', mid: 'bg-blue-600', full: 'bg-emerald-600' };
  const contextItems = [
    ['Background', model.background],
    ['Target audience', model.targetAudience],
    ['Intended decision', model.intendedDecision],
  ].filter((x): x is [string, string] => Boolean(x[1]));
  const showObjective = model.type === 'linked' && (model.masterPrompt || model.steps.length > 0);
  const remaining = model.sessions.filter((x) => x.status !== 'completed' && x.status !== 'archived');

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 pb-12">
      {backLink}

      <header className="rounded-2xl border border-line bg-bg-elevated p-5 shadow-(--card-shadow) sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">Campaign report</p>
            <h1 className="mt-2 break-words font-serif text-3xl tracking-tight text-ink sm:text-4xl">{model.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <TypeBadge>{model.typeLabel}</TypeBadge>
              <StatusBadge status={model.status} />
            </div>
          </div>
          <DownloadButton model={model} />
        </div>

        <dl className="mt-5 grid gap-x-8 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Reporting period</dt>
            <dd className="mt-0.5 font-medium text-ink">{period ?? 'Not scheduled yet'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Generated</dt>
            <dd className="mt-0.5 font-medium text-ink">{generated ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Child sessions</dt>
            <dd className="mt-0.5 font-medium text-ink">{s.totalSessions}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Overall completion</dt>
            <dd className="mt-0.5 flex items-center gap-2 font-medium text-ink">
              <span className="tabular-nums">{s.completionPercent}%</span>
              <span className="w-24">
                <ProgressBar percent={s.completionPercent} label="Overall completion" tone="bg-emerald-600" size="sm" />
              </span>
            </dd>
          </div>
        </dl>
      </header>

      <Section eyebrow="Summary" title="Executive summary">
        <div className="space-y-2.5 text-sm leading-relaxed text-ink">
          {model.executiveSummary.map((line) => {
            const i = line.indexOf(':');
            return (
              <p key={line} className="whitespace-pre-wrap break-words">
                <strong className="font-semibold">{line.slice(0, i + 1)}</strong>
                {line.slice(i + 1)}
              </p>
            );
          })}
        </div>
        {contextItems.length > 0 ? (
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {contextItems.map(([label, value]) => (
              <ContextItem key={label} label={label} value={value} />
            ))}
          </dl>
        ) : null}
      </Section>

      <Section eyebrow="Performance" title="Key Insights & Performance Overview">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <KpiCard label="Total sessions" value={s.totalSessions} />
          <KpiCard label="Completed" value={c.completed} dot={STATUS_TONE.completed.dot} />
          <KpiCard label="Ongoing" value={c.ongoing} dot={STATUS_TONE.ongoing.dot} />
          <KpiCard label="Scheduled" value={c.scheduled} dot={STATUS_TONE.scheduled.dot} />
          <KpiCard label="Not started" value={c.draft} dot={STATUS_TONE.draft.dot} />
          <KpiCard label="Completion" value={`${s.completionPercent}%`} />
        </div>

        {s.totalSessions > 0 ? (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Sessions by status</h3>
              <StatusDistribution counts={s.statusCounts} total={s.totalSessions} />
            </div>
            <div>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Response progress across sessions</h3>
              <ul className="space-y-2">
                {model.progressBuckets.map((b) => (
                  <li key={b.key} className="grid grid-cols-[minmax(0,10rem)_1fr_1.5rem] items-center gap-3 text-xs">
                    <span className="truncate text-ink-muted" title={b.label}>
                      {b.label}
                    </span>
                    <ProgressBar percent={(b.count / bucketMax) * 100} label={`${b.label}: ${b.count} sessions`} tone={BUCKET_TONE[b.key]} size="sm" />
                    <span className="text-right font-semibold tabular-nums text-ink">{b.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}

        <h3 className="mb-3 mt-7 text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Campaign execution</h3>
        <InsightList insights={model.insights} />

        <h3 className="mb-3 mt-7 text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Employee feedback</h3>
        <div className="rounded-xl border border-dashed border-line bg-bg px-4 py-3 text-sm text-ink-muted">{model.feedbackNote}</div>
      </Section>

      {showObjective ? (
        <Section eyebrow="Linked campaign" title="Campaign Objective & AI Master Prompt">
          <div className="space-y-5">
            {model.objective ? (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Campaign objective</p>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{model.objective}</p>
              </div>
            ) : null}
            {model.masterPrompt ? (
              <MasterPrompt text={model.masterPrompt} />
            ) : (
              <p className="text-sm text-ink-muted">No Master Prompt was saved for this campaign.</p>
            )}
            {model.step1 ? (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Step 1 session</p>
                <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                  <ContextItem label="Step" value={model.step1.title} />
                  <ContextItem label="Session" value={model.step1.sessionTitle ?? 'No session linked'} />
                  <ContextItem
                    label="AI draft"
                    value={model.step1.draftedAt ? `Drafted by AI on ${formatDate(model.step1.draftedAt, true)}` : 'Not drafted by AI yet'}
                  />
                  <ContextItem
                    label="Topics"
                    value={model.step1.topics.length ? model.step1.topics.map((t, i) => `${i + 1}. ${t}`).join('\n') : 'No topics saved yet'}
                  />
                </dl>
              </div>
            ) : null}
            {model.steps.length > 0 ? (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Linked sequence</p>
                <LinkedSteps steps={model.steps} />
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section eyebrow="Health" title="Session health">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiCard label="Completed" value={c.completed} dot={STATUS_TONE.completed.dot} />
          <KpiCard label="Ongoing" value={c.ongoing} dot={STATUS_TONE.ongoing.dot} />
          <KpiCard label="Upcoming" value={c.scheduled} hint="Scheduled" dot={STATUS_TONE.scheduled.dot} />
          <KpiCard label="Past end date" value={s.overdueSessionIds.length} hint="Not completed" dot="bg-red-500" />
        </div>
        <div className="mt-5">
          {model.attentionSessions.length > 0 ? (
            <>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">Requires attention</h3>
              <AttentionList items={model.attentionSessions} />
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              {s.totalSessions === 0 ? 'No sessions to assess.' : 'No sessions require attention based on the recorded data.'}
            </p>
          )}
        </div>
      </Section>

      <Section
        eyebrow="Sessions"
        title="Complete child session breakdown"
        aside={s.totalSessions > 0 ? <p className="text-xs text-ink-muted">{plural(s.totalSessions, 'session')}</p> : null}
      >
        {model.sessions.length === 0 ? (
          <EmptyState title="No sessions in this campaign yet">Child sessions will be listed here with their status and progress.</EmptyState>
        ) : (
          <BreakdownTable model={model} />
        )}
      </Section>

      {model.timeline ? (
        <Section eyebrow="Schedule" title="Campaign timeline">
          <TimelineChart timeline={model.timeline} />
        </Section>
      ) : null}

      <Section eyebrow="Wrap-up" title="Report summary">
        <dl className="grid gap-3 sm:grid-cols-2">
          <ContextItem
            label="Current position"
            value={
              model.type === 'linked' && model.currentStepNumber
                ? `Step ${model.currentStepNumber} of ${model.steps.length}`
                : `${s.completionPercent}% of sessions completed`
            }
          />
          <ContextItem label="Sessions completed" value={`${c.completed} of ${s.totalSessions}`} />
          <ContextItem
            label="Remaining sessions"
            value={remaining.length ? remaining.map((x) => x.title).join('\n') : s.totalSessions ? 'None — all sessions are completed' : 'No sessions yet'}
          />
          <ContextItem
            label="Execution observations"
            value={
              model.insights.filter((i) => i.tone === 'warn').map((i) => i.title).join('\n') ||
              'No execution issues detected in the recorded data.'
            }
          />
        </dl>
      </Section>
    </div>
  );
}
