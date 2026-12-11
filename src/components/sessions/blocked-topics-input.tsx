'use client';

import { useState } from 'react';
import { MAX_BLOCKED_TOPICS, MAX_BLOCKED_TOPIC_LENGTH } from '@pulsefeedback/shared';
import {
  addBlockedTopic,
  isAtBlockedTopicLimit,
  removeBlockedTopic,
} from '@/app/(app)/sessions/create/blocked-topics';

/**
 * "Blocked topics (guardrail)" — subjects the AI must never ask about, introduce or steer toward in
 * this session. Controlled: the parent owns the list and saves it with the draft.
 */
export function BlockedTopicsInput({
  value,
  onChange,
  disabled = false,
}: {
  value: readonly string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const atLimit = isAtBlockedTopicLimit(value);

  function add() {
    const next = addBlockedTopic(value, draft);
    if (next.length !== value.length) onChange(next);
    setDraft('');
  }

  return (
    <section
      className="mt-4 rounded-2xl border border-line bg-bg-elevated p-4"
      aria-labelledby="blocked-topics-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p id="blocked-topics-heading" className="text-sm font-medium text-ink">
            Blocked topics (guardrail)
          </p>
          <p className="mt-1 max-w-xl text-xs text-ink-muted">
            Subjects the AI facilitator will never ask about, bring up or steer toward — for example
            compensation or medical details. If an employee raises one, it politely returns to the
            session topics.
          </p>
        </div>
        {value.length > 0 ? (
          <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
            {value.length} blocked
          </span>
        ) : null}
      </div>

      {value.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Blocked topics">
          {value.map((topic) => (
            <li
              key={topic}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1.5 text-xs font-medium text-ink"
            >
              {topic}
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(removeBlockedTopic(value, topic))}
                aria-label={`Remove blocked topic ${topic}`}
                title="Remove"
                className="rounded-full px-1 text-ink-muted hover:text-ink disabled:opacity-40"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-ink-muted">
          None yet. Only your organization-wide guardrails apply.
        </p>
      )}

      <div className="mt-3 flex gap-2">
        <input
          className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60"
          placeholder={atLimit ? `Limit of ${MAX_BLOCKED_TOPICS} reached` : 'Add a subject to block'}
          aria-label="Add a blocked topic"
          value={draft}
          maxLength={MAX_BLOCKED_TOPIC_LENGTH}
          disabled={disabled || atLimit}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          onClick={add}
          disabled={disabled || atLimit || !draft.trim()}
          className="shrink-0 rounded-xl border border-line bg-bg px-4 py-2 text-sm font-medium text-ink disabled:opacity-40"
        >
          Add
        </button>
      </div>
    </section>
  );
}
