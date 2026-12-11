'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { FeedbackSession } from '@pulsefeedback/shared';
import { apiFetch } from '@/lib/api';

/** Entry creates a blank draft and opens the wizard at Choose Session Type. */
export default function CreateSessionEntryPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const draft = await apiFetch<FeedbackSession>('/api/sessions/draft', {
          method: 'POST',
          body: JSON.stringify({
            entryMode: 'blank',
            type: 'one_on_one',
            title: 'Untitled session',
            wizardStep: 'choose_type',
          }),
        });
        if (!cancelled) {
          router.replace(`/sessions/create/${draft.id}/choose_type`);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Could not create draft');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      {error ? (
        <div>
          <p className="rounded-xl border border-line bg-warn-soft px-4 py-3 text-sm text-ink">
            {error}
          </p>
          <button
            type="button"
            className="btn btn-secondary mt-4"
            onClick={() => router.push('/sessions')}
          >
            Back to sessions
          </button>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">Opening create wizard…</p>
      )}
    </div>
  );
}
