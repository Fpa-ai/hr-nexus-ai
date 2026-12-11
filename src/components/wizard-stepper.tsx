'use client';

import Link from 'next/link';
import { WIZARD_STEPS, type WizardStep } from '@pulsefeedback/shared';

export function WizardStepper({
  current,
  sessionId,
}: {
  current: WizardStep;
  sessionId: string;
}) {
  const currentIdx = WIZARD_STEPS.findIndex((s) => s.id === current);

  return (
    <aside className="w-64 shrink-0 border-r border-line bg-bg-elevated px-4 py-6">
      <Link
        href="/sessions"
        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
      >
        ← Back
      </Link>
      <ol className="mt-6 space-y-1">
        {WIZARD_STEPS.map((step, idx) => {
          const done = idx < currentIdx;
          const active = step.id === current;
          return (
            <li key={step.id}>
              {done || active ? (
                <Link
                  href={`/sessions/create/${sessionId}/${step.id}`}
                  className={`block rounded-xl px-3 py-2.5 transition ${
                    active ? 'bg-accent-soft/70' : 'hover:bg-info-soft'
                  }`}
                >
                  <p className={`text-sm ${active ? 'font-semibold text-ink' : 'text-ink-muted'}`}>
                    {step.title}
                  </p>
                </Link>
              ) : (
                <div className="rounded-xl px-3 py-2.5">
                  <p className="text-sm text-ink-muted/60">{step.title}</p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
