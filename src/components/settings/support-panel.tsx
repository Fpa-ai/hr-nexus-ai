'use client';

import { PanelHeader, SettingsCard } from './ui';

const FAQ = [
  {
    q: 'Employee app login fails with NetworkError',
    a: 'Confirm the API is running on port 4000 and Mongo/Redis are up via docker compose.',
  },
  {
    q: 'Analyst gets 403 on create session',
    a: 'Expected — Analyst has read-only permissions. Sign in with an account whose role allows write actions.',
  },
  {
    q: 'Where do employees complete surveys?',
    a: 'hr-nexus-ai-employees-fe on port 3001, or join links from a launched session.',
  },
];

const LINKS = [
  { label: 'API health', href: 'http://localhost:4000/api/health' },
  { label: 'Roadmap (Settings S0–S6)', href: '#' },
];

export function SupportPanel() {
  return (
    <div className="space-y-5">
      <PanelHeader
        icon="support"
        title="Support & Troubleshooting"
        description="Common fixes for local development. Ticketing is not wired yet."
      />

      <SettingsCard title="Common issues" description="Select a question to see the fix." rows>
        {FAQ.map((item, i) => (
          <details key={item.q} className="group" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-medium text-ink transition hover:bg-bg/60 sm:px-6 [&::-webkit-details-marker]:hidden">
              {item.q}
              <svg
                className="shrink-0 text-ink-muted transition group-open:rotate-180"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </summary>
            <p className="px-5 pb-4 text-sm leading-relaxed text-ink-muted sm:px-6">{item.a}</p>
          </details>
        ))}
      </SettingsCard>

      <SettingsCard
        title="Quick links"
        rows
        footer={
          <button
            type="button"
            className="btn btn-secondary disabled:cursor-not-allowed disabled:opacity-60"
            disabled
            title="Support inbox not wired"
          >
            Contact support
          </button>
        }
      >
        {LINKS.map((link) =>
          link.href === '#' ? (
            <p key={link.label} className="px-5 py-3.5 text-sm text-ink-muted sm:px-6">
              {link.label} — see repo ROOT ROADMAP.md
            </p>
          ) : (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm font-medium text-accent transition hover:bg-bg/60 sm:px-6"
            >
              {link.label}
              <svg
                className="shrink-0"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden
              >
                <path d="M7 17L17 7M8 7h9v9" />
              </svg>
            </a>
          ),
        )}
      </SettingsCard>
    </div>
  );
}
