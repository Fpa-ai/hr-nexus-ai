'use client';

import { FormEvent, useId, useMemo, useState } from 'react';
import {
  SURVEY_RESPONSE_TYPES,
  type SessionTemplate,
  type SessionTemplateStatus,
  type SessionTopic,
  type SessionType,
  type SurveyResponseType,
  type UpdateSessionTemplateInput,
} from '@pulsefeedback/shared';
import { Modal, errorMessage } from '../contacts/modal';
import { RESPONSE_TYPE_LABELS, STATUS_LABELS } from './template-badges';

/** Body sent to POST (all fields) or PATCH (changed fields only). */
export type TemplatePayload = UpdateSessionTemplateInput;

type TopicRow = {
  key: number;
  title: string;
  responseType: SurveyResponseType | '';
  /** Comma-separated choices / scale labels. */
  optionsText: string;
};

type FormState = {
  name: string;
  description: string;
  sessionType: SessionType;
  goalPrompt: string;
  tone: string;
  category: string;
  audience: string;
  duration: string;
  tagsText: string;
  visibility: 'organization' | 'private';
  status: SessionTemplateStatus;
  rolloutSuggestion: string;
  topics: TopicRow[];
};

const TONES = ['supportive', 'neutral', 'direct'];
const INPUT =
  'mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent';
const LABEL = 'block text-xs font-medium text-ink-muted';

let nextKey = 1;
const topicRow = (t?: Partial<SessionTopic>): TopicRow => ({
  key: nextKey++,
  title: t?.title ?? '',
  responseType: t?.responseType ?? '',
  optionsText: t?.options?.join(', ') ?? '',
});

function initialState(t?: SessionTemplate): FormState {
  if (!t) {
    return {
      name: '',
      description: '',
      sessionType: 'survey',
      goalPrompt: '',
      tone: '',
      category: '',
      audience: '',
      duration: '15',
      tagsText: '',
      visibility: 'organization',
      status: 'published',
      rolloutSuggestion: '',
      topics: ['Opening check-in', 'Core feedback', 'Next steps'].map((title) =>
        topicRow({ title }),
      ),
    };
  }
  return {
    name: t.name,
    description: t.description,
    sessionType: t.sessionType,
    goalPrompt: t.goalPrompt ?? '',
    tone: t.tone ?? '',
    category: t.category ?? '',
    audience: t.audience ?? '',
    duration: String(t.estimatedDurationMinutes ?? 15),
    tagsText: (t.tags ?? []).join(', '),
    visibility: t.visibility === 'private' ? 'private' : 'organization',
    status: t.status ?? 'published',
    rolloutSuggestion: t.rolloutSuggestion ?? '',
    topics: t.topics.map((topic) => topicRow(topic)),
  };
}

const splitList = (text: string) =>
  [...new Set(text.split(',').map((s) => s.trim()).filter(Boolean))];

function toTopics(rows: TopicRow[], sessionType: SessionType): SessionTopic[] {
  return rows
    .filter((r) => r.title.trim())
    .map((r, i) => {
      const topic: SessionTopic = { id: `t${i + 1}`, title: r.title.trim(), order: i + 1 };
      if (sessionType === 'survey' && r.responseType) {
        topic.responseType = r.responseType;
        const options = splitList(r.optionsText);
        if ((r.responseType === 'multiple_choice' || r.responseType === 'scale') && options.length) {
          topic.options = options;
        }
      }
      return topic;
    });
}

function toPayload(f: FormState): Required<
  Omit<TemplatePayload, 'goalPrompt' | 'tone'>
> &
  Pick<TemplatePayload, 'goalPrompt' | 'tone'> {
  return {
    name: f.name.trim(),
    description: f.description.trim(),
    sessionType: f.sessionType,
    goalPrompt: f.goalPrompt.trim() || null,
    tone: f.tone || null,
    category: f.category.trim(),
    audience: f.audience.trim(),
    estimatedDurationMinutes: Number(f.duration),
    tags: splitList(f.tagsText),
    visibility: f.visibility,
    status: f.status,
    rolloutSuggestion: f.rolloutSuggestion.trim(),
    topics: toTopics(f.topics, f.sessionType),
  };
}

/** Returns an error message for the first problem found, or null. */
function validate(p: ReturnType<typeof toPayload>): string | null {
  if (!p.name) return 'Name is required.';
  const d = p.estimatedDurationMinutes;
  if (!Number.isInteger(d) || d < 1 || d > 480) {
    return 'Estimated duration must be a whole number of minutes between 1 and 480.';
  }
  for (const t of p.topics) {
    const count = t.options?.length ?? 0;
    if (t.responseType === 'multiple_choice' && count < 2) {
      return `“${t.title}” is multiple choice and needs at least 2 options.`;
    }
    if (t.responseType === 'scale' && count === 1) {
      return `“${t.title}” needs at least 2 scale labels (or none for a default scale).`;
    }
  }
  return null;
}

export function TemplateFormModal({
  template,
  categories,
  onClose,
  onSave,
}: {
  /** Omit to create a new template. */
  template?: SessionTemplate;
  /** Known categories, offered as suggestions. */
  categories: string[];
  onClose: () => void;
  onSave: (payload: TemplatePayload) => Promise<void>;
}) {
  const ids = useId();
  const editing = Boolean(template);
  const [form, setForm] = useState<FormState>(() => initialState(template));
  const initial = useMemo(() => toPayload(initialState(template)), [template]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  function updateTopic(key: number, patch: Partial<TopicRow>) {
    set(
      'topics',
      form.topics.map((t) => (t.key === key ? { ...t, ...patch } : t)),
    );
  }

  function moveTopic(index: number, delta: -1 | 1) {
    const next = [...form.topics];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    set('topics', next);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = toPayload(form);
    const problem = validate(payload);
    if (problem) {
      setError(problem);
      return;
    }

    let body: TemplatePayload = payload;
    if (editing) {
      // Only send what changed so untouched fields keep their stored values.
      body = Object.fromEntries(
        Object.entries(payload).filter(
          ([k, v]) => JSON.stringify(v) !== JSON.stringify(initial[k as keyof typeof initial]),
        ),
      ) as TemplatePayload;
      if (Object.keys(body).length === 0) {
        onClose();
        return;
      }
    }

    setBusy(true);
    setError(null);
    try {
      await onSave(body);
    } catch (err) {
      setError(errorMessage(err, editing ? 'Save failed' : 'Create failed'));
      setBusy(false);
    }
  }

  const isSurvey = form.sessionType === 'survey';
  const tones = form.tone && !TONES.includes(form.tone) ? [...TONES, form.tone] : TONES;
  const statuses: SessionTemplateStatus[] = editing
    ? ['draft', 'published', 'archived']
    : ['draft', 'published'];

  return (
    <Modal
      title={editing ? `Edit “${template!.name}”` : 'New session template'}
      description={
        editing ? `Saving creates version ${(template!.version ?? 1) + 1}.` : undefined
      }
      onClose={onClose}
      locked={busy}
      size="lg"
    >
      <form onSubmit={onSubmit} noValidate>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor={`${ids}-name`} className={LABEL}>
              Name <span className="text-accent">*</span>
            </label>
            <input
              id={`${ids}-name`}
              className={INPUT}
              value={form.name}
              maxLength={200}
              onChange={(e) => set('name', e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor={`${ids}-type`} className={LABEL}>
              Type
            </label>
            <select
              id={`${ids}-type`}
              className={INPUT}
              value={form.sessionType}
              onChange={(e) => set('sessionType', e.target.value as SessionType)}
            >
              <option value="survey">Survey</option>
              <option value="one_on_one">1:1</option>
            </select>
          </div>

          <div>
            <label htmlFor={`${ids}-tone`} className={LABEL}>
              Tone
            </label>
            <select
              id={`${ids}-tone`}
              className={INPUT}
              value={form.tone}
              onChange={(e) => set('tone', e.target.value)}
            >
              <option value="">Not set</option>
              {tones.map((t) => (
                <option key={t} value={t}>
                  {t[0].toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor={`${ids}-desc`} className={LABEL}>
              Description
            </label>
            <input
              id={`${ids}-desc`}
              className={INPUT}
              value={form.description}
              maxLength={1000}
              onChange={(e) => set('description', e.target.value)}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor={`${ids}-goal`} className={LABEL}>
              Goal prompt
            </label>
            <textarea
              id={`${ids}-goal`}
              className={INPUT}
              rows={2}
              maxLength={4000}
              value={form.goalPrompt}
              onChange={(e) => set('goalPrompt', e.target.value)}
            />
          </div>

          <div>
            <label htmlFor={`${ids}-cat`} className={LABEL}>
              Category
            </label>
            <input
              id={`${ids}-cat`}
              className={INPUT}
              list={`${ids}-cats`}
              maxLength={100}
              placeholder="e.g. Engagement"
              value={form.category}
              onChange={(e) => set('category', e.target.value)}
            />
            <datalist id={`${ids}-cats`}>
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor={`${ids}-aud`} className={LABEL}>
              Audience
            </label>
            <input
              id={`${ids}-aud`}
              className={INPUT}
              maxLength={200}
              placeholder="e.g. All employees"
              value={form.audience}
              onChange={(e) => set('audience', e.target.value)}
            />
          </div>

          <div>
            <label htmlFor={`${ids}-dur`} className={LABEL}>
              Estimated duration (minutes)
            </label>
            <input
              id={`${ids}-dur`}
              className={INPUT}
              type="number"
              min={1}
              max={480}
              value={form.duration}
              onChange={(e) => set('duration', e.target.value)}
            />
          </div>

          <div>
            <label htmlFor={`${ids}-tags`} className={LABEL}>
              Tags (comma-separated)
            </label>
            <input
              id={`${ids}-tags`}
              className={INPUT}
              placeholder="pulse, weekly"
              value={form.tagsText}
              onChange={(e) => set('tagsText', e.target.value)}
            />
          </div>

          <div>
            <label htmlFor={`${ids}-vis`} className={LABEL}>
              Visibility
            </label>
            <select
              id={`${ids}-vis`}
              className={INPUT}
              value={form.visibility}
              onChange={(e) => set('visibility', e.target.value as FormState['visibility'])}
            >
              <option value="organization">Organization — everyone in your org</option>
              <option value="private">Private — only you</option>
            </select>
          </div>

          <div>
            <label htmlFor={`${ids}-status`} className={LABEL}>
              Status
            </label>
            <select
              id={`${ids}-status`}
              className={INPUT}
              value={form.status}
              onChange={(e) => set('status', e.target.value as SessionTemplateStatus)}
            >
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-ink-muted">
              Only published templates appear in the session wizard and campaigns.
            </p>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor={`${ids}-roll`} className={LABEL}>
              Rollout suggestion
            </label>
            <textarea
              id={`${ids}-roll`}
              className={INPUT}
              rows={2}
              maxLength={1000}
              placeholder="When and with whom to run this template"
              value={form.rolloutSuggestion}
              onChange={(e) => set('rolloutSuggestion', e.target.value)}
            />
          </div>
        </div>

        <fieldset className="mt-6 border-t border-line pt-4">
          <legend className="text-xs font-medium text-ink-muted">
            {isSurvey ? 'Questions' : 'Topics'}
          </legend>
          <ol className="mt-2 space-y-3">
            {form.topics.map((t, i) => (
              <li key={t.key} className="rounded-xl border border-line p-3">
                <div className="flex items-center gap-2">
                  <span className="w-5 text-sm text-ink-muted">{i + 1}.</span>
                  <input
                    aria-label={`Topic ${i + 1} title`}
                    className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                    value={t.title}
                    maxLength={300}
                    placeholder={isSurvey ? 'Question' : 'Topic'}
                    onChange={(e) => updateTopic(t.key, { title: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary px-2"
                    aria-label="Move up"
                    disabled={i === 0}
                    onClick={() => moveTopic(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary px-2"
                    aria-label="Move down"
                    disabled={i === form.topics.length - 1}
                    onClick={() => moveTopic(i, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary px-2"
                    aria-label="Remove topic"
                    onClick={() =>
                      set(
                        'topics',
                        form.topics.filter((x) => x.key !== t.key),
                      )
                    }
                  >
                    ✕
                  </button>
                </div>
                {isSurvey ? (
                  <div className="mt-2 grid gap-2 pl-7 sm:grid-cols-[180px_minmax(0,1fr)]">
                    <select
                      aria-label={`Topic ${i + 1} response type`}
                      className="rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink"
                      value={t.responseType}
                      onChange={(e) =>
                        updateTopic(t.key, {
                          responseType: e.target.value as TopicRow['responseType'],
                        })
                      }
                    >
                      <option value="">No answer format</option>
                      {SURVEY_RESPONSE_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {RESPONSE_TYPE_LABELS[rt]}
                        </option>
                      ))}
                    </select>
                    {t.responseType === 'multiple_choice' || t.responseType === 'scale' ? (
                      <input
                        aria-label={`Topic ${i + 1} options`}
                        className="rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                        placeholder={
                          t.responseType === 'scale'
                            ? 'Scale labels, low → high (optional), comma-separated'
                            : 'Choices, comma-separated (at least 2)'
                        }
                        value={t.optionsText}
                        onChange={(e) => updateTopic(t.key, { optionsText: e.target.value })}
                      />
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="btn btn-secondary mt-3"
            onClick={() =>
              set('topics', [
                ...form.topics,
                topicRow(isSurvey ? { responseType: 'scale' } : undefined),
              ])
            }
          >
            + Add {isSurvey ? 'question' : 'topic'}
          </button>
        </fieldset>

        {error ? (
          <p className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">
            {error}
          </p>
        ) : null}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Create template'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
