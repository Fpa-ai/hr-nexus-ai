'use client';

import { pageNumbers } from '@/lib/contacts-api';

export function Pagination({
  page,
  totalPages,
  disabled,
  onChange,
}: {
  page: number;
  totalPages: number;
  disabled?: boolean;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  const pageClass = (active: boolean) =>
    `min-w-8 rounded-lg px-2 py-1 text-sm disabled:opacity-40 ${
      active ? 'bg-accent font-medium text-white' : 'text-ink hover:bg-info-soft'
    }`;

  return (
    <nav aria-label="Contacts pages" className="flex flex-wrap items-center gap-1">
      <button
        type="button"
        className="btn btn-secondary !h-8 disabled:opacity-40"
        disabled={disabled || page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>
      {pageNumbers(page, totalPages).map((p, i) =>
        p === 'gap' ? (
          <span key={`gap-${i}`} className="px-1 text-ink-muted" aria-hidden>
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            className={pageClass(p === page)}
            aria-label={`Page ${p}`}
            aria-current={p === page ? 'page' : undefined}
            disabled={disabled}
            onClick={() => p !== page && onChange(p)}
          >
            {p}
          </button>
        ),
      )}
      <button
        type="button"
        className="btn btn-secondary !h-8 disabled:opacity-40"
        disabled={disabled || page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
