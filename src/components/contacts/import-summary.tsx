'use client';

import { importHadProblems, importSummary, type ContactImportResult } from '@/lib/contacts-import';

/** Rows listed before collapsing the rest into "and N more". */
const SHOWN_ERRORS = 10;

/** Counts from a CSV import, plus the rows that could not be imported and why. */
export function ImportSummary({
  result,
  onDismiss,
}: {
  result: ContactImportResult;
  onDismiss: () => void;
}) {
  const shown = result.errors.slice(0, SHOWN_ERRORS);
  const more = result.invalid - shown.length;

  return (
    <div
      role="status"
      className={`mt-4 rounded-xl border border-line px-4 py-3 text-sm ${
        importHadProblems(result) ? 'bg-warn-soft' : 'bg-accent-soft'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-ink">{importSummary(result)}</p>
          <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
            <div>
              <dt className="inline">Imported:</dt> <dd className="inline">{result.imported}</dd>
            </div>
            <div>
              <dt className="inline">Skipped (already in contacts):</dt>{' '}
              <dd className="inline">{result.skipped}</dd>
            </div>
            <div>
              <dt className="inline">Duplicates in file:</dt>{' '}
              <dd className="inline">{result.duplicates}</dd>
            </div>
            <div>
              <dt className="inline">Invalid:</dt> <dd className="inline">{result.invalid}</dd>
            </div>
          </dl>
          {result.incomplete ? (
            <p className="mt-1 text-xs text-ink-muted">
              {result.incomplete} imported contact(s) still need profile details.
            </p>
          ) : null}
        </div>
        <button
          type="button"
          className="shrink-0 text-xs text-ink-muted hover:text-ink"
          onClick={onDismiss}
          aria-label="Dismiss import summary"
        >
          ×
        </button>
      </div>

      {shown.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs font-medium text-ink">Rows not imported:</p>
          <ul className="mt-1 space-y-0.5 text-xs text-ink-muted">
            {shown.map((e) => (
              <li key={`${e.row}-${e.reason}`}>
                Row {e.row}
                {e.email ? ` (${e.email})` : ''}: {e.reason}
              </li>
            ))}
          </ul>
          {more > 0 ? <p className="mt-1 text-xs text-ink-muted">…and {more} more.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
