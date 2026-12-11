'use client';

import { useRef, useState } from 'react';
import type { SessionType } from '@pulsefeedback/shared';
import { aiErrorMessage, requestStepName } from '@/lib/campaign-ai';
import { AssistantMark } from '@/components/assistant-mark';

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** What the name is derived from. The button is off until at least one is present. */
  masterPrompt: string;
  description: string;
  title: string;
  objective: string;
  sessionType: SessionType;
  /** Show the AI button (Step 1 only). */
  withAi?: boolean;
  disabled?: boolean;
}

const INPUT =
  'w-full rounded-2xl border border-line bg-bg px-4 py-3 text-sm text-ink shadow-[inset_0_1px_2px_rgba(28,27,25,0.04)] transition-all placeholder:text-ink-muted/60 hover:border-accent/40 focus:border-accent focus:bg-bg-elevated focus:outline-none focus:ring-4 focus:ring-accent-soft disabled:opacity-60';

/**
 * A step-name input with an optional AI button at its right end. The input is never disabled while
 * a name is being generated, a failed request leaves the current text untouched, and the result is
 * written into the field like typed text, so it stays fully editable.
 */
export function StepNameInput({
  value,
  onChange,
  placeholder,
  masterPrompt,
  description,
  title,
  objective,
  sessionType,
  withAi = false,
  disabled = false,
}: Props) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const hasSource = Boolean(masterPrompt.trim() || description.trim() || objective.trim());
  const label = hasSource
    ? 'Generate session name with AI'
    : 'Write a Master Prompt or goal first, then AI can name Step 1';

  async function generate() {
    if (busyRef.current || !hasSource) return; // a ref, so a double-click never sends two requests
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const res = await requestStepName({
        masterPrompt: masterPrompt.trim() || null,
        description: description.trim() || null,
        title: title.trim() || null,
        objective: objective.trim() || null,
        previousName: value.trim() || null,
        sessionType,
      });
      const name = res.name?.trim();
      if (!name) throw new Error('AI returned an empty name.');
      onChange(name);
      if (res.source === 'heuristic') {
        setNote('Suggested by the built-in assistant (no AI model connected). Edit it freely.');
      }
    } catch (err) {
      // The existing name stays exactly as the user left it.
      setError(aiErrorMessage(err, 'AI could not generate a name. Your current name is unchanged.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 flex-1">
      <div className="relative">
        <input
          className={`${INPUT} ${withAi ? 'pr-12' : ''}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          maxLength={200}
          aria-busy={busy}
        />
        {withAi ? (
          <button
            type="button"
            title={label}
            aria-label="Generate session name with AI"
            disabled={disabled || busy || !hasSource}
            onClick={() => void generate()}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl bg-accent-soft text-accent transition-all hover:scale-105 hover:bg-accent hover:text-white focus:outline-none focus:ring-2 focus:ring-accent-soft disabled:cursor-not-allowed disabled:bg-transparent disabled:text-ink-muted/50 disabled:hover:scale-100 disabled:hover:text-ink-muted/50"
          >
            {busy ? (
              <span
                role="status"
                aria-label="Generating name"
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-accent border-t-transparent"
              />
            ) : (
              <AssistantMark size={14} />
            )}
          </button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-[11px] text-red-600">
          {error}
        </p>
      ) : null}
      {note ? (
        <p role="note" className="mt-1 text-[11px] text-ink-muted">
          {note}
        </p>
      ) : null}
    </div>
  );
}
