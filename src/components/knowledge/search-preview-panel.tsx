'use client';

import { useState } from 'react';
import type { AssistantChatTurnResult } from '@pulsefeedback/shared';
import { apiFetch } from '@/lib/api';
import { errorMessage } from './kb-ui';

/**
 * There is no dedicated retrieval-preview endpoint — this reuses the real
 * assistant-chat API (the same one the dashboard's global chat widget
 * calls) with a synthetic single-turn message, and shows exactly what it
 * returns: the grounded citations (if any), or a conflict notice when
 * eligible sources disagree. This is genuinely the same retrieval pipeline
 * an employee-facing answer would use — not a separate, parallel preview
 * system that could drift from it.
 */
export function SearchPreviewPanel() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<AssistantChatTurnResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    const text = query.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await apiFetch<AssistantChatTurnResult>('/api/ai/assistant-chat', {
        method: 'POST',
        body: JSON.stringify({ messages: [{ role: 'user', content: text }] }),
      });
      setResult(res);
    } catch (e) {
      setError(errorMessage(e, 'Preview failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-3xl tracking-tight text-ink">Search preview</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Runs the real assistant pipeline for a sample question and shows exactly what evidence it
          retrieved — the same grounding/conflict logic a real answer would use.
        </p>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <input
          className="min-w-0 flex-1 rounded-xl border border-line bg-bg-elevated px-3 py-2 text-sm"
          placeholder="e.g. how does vacation accrual work?"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={2000}
        />
        <button type="submit" className="btn btn-primary" disabled={busy || !query.trim()}>
          {busy ? 'Checking…' : 'Preview'}
        </button>
      </form>

      {error ? <p className="rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}

      {result ? (
        <div className="rounded-2xl border border-line bg-bg-elevated p-5">
          <p className="text-xs uppercase tracking-wide text-ink-muted">
            {result.source === 'openai' ? 'OpenAI-generated answer' : 'Heuristic / fallback answer'}
          </p>
          <p className="mt-2 text-sm text-ink">{result.assistantMessage}</p>

          {result.conflict ? (
            <div className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-3 text-sm">
              <p className="font-medium text-ink">Conflicting sources detected</p>
              <ul className="mt-1 list-disc pl-5 text-ink-muted">
                {result.conflict.sourceTitles.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          ) : result.citations && result.citations.length > 0 ? (
            <div className="mt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                Grounded in {result.citations.length} source(s)
              </p>
              <ul className="mt-2 flex flex-col gap-2">
                {result.citations.map((c, i) => (
                  <li
                    key={`${c.sourceId}-${i}`}
                    className="rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                  >
                    <span
                      className={`mr-2 inline-flex rounded-full px-2 py-0.5 text-xs ${
                        c.kind === 'curated_kb' ? 'bg-info-soft text-ink-muted' : 'bg-accent-soft text-accent'
                      }`}
                    >
                      {c.kind === 'curated_kb' ? 'Curated KB' : 'Uploaded document'}
                    </span>
                    {c.sourceTitle}
                    {c.sourceVersion ? ` (v${c.sourceVersion})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-4 text-xs text-ink-muted">
              No specific source was retrieved for this query — not necessarily wrong, just
              ungrounded.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
