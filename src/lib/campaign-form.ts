import type { CampaignType, LinkedSequenceStep, SessionType } from '@pulsefeedback/shared';

export interface CampaignTypeOption {
  type: CampaignType;
  label: string;
  /** One-line definition, from the campaign brief. */
  summary: string;
  example: string;
  icon: string;
}

/** Order matches the brief: simplest structure first. Values are the existing schema values. */
export const CAMPAIGN_TYPE_OPTIONS: CampaignTypeOption[] = [
  {
    type: 'independent',
    label: 'Independent',
    summary: 'Several sessions grouped together, with no required order. They run side by side.',
    example: 'Example: an onboarding survey and a manager 1:1.',
    icon: '◎',
  },
  {
    type: 'linked',
    label: 'Linked',
    summary: 'An ordered sequence. Each step leads to the next and can build on the previous session.',
    example: 'Example: a culture survey, then a deeper interview.',
    icon: '⛓',
  },
  {
    type: 'recurring',
    label: 'Recurring',
    summary: 'A session that repeats on a schedule: weekly, monthly or quarterly, until an end date.',
    example: 'Example: a monthly employee pulse survey.',
    icon: '↻',
  },
];

/** Mirrors CAMPAIGN_CADENCES in the backend DTO. Older programs may still carry other values (e.g. daily). */
export const CADENCES = ['weekly', 'monthly', 'quarterly'] as const;
export type Cadence = (typeof CADENCES)[number];

/** A picked calendar day ("YYYY-MM-DD", what <input type="date"> gives). */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The recurrence end as the zoned ISO instant the API expects: the last moment of the picked
 * day in the viewer's zone, so "ends on the 30th" includes the 30th. NaN-safe: returns null if
 * the value is not a real calendar day.
 */
export function recurrenceEndToIso(date: string): string | null {
  if (!DATE_ONLY.test(date)) return null;
  const [y, m, d] = date.split('-').map(Number);
  const end = new Date(y, m - 1, d, 23, 59, 59, 999);
  // Rejects overflow such as 2026-02-31, which Date would silently roll into March.
  if (end.getFullYear() !== y || end.getMonth() !== m - 1 || end.getDate() !== d) return null;
  return end.toISOString();
}

/** Today as "YYYY-MM-DD" in the viewer's zone; the earliest day the end-date picker offers. */
export function todayLocalDate(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Mirrors CreateCampaignDto (@Min(1) @Max(12) sessionCount). */
export const MIN_SESSIONS = 1;
export const MAX_SESSIONS = 12;

/** Mirrors CreateCampaignDto (@MaxLength(4000) masterPrompt). */
export const MASTER_PROMPT_MAX_LENGTH = 4000;

export interface CampaignFormValues {
  title: string;
  type: CampaignType;
  objective: string;
  background: string;
  targetAudience: string;
  intendedDecision: string;
  cadence: string;
  /** Recurring only: last day of the repeat, "YYYY-MM-DD" from the date picker ('' = not chosen). */
  recurrenceEndDate: string;
  linkedSteps: string[];
  /** Linked only: the brief AI uses to draft Step 1. Describes the whole campaign. */
  masterPrompt: string;
  sessionType: SessionType;
  sessionCount: number;
  sessionNames: string[];
  sessionTemplateId: string;
}

/** Default number of child sessions per type when the user switches type. */
export function defaultSessionCount(type: CampaignType): number {
  return type === 'recurring' ? 3 : 2;
}

/** Same rules the backend enforces in CampaignsService.create. Returns an error message or null. */
export function validateCampaignForm(v: CampaignFormValues, nowMs: number = Date.now()): string | null {
  if (!v.title.trim()) return 'Title is required.';
  if (!v.objective.trim()) return 'Program objective is required.';
  if (v.type === 'independent') {
    if (
      !Number.isInteger(v.sessionCount) ||
      v.sessionCount < MIN_SESSIONS ||
      v.sessionCount > MAX_SESSIONS
    ) {
      return `Choose between ${MIN_SESSIONS} and ${MAX_SESSIONS} sessions.`;
    }
    if (v.sessionNames.slice(0, v.sessionCount).some((n) => !n?.trim())) {
      return 'Give every session a name.';
    }
  }
  if (v.type === 'linked') {
    // Step 1 is the session AI drafts first, so a linked program needs at least one named step.
    if (toLinkedSequence(v.linkedSteps).length === 0) {
      return 'Name at least one step. Step 1 is the session AI drafts from your Master Prompt.';
    }
    if (!v.masterPrompt.trim()) return 'Master Prompt is required for a linked program.';
    if (v.masterPrompt.length > MASTER_PROMPT_MAX_LENGTH) {
      return `Master Prompt must be ${MASTER_PROMPT_MAX_LENGTH} characters or fewer.`;
    }
  }
  if (v.type === 'recurring') {
    if (!(CADENCES as readonly string[]).includes(v.cadence)) {
      return 'Choose how often the program repeats.';
    }
    if (!v.recurrenceEndDate) return 'Choose the date the recurrence ends.';
    const endIso = recurrenceEndToIso(v.recurrenceEndDate);
    if (!endIso) return 'The recurrence end date is not a valid date.';
    if (new Date(endIso).getTime() <= nowMs) return 'The recurrence end date must be today or later.';
  }
  return null;
}

export function toLinkedSequence(steps: string[]): LinkedSequenceStep[] {
  return steps
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t, i) => ({ id: `step${i + 1}`, title: t, order: i + 1 }));
}

/** Builds the POST /api/campaigns body, sending only the fields that belong to the chosen type. */
export function buildCampaignPayload(v: CampaignFormValues) {
  const linkedSequence = v.type === 'linked' ? toLinkedSequence(v.linkedSteps) : undefined;
  return {
    title: v.title.trim(),
    type: v.type,
    objective: v.objective.trim(),
    background: v.background.trim() || null,
    targetAudience: v.targetAudience.trim() || null,
    intendedDecision: v.intendedDecision.trim() || null,
    cadence: v.type === 'recurring' ? v.cadence : null,
    recurrenceEndAt: v.type === 'recurring' ? recurrenceEndToIso(v.recurrenceEndDate) : null,
    recurringMode: v.type === 'recurring' ? ('unlinked' as const) : null,
    linkedSequence,
    masterPrompt: v.type === 'linked' ? v.masterPrompt.trim() : undefined,
    sessionType: v.sessionType,
    sessionCount: v.sessionCount,
    sessionTitles:
      v.type === 'independent'
        ? v.sessionNames.slice(0, v.sessionCount).map((n) => n.trim())
        : undefined,
    sessionTemplateId: v.sessionTemplateId || null,
  };
}

/** Keeps a template id only if it still matches the chosen session type. */
export function reconcileTemplateId(
  templates: { id: string; sessionType: SessionType }[],
  sessionType: SessionType,
  currentId: string,
): string {
  return templates.some((t) => t.id === currentId && t.sessionType === sessionType) ? currentId : '';
}

export function resizeNames(names: string[], n: number): string[] {
  return Array.from({ length: n }, (_, i) => names[i] ?? '');
}
