'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SessionReport } from '@pulsefeedback/shared';
import {
  fetchSessionReport,
  generateSessionReport,
  reportErrorMessage,
  type ReportAction,
} from '@/lib/session-reports';

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** The stored findings, rendered. Presentational so it renders the same on load as after generating. */
export function SessionReportFindings({ report }: { report: SessionReport }) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-ink-muted">
        {report.templateName} · generated {when(report.generatedAt)}
        {report.version > 1 ? ` · version ${report.version}` : ''}
        {report.source === 'heuristic' ? ' · automatic summary' : ''}
      </p>

      <section aria-label="Participation" className="grid grid-cols-3 gap-3">
        {[
          ['Invited', report.participation.invited],
          ['Responded', report.participation.responded],
          ['Response rate', `${report.participation.percent}%`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-bg p-3">
            <p className="text-[11px] uppercase tracking-wide text-ink-muted">{label}</p>
            <p className="mt-1 font-serif text-2xl text-ink">{value}</p>
          </div>
        ))}
      </section>

      <section aria-label="Executive summary">
        <h3 className="text-sm font-semibold text-ink">Executive summary</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-ink">{report.executiveSummary}</p>
      </section>

      {report.themes.length > 0 ? (
        <section aria-label="Key themes">
          <h3 className="text-sm font-semibold text-ink">Key themes</h3>
          <ul className="mt-2 space-y-2">
            {report.themes.map((t) => (
              <li key={t.title} className="rounded-xl border border-line bg-bg px-3 py-2.5">
                <p className="text-sm font-medium text-ink">
                  {t.title}
                  <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                    {t.mentions} {t.mentions === 1 ? 'mention' : 'mentions'}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">{t.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Findings by question">
        <h3 className="text-sm font-semibold text-ink">Findings by question</h3>
        <ul className="mt-2 space-y-3">
          {report.topicFindings.map((f) => (
            <li key={f.topicId} className="rounded-xl border border-line bg-bg px-3 py-2.5">
              <p className="text-sm font-medium text-ink">
                {f.title}
                <span className="ml-2 text-xs font-normal text-ink-muted">
                  {f.responseCount} {f.responseCount === 1 ? 'response' : 'responses'}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">{f.summary}</p>
              {f.highlights.length > 0 ? (
                <ul className="mt-2 space-y-1 border-l-2 border-line pl-3">
                  {f.highlights.map((h, i) => (
                    <li key={i} className="text-xs italic text-ink">
                      “{h}”
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {report.recommendedActions.length > 0 ? (
        <section aria-label="Recommended actions">
          <h3 className="text-sm font-semibold text-ink">Recommended actions</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink">
            {report.recommendedActions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/** Modal for a completed survey: shows the stored report, and lets permitted users (re)generate it. */
export function SessionReportPanel({
  sessionId,
  sessionTitle,
  action,
  onClose,
}: {
  sessionId: string;
  sessionTitle: string;
  action: Exclude<ReportAction, null>;
  onClose: () => void;
}) {
  const [report, setReport] = useState<SessionReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSessionReport(sessionId)
      .then((r) => !cancelled && setReport(r))
      .catch((e) => !cancelled && setError(reportErrorMessage(e, 'load')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const generate = useCallback(async () => {
    setGenerating(true);
    setError(null);
    try {
      setReport(await generateSessionReport(sessionId));
    } catch (e) {
      setError(reportErrorMessage(e, 'generate'));
    } finally {
      setGenerating(false);
    }
  }, [sessionId]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Report for ${sessionTitle}`}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-line bg-bg-elevated p-5 shadow-[var(--card-shadow)] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-ink-muted">Survey report</p>
            <h2 className="mt-0.5 font-serif text-2xl text-ink">{sessionTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report"
            className="shrink-0 rounded-lg px-2 py-1 text-lg text-ink-muted hover:bg-info-soft"
          >
            ×
          </button>
        </div>

        {action === 'generate' ? (
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={generate}
              disabled={generating || loading}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              {generating ? 'Generating report…' : report ? 'Regenerate report' : 'Generate report'}
            </button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-line bg-warn-soft px-3 py-2 text-sm text-ink">
            {error}
          </p>
        ) : null}

        <div className="mt-5">
          {loading ? (
            <p className="text-sm text-ink-muted">Loading report…</p>
          ) : report ? (
            <SessionReportFindings report={report} />
          ) : (
            <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-muted">
              {action === 'generate'
                ? 'No report yet. Generate one to summarise the survey responses.'
                : 'No report has been generated for this survey yet.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
