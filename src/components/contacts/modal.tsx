'use client';

import { useEffect, useId } from 'react';

/** Overlay + card shell matching the templates/campaigns modals. Escape closes unless `locked`. */
export function Modal({
  title,
  description,
  onClose,
  locked = false,
  size = 'md',
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  locked?: boolean;
  /** `lg` widens the card for denser content (e.g. template editor). */
  size?: 'md' | 'lg';
  children: React.ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !locked) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, locked]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`max-h-[calc(100dvh-2rem)] w-full ${size === 'lg' ? 'max-w-3xl' : 'max-w-lg'} overflow-y-auto rounded-2xl border border-line bg-bg-elevated p-6 shadow-lg`}
      >
        <h2 id={titleId} className="font-serif text-2xl text-ink">
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-ink-muted">{description}</p> : null}
        {children}
      </div>
    </div>
  );
}

/** apiFetch throws the raw response body; Nest errors are JSON with a string or string[] `message`. */
export function errorMessage(e: unknown, fallback: string): string {
  if (!(e instanceof Error)) return fallback;
  try {
    const body = JSON.parse(e.message) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join('; ');
    if (typeof body.message === 'string') return body.message;
  } catch {
    // not JSON — fall through to the raw text
  }
  return e.message || fallback;
}
