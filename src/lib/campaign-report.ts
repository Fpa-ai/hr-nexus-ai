import type {
  CampaignAttentionReason,
  CampaignDetail,
  CampaignSummary,
  FeedbackSession,
  SessionStatus,
  SessionType,
} from '@pulsefeedback/shared';
import { toSessionProgressView } from '@/lib/campaign-progress';

/**
 * View model for the campaign detail page, the report page and the PDF export. Everything here is
 * derived from one `GET /api/campaigns/:id` payload; nothing is invented. Where the data cannot
 * support a statement (no participants, no dates, no response analytics) the model says so
 * instead of guessing.
 */

export const STATUS_ORDER: SessionStatus[] = ['completed', 'ongoing', 'scheduled', 'draft', 'archived'];

export const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  ongoing: 'Ongoing',
  completed: 'Completed',
  archived: 'Archived',
};

export const SESSION_TYPE_LABEL: Record<string, string> = {
  survey: 'Survey',
  one_on_one: '1:1',
};

export const CAMPAIGN_TYPE_LABEL: Record<string, string> = {
  independent: 'Independent',
  linked: 'Linked',
  recurring: 'Recurring',
};

export const ATTENTION_LABEL: Record<CampaignAttentionReason, string> = {
  overdue: 'Past its end date and not completed',
  ongoing_no_participants: 'Running with no participants invited',
  data_issue: 'Completed count exceeds invited count',
};

export type StepState = 'completed' | 'current' | 'upcoming';

export interface ReportSession {
  id: string;
  title: string;
  type: SessionType;
  typeLabel: string;
  status: SessionStatus;
  statusLabel: string;
  /** Participant response rate (completed / invited), from the API. */
  percentage: number;
  invited: number;
  completed: number;
  hasDataIssue: boolean;
  startAt: string | null;
  endAt: string | null;
  overdue: boolean;
  attention: CampaignAttentionReason[];
  /** Where the existing Sessions workflow opens this session. */
  href: string;
  /** Linked campaigns only. */
  stepNumber: number | null;
  stepTitle: string | null;
}

export interface ReportStep {
  number: number;
  id: string;
  title: string;
  order: number;
  session: ReportSession | null;
  state: StepState;
}

export interface Step1Info {
  title: string;
  sessionTitle: string | null;
  draftedAt: string | null;
  topics: string[];
  status: SessionStatus | null;
}

export type InsightTone = 'good' | 'info' | 'warn' | 'neutral';

export interface Insight {
  tone: InsightTone;
  title: string;
  detail: string;
}

export interface ProgressBucket {
  key: 'none' | 'low' | 'mid' | 'full';
  label: string;
  count: number;
}

export interface TimelineBar {
  id: string;
  label: string;
  status: SessionStatus;
  startAt: string;
  endAt: string;
  /** 0-100 position inside the overall timeline window. */
  left: number;
  width: number;
}

export interface Timeline {
  startAt: string;
  endAt: string;
  /** Position of "now" (the server's generation time), or null when outside the window. */
  nowPercent: number | null;
  bars: TimelineBar[];
}

export interface ReportModel {
  id: string;
  title: string;
  type: CampaignDetail['type'];
  typeLabel: string;
  status: SessionStatus;
  statusLabel: string;
  objective: string | null;
  background: string | null;
  targetAudience: string | null;
  intendedDecision: string | null;
  cadence: string | null;
  recurringMode: CampaignDetail['recurringMode'];
  createdByName: string;
  createdAt: string;
  startAt: string | null;
  endAt: string | null;
  generatedAt: string;
  summary: CampaignSummary;
  /** Participant rollup across child sessions; null if the API did not return it. */
  participation: { invited: number; completed: number; percentage: number; hasDataIssue: boolean } | null;
  sessions: ReportSession[];
  /** Linked campaigns only (ordered by step order). */
  steps: ReportStep[];
  currentStepNumber: number | null;
  /** Saved masterPrompt, verbatim, for linked campaigns that have one. Never regenerated. */
  masterPrompt: string | null;
  step1: Step1Info | null;
  progressBuckets: ProgressBucket[];
  timeline: Timeline | null;
  attentionSessions: Array<{ session: ReportSession; reasons: CampaignAttentionReason[] }>;
  insights: Insight[];
  /** Employee-feedback analytics are not produced by this report; states exactly that. */
  feedbackNote: string;
  executiveSummary: string[];
}

// ---- small helpers -----------------------------------------------------------------------------

const ms = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
};

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function formatDate(iso: string | null | undefined, withTime = false): string | null {
  const t = ms(iso);
  if (t === null) return null;
  return new Date(t).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

export function formatRange(startAt: string | null, endAt: string | null): string | null {
  const a = formatDate(startAt);
  const b = formatDate(endAt);
  if (a && b) return `${a} – ${b}`;
  return a ?? b;
}

function pct(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.min(100, Math.round((part / whole) * 100));
}

/** Used only when an older API payload has no `summary`. Mirrors the backend buckets. */
function fallbackSummary(detail: CampaignDetail): CampaignSummary {
  const statusCounts = { draft: 0, scheduled: 0, ongoing: 0, completed: 0, archived: 0 };
  const typeCounts = { one_on_one: 0, survey: 0 };
  for (const s of detail.sessions) {
    if (s.status in statusCounts) statusCounts[s.status] += 1;
    else statusCounts.draft += 1;
    if (s.type in typeCounts) typeCounts[s.type] += 1;
  }
  return {
    generatedAt: new Date().toISOString(),
    totalSessions: detail.sessions.length,
    statusCounts,
    typeCounts,
    completionPercent: pct(statusCounts.completed, detail.sessions.length),
    overdueSessionIds: [],
    attention: [],
  };
}

/** The step a session belongs to: by saved sessionId, else by the "<campaign> — <step>" title. */
function sessionForStep(
  step: { sessionId?: string | null; title: string },
  sessions: FeedbackSession[],
): FeedbackSession | null {
  if (step.sessionId) return sessions.find((s) => s.id === step.sessionId) ?? null;
  const suffix = `— ${step.title}`.toLowerCase();
  return sessions.find((s) => s.title.toLowerCase().endsWith(suffix)) ?? null;
}

// ---- model -------------------------------------------------------------------------------------

export function buildReportModel(detail: CampaignDetail): ReportModel {
  const summary = detail.summary ?? fallbackSummary(detail);
  const attentionBy = new Map<string, CampaignAttentionReason[]>();
  for (const a of summary.attention) {
    attentionBy.set(a.sessionId, [...(attentionBy.get(a.sessionId) ?? []), a.reason]);
  }
  const overdue = new Set(summary.overdueSessionIds);

  const toReportSession = (s: FeedbackSession): ReportSession => {
    // The API's per-session rollup is authoritative; counters are only a fallback for older payloads.
    const view = toSessionProgressView(detail.sessionProgress?.find((p) => p.sessionId === s.id));
    const invited = view?.invited ?? Math.max(0, s.progress?.invited ?? 0);
    const completed = view?.completed ?? Math.max(0, s.progress?.completed ?? 0);
    const percentage = view?.percentage ?? pct(completed, invited);
    return {
      id: s.id,
      title: s.title,
      type: s.type,
      typeLabel: SESSION_TYPE_LABEL[s.type] ?? s.type,
      status: s.status,
      statusLabel: STATUS_LABEL[s.status] ?? s.status,
      percentage,
      invited,
      completed,
      hasDataIssue: view?.hasDataIssue ?? completed > invited,
      startAt: s.startAt,
      endAt: s.endAt,
      overdue: overdue.has(s.id),
      attention: attentionBy.get(s.id) ?? [],
      href: `/sessions/create/${s.id}/${s.wizardStep}`,
      stepNumber: null,
      stepTitle: null,
    };
  };

  const byId = new Map(detail.sessions.map((s) => [s.id, toReportSession(s)]));

  // Linked: ordered steps, each tied to its child session.
  const orderedSteps =
    detail.type === 'linked'
      ? [...detail.linkedSequence].sort((a, b) => a.order - b.order)
      : [];
  const steps: ReportStep[] = orderedSteps.map((step, i) => {
    const raw = sessionForStep(step, detail.sessions);
    const session = raw ? (byId.get(raw.id) ?? null) : null;
    if (session) {
      session.stepNumber = i + 1;
      session.stepTitle = step.title;
    }
    return { number: i + 1, id: step.id, title: step.title, order: step.order, session, state: 'upcoming' };
  });
  const currentIndex = steps.findIndex((s) => s.session?.status !== 'completed');
  steps.forEach((s, i) => {
    s.state = currentIndex === -1 || i < currentIndex ? 'completed' : i === currentIndex ? 'current' : 'upcoming';
  });
  const currentStepNumber = currentIndex === -1 ? null : currentIndex + 1;

  // Session order: linked steps first (in step order), then everything else as the API returned it.
  const stepSessionIds = new Set(steps.flatMap((s) => (s.session ? [s.session.id] : [])));
  const sessions = [
    ...steps.flatMap((s) => (s.session ? [s.session] : [])),
    ...detail.sessions.filter((s) => !stepSessionIds.has(s.id)).map((s) => byId.get(s.id)!),
  ];

  const progress = detail.progress ?? null;
  const participation = progress
    ? {
        invited: progress.totalInvited,
        completed: progress.totalCompleted,
        percentage: progress.percentage,
        hasDataIssue: progress.hasDataIssue,
      }
    : null;

  const masterPrompt = detail.type === 'linked' && detail.masterPrompt?.trim() ? detail.masterPrompt : null;
  const firstStep = steps[0];
  const step1: Step1Info | null =
    detail.type === 'linked' && firstStep
      ? {
          title: firstStep.title,
          sessionTitle: firstStep.session?.title ?? null,
          draftedAt: detail.linkedSequence.find((s) => s.id === firstStep.id)?.aiDraftedAt ?? null,
          topics: firstStep.session
            ? (detail.sessions.find((s) => s.id === firstStep.session!.id)?.topics ?? []).map((t) => t.title)
            : [],
          status: firstStep.session?.status ?? null,
        }
      : null;

  const progressBuckets = buildProgressBuckets(sessions);
  const attentionSessions = sessions
    .filter((s) => s.attention.length > 0)
    .map((s) => ({ session: s, reasons: s.attention }));

  const base = {
    summary,
    sessions,
    steps,
    currentStepNumber,
    participation,
    attentionSessions,
    type: detail.type,
    status: detail.status,
    startAt: detail.startAt,
    endAt: detail.endAt,
  };
  const insights = buildInsights(base);

  const model: ReportModel = {
    id: detail.id,
    title: detail.title,
    type: detail.type,
    typeLabel: CAMPAIGN_TYPE_LABEL[detail.type] ?? detail.type,
    status: detail.status,
    statusLabel: STATUS_LABEL[detail.status] ?? detail.status,
    objective: detail.objective?.trim() || null,
    background: detail.background?.trim() || null,
    targetAudience: detail.targetAudience?.trim() || null,
    intendedDecision: detail.intendedDecision?.trim() || null,
    cadence: detail.cadence,
    recurringMode: detail.recurringMode,
    createdByName: detail.createdByName,
    createdAt: detail.createdAt,
    startAt: detail.startAt,
    endAt: detail.endAt,
    generatedAt: summary.generatedAt,
    summary,
    participation,
    sessions,
    steps,
    currentStepNumber,
    masterPrompt,
    step1,
    progressBuckets,
    timeline: buildTimeline(detail, sessions, summary.generatedAt),
    attentionSessions,
    insights,
    feedbackNote:
      'Employee feedback analysis (themes, sentiment and individual answers) is not part of this report. ' +
      'Only participation counts recorded on each session are shown, and no findings are inferred from them.',
    executiveSummary: [],
  };
  model.executiveSummary = buildExecutiveSummary(model);
  return model;
}

export function buildProgressBuckets(sessions: ReportSession[]): ProgressBucket[] {
  const count = (fn: (s: ReportSession) => boolean) => sessions.filter(fn).length;
  return [
    { key: 'none', label: 'No participants invited', count: count((s) => s.invited <= 0) },
    { key: 'low', label: 'Below 50% responded', count: count((s) => s.invited > 0 && s.percentage < 50) },
    { key: 'mid', label: '50–99% responded', count: count((s) => s.invited > 0 && s.percentage >= 50 && s.percentage < 100) },
    { key: 'full', label: 'All invitees responded', count: count((s) => s.invited > 0 && s.percentage >= 100) },
  ];
}

function buildTimeline(detail: CampaignDetail, sessions: ReportSession[], generatedAt: string): Timeline | null {
  const dated = sessions.filter((s) => ms(s.startAt) !== null && ms(s.endAt) !== null);
  const points = [
    ms(detail.startAt),
    ms(detail.endAt),
    ...dated.flatMap((s) => [ms(s.startAt), ms(s.endAt)]),
  ].filter((n): n is number => n !== null);
  // Campaign dates alone are already in the header; a timeline needs at least one dated session.
  if (dated.length === 0 || points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  if (max <= min) return null;
  const span = max - min;
  const pos = (t: number) => ((t - min) / span) * 100;
  const now = ms(generatedAt);
  return {
    startAt: new Date(min).toISOString(),
    endAt: new Date(max).toISOString(),
    nowPercent: now !== null && now >= min && now <= max ? pos(now) : null,
    bars: dated.map((s) => {
      const a = ms(s.startAt)!;
      const b = ms(s.endAt)!;
      return {
        id: s.id,
        label: s.stepNumber ? `Step ${s.stepNumber}: ${s.stepTitle}` : s.title,
        status: s.status,
        startAt: s.startAt!,
        endAt: s.endAt!,
        left: pos(a),
        width: Math.max(1.5, pos(b) - pos(a)),
      };
    }),
  };
}

interface InsightInput {
  summary: CampaignSummary;
  sessions: ReportSession[];
  steps: ReportStep[];
  currentStepNumber: number | null;
  participation: ReportModel['participation'];
  attentionSessions: ReportModel['attentionSessions'];
  type: CampaignDetail['type'];
  status: SessionStatus;
  startAt: string | null;
  endAt: string | null;
}

const names = (list: ReportSession[], max = 3): string => {
  const shown = list.slice(0, max).map((s) => `“${s.title}”`);
  return list.length > max ? `${shown.join(', ')} and ${list.length - max} more` : shown.join(', ');
};

/** Campaign-execution insights. Each statement is a direct reading of the stored records. */
export function buildInsights(m: InsightInput): Insight[] {
  const { summary: s, sessions } = m;
  const out: Insight[] = [];
  if (s.totalSessions === 0) {
    return [
      {
        tone: 'neutral',
        title: 'No sessions yet',
        detail: 'This campaign has no child sessions, so there is no execution data to report.',
      },
    ];
  }
  const c = s.statusCounts;

  out.push({
    tone: c.completed === s.totalSessions ? 'good' : 'info',
    title: `${s.completionPercent}% of sessions completed`,
    detail: `${c.completed} of ${plural(s.totalSessions, 'session')} ${c.completed === 1 ? 'is' : 'are'} completed.`,
  });

  if (m.status === 'draft') {
    out.push({
      tone: 'neutral',
      title: 'Campaign not launched',
      detail: 'The campaign is still a draft; no session has started and its dates are placeholders until it is launched.',
    });
  }
  if (c.ongoing > 0) {
    out.push({
      tone: 'info',
      title: `${plural(c.ongoing, 'session')} running now`,
      detail: `${names(sessions.filter((x) => x.status === 'ongoing'))} ${c.ongoing === 1 ? 'is' : 'are'} currently collecting responses.`,
    });
  }
  if (c.scheduled > 0) {
    out.push({
      tone: 'neutral',
      title: `${plural(c.scheduled, 'session')} scheduled`,
      detail: `${c.scheduled === 1 ? 'It starts' : 'They start'} when the scheduled window opens.`,
    });
  }
  if (c.draft > 0 && m.status !== 'draft') {
    out.push({
      tone: 'warn',
      title: `${plural(c.draft, 'session')} not started`,
      detail: `${names(sessions.filter((x) => x.status === 'draft'))} ${c.draft === 1 ? 'is' : 'are'} still in draft although the campaign has been launched.`,
    });
  }

  const TYPE_NOUN: Record<SessionType, [string, string]> = {
    survey: ['survey', 'surveys'],
    one_on_one: ['1:1 discussion', '1:1 discussions'],
  };
  const typeParts = (Object.entries(s.typeCounts) as Array<[SessionType, number]>)
    .filter(([, n]) => n > 0)
    .map(([t, n]) => `${n} ${TYPE_NOUN[t]?.[n === 1 ? 0 : 1] ?? t}`);
  if (typeParts.length > 0) {
    out.push({ tone: 'neutral', title: 'Session mix', detail: typeParts.join(' · ') });
  }

  if (m.participation) {
    const p = m.participation;
    out.push(
      p.invited > 0
        ? {
            tone: p.percentage >= 100 ? 'good' : 'info',
            title: `${p.percentage}% participant response rate`,
            detail: `${p.completed} of ${plural(p.invited, 'invited participant')} have completed their session${p.hasDataIssue ? ' (some counts need review)' : ''}.`,
          }
        : {
            tone: 'neutral',
            title: 'No participants invited yet',
            detail: 'No child session has recorded invitees, so no response rate can be calculated.',
          },
    );
  }

  if (m.type === 'linked' && m.steps.length > 0) {
    const done = m.steps.filter((x) => x.state === 'completed').length;
    const cur = m.steps.find((x) => x.state === 'current');
    out.push({
      tone: done === m.steps.length ? 'good' : 'info',
      title: `${done} of ${plural(m.steps.length, 'step')} complete`,
      detail: cur
        ? `The sequence is at Step ${cur.number} — ${cur.title}${cur.session ? ` (${cur.session.statusLabel.toLowerCase()})` : ' (no session linked)'}.`
        : 'Every step in the sequence has been completed.',
    });
  }

  const late = sessions.filter((x) => x.overdue);
  if (late.length > 0) {
    out.push({
      tone: 'warn',
      title: `${plural(late.length, 'session')} past the end date`,
      detail: `${names(late)} ${late.length === 1 ? 'was' : 'were'} due to end already and ${late.length === 1 ? 'is' : 'are'} not completed.`,
    });
  }
  const idle = m.attentionSessions.filter((a) => a.reasons.includes('ongoing_no_participants'));
  if (idle.length > 0) {
    out.push({
      tone: 'warn',
      title: `${plural(idle.length, 'running session')} with no invitees`,
      detail: `${names(idle.map((a) => a.session))} ${idle.length === 1 ? 'is' : 'are'} ongoing but nobody has been invited.`,
    });
  }

  const strong = sessions.filter((x) => x.status === 'completed' || (x.invited > 0 && x.percentage >= 100));
  if (strong.length > 0 && strong.length < s.totalSessions) {
    out.push({
      tone: 'good',
      title: 'Progressing well',
      detail: `${names(strong)} ${strong.length === 1 ? 'is' : 'are'} completed or fully responded to by all invitees.`,
    });
  }

  const startMs = ms(m.startAt);
  const endMs = ms(m.endAt);
  const nowMs = ms(s.generatedAt);
  if (m.status === 'ongoing' && startMs !== null && endMs !== null && endMs > startMs && nowMs !== null) {
    const elapsed = pct(Math.max(0, nowMs - startMs), endMs - startMs);
    out.push({
      tone: 'neutral',
      title: 'Campaign window',
      detail: `${elapsed}% of the campaign window has elapsed; ${s.completionPercent}% of sessions are completed.`,
    });
  }
  return out;
}

export function buildExecutiveSummary(m: ReportModel): string[] {
  const s = m.summary;
  const lines: string[] = [];
  lines.push(
    m.objective
      ? `Purpose: ${m.objective}`
      : 'Purpose: no objective was recorded for this campaign.',
  );
  if (s.totalSessions === 0) {
    lines.push('This campaign has no child sessions yet, so there is no progress to report.');
    return lines;
  }
  const c = s.statusCounts;
  const pending = s.totalSessions - c.completed - c.archived;
  lines.push(
    `Progress: ${c.completed} of ${plural(s.totalSessions, 'session')} completed (${s.completionPercent}%). ` +
      `${pending} ${pending === 1 ? 'is' : 'are'} still pending — ${c.ongoing} ongoing, ${c.scheduled} scheduled, ${c.draft} not started` +
      (c.archived ? `; ${c.archived} archived.` : '.'),
  );
  if (m.participation && m.participation.invited > 0) {
    lines.push(
      `Participation: ${m.participation.completed} of ${m.participation.invited} invited participants have completed (${m.participation.percentage}%).`,
    );
  }
  const warns = m.insights.filter((i) => i.tone === 'warn');
  lines.push(
    warns.length > 0
      ? `Needs attention: ${warns.map((w) => w.title.toLowerCase()).join('; ')}.`
      : 'No execution issues were detected in the recorded data.',
  );
  return lines;
}
