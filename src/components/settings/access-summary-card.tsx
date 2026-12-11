import { summarizeAccess } from '@/lib/access-summary';

/**
 * Shows a manager what a custom role will REALLY be able to do, without impersonating anyone:
 * configured (saved) vs effective (enforced by the API today) vs stored-only (no access yet).
 */
export function AccessSummaryCard({ grants }: { grants: readonly string[] }) {
  const { configured, effective, storedOnly } = summarizeAccess(grants);

  return (
    <section
      aria-label="Access summary"
      className="rp-panel-sub mt-5"
      data-testid="access-summary"
    >
      <h4 className="font-serif text-lg text-ink">What this role can actually do</h4>
      <p className="mt-1 text-xs text-ink-muted">
        {configured.length} configured · <b className="text-ink">{effective.length} take effect</b> ·{' '}
        {storedOnly.length} stored only. A tick in the list below is a saved setting, not proof of
        access — only the first group is enforced by the API today.
      </p>

      <div className="mt-3">
        <p className="text-xs font-medium uppercase tracking-wide text-accent">Takes effect now</p>
        {effective.length === 0 ? (
          <p className="mt-1 text-xs text-ink-muted">
            None. With these settings the role grants no API access yet.
          </p>
        ) : (
          <ul className="mt-1 space-y-1.5">
            {effective.map(({ grant, capability }) => (
              <li key={grant.key} className="text-xs text-ink">
                <span className="font-medium">{grant.name}</span>{' '}
                <code className="rounded bg-info-soft px-1 font-mono text-[10px] text-ink-muted">
                  {capability.legacyKey}
                </code>
                <span className="block text-ink-muted">Allows: {capability.routes.join(' · ')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-3">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
          Stored only — grants no access yet
        </p>
        {storedOnly.length === 0 ? (
          <p className="mt-1 text-xs text-ink-muted">None.</p>
        ) : (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {storedOnly.map((g) => (
              <li
                key={g.key}
                className="rounded-lg border border-line px-2 py-0.5 text-[11px] text-ink-muted"
                title={g.description}
              >
                {g.name}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-ink-muted">
          These need a product decision on how they map to existing permissions before they can be
          enforced. See docs/rbac-permission-matrix.md.
        </p>
      </div>
    </section>
  );
}
