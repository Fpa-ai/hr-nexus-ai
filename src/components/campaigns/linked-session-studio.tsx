'use client';

import { useRef, useState } from 'react';
import type { SessionType } from '@pulsefeedback/shared';
import { aiErrorMessage, requestMasterPrompt } from '@/lib/campaign-ai';
import { MASTER_PROMPT_MAX_LENGTH } from '@/lib/campaign-form';
import { AssistantMark } from '@/components/assistant-mark';

const FIELD =
  'mt-1.5 w-full rounded-2xl border border-line bg-bg px-4 py-3 text-sm text-ink shadow-[inset_0_1px_2px_rgba(28,27,25,0.04)] transition-all placeholder:text-ink-muted/60 hover:border-accent/40 focus:border-accent focus:bg-bg-elevated focus:outline-none focus:ring-4 focus:ring-accent-soft disabled:opacity-60';

interface Props {
  title: string;
  objective: string;
  targetAudience: string;
  sessionType: SessionType;
  masterPrompt: string;
  onMasterPromptChange: (value: string) => void;
  /** The plain-language goal the user typed; kept by the page so it survives going back a step. */
  description: string;
  onDescriptionChange: (value: string) => void;
  /** Disables everything while the program itself is being created. */
  disabled?: boolean;
}

/**
 * Master Prompt builder for a Linked program. The user describes the goal in plain words, AI
 * structures it into a Master Prompt, which they then edit directly. Naming Step 1 is a separate,
 * explicit action on the Step 1 field.
 * Nothing is saved here; the Master Prompt is sent with the program when it is created.
 */
export function LinkedSessionStudio({
  title,
  objective,
  targetAudience,
  sessionType,
  masterPrompt,
  onMasterPromptChange,
  description,
  onDescriptionChange,
  disabled = false,
}: Props) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // True when the last answer came from the built-in assistant rather than the AI model.
  const [builtIn, setBuiltIn] = useState(false);
  const [done, setDone] = useState(false);

  const frozen = disabled || busy;

  async function write() {
    const text = description.trim();
    // A ref (not state) so a double-click can never start two requests.
    if (!text || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const res = await requestMasterPrompt({
        description: text,
        title: title.trim() || null,
        objective: objective.trim() || null,
        targetAudience: targetAudience.trim() || null,
        sessionType,
      });
      if (!res.masterPrompt?.trim()) throw new Error('AI returned an empty Master Prompt. Please try again.');
      onMasterPromptChange(res.masterPrompt);
      setDone(true);
      setBuiltIn(res.source === 'heuristic');
    } catch (err) {
      setError(aiErrorMessage(err, 'AI could not write the Master Prompt. Please try again.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="studio-heading"
      className="overflow-hidden rounded-3xl border border-accent/30 bg-bg-elevated shadow-[0_24px_60px_-34px_rgba(47,93,74,0.5)]"
    >
      <div className="relative overflow-hidden bg-gradient-to-br from-accent via-accent to-accent/75 px-6 py-6 text-white sm:px-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur">
            <AssistantMark size={22} />
          </span>
          <div>
            <h3 id="studio-heading" className="font-serif text-2xl tracking-tight">
              Master Prompt
            </h3>
            <p className="text-xs text-white/80">
              Describe your goal, let AI structure it, then fine-tune it. AI uses it to prepare your
              first session.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-6 p-6 sm:p-7">
        {/* 1. Describe */}
        <div className="flex gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-accent/70 text-xs font-semibold text-white shadow-sm"
          >
            1
          </span>
          <div className="min-w-0 flex-1">
            <label htmlFor="studio-description" className="block text-sm font-medium text-ink">
              What do you want to achieve?
            </label>
            <textarea
              id="studio-description"
              className={FIELD}
              rows={3}
              maxLength={4000}
              disabled={frozen}
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder="e.g. I want to understand why employee satisfaction has decreased in our engineering department and identify the major reasons behind declining engagement."
            />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn btn-primary inline-flex items-center gap-2 shadow-md shadow-accent/25"
                disabled={frozen || !description.trim()}
                onClick={() => void write()}
                title="Generate the Master Prompt with AI from your description"
              >
                {busy ? (
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent"
                  />
                ) : (
                  <AssistantMark size={14} />
                )}
                {busy ? 'Generating…' : 'Generate Master Prompt'}
              </button>
              <span className="text-xs text-ink-muted">
                Builds objective, goals, audience, topics and questions.
              </span>
            </div>
            {error ? (
              <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </p>
            ) : null}
            {builtIn ? (
              <p role="note" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                No AI model answered, so this was drafted by the built-in assistant from keywords in
                your description. Review it carefully and edit it freely.
              </p>
            ) : done && !error ? (
              <p role="status" className="mt-3 rounded-xl border border-accent/20 bg-accent-soft/40 px-3 py-2 text-xs text-ink-muted">
                Generated by AI from your description. Review and edit it below.
              </p>
            ) : null}
          </div>
        </div>

        {/* 2. Review & edit */}
        <div className="flex gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-accent/70 text-xs font-semibold text-white shadow-sm"
          >
            2
          </span>
          <div className="min-w-0 flex-1">
            <label htmlFor="master-prompt" className="block text-sm font-medium text-ink">
              Review and edit <span className="font-normal text-ink-muted">· edit it directly</span>
            </label>
            <textarea
              id="master-prompt"
              className={`${FIELD} text-[13px] leading-relaxed`}
              rows={12}
              maxLength={MASTER_PROMPT_MAX_LENGTH}
              disabled={disabled}
              value={masterPrompt}
              onChange={(e) => onMasterPromptChange(e.target.value)}
              placeholder="Write it yourself, or describe your goal above and let AI draft it. Example: We want to understand employee satisfaction, identify workplace challenges and gather suggestions for improving our company culture."
              aria-describedby="master-prompt-help"
              required
            />
            <div className="mt-1.5 flex items-start justify-between gap-3">
              <p id="master-prompt-help" className="text-xs text-ink-muted">
                Describes the whole campaign, not a single session.
              </p>
              <p className="shrink-0 text-xs text-ink-muted">
                {masterPrompt.length}/{MASTER_PROMPT_MAX_LENGTH}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
