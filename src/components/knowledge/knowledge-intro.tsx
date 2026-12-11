const STEPS = [
  {
    title: 'Upload company docs or links',
    body: 'Add handbooks, policies, OKRs and FAQs as files, or approve trusted web pages.',
  },
  {
    title: 'Review & publish to index',
    body: 'Check what was extracted, then publish. Only published content is searchable.',
  },
  {
    title: 'AI references your context in 1:1 conversations',
    body: 'Answers and session suggestions draw on your published material instead of guesses.',
  },
];

/** Page header: what the Knowledge Base is for, in plain English. */
export function KnowledgeHeader() {
  return (
    <header className="max-w-3xl">
      <h1 className="font-serif text-3xl tracking-tight text-ink">Knowledge Base</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        The Knowledge Base is where you keep your company&apos;s handbooks, policies, OKRs and FAQs
        so the AI has accurate organizational context during 1:1 sessions and feedback analysis.
        Nothing here is used until you review and publish it.
      </p>
    </header>
  );
}

/** Concise 3-step overview, shown at the top of the Overview tab. */
export function KnowledgeHowItWorks() {
  return (
    <section
      aria-labelledby="kb-how-it-works"
      className="mb-6 rounded-2xl border border-line bg-bg-elevated p-5 shadow-[var(--card-shadow)]"
    >
      <h2 id="kb-how-it-works" className="text-sm font-semibold text-ink">
        How it works
      </h2>
      <ol className="mt-3 grid gap-4 sm:grid-cols-3">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent"
              aria-hidden
            >
              {i + 1}
            </span>
            <div>
              <p className="text-sm font-medium text-ink">{step.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
