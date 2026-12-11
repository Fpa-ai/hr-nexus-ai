'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  WIZARD_STEPS,
  nextWizardStep,
  type AiCitation,
  type Contact,
  type ContactGroup,
  type FeedbackSession,
  type GenerateTopicsResult,
  type KnowledgeCollectionRecord,
  type LaunchSessionResult,
  type ReportTemplate,
  type SessionBoardFilter,
  type SessionChatMessage,
  type SessionChatTurnResult,
  type SessionListResponse,
  type SessionTemplate,
  type SessionTopic,
  type SessionType,
  type WizardStep,
} from '@pulsefeedback/shared';
import { WizardStepper } from '@/components/wizard-stepper';
import { apiFetch } from '@/lib/api';
import {
  fetchContactsByIds,
  idsToResolve,
  selectedContacts,
  withContacts,
} from '@/lib/contacts-api';
import { listCollections } from '@/lib/kb-api';
import {
  REPORT_KIND_LABELS,
  fetchReportTemplates,
  initialReportSelection,
  reportTemplateErrorMessage,
  saveReportTemplate,
} from '@/lib/report-templates';
import { launchAssignmentSummary, unlinkedContacts } from '@/lib/session-participants';
import {
  SESSION_TYPE_LABELS,
  applySessionTemplate,
  durationIdForTopicCount,
  fetchTemplatesFor,
  templatePrompt,
  templateSummary,
  type SessionWithTemplate,
} from '@/lib/session-templates';
import { useHasPermission } from '@/lib/use-permissions';
import {
  addTopic as addTopicTo,
  buildTopicsPatch,
  editTopic as editTopicIn,
  hydrateTopics,
  moveTopic,
  removeTopic as removeTopicFrom,
  serializeTopics,
} from '../../topic-utils';
import {
  MAX_KNOWLEDGE_COLLECTIONS,
  pruneSelection,
  toggleCollection,
} from '../../collection-selection';
import { blockedTopicsPatch, normalizeBlockedTopics } from '../../blocked-topics';
import { BlockedTopicsInput } from '@/components/sessions/blocked-topics-input';
import { LaunchSessionButton } from '@/components/sessions/session-actions';
import { toIso, toLocalInput } from '../../date-utils';

const STEP_IDS = new Set(WIZARD_STEPS.map((s) => s.id));

/** Questions/discussion topics a session needs before the user can leave Describe or Verify. */
const MIN_TOPICS = 5;
/** Grace period so a start time picked "now" is not rejected a few seconds later. */
const PAST_START_GRACE_MS = 60_000;

/** The API returns the linked User account id on contacts; the shared Contact type predates it. */
type LinkedContact = Contact & { userId?: string | null };
/**
 * Runs a step action and keeps its failure next to the button (the page also shows a top
 * banner). Never rejects, so `void run(...)` in a click handler cannot leak an unhandled promise.
 */
function useStepAction() {
  const [actionError, setActionError] = useState<string | null>(null);
  async function run(fn: () => Promise<void>) {
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    }
  }
  return { actionError, setActionError, run };
}

/** Helper text under a step's action button: why it is disabled, or why the last action failed. */
function ActionHint({ reason, error }: { reason?: string | null; error?: string | null }) {
  if (!reason && !error) return null;
  return (
    <div className="mt-1.5 max-w-xs text-right text-xs" role={error ? 'alert' : undefined}>
      {error ? <p className="text-red-700">{error}</p> : null}
      {reason ? <p className="text-ink-muted">{reason}</p> : null}
    </div>
  );
}

export default function CreateSessionStepPage() {
  const params = useParams<{ id: string; step: string }>();
  const router = useRouter();
  const sessionId = params.id;
  const step = (
    STEP_IDS.has(params.step as WizardStep) ? params.step : 'choose_type'
  ) as WizardStep;

  const [session, setSession] = useState<FeedbackSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [joinUrl, setJoinUrl] = useState<string | null>(null);
  const hasLaunchPermission = useHasPermission('sessions:launch');

  const reload = useCallback(async () => {
    const data = await apiFetch<FeedbackSession>(`/api/sessions/${sessionId}`);
    setSession(data);
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await reload();
        if (!cancelled) setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load draft');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    try {
      const updated = await apiFetch<FeedbackSession>(`/api/sessions/${sessionId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setSession(updated);
      setError(null);
      return updated;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
      throw e;
    } finally {
      setSaving(false);
    }
  }

  async function continueNext(extra: Record<string, unknown> = {}) {
    const next = nextWizardStep(step);
    await patch({ ...extra, wizardStep: next ?? step });
    if (next) router.push(`/sessions/create/${sessionId}/${next}`);
  }

  if (!session && !error) {
    return <p className="text-sm text-ink-muted">Loading draft…</p>;
  }

  return (
    <div className="-mx-6 -my-5 flex min-h-[calc(100vh-0px)] lg:-mx-8 lg:-my-5">
      <WizardStepper current={step} sessionId={sessionId} />
      <div className="flex-1 overflow-auto px-6 py-6 lg:px-8">
        <div className="mx-auto max-w-4xl">
          {error ? (
            <p className="mb-4 rounded-xl border border-line bg-warn-soft px-4 py-3 text-sm">
              {error}
            </p>
          ) : null}

          {step === 'choose_type' && session ? (
            <ChooseTypeStep
              session={session}
              sessionId={sessionId}
              saving={saving}
              onPickType={async (type) => {
                await patch({ type });
              }}
              onContinue={async (type) => {
                await continueNext({ type });
              }}
              onQuickCreate={async (title) => {
                await patch({
                  title: title.trim() || 'Quick session',
                  wizardStep: 'schedule',
                });
                router.push(`/sessions/create/${sessionId}/schedule`);
              }}
              onQuickCreateFromSession={async (source) => {
                await patch({
                  type: source.type,
                  title: source.title,
                  goalPrompt: source.goalPrompt,
                  tone: source.tone,
                  topics: source.topics.map((t) => ({ ...t, id: crypto.randomUUID() })),
                  reportTemplateId: source.reportTemplateId,
                  participantTitle: source.participantTitle,
                  participantDescription: source.participantDescription,
                  welcomeMessage: source.welcomeMessage,
                  anonymous: source.anonymous,
                  invitation: source.invitation,
                  engagementMetrics: source.engagementMetrics,
                  wizardStep: 'verify',
                });
                router.push(`/sessions/create/${sessionId}/verify`);
              }}
              onAskGuide={async (goalPrompt) => {
                const suggestedType = /survey|pulse|nps|engagement/i.test(goalPrompt)
                  ? 'survey'
                  : 'one_on_one';
                await patch({
                  type: suggestedType,
                  title: 'AI-assisted session',
                  goalPrompt: goalPrompt.trim() || null,
                  wizardStep: 'describe',
                });
                router.push(`/sessions/create/${sessionId}/describe`);
              }}
            />
          ) : null}

          {step === 'describe' && session ? (
            <DescribeStep
              session={session}
              saving={saving}
              onContinue={(payload) => continueNext(payload)}
              onSessionChange={setSession}
              onError={setError}
            />
          ) : null}

          {step === 'verify' && session ? (
            <VerifyStep
              session={session}
              saving={saving}
              onContinue={(payload) => continueNext(payload)}
            />
          ) : null}

          {step === 'participants' && session ? (
            <ParticipantsStep
              session={session}
              saving={saving}
              onContinue={(participantIds) => continueNext({ participantIds })}
              onError={setError}
            />
          ) : null}

          {step === 'reports' && session ? (
            <ReportsStep
              session={session}
              saving={saving}
              onSelect={async (reportTemplateId) => {
                setSession(await saveReportTemplate(sessionId, reportTemplateId));
              }}
              onContinue={(reportTemplateId) => continueNext({ reportTemplateId })}
              onSkip={() => continueNext({ reportTemplateId: null })}
            />
          ) : null}

          {step === 'schedule' && session ? (
            <ScheduleStep
              session={session}
              saving={saving}
              joinUrl={joinUrl}
              hasLaunchPermission={hasLaunchPermission}
              onSaveDraft={async (payload) => {
                await patch(payload);
              }}
              onLaunch={async (payload) => {
                setSaving(true);
                try {
                  await patch({
                    anonymous: payload.anonymous,
                    title: payload.title,
                  });
                  const result = await apiFetch<LaunchSessionResult>(
                    `/api/sessions/${sessionId}/launch`,
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        startAt: payload.launchNow ? new Date().toISOString() : payload.startAt,
                        endAt: payload.endAt,
                      }),
                    },
                  );
                  setSession(result.session);
                  setJoinUrl(result.joinUrl);
                  setError(null);
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Launch failed');
                  throw e instanceof Error ? e : new Error('Launch failed');
                } finally {
                  setSaving(false);
                }
              }}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ChooseTypeStep({
  session,
  sessionId,
  saving,
  onPickType,
  onContinue,
  onQuickCreate,
  onQuickCreateFromSession,
  onAskGuide,
}: {
  session: FeedbackSession;
  sessionId: string;
  saving: boolean;
  onPickType: (type: SessionType) => Promise<void>;
  onContinue: (type: SessionType) => Promise<void>;
  onQuickCreate: (title: string) => Promise<void>;
  onQuickCreateFromSession: (source: FeedbackSession) => Promise<void>;
  onAskGuide: (goalPrompt: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<SessionType>(session.type);
  const [showQuick, setShowQuick] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [goal, setGoal] = useState(session.goalPrompt ?? '');
  const [busyAction, setBusyAction] = useState<'continue' | 'quick' | 'guide' | null>(null);
  const [applyingSourceId, setApplyingSourceId] = useState<string | null>(null);
  const [pickerError, setPickerError] = useState<string | null>(null);

  async function applySourceSession(source: FeedbackSession) {
    setApplyingSourceId(source.id);
    setPickerError(null);
    try {
      await onQuickCreateFromSession(source);
    } catch (e) {
      setPickerError(e instanceof Error ? e.message : 'Could not use that session');
    } finally {
      setApplyingSourceId(null);
    }
  }

  const options: {
    type: SessionType;
    title: string;
    blurb: string;
    tone: string;
  }[] = [
    {
      type: 'one_on_one',
      title: '1:1 Discussion',
      blurb:
        'A private, one-on-one conversation for personalized discussions and direct communication.',
      tone: 'bg-[#f3ead8]',
    },
    {
      type: 'survey',
      title: 'Survey',
      blurb:
        'A structured method to collect feedback, opinions, or data from a group of participants.',
      tone: 'bg-info-soft',
    },
  ];

  async function pick(type: SessionType) {
    setSelected(type);
    await onPickType(type);
  }

  return (
    <div>
      <div className="rounded-xl border border-line bg-warn-soft/70 px-4 py-3 text-sm text-ink">
        <span className="mr-2 inline-block" aria-hidden>
          💡
        </span>
        Create a session. Pick a type, describe the goal, then choose audience. You can also ask the
        AI guide to propose a draft and confirm it in the next step.
      </div>

      <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl tracking-tight text-ink">Choose Session Type</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Select the type of session that best fits your needs.
          </p>
        </div>
        <button
          type="button"
          disabled={saving || busyAction !== null}
          className="btn btn-primary"
          onClick={() => {
            setBusyAction('continue');
            void onContinue(selected).finally(() => setBusyAction(null));
          }}
        >
          {busyAction === 'continue' ? 'Continuing…' : 'Continue'}
        </button>
      </div>

      <div className="mt-6 space-y-3">
        <section className="rounded-2xl border border-line bg-bg-elevated px-4 py-3.5 shadow-[var(--card-shadow)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-accent">
              ⚡
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Quick create</p>
              <p className="text-xs text-ink-muted">
                Duplicate a recent session → edit name & audience → launch. Skips the full 6-step
                wizard.
              </p>
            </div>
            <button
              type="button"
              disabled={saving || busyAction !== null}
              className="btn btn-secondary shrink-0"
              onClick={() => setShowQuick((v) => !v)}
            >
              {showQuick ? 'Hide' : 'Quick create'}
            </button>
          </div>
          {showQuick ? (
            <div className="mt-3 space-y-3 border-t border-line pt-3">
              <div className="flex flex-wrap gap-2">
                <input
                  className="min-w-[12rem] flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
                  placeholder="Session name"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                />
                <button
                  type="button"
                  disabled={saving || busyAction !== null}
                  className="btn btn-primary"
                  onClick={() => {
                    setBusyAction('quick');
                    void onQuickCreate(quickTitle).finally(() => setBusyAction(null));
                  }}
                >
                  {busyAction === 'quick' ? 'Creating…' : 'Skip to schedule'}
                </button>
              </div>

              <button
                type="button"
                disabled={saving || busyAction !== null}
                className="text-xs font-medium text-accent underline"
                onClick={() => setShowPicker((v) => !v)}
              >
                {showPicker ? 'Hide previous sessions' : 'Or duplicate a previous session'}
              </button>

              {showPicker ? (
                <QuickCreatePicker
                  sessionType={selected}
                  applyingSourceId={applyingSourceId}
                  error={pickerError}
                  onUse={(source) => void applySourceSession(source)}
                />
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl border border-line bg-bg-elevated px-4 py-3.5 shadow-[var(--card-shadow)]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-accent">
              ✦
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Not sure which type?</p>
              <p className="text-xs text-ink-muted">
                A short goal prompt helps choose 1:1 or Survey, then continues to Describe Session.
              </p>
            </div>
            <button
              type="button"
              disabled={saving || busyAction !== null}
              className="btn btn-secondary shrink-0"
              onClick={() => setShowGuide((v) => !v)}
            >
              {showGuide ? 'Hide' : 'Ask the guide'}
            </button>
          </div>
          {showGuide ? (
            <div className="mt-3 space-y-2 border-t border-line pt-3">
              <textarea
                className="w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-sm outline-none focus:border-accent"
                rows={3}
                placeholder="e.g. Understand why new hires feel unsupported in week one…"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
              <button
                type="button"
                disabled={saving || busyAction !== null || !goal.trim()}
                className="btn btn-primary"
                onClick={() => {
                  setBusyAction('guide');
                  void onAskGuide(goal).finally(() => setBusyAction(null));
                }}
              >
                {busyAction === 'guide' ? 'Starting…' : 'Continue with goal'}
              </button>
            </div>
          ) : null}
        </section>

        {options.map((opt) => {
          const active = selected === opt.type;
          return (
            <section
              key={opt.type}
              className={`rounded-2xl border px-4 py-4 shadow-[var(--card-shadow)] transition ${
                active ? 'border-accent bg-accent-soft/40' : 'border-line bg-bg-elevated'
              }`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${opt.tone} text-ink`}
                  aria-hidden
                >
                  {opt.type === 'one_on_one' ? '💬' : '📊'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{opt.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{opt.blurb}</p>
                </div>
                <button
                  type="button"
                  disabled={saving || busyAction !== null}
                  className={`btn shrink-0 ${active ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => void pick(opt.type)}
                >
                  {active ? 'Selected' : 'Select'}
                </button>
              </div>
            </section>
          );
        })}
      </div>

      <p className="mt-4 text-[11px] text-ink-muted">
        Draft <span className="font-mono">{sessionId.slice(0, 8)}</span> · Focus groups are not
        supported in this product.
      </p>
    </div>
  );
}

const PICKER_STATUS_OPTIONS: { id: SessionBoardFilter | 'any'; label: string }[] = [
  { id: 'any', label: 'Any status' },
  { id: 'ongoing', label: 'Ongoing' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'completed', label: 'Completed' },
  { id: 'archived', label: 'Archived' },
];

function formatPickerDate(iso: string) {
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Lets HR pick an existing session to copy configuration from into the current
 * (already-created) draft. Only ever reads from the chosen source — the PATCH
 * that applies the copy always targets the current draft's own id, never the
 * source's, so the source session can never be modified by this picker.
 */
function QuickCreatePicker({
  sessionType,
  applyingSourceId,
  error,
  onUse,
}: {
  sessionType: SessionType;
  applyingSourceId: string | null;
  error: string | null;
  onUse: (source: FeedbackSession) => void;
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<SessionType | 'any'>(sessionType);
  const [statusFilter, setStatusFilter] = useState<SessionBoardFilter | 'any'>('any');
  const [items, setItems] = useState<FeedbackSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const qs = new URLSearchParams({ sortBy: 'updatedAt' });
      if (typeFilter !== 'any') qs.set('type', typeFilter);
      if (statusFilter !== 'any') qs.set('filter', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const data = await apiFetch<SessionListResponse>(`/api/sessions?${qs}`);
      setItems(data.items);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Failed to load sessions');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="rounded-2xl border border-line bg-bg p-3">
      <div className="flex flex-wrap gap-2">
        <input
          className="min-w-[10rem] flex-1 rounded-lg border border-line bg-bg-elevated px-3 py-1.5 text-sm outline-none focus:border-accent"
          placeholder="Search by title…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="rounded-lg border border-line bg-bg-elevated px-2 py-1.5 text-sm"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as SessionType | 'any')}
        >
          <option value="any">Any type</option>
          <option value="one_on_one">1:1 Discussion</option>
          <option value="survey">Survey</option>
        </select>
        <select
          className="rounded-lg border border-line bg-bg-elevated px-2 py-1.5 text-sm"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as SessionBoardFilter | 'any')}
        >
          {PICKER_STATUS_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {(error || loadError) ? (
        <p className="mt-3 rounded-lg border border-line bg-warn-soft px-3 py-2 text-xs text-ink">
          {error || loadError}
        </p>
      ) : null}

      <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
        {loading ? (
          <p className="px-1 py-3 text-xs text-ink-muted">Loading sessions…</p>
        ) : items.length === 0 ? (
          <p className="px-1 py-3 text-xs text-ink-muted">No matching sessions found.</p>
        ) : (
          items.map((s) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-elevated px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">{s.title}</p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {s.type === 'survey' ? 'Survey' : '1:1'} · {s.status} · {s.topics.length} topics ·{' '}
                  {s.participantCount} people · updated {formatPickerDate(s.updatedAt)}
                </p>
              </div>
              <button
                type="button"
                disabled={applyingSourceId !== null}
                className="btn btn-secondary shrink-0"
                onClick={() => onUse(s)}
              >
                {applyingSourceId === s.id ? 'Using…' : 'Use this'}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const DURATION_OPTIONS = [
  { id: '10-15', label: '10–15 minutes · 3 topics', minutes: '10–15', topicCount: 3 },
  { id: '20-30', label: '20–30 minutes · 5 topics', minutes: '20–30', topicCount: 5 },
  { id: '30-45', label: '30–45 minutes · 6 topics', minutes: '30–45', topicCount: 6 },
] as const;

function DescribeStep({
  session,
  saving,
  onContinue,
  onSessionChange,
  onError,
}: {
  session: FeedbackSession;
  saving: boolean;
  onContinue: (payload: {
    goalPrompt: string;
    tone: string;
    title: string;
    topics: SessionTopic[];
    knowledgeCollectionIds: string[];
  }) => Promise<void>;
  /** The draft as saved after a template is applied on the server. */
  onSessionChange: (session: FeedbackSession) => void;
  onError: (msg: string | null) => void;
}) {
  const typeLabel = session.type === 'survey' ? 'survey' : '1:1';
  const continueAction = useStepAction();
  const hadPrompt = Boolean(session.goalPrompt?.trim());

  /** compose = template/prompt (screen 1); chat = assistant (screen 2) */
  const [phase, setPhase] = useState<'compose' | 'chat'>(hadPrompt ? 'chat' : 'compose');
  const [durationId, setDurationId] = useState<(typeof DURATION_OPTIONS)[number]['id']>('20-30');
  const [prompt, setPrompt] = useState(session.goalPrompt ?? '');
  const [templates, setTemplates] = useState<SessionTemplate[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [applyingTemplateId, setApplyingTemplateId] = useState<string | null>(null);
  // A draft started from the Templates page (or reopened) already has its template applied.
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    (session as SessionWithTemplate).sessionTemplateId ?? null,
  );
  const [templateTopics, setTemplateTopics] = useState<SessionTopic[]>(
    session.topics.length ? session.topics : [],
  );

  const [messages, setMessages] = useState<SessionChatMessage[]>(
    hadPrompt
      ? [
          { role: 'user', content: session.goalPrompt!.trim() },
          {
            role: 'assistant',
            content: `Thanks — I'll help shape this ${typeLabel}. Roughly how many people should participate?`,
          },
        ]
      : [],
  );
  const [suggestions, setSuggestions] = useState<string[]>(
    hadPrompt ? ['5–10', '11–25', 'All employees', 'My team only'] : [],
  );
  const [input, setInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [readyToGenerate, setReadyToGenerate] = useState(false);
  const [title, setTitle] = useState(session.title);
  const [goal, setGoal] = useState(session.goalPrompt ?? '');
  const [tone, setTone] = useState(session.tone ?? 'supportive');
  const [topics, setTopics] = useState<SessionTopic[]>(() => hydrateTopics(session.topics));
  const [blockedTopics, setBlockedTopics] = useState<string[]>(() =>
    normalizeBlockedTopics(session.blockedTopics),
  );
  const [newTopic, setNewTopic] = useState('');
  const [generating, setGenerating] = useState(false);
  const autoGenRef = useRef(false);
  // Set the moment a question/topic is manually added, edited, or removed —
  // once true, the readyToGenerate auto-trigger in callCoach() never
  // overwrites the user's edits with a fresh AI generation again for this
  // draft. Template-sourced topics are already protected by
  // hasTemplateTopics; this protects hand-edited topics the same way.
  const manuallyEditedTopicsRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Knowledge Base collection scoping — restored from the draft when
  // reopening it, and carried through every session-chat/session-topics
  // call plus the Continue PATCH. Empty selection = unscoped (the backend's
  // pre-existing default retrieval behavior).
  const canReadKnowledge = useHasPermission('kb:read');
  const [knowledgeCollectionIds, setKnowledgeCollectionIds] = useState<Set<string>>(
    new Set(session.knowledgeCollectionIds ?? []),
  );
  const [collections, setCollections] = useState<KnowledgeCollectionRecord[] | null>(null);
  const [collectionsError, setCollectionsError] = useState<string | null>(null);
  const [collectionsLoading, setCollectionsLoading] = useState(false);

  // Citations for the most recent coach reply or topic generation — never
  // fabricated: only ever set from what the backend actually returned for
  // that exact call, and cleared whenever a call returns none.
  const [citations, setCitations] = useState<AiCitation[] | null>(null);

  useEffect(() => {
    if (!canReadKnowledge) return;
    let cancelled = false;
    setCollectionsLoading(true);
    listCollections()
      .then((items) => {
        if (!cancelled) {
          setCollections(items);
          setCollectionsError(null);
          // A saved draft may reference a collection that was since deleted (or never
          // belonged to this org): drop it so it is neither counted nor re-sent.
          setKnowledgeCollectionIds((prev) => pruneSelection(prev, items));
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setCollectionsError(e instanceof Error ? e.message : 'Failed to load knowledge base collections');
        }
      })
      .finally(() => {
        if (!cancelled) setCollectionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canReadKnowledge]);

  function toggleKnowledgeCollection(id: string) {
    setKnowledgeCollectionIds((prev) => toggleCollection(prev, id));
    // Citations belong to the scope they were generated under; a different scope makes them stale.
    setCitations(null);
  }

  function addTopic() {
    const t = newTopic.trim();
    if (!t) return;
    setTopics((prev) => addTopicTo(prev, t, crypto.randomUUID()));
    setNewTopic('');
    manuallyEditedTopicsRef.current = true;
  }

  function removeTopic(id: string) {
    setTopics((prev) => removeTopicFrom(prev, id));
    manuallyEditedTopicsRef.current = true;
  }

  function editTopicTitle(id: string, title: string) {
    setTopics((prev) => editTopicIn(prev, id, title));
    manuallyEditedTopicsRef.current = true;
  }

  const duration = DURATION_OPTIONS.find((d) => d.id === durationId) ?? DURATION_OPTIONS[1];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, chatBusy, phase]);

  async function loadTemplates() {
    setTemplatesLoading(true);
    onError(null);
    try {
      // Only published templates of this session's type; the API also scopes them to the org.
      setTemplates(await fetchTemplatesFor(session.type));
      setShowTemplates(true);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load templates');
    } finally {
      setTemplatesLoading(false);
    }
  }

  /**
   * Applies the template on the server, which checks it is published, visible to this
   * org and for this session type, then saves its title, goal, tone and topics.
   */
  async function applyTemplate(tpl: SessionTemplate) {
    setApplyingTemplateId(tpl.id);
    onError(null);
    try {
      const applied = await applySessionTemplate(session.id, tpl.id);
      onSessionChange(applied);
      setPrompt(templatePrompt(tpl));
      setSelectedTemplateId(tpl.id);
      setTemplateTopics(applied.topics);
      // Pick a duration long enough for every template topic.
      setDurationId(durationIdForTopicCount(DURATION_OPTIONS, applied.topics.length));
      if (applied.tone) setTone(applied.tone === 'warm' ? 'supportive' : applied.tone);
      setTitle(applied.title);
      setShowTemplates(false);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not apply the template');
    } finally {
      setApplyingTemplateId(null);
    }
  }

  /**
   * True while the topics currently on screen came from a selected template
   * (via submitPrompt) rather than from AI generation. Auto-generation must not
   * run while this holds, or it silently discards the user's template choice.
   * Selecting a template clears once the user picks a different one or the
   * draft never had one (selectedTemplateId stays null), so normal AI-only
   * flows are unaffected.
   */
  const hasTemplateTopics = Boolean(selectedTemplateId) && templateTopics.length > 0;

  async function callCoach(nextMessages: SessionChatMessage[]) {
    setChatBusy(true);
    onError(null);
    try {
      const result = await apiFetch<SessionChatTurnResult>('/api/ai/session-chat', {
        method: 'POST',
        body: JSON.stringify({
          type: session.type,
          title,
          messages: nextMessages,
          knowledgeCollectionIds: [...knowledgeCollectionIds],
          ...blockedTopicsPatch(blockedTopics),
        }),
      });
      setMessages([...nextMessages, { role: 'assistant', content: result.assistantMessage }]);
      if (result.draft.title) setTitle(result.draft.title);
      if (result.draft.goalPrompt) setGoal(result.draft.goalPrompt);
      if (result.draft.tone) setTone(result.draft.tone);
      setReadyToGenerate(result.readyToGenerate);
      // Never fabricated: only ever set from what this exact call actually
      // returned, and cleared when it returned none.
      setCitations(result.citations?.length ? result.citations : null);
      // Never keep chips after ready — they re-trigger the same questions.
      setSuggestions(result.readyToGenerate ? [] : (result.suggestions ?? []));
      if (!result.readyToGenerate) autoGenRef.current = false;
      if (
        result.readyToGenerate &&
        result.draft.goalPrompt?.trim() &&
        !autoGenRef.current &&
        !hasTemplateTopics &&
        !manuallyEditedTopicsRef.current
      ) {
        autoGenRef.current = true;
        void generate(
          result.draft.goalPrompt,
          result.draft.tone ?? tone,
          result.draft.title ?? title,
        );
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Chat failed');
    } finally {
      setChatBusy(false);
    }
  }

  async function submitPrompt() {
    const text = prompt.trim();
    if (!text || chatBusy) return;

    const withDuration = [
      text,
      `Preferred duration: ${duration.minutes} minutes (~${duration.topicCount} topics).`,
    ].join('\n\n');

    setGoal(withDuration);
    setPhase('chat');
    setReadyToGenerate(false);
    autoGenRef.current = false;
    const nextMessages: SessionChatMessage[] = [{ role: 'user', content: withDuration }];
    setMessages(nextMessages);
    setSuggestions([]);

    // Every template topic is kept; the duration was chosen to fit them when applied.
    if (templateTopics.length > 0 && selectedTemplateId) {
      setTopics(templateTopics.map((t, i) => ({ ...t, order: i + 1 })));
    }

    await callCoach(nextMessages);
  }

  async function sendMessage(raw?: string) {
    const text = (raw ?? input).trim();
    if (!text || chatBusy) return;

    // Already finalized — don't call the coach again (stops summary loops).
    if (readyToGenerate && topics.length > 0) {
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: text },
        {
          role: 'assistant',
          content: 'All set — click Continue to review topics on Verify.',
        },
      ]);
      setInput('');
      setSuggestions([]);
      return;
    }

    const nextMessages: SessionChatMessage[] = [
      ...messages,
      { role: 'user', content: text },
    ];
    setMessages(nextMessages);
    setInput('');
    setSuggestions([]);
    await callCoach(nextMessages);
  }

  async function generate(goalPrompt = goal, toneValue = tone, titleValue = title) {
    if (!goalPrompt.trim()) {
      onError('Add a goal before generating topics');
      return;
    }
    setGenerating(true);
    onError(null);
    try {
      const result = await apiFetch<GenerateTopicsResult>('/api/ai/session-topics', {
        method: 'POST',
        body: JSON.stringify({
          goalPrompt,
          type: session.type,
          tone: toneValue,
          title: titleValue,
          knowledgeCollectionIds: [...knowledgeCollectionIds],
          ...blockedTopicsPatch(blockedTopics),
        }),
      });
      setTopics(
        result.topics.slice(0, duration.topicCount).map((t, i) => ({
          ...t,
          order: i + 1,
        })),
      );
      // Never fabricated: only ever set from what this exact call actually
      // returned, and cleared when it returned none.
      setCitations(result.citations?.length ? result.citations : null);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'AI generation failed');
      autoGenRef.current = false;
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl text-ink">Describe Session</h1>
          <p className="mt-2 text-ink-muted">
            Provide details about your session goals, topics, and objectives to help structure the
            conversation.
          </p>
        </div>
        <div className="flex gap-2">
          {phase === 'chat' ? (
            <button
              type="button"
              onClick={() => setPhase('compose')}
              className="rounded-xl border border-line bg-bg-elevated px-4 py-2.5 text-sm font-medium text-ink"
            >
              Edit prompt
            </button>
          ) : null}
          <div className="flex flex-col items-end">
            <button
              type="button"
              disabled={saving || !goal.trim() || serializeTopics(topics).length < MIN_TOPICS}
              onClick={() =>
                void continueAction.run(() =>
                  onContinue(
                    buildTopicsPatch(topics, {
                      goalPrompt: goal,
                      tone,
                      title,
                      knowledgeCollectionIds: [...knowledgeCollectionIds],
                      ...blockedTopicsPatch(blockedTopics),
                    }),
                  ),
                )
              }
              className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
            >
              {saving ? 'Saving…' : 'Continue'}
            </button>
            <ActionHint
              reason={
                !goal.trim()
                  ? 'Describe the session goal to continue'
                  : serializeTopics(topics).length < MIN_TOPICS
                    ? `Add at least ${MIN_TOPICS} questions/topics to continue (${serializeTopics(topics).length}/${MIN_TOPICS})`
                    : null
              }
              error={continueAction.actionError}
            />
          </div>
        </div>
      </div>

      {canReadKnowledge ? (
        <div className="mt-6 rounded-2xl border border-line bg-bg-elevated p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-ink">Knowledge Base</p>
              <p className="text-xs text-ink-muted">
                Optionally scope the AI coach and topic suggestions to specific collections (up to{' '}
                {MAX_KNOWLEDGE_COLLECTIONS}). Leave empty to use every published source as today.
              </p>
            </div>
            {knowledgeCollectionIds.size > 0 ? (
              <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                {knowledgeCollectionIds.size} selected
              </span>
            ) : null}
          </div>

          {collectionsLoading ? (
            <p className="mt-3 text-sm text-ink-muted">Loading collections…</p>
          ) : collectionsError ? (
            <p className="mt-3 rounded-xl border border-line bg-warn-soft px-3 py-2 text-sm">
              {collectionsError}
            </p>
          ) : !collections || collections.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">
              No knowledge base collections exist yet for this organization.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {collections.map((c) => {
                const selected = knowledgeCollectionIds.has(c.id);
                const atLimit = !selected && knowledgeCollectionIds.size >= MAX_KNOWLEDGE_COLLECTIONS;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={atLimit}
                    onClick={() => toggleKnowledgeCollection(c.id)}
                    title={c.status === 'archived' ? 'Archived — existing sources still apply' : undefined}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      selected
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-line bg-bg text-ink hover:border-accent/40'
                    }`}
                  >
                    {c.name}
                    {c.status === 'archived' ? ' (archived)' : ''}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      <BlockedTopicsInput value={blockedTopics} onChange={setBlockedTopics} disabled={saving} />

      {phase === 'compose' ? (
        <div className="mt-8 space-y-6">
          <label className="block max-w-md text-sm font-medium text-ink">
            Duration
            <select
              className="mt-2 w-full rounded-xl border border-line bg-bg-elevated px-3 py-2.5 text-ink outline-none focus:border-accent"
              value={durationId}
              onChange={(e) =>
                setDurationId(e.target.value as (typeof DURATION_OPTIONS)[number]['id'])
              }
            >
              {DURATION_OPTIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <span className="mt-2 block text-xs font-normal text-ink-muted">
              Participants see about {duration.minutes} minutes. The AI will cover{' '}
              {duration.topicCount} discussion topics at a depth that fits that window.
            </span>
          </label>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-ink">Tell HR Nexus what you want to learn.</p>
              <button
                type="button"
                onClick={() => void loadTemplates()}
                disabled={templatesLoading}
                className="rounded-lg border border-line bg-bg-elevated px-3 py-1.5 text-sm font-medium text-ink disabled:opacity-60"
              >
                {templatesLoading ? 'Loading…' : 'Select Template'}
              </button>
            </div>

            {showTemplates ? (
              <div className="mt-3 max-h-56 space-y-2 overflow-y-auto rounded-2xl border border-line bg-bg p-3">
                {templates.length === 0 ? (
                  <p className="text-sm text-ink-muted">No templates for this session type yet.</p>
                ) : (
                  templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => void applyTemplate(tpl)}
                      disabled={applyingTemplateId !== null}
                      className={`w-full rounded-xl border px-3 py-2.5 text-left transition disabled:opacity-60 ${
                        selectedTemplateId === tpl.id
                          ? 'border-accent bg-accent-soft'
                          : 'border-line bg-bg-elevated hover:border-accent/40'
                      }`}
                    >
                      <p className="text-sm font-medium text-ink">
                        {tpl.name}
                        {applyingTemplateId === tpl.id ? ' · Applying…' : ''}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">{tpl.description}</p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        {SESSION_TYPE_LABELS[tpl.sessionType]} · {templateSummary(tpl)}
                      </p>
                    </button>
                  ))
                )}
                <button
                  type="button"
                  className="text-xs text-ink-muted underline"
                  onClick={() => setShowTemplates(false)}
                >
                  Close
                </button>
              </div>
            ) : null}

            <div className="mt-3 rounded-2xl border border-line bg-bg-elevated p-3">
              <textarea
                className="min-h-[160px] w-full resize-y bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
                placeholder="Choose a template or state the goal, audience, context, timeframe, and 3–5 topics. Note any topics to avoid and the outputs you want (summary, metrics, recommendations)."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={4000}
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={!prompt.trim() || chatBusy}
                  onClick={() => void submitPrompt()}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                >
                  {chatBusy ? 'Starting…' : 'Submit'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6">
          <div className="flex max-h-[480px] flex-col rounded-2xl border border-line bg-bg-elevated">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-sm font-medium text-ink">Conversation</p>
              <span className="text-xs text-ink-muted">
                {duration.minutes} min · ~{duration.topicCount} topics
              </span>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.map((m, i) => (
                <div
                  key={`${m.role}-${i}`}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-accent text-white'
                        : 'border border-line bg-bg text-ink'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <span className="mb-1 block text-[10px] uppercase tracking-wide opacity-80">
                        You
                      </span>
                    ) : (
                      <span className="mb-1 block text-[10px] uppercase tracking-wide text-ink-muted">
                        Assistant
                      </span>
                    )}
                    {m.content}
                  </div>
                </div>
              ))}
              {chatBusy ? <p className="text-xs text-ink-muted">Assistant is typing…</p> : null}
              <div ref={chatEndRef} />
            </div>

            {suggestions.length > 0 && !chatBusy && !readyToGenerate ? (
              <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
                {suggestions.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendMessage(chip)}
                    className="rounded-full border border-line bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            ) : null}

            <form
              className="flex gap-2 border-t border-line p-3"
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
            >
              <input
                className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
                placeholder="Add a note, or send with selected suggestions…"
                value={input}
                disabled={chatBusy}
                onChange={(e) => setInput(e.target.value)}
                maxLength={2000}
              />
              <button
                type="submit"
                disabled={chatBusy || !input.trim()}
                className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                Send
              </button>
            </form>
          </div>

          {generating ? (
            <p className="mt-3 text-xs text-ink-muted">Drafting discussion topics…</p>
          ) : (
            <div className="mt-4 rounded-2xl border border-line bg-bg-elevated p-4">
              <p className="text-sm font-medium text-ink">Questions / discussion topics</p>
              <p className="mt-1 text-xs text-ink-muted">
                Add, edit, or remove before continuing — your changes are kept exactly as written.
              </p>

              {topics.length === 0 ? (
                <p className="mt-3 text-sm text-ink-muted">
                  None yet. The AI coach will suggest some once ready, or add your own below.
                </p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {topics.map((t) => (
                    <li key={t.id} className="flex items-center gap-2">
                      <input
                        className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
                        value={t.title}
                        onChange={(e) => editTopicTitle(t.id, e.target.value)}
                        maxLength={300}
                        aria-label={`Topic ${t.order}`}
                      />
                      <button
                        type="button"
                        onClick={() => removeTopic(t.id)}
                        aria-label={`Remove "${t.title}"`}
                        title="Remove"
                        className="shrink-0 rounded-lg px-2 py-1 text-sm text-ink-muted hover:bg-warn-soft hover:text-ink"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-3 flex gap-2">
                <input
                  className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
                  placeholder="Add a question or topic"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  maxLength={300}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTopic();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={addTopic}
                  disabled={!newTopic.trim()}
                  className="shrink-0 rounded-xl border border-line bg-bg px-4 py-2 text-sm font-medium text-ink disabled:opacity-40"
                >
                  Add
                </button>
              </div>

              {topics.length > 0 ? (
                <p className="mt-3 text-xs text-ink-muted">
                  {topics.length} topic{topics.length === 1 ? '' : 's'} ready — Continue to review them
                  on Verify.
                </p>
              ) : null}
            </div>
          )}

          {citations && citations.length > 0 ? (
            <div className="mt-4 rounded-2xl border border-line bg-bg-elevated p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                Grounded in {citations.length} knowledge base source{citations.length === 1 ? '' : 's'}
              </p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {citations.map((c, i) => (
                  <li key={`${c.sourceId}-${i}`} className="text-sm text-ink">
                    <span
                      className={`mr-2 inline-flex rounded-full px-2 py-0.5 text-xs ${
                        c.kind === 'curated_kb' ? 'bg-info-soft text-ink-muted' : 'bg-accent-soft text-accent'
                      }`}
                    >
                      {c.kind === 'curated_kb' ? 'Curated' : 'Uploaded'}
                    </span>
                    {c.sourceTitle}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

const DEFAULT_METRICS = [
  'Employee Morale Score',
  'Engagement Level',
  'Psychological Safety Index',
  'Trust in Leadership Score',
  'Manager Effectiveness Rating',
];

function VerifyStep({
  session,
  saving,
  onContinue,
}: {
  session: FeedbackSession;
  saving: boolean;
  onContinue: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const continueAction = useStepAction();
  const [title, setTitle] = useState(session.title);
  const [goalPrompt, setGoalPrompt] = useState(session.goalPrompt ?? '');
  const [participantTitle, setParticipantTitle] = useState(
    session.participantTitle ?? session.title,
  );
  const [participantDescription, setParticipantDescription] = useState(
    session.participantDescription ??
      'Share honest feedback in a confidential conversation. Your input helps us improve.',
  );
  const [topics, setTopics] = useState<SessionTopic[]>(() => hydrateTopics(session.topics));
  const [blockedTopics, setBlockedTopics] = useState<string[]>(() =>
    normalizeBlockedTopics(session.blockedTopics),
  );
  const [newTopic, setNewTopic] = useState('');
  const savedTopicCount = serializeTopics(topics).length;
  const [metrics, setMetrics] = useState<string[]>(
    session.engagementMetrics?.length ? session.engagementMetrics : DEFAULT_METRICS,
  );
  const [inviteSubject, setInviteSubject] = useState(
    session.invitation?.subject || `We value your feedback: ${session.title}`,
  );
  const [inviteHeader, setInviteHeader] = useState(
    session.invitation?.header || 'Hi {{participant_name}}, help us shape our workplace',
  );
  const [inviteBody, setInviteBody] = useState(
    session.invitation?.body ||
      `You're invited to a confidential ${session.type === 'survey' ? 'survey' : '1:1 discussion'} about “${session.title}”. Your honest feedback helps us improve support and engagement.`,
  );
  const [welcomeMessage, setWelcomeMessage] = useState(
    session.welcomeMessage ||
      `Hi, I'm HR Nexus, your AI guide for this session. Today we'll explore your thoughts on “${session.title}” and how we can create a more supportive workplace.`,
  );

  function addTopic() {
    const t = newTopic.trim();
    if (!t) return;
    setTopics((prev) => addTopicTo(prev, t, crypto.randomUUID()));
    setNewTopic('');
  }

  function removeTopic(id: string) {
    setTopics((prev) => removeTopicFrom(prev, id));
  }

  function toggleMetric(name: string) {
    setMetrics((prev) =>
      prev.includes(name) ? prev.filter((m) => m !== name) : [...prev, name],
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl text-ink">Verify & Customize</h1>
          <p className="mt-2 text-ink-muted">
            Review and customize session details, topics, and settings before proceeding.
          </p>
        </div>
        <div className="flex flex-col items-end">
          <button
            type="button"
            disabled={saving || savedTopicCount < MIN_TOPICS || !title.trim()}
            onClick={() =>
              void continueAction.run(() =>
                onContinue(
                  buildTopicsPatch(topics, {
                    title: title.trim(),
                    goalPrompt: goalPrompt.trim() || null,
                    participantTitle: participantTitle.trim() || null,
                    participantDescription: participantDescription.trim() || null,
                    welcomeMessage: welcomeMessage.trim() || null,
                    engagementMetrics: metrics,
                    ...blockedTopicsPatch(blockedTopics),
                    invitation: {
                      subject: inviteSubject,
                      header: inviteHeader,
                      body: inviteBody,
                    },
                  }),
                ),
              )
            }
            className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Continue'}
          </button>
          <ActionHint
            reason={
              savedTopicCount < MIN_TOPICS
                ? `Add at least ${MIN_TOPICS} questions/topics to continue (${savedTopicCount}/${MIN_TOPICS})`
                : !title.trim()
                  ? 'Add a session title to continue'
                  : null
            }
            error={continueAction.actionError}
          />
        </div>
      </div>

      <section className="mt-8 space-y-3 rounded-2xl border border-line bg-bg-elevated p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Session description (admin view)
        </p>
        <label className="block text-sm text-ink-muted">
          Title
          <input
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="block text-sm text-ink-muted">
          Internal goal
          <textarea
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
            rows={3}
            value={goalPrompt}
            onChange={(e) => setGoalPrompt(e.target.value)}
          />
        </label>
      </section>

      <section className="mt-4 space-y-3 rounded-2xl border border-line bg-bg-elevated p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Session description (participant view)
        </p>
        <label className="block text-sm text-ink-muted">
          Title
          <input
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
            value={participantTitle}
            onChange={(e) => setParticipantTitle(e.target.value)}
          />
        </label>
        <label className="block text-sm text-ink-muted">
          Description
          <textarea
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
            rows={3}
            value={participantDescription}
            onChange={(e) => setParticipantDescription(e.target.value)}
          />
        </label>
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-bg-elevated p-5">
        <p className="text-sm font-medium text-ink">Recommended discussion topics</p>
        <ol className="mt-3 space-y-2" aria-label="Session topics">
          {topics.map((t, i) => (
            <li key={t.id} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-right text-xs text-ink-muted">{i + 1}.</span>
              <input
                className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
                aria-label={`Topic ${i + 1}`}
                value={t.title}
                maxLength={300}
                onChange={(e) => setTopics((prev) => editTopicIn(prev, t.id, e.target.value))}
              />
              <button
                type="button"
                aria-label={`Move topic ${i + 1} up`}
                disabled={i === 0}
                onClick={() => setTopics((prev) => moveTopic(prev, t.id, -1))}
                className="rounded-lg border border-line px-2 py-1 text-xs text-ink disabled:opacity-30"
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={`Move topic ${i + 1} down`}
                disabled={i === topics.length - 1}
                onClick={() => setTopics((prev) => moveTopic(prev, t.id, 1))}
                className="rounded-lg border border-line px-2 py-1 text-xs text-ink disabled:opacity-30"
              >
                ↓
              </button>
              <button
                type="button"
                aria-label={`Remove topic ${i + 1}`}
                onClick={() => removeTopic(t.id)}
                className="rounded-lg border border-line px-2 py-1 text-xs text-ink"
              >
                ×
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent"
            placeholder="Enter new topic"
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTopic();
              }
            }}
          />
          <button
            type="button"
            onClick={addTopic}
            className="rounded-xl border border-line bg-bg px-4 py-2 text-sm font-medium text-ink"
          >
            Add
          </button>
        </div>
      </section>

      <BlockedTopicsInput value={blockedTopics} onChange={setBlockedTopics} disabled={saving} />

      <section className="mt-4 rounded-2xl border border-line bg-bg-elevated p-5">
        <p className="text-sm font-medium text-ink">Recommended topics (AI suggested metrics)</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {DEFAULT_METRICS.map((m) => {
            const on = metrics.includes(m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => toggleMetric(m)}
                className={`flex items-center justify-between rounded-xl border px-3 py-3 text-left text-sm ${
                  on ? 'border-accent bg-accent-soft' : 'border-line bg-bg'
                }`}
              >
                <span className="text-ink">{m}</span>
                <span className={on ? 'text-accent' : 'text-ink-muted'}>{on ? '✓' : '○'}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-4 space-y-3 rounded-2xl border border-line bg-bg-elevated p-5">
        <p className="text-sm font-medium text-ink">Email invitation</p>
        <label className="block text-sm text-ink-muted">
          Subject
          <input
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
            value={inviteSubject}
            onChange={(e) => setInviteSubject(e.target.value)}
          />
        </label>
        <label className="block text-sm text-ink-muted">
          Header message
          <input
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
            value={inviteHeader}
            onChange={(e) => setInviteHeader(e.target.value)}
          />
        </label>
        <label className="block text-sm text-ink-muted">
          Email body
          <textarea
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
            rows={4}
            value={inviteBody}
            onChange={(e) => setInviteBody(e.target.value)}
          />
        </label>
      </section>

      <section className="mt-4 space-y-3 rounded-2xl border border-line bg-bg-elevated p-5">
        <p className="text-sm font-medium text-ink">Welcome message</p>
        <p className="text-xs text-ink-muted">
          Opening line the AI facilitator uses when an employee starts the 1:1.
        </p>
        <textarea
          className="w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-ink outline-none focus:border-accent"
          rows={3}
          value={welcomeMessage}
          onChange={(e) => setWelcomeMessage(e.target.value)}
        />
      </section>
    </div>
  );
}

function ParticipantsStep({
  session,
  saving,
  onContinue,
  onError,
}: {
  session: FeedbackSession;
  saving: boolean;
  onContinue: (ids: string[]) => Promise<void>;
  onError: (msg: string | null) => void;
}) {
  const [mode, setMode] = useState<'pick' | 'database' | 'groups' | 'upload'>('pick');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set(session.participantIds));
  const [groupId, setGroupId] = useState('');
  const [search, setSearch] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [csv, setCsv] = useState('name,email,department\n');
  // Every contact seen so far (directory results, imports, id lookups), so selected
  // people still show when they are not on the directory's current page.
  const [known, setKnown] = useState<Map<string, Contact>>(new Map());
  const requested = useRef(new Set<string>());

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (groupId) qs.set('groupId', groupId);
    const [c, g] = await Promise.all([
      apiFetch<{ items: Contact[] }>(`/api/contacts?${qs}`),
      apiFetch<{ items: ContactGroup[] }>('/api/groups'),
    ]);
    setContacts(c.items);
    setGroups(g.items);
    setKnown((prev) => withContacts(prev, c.items));
  }, [search, groupId]);

  useEffect(() => {
    void load().catch((e) => onError(e instanceof Error ? e.message : 'Failed to load contacts'));
  }, [load, onError]);

  // Resolve selected ids we have no details for yet (e.g. saved participants on resume).
  useEffect(() => {
    const missing = idsToResolve(selected, known, requested.current);
    if (!missing.length) return;
    missing.forEach((id) => requested.current.add(id));
    void fetchContactsByIds(missing)
      .then((found) => setKnown((prev) => withContacts(prev, found)))
      .catch((e) => {
        missing.forEach((id) => requested.current.delete(id));
        onError(e instanceof Error ? e.message : 'Failed to load selected participants');
      });
  }, [selected, known, onError]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function importCsv() {
    onError(null);
    try {
      const result = await apiFetch<{ imported: number; items: Contact[] }>(
        '/api/contacts/import',
        { method: 'POST', body: JSON.stringify({ csv }) },
      );
      setKnown((prev) => withContacts(prev, result.items));
      setSelected((prev) => {
        const next = new Set(prev);
        result.items.forEach((c) => next.add(c.id));
        return next;
      });
      await load();
      setMode('pick');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'CSV import failed');
    }
  }

  const selectedPeople = selectedContacts(selected, known);
  const filteredSelected = selectedPeople.filter((c) => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
  });
  const count = selected.size;
  const anonymityWarn = count > 0 && count < 5;
  const continueAction = useStepAction();
  const unlinkedPeople = unlinkedContacts(selectedPeople);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl text-ink">Select Participants</h1>
          <p className="mt-2 text-ink-muted">
            Add participants from a database, groups, or imported files.
          </p>
        </div>
        <div className="flex flex-col items-end">
          <button
            type="button"
            disabled={saving || count === 0}
            onClick={() => void continueAction.run(() => onContinue([...selected]))}
            className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Continue'}
          </button>
          <ActionHint
            reason={count === 0 ? 'Select at least 1 participant to continue' : null}
            error={continueAction.actionError}
          />
        </div>
      </div>

      {unlinkedPeople.length > 0 ? (
        <p
          className="mt-4 rounded-xl border border-line bg-info-soft px-4 py-3 text-sm text-ink"
          role="note"
        >
          ℹ {unlinkedPeople.length} selected{' '}
          {unlinkedPeople.length === 1 ? 'contact has' : 'contacts have'} no linked user account (
          {unlinkedPeople
            .slice(0, 3)
            .map((c) => c.name)
            .join(', ')}
          {unlinkedPeople.length > 3 ? ` +${unlinkedPeople.length - 3} more` : ''}). They will not
          receive an invite or be assigned this session when you launch.
        </p>
      ) : null}

      {count > 0 ? (
        <div
          className={`mt-6 rounded-xl border px-4 py-3 text-sm ${
            anonymityWarn
              ? 'border-amber-300 bg-warn-soft text-ink'
              : 'border-line bg-accent-soft text-ink'
          }`}
        >
          <p className="font-medium">Audience preview: {count} person{count === 1 ? '' : 's'}.</p>
          <p className="mt-1 text-xs text-ink-muted">
            Anonymous reports need at least 5 people; theme quality is better with 8+.
            {anonymityWarn
              ? ' This group is too small for anonymity. Individuals can be identifiable.'
              : ''}
          </p>
        </div>
      ) : null}

      <div className="mt-6 space-y-3">
        {[
          {
            id: 'database' as const,
            title: 'From Database',
            blurb: 'Engage with a targeted group selected from a database for insights or discussions.',
            tone: 'bg-[#f3ead8]',
          },
          {
            id: 'groups' as const,
            title: 'Select from Groups',
            blurb: 'Choose from your saved groups of contacts for quick audience selection.',
            tone: 'bg-info-soft',
          },
          {
            id: 'upload' as const,
            title: 'Upload contacts',
            blurb: 'Import and manage contacts efficiently by uploading a CSV file.',
            tone: 'bg-accent-soft',
          },
        ].map((card) => (
          <section
            key={card.id}
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-bg-elevated px-4 py-4"
          >
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.tone}`}>
              {card.id === 'database' ? '🗄' : card.id === 'groups' ? '👥' : '⬆'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">{card.title}</p>
              <p className="text-xs text-ink-muted">{card.blurb}</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary shrink-0"
              onClick={() => setMode(card.id)}
            >
              Select
            </button>
          </section>
        ))}
      </div>

      {mode === 'database' || mode === 'groups' ? (
        <div className="mt-6 rounded-2xl border border-line bg-bg-elevated p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink">
              {mode === 'groups' ? 'Pick from a group' : 'Directory'}
            </p>
            <button type="button" className="text-xs text-ink-muted underline" onClick={() => setMode('pick')}>
              Close
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              className="rounded-xl border border-line bg-bg px-3 py-2 text-sm"
              placeholder="Search name or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {mode === 'groups' ? (
              <select
                className="rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">All groups</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.memberCount})
                  </option>
                ))}
              </select>
            ) : null}
          </div>
          <ul className="mt-3 max-h-56 space-y-1 overflow-auto">
            {contacts.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-info-soft">
                  <input
                    type="checkbox"
                    checked={selected.has(c.id)}
                    onChange={() => toggle(c.id)}
                  />
                  <span className="text-sm text-ink">
                    {c.name} <span className="text-ink-muted">· {c.email}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {mode === 'upload' ? (
        <div className="mt-6 rounded-2xl border border-line bg-bg-elevated p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-ink">CSV import</p>
            <button type="button" className="text-xs text-ink-muted underline" onClick={() => setMode('pick')}>
              Close
            </button>
          </div>
          <p className="mt-1 text-xs text-ink-muted">Columns: name,email,department</p>
          <textarea
            className="mt-2 w-full rounded-xl border border-line bg-bg px-3 py-2 font-mono text-xs"
            rows={4}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
          />
          <button type="button" onClick={() => void importCsv()} className="btn btn-primary mt-2">
            Import CSV
          </button>
        </div>
      ) : null}

      {count > 0 ? (
        <div className="mt-6 rounded-2xl border border-line bg-bg-elevated p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink">
              {count} Participant{count === 1 ? '' : 's'} Selected
            </p>
            <button
              type="button"
              className="text-sm text-red-700"
              onClick={() => setSelected(new Set())}
            >
              Clear All
            </button>
          </div>
          <input
            className="mt-3 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
            placeholder="Search participants by name or email…"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
          />
          <table className="mt-3 w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="py-2">Name</th>
                <th className="py-2">Email</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredSelected.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="py-2 text-ink">{c.name}</td>
                  <td className="py-2 text-ink-muted">{c.email}</td>
                  <td className="py-2">
                    <button
                      type="button"
                      className="text-red-700"
                      onClick={() => toggle(c.id)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function ReportsStep({
  session,
  saving,
  onSelect,
  onContinue,
  onSkip,
}: {
  session: FeedbackSession;
  saving: boolean;
  /** Saves the chosen template on the session straight away. */
  onSelect: (templateId: string) => Promise<void>;
  onContinue: (templateId: string) => Promise<void>;
  onSkip: () => Promise<void>;
}) {
  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  // Restored from the draft; never pre-picked, so a skipped step stays skipped.
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectState, setSelectState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [selectError, setSelectError] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'favorites'>('all');
  const action = useStepAction();
  // The choice saved before this step opened; later selections are saved as they are made.
  const [savedId] = useState(session.reportTemplateId);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const options = await fetchReportTemplates(session.type);
      setTemplates(options);
      setSelected(initialReportSelection(savedId, options));
    } catch (e) {
      setLoadError(reportTemplateErrorMessage(e, 'load'));
    } finally {
      setLoading(false);
    }
  }, [session.type, savedId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function choose(id: string) {
    if (id === selected || selectState === 'saving') return;
    const previous = selected;
    setSelected(id);
    setSelectState('saving');
    setSelectError(null);
    try {
      await onSelect(id);
      setSelectState('saved');
    } catch (e) {
      setSelected(previous);
      setSelectState('idle');
      setSelectError(reportTemplateErrorMessage(e, 'save'));
    }
  }

  const typeLabel = session.type === 'survey' ? 'Survey' : 'Discussion';

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl text-ink">Build Reports</h1>
          <p className="mt-2 text-ink-muted">Choose or create a report template for your session.</p>
        </div>
        <div className="flex flex-col items-end">
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving || selectState === 'saving'}
              onClick={() => void action.run(() => onSkip())}
              className="rounded-xl border border-line bg-bg-elevated px-4 py-2.5 text-sm font-medium text-ink disabled:opacity-60"
            >
              Skip
            </button>
            <button
              type="button"
              disabled={saving || !selected || selectState === 'saving'}
              onClick={() => void action.run(() => onContinue(selected))}
              className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
            >
              {saving ? 'Saving…' : 'Next'}
            </button>
          </div>
          <ActionHint
            reason={
              !selected && !loading
                ? 'Select a report template, or choose Skip to continue without one'
                : null
            }
            error={action.actionError ?? selectError}
          />
          {selectState === 'saving' ? (
            <p className="mt-1 text-xs text-ink-muted">Saving selection…</p>
          ) : selectState === 'saved' ? (
            <p className="mt-1 text-xs text-ink-muted">Selection saved.</p>
          ) : null}
        </div>
      </div>

      <div className="mt-4">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div className="h-full w-1/2 rounded-full bg-accent" />
        </div>
        <p className="mt-2 text-xs text-ink-muted">Step 1 of 2: Select a template for the full report.</p>
      </div>

      <div className="mt-4 flex gap-4 border-b border-line text-sm">
        <button
          type="button"
          className={`border-b-2 pb-2 ${tab === 'all' ? 'border-accent font-medium text-ink' : 'border-transparent text-ink-muted'}`}
          onClick={() => setTab('all')}
        >
          All
        </button>
        <button
          type="button"
          className={`border-b-2 pb-2 ${tab === 'favorites' ? 'border-accent font-medium text-ink' : 'border-transparent text-ink-muted'}`}
          onClick={() => setTab('favorites')}
        >
          Favorites
        </button>
      </div>

      {loading ? (
        <p className="mt-6 text-sm text-ink-muted">Loading report templates…</p>
      ) : loadError ? (
        <div className="mt-6 rounded-xl border border-line bg-warn-soft px-4 py-3 text-sm" role="alert">
          <p>{loadError}</p>
          <button type="button" className="btn btn-secondary mt-2" onClick={() => void load()}>
            Try again
          </button>
          <p className="mt-2 text-xs text-ink-muted">You can still choose Skip to continue.</p>
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {templates.map((t) => (
          <article
            key={t.id}
            className={`rounded-2xl border p-4 ${
              selected === t.id ? 'border-accent bg-accent-soft/40' : 'border-line bg-bg-elevated'
            }`}
          >
            <span className="rounded-full bg-info-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink">
              {typeLabel}
            </span>
            <p className="mt-2 font-medium text-ink">{t.name}</p>
            <p className="mt-1 text-sm text-ink-muted">{t.description}</p>
            <p className="mt-2 text-xs text-ink-muted">
              {REPORT_KIND_LABELS[t.kind] ?? t.kind} report
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={selectState === 'saving'}
                aria-pressed={selected === t.id}
                onClick={() => void choose(t.id)}
              >
                {selected === t.id ? 'Selected' : 'Select'}
              </button>
            </div>
          </article>
        ))}
        {!loading && !loadError && templates.length === 0 ? (
          <p className="text-sm text-ink-muted">No report templates for this session type.</p>
        ) : null}
      </div>
    </div>
  );
}

function ScheduleStep({
  session,
  saving,
  joinUrl,
  hasLaunchPermission,
  onSaveDraft,
  onLaunch,
}: {
  session: FeedbackSession;
  saving: boolean;
  joinUrl: string | null;
  hasLaunchPermission: boolean;
  onSaveDraft: (payload: Record<string, unknown>) => Promise<void>;
  onLaunch: (payload: {
    startAt: string;
    endAt: string;
    launchNow: boolean;
    anonymous: boolean;
    title: string;
  }) => Promise<void>;
}) {
  // datetime-local values are local wall-clock time; stored dates are UTC ISO strings.
  const defaultStart = toLocalInput(session.startAt ? new Date(session.startAt) : new Date());
  const defaultEnd = toLocalInput(
    session.endAt ? new Date(session.endAt) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  );
  const [startAt, setStartAt] = useState(defaultStart);
  const [endAt, setEndAt] = useState(defaultEnd);
  const [launchNow, setLaunchNow] = useState(true);
  const [anonymous, setAnonymous] = useState(session.anonymous);
  const [dateError, setDateError] = useState<string | null>(null);
  const launchAction = useStepAction();
  const draftAction = useStepAction();
  const people = session.participantIds.length;
  // After launch: how many selected contacts were assigned as employees.
  const assignment = launchAssignmentSummary(session);
  const hasInvite = Boolean(session.invitation?.subject?.trim());
  const hasReport = Boolean(session.reportTemplateId);
  const hasTitle = Boolean(session.title?.trim());
  // Live date checks (the start field is ignored while "Launch now" is on).
  const startMs = new Date(startAt).getTime();
  const endMs = new Date(endAt).getTime();
  const startInPast =
    !launchNow && !Number.isNaN(startMs) && startMs < Date.now() - PAST_START_GRACE_MS;
  const effectiveStartMs = launchNow ? Date.now() : startMs;
  const endBeforeStart =
    !Number.isNaN(endMs) && !Number.isNaN(effectiveStartMs) && endMs <= effectiveStartMs;
  const liveDateError = startInPast
    ? 'Scheduled start time cannot be in the past.'
    : endBeforeStart
      ? 'End date must be after the start date.'
      : null;
  const canLaunch = people > 0 && hasTitle && hasLaunchPermission && !liveDateError;
  const launchBlockedReason = !hasLaunchPermission
    ? 'Requires sessions:launch permission'
    : people === 0
      ? 'Select at least 1 participant to launch'
      : !hasTitle
        ? 'Add a session title to launch'
        : liveDateError;

  /** Validates the date inputs; shows an inline error and returns null instead of throwing. */
  function resolveDates(forLaunch = false): { startAt: string; endAt: string } | null {
    const endIso = toIso(endAt);
    // With "Launch now" the start is replaced by the current time, so the field may be ignored.
    const startIso = toIso(startAt) ?? (launchNow ? new Date().toISOString() : null);
    if (!startIso || !endIso) {
      setDateError(
        !startIso && !endIso
          ? 'Enter a valid start and end date.'
          : !startIso
            ? 'Enter a valid start date.'
            : 'Enter a valid end date.',
      );
      return null;
    }
    const effectiveStart = launchNow ? Date.now() : new Date(startIso).getTime();
    if (forLaunch && !launchNow && effectiveStart < Date.now() - PAST_START_GRACE_MS) {
      setDateError('Scheduled start time cannot be in the past.');
      return null;
    }
    if (new Date(endIso).getTime() <= effectiveStart) {
      setDateError('End date must be after the start date.');
      return null;
    }
    setDateError(null);
    return { startAt: startIso, endAt: endIso };
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl text-ink">{session.title || 'Schedule & Launch'}</h1>
          <p className="mt-2 text-ink-muted">Configuration options before going live.</p>
        </div>
        {!joinUrl && hasLaunchPermission ? (
          <div className="flex flex-col items-end">
            <LaunchSessionButton
              canLaunch={hasLaunchPermission}
              disabled={saving || !canLaunch}
              onClick={() => {
                const dates = resolveDates(true);
                if (!dates) return;
                void launchAction.run(() =>
                  onLaunch({
                    startAt: dates.startAt,
                    endAt: dates.endAt,
                    launchNow,
                    anonymous,
                    title: session.title,
                  }),
                );
              }}
              className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
            >
              {saving ? 'Launching…' : 'Launch'}
            </LaunchSessionButton>
            <ActionHint
              reason={launchBlockedReason}
              error={launchAction.actionError ?? (dateError && !launchBlockedReason ? dateError : null)}
            />
          </div>
        ) : null}
      </div>

      {!joinUrl ? (
        <>
          <section className="mt-6 rounded-2xl border border-line bg-bg-elevated p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-sm font-medium text-ink">Launch checklist</p>
              <span className="rounded-full bg-info-soft px-2 py-0.5 text-[10px] font-medium text-ink">
                ~20–30 min per employee
              </span>
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              <li className={people < 5 ? 'text-amber-800' : 'text-ink'}>
                {people < 5 ? '⚠' : '✓'} Audience: {people} people
                {people < 5 ? ' — below 5 risks anonymity and weak themes.' : ''}
              </li>
              <li className={anonymous ? 'text-ink' : 'text-amber-800'}>
                {anonymous ? '✓' : '⚠'} Anonymity:{' '}
                {anonymous ? 'Anonymous mode on' : 'Attributed mode — feedback linked to participants.'}
              </li>
              <li className="text-ink">
                {hasInvite ? '✓' : '○'} Invite copy: {hasInvite ? 'Subject and message are set.' : 'Not set yet.'}
              </li>
              <li className="text-ink">
                {hasReport ? '✓' : '○'} Report template: {hasReport ? 'Attached.' : 'Optional — skipped.'}
              </li>
              <li className="text-ink">✓ Time estimate: shown to employees on invite.</li>
            </ul>
          </section>

          <section className="mt-4 rounded-2xl border border-line bg-bg-elevated p-5">
            <p className="text-sm font-medium text-ink">Session information</p>
            <p className="mt-2 text-ink">{session.title}</p>
            {session.reportTemplateId ? (
              <p className="mt-2 text-sm text-ink-muted">
                Report template attached · id {session.reportTemplateId.slice(0, 8)}…
              </p>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">No report template selected.</p>
            )}
          </section>

          <section className="mt-4 rounded-2xl border border-line bg-bg-elevated p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">Anonymous Session</p>
                <p className="mt-1 text-xs text-ink-muted">
                  When enabled, participant names are hidden and replaced with placeholders in all
                  views.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={anonymous}
                onClick={() => setAnonymous((v) => !v)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                  anonymous ? 'bg-accent' : 'bg-line'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${
                    anonymous ? 'left-5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
            {anonymous && people < 5 ? (
              <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-xs text-ink">
                Warning: Only {people} person{people === 1 ? '' : 's'} selected. If you enable
                anonymity, aim for at least 5 participants.
              </p>
            ) : null}
          </section>

          <section className="mt-4 rounded-2xl border border-line bg-bg-elevated p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink">Launch Now</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Make your session live now so participants can engage immediately.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={launchNow}
                onClick={() => setLaunchNow((v) => !v)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                  launchNow ? 'bg-accent' : 'bg-line'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${
                    launchNow ? 'left-5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          </section>

          <section className="mt-4 rounded-2xl border border-line bg-bg-elevated p-5">
            <p className="text-sm font-medium text-ink">Schedule start / end</p>
            <p className="mt-1 text-xs text-ink-muted">
              Set the date and time to start and end participation.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-sm text-ink-muted">
                Start date
                <input
                  type="datetime-local"
                  className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5"
                  value={startAt}
                  min={toLocalInput(new Date())}
                  onChange={(e) => {
                    setStartAt(e.target.value);
                    setDateError(null);
                  }}
                  disabled={launchNow}
                />
              </label>
              <label className="text-sm text-ink-muted">
                End date
                <input
                  type="datetime-local"
                  className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5"
                  value={endAt}
                  min={!launchNow && toIso(startAt) ? startAt : toLocalInput(new Date())}
                  onChange={(e) => {
                    setEndAt(e.target.value);
                    setDateError(null);
                  }}
                />
              </label>
            </div>
            {dateError ?? liveDateError ? (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-amber-300 bg-warn-soft px-3 py-2 text-xs text-ink"
              >
                ⚠ {dateError ?? liveDateError}
              </p>
            ) : null}
          </section>

          <div className="mt-6">
            <button
              type="button"
              disabled={saving}
              className="btn btn-secondary"
              onClick={() => {
                const startIso = toIso(startAt);
                const dates = resolveDates();
                if (!dates || !startIso) return;
                void draftAction.run(() =>
                  onSaveDraft({
                    startAt: startIso,
                    endAt: dates.endAt,
                    anonymous,
                  }),
                );
              }}
            >
              Save draft
            </button>
            {draftAction.actionError ? (
              <p role="alert" className="mt-1.5 text-xs text-red-700">
                {draftAction.actionError}
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <div className="mt-8 rounded-2xl border border-line bg-accent-soft p-5">
          <p className="font-medium text-ink">
            {session.status === 'scheduled' ? 'Session scheduled' : 'Session is live'}
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            Status: {session.status.replace('_', ' ')}
            {session.status === 'scheduled' && session.startAt
              ? ` · opens ${new Date(session.startAt).toLocaleString()}`
              : null}
          </p>
          <p
            className={`mt-2 text-sm ${assignment.warn ? 'text-ink' : 'text-ink-muted'}`}
            role={assignment.warn ? 'note' : undefined}
          >
            {assignment.text}
          </p>
          <p className="mt-2 text-sm text-ink-muted">Employee join URL</p>
          <a
            href={joinUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 block break-all text-sm font-medium text-accent underline"
          >
            {joinUrl}
          </a>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void navigator.clipboard.writeText(joinUrl)}
            >
              Copy link
            </button>
            <a href="/sessions" className="btn btn-primary">
              Back to sessions
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
