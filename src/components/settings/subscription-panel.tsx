'use client';

import { useMemo, useState } from 'react';
import { useCurrentUser } from '@/lib/use-permissions';
import { PanelHeader } from './ui';

type BillingCycle = 'monthly' | 'annual';
type SubTab = 'overview' | 'plans' | 'usage' | 'billing' | 'enterprise';

type PlanId = 'team' | 'business' | 'enterprise';

type PlanDef = {
  id: PlanId;
  index: string;
  name: string;
  monthlyPrice: number | null;
  description: string;
  features: string[];
  cta: string;
  recommended?: boolean;
};

const CURRENT = {
  planId: 'business' as PlanId,
  planName: 'Business',
  status: 'Active',
  renewsOn: '15 Oct 2026',
  seatsUsed: 25,
  seatsLimit: 50,
  creditsRemaining: 18400,
  creditsMonthly: 50000,
  billingCycle: 'annual' as BillingCycle,
};

const PLANS: PlanDef[] = [
  {
    id: 'team',
    index: '01',
    name: 'Team',
    monthlyPrice: 9999,
    description: 'For growing teams starting with AI-powered sessions and programs.',
    features: [
      'Up to 10 seats',
      '10,000 AI credits / month',
      'Sessions and program management',
      'Shared contact workspace',
      'Standard support',
    ],
    cta: 'Choose Team',
  },
  {
    id: 'business',
    index: '02',
    name: 'Business',
    monthlyPrice: 24999,
    description: 'For organizations scaling AI workflows across multiple teams.',
    features: [
      'Up to 50 seats',
      '50,000 AI credits / month',
      'Everything in Team',
      'Role-based access control (RBAC)',
      'Advanced program automation',
      'Usage analytics and audit logs',
      'Priority support',
    ],
    cta: 'Upgrade to Business',
    recommended: true,
  },
  {
    id: 'enterprise',
    index: '03',
    name: 'Enterprise',
    monthlyPrice: null,
    description:
      'For large organizations that need governance, integrations, and dedicated infrastructure options.',
    features: [
      'Custom seats and credit allocation',
      'Everything in Business',
      'SSO and advanced access policies',
      'Custom AI workflows and integrations',
      'Enterprise data retention controls',
      'Dedicated onboarding and SLA options',
      'Dedicated account support',
    ],
    cta: 'Contact Sales',
  },
];

const COMPARISON_ROWS: { feature: string; team: string; business: string; enterprise: string }[] = [
  { feature: 'Seats', team: 'Up to 10', business: 'Up to 50', enterprise: 'Custom' },
  {
    feature: 'AI credits / month',
    team: '10,000',
    business: '50,000',
    enterprise: 'Custom',
  },
  { feature: 'Sessions & programs', team: 'Yes', business: 'Yes', enterprise: 'Yes' },
  { feature: 'RBAC', team: '—', business: 'Yes', enterprise: 'Yes' },
  { feature: 'Program automation', team: 'Basic', business: 'Advanced', enterprise: 'Custom' },
  { feature: 'Usage analytics', team: '—', business: 'Yes', enterprise: 'Yes' },
  { feature: 'SSO & access policies', team: '—', business: '—', enterprise: 'Yes' },
  { feature: 'Support', team: 'Standard', business: 'Priority', enterprise: 'Dedicated + SLA' },
];

const TABS: { id: SubTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'plans', label: 'Plans' },
  { id: 'usage', label: 'Usage & Credits' },
  { id: 'billing', label: 'Billing' },
  { id: 'enterprise', label: 'Enterprise' },
];

const USAGE_ROWS = [
  { label: 'Session topic generation', credits: 4200 },
  { label: 'In-session AI chat', credits: 9800 },
  { label: 'Assistant workspace chat', credits: 11200 },
  { label: 'Report drafting', credits: 6400 },
];

const TOP_UPS = [
  { credits: 5000, price: 2499, note: 'A short burst' },
  { credits: 20000, price: 7999, note: 'A full extra cycle' },
];

const INVOICES = [
  { id: 'INV-2026-09', date: '15 Sep 2026', amount: 19999, status: 'Paid' },
  { id: 'INV-2026-08', date: '15 Aug 2026', amount: 19999, status: 'Paid' },
  { id: 'INV-2026-07', date: '15 Jul 2026', amount: 19999, status: 'Paid' },
];

const STUB_TITLE = 'Billing is stub-only — no payment provider connected';

const BUSINESS = PLANS.find((plan) => plan.id === 'business')!;
const ANNUAL_MONTHLY = Math.round(BUSINESS.monthlyPrice! * 0.8);
const ANNUAL_TOTAL = ANNUAL_MONTHLY * 12;
const ANNUAL_SAVINGS = BUSINESS.monthlyPrice! * 12 - ANNUAL_TOTAL;

function formatInr(amount: number) {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function pct(value: number, max: number) {
  if (max <= 0) return 0;
  return Math.min(100, Math.round((value / max) * 100));
}

function CheckIcon() {
  return (
    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M5 12.5l5 5L19 7"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function Meter({
  label,
  value,
  detail,
  filled,
  max,
}: {
  label: string;
  value: string;
  detail: string;
  filled: number;
  max: number;
}) {
  const width = pct(filled, max);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">{label}</p>
        <p className="text-xs text-ink-muted">{detail}</p>
      </div>
      <p className="mt-1.5 font-serif text-3xl tracking-tight text-ink">{value}</p>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-info-soft"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function StubButton({
  children,
  tone = 'secondary',
  onClick,
}: {
  children: React.ReactNode;
  tone?: 'primary' | 'secondary' | 'quiet';
  onClick?: () => void;
}) {
  const toneClass =
    tone === 'primary'
      ? 'btn btn-primary'
      : tone === 'quiet'
        ? 'text-sm font-medium text-ink-muted underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50'
        : 'btn btn-secondary';
  return (
    <button
      type="button"
      className={`${toneClass} disabled:cursor-not-allowed disabled:opacity-60`}
      disabled={!onClick}
      title={onClick ? undefined : STUB_TITLE}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function OverviewTab({ onViewPlans }: { onViewPlans: () => void }) {
  const used = CURRENT.creditsMonthly - CURRENT.creditsRemaining;
  const seatsOpen = CURRENT.seatsLimit - CURRENT.seatsUsed;

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-[1.75rem] border border-line bg-bg-elevated shadow-[var(--card-shadow)]">
        <div className="grid lg:grid-cols-5">
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
                  Workspace plan
                </p>
                <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent">
                  {CURRENT.status}
                </span>
              </div>
              <h3 className="mt-3 font-serif text-5xl tracking-tight text-ink sm:text-6xl">
                {CURRENT.planName}
              </h3>
              <p className="mt-3 text-sm text-ink">
                {formatInr(ANNUAL_MONTHLY)}
                <span className="text-ink-muted"> / month, billed annually</span>
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                Renews {CURRENT.renewsOn} · 20% off monthly pricing
              </p>
            </div>
            <div className="mt-8 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={onViewPlans}>
                Compare plans
              </button>
              <StubButton>Manage billing</StubButton>
            </div>
          </div>

          <div className="flex flex-col justify-center gap-8 border-t border-line bg-white px-6 py-7 sm:px-8 lg:col-span-2 lg:border-l lg:border-t-0">
            <Meter
              label="Seats"
              value={`${CURRENT.seatsUsed} / ${CURRENT.seatsLimit}`}
              detail={`${seatsOpen} open`}
              filled={CURRENT.seatsUsed}
              max={CURRENT.seatsLimit}
            />
            <Meter
              label="Credits left"
              value={CURRENT.creditsRemaining.toLocaleString('en-IN')}
              detail={`${pct(CURRENT.creditsRemaining, CURRENT.creditsMonthly)}% of this cycle`}
              filled={CURRENT.creditsRemaining}
              max={CURRENT.creditsMonthly}
            />
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          {
            label: 'Used this cycle',
            value: used.toLocaleString('en-IN'),
            hint: `${pct(used, CURRENT.creditsMonthly)}% of ${CURRENT.creditsMonthly.toLocaleString('en-IN')} credits`,
          },
          {
            label: 'Next invoice',
            value: formatInr(ANNUAL_TOTAL),
            hint: `Due ${CURRENT.renewsOn}`,
          },
          {
            label: 'Annual savings',
            value: formatInr(ANNUAL_SAVINGS),
            hint: 'Versus paying month to month',
          },
        ].map((fact) => (
          <div
            key={fact.label}
            className="rounded-2xl border border-line bg-white px-4 py-4 shadow-[var(--card-shadow)]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              {fact.label}
            </p>
            <p className="mt-2 font-serif text-2xl tracking-tight text-ink">{fact.value}</p>
            <p className="mt-1 text-xs text-ink-muted">{fact.hint}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function PlanCard({
  plan,
  cycle,
  isCurrent,
}: {
  plan: PlanDef;
  cycle: BillingCycle;
  isCurrent: boolean;
}) {
  const displayPrice =
    plan.monthlyPrice == null
      ? null
      : cycle === 'annual'
        ? Math.round(plan.monthlyPrice * 0.8)
        : plan.monthlyPrice;

  return (
    <article
      className={`flex h-full flex-col rounded-[1.35rem] border bg-white p-5 shadow-[var(--card-shadow)] sm:p-6 ${
        isCurrent ? 'border-accent ring-1 ring-accent' : 'border-line'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            {plan.index}
          </p>
          <h3 className="mt-1 font-serif text-2xl tracking-tight text-ink">{plan.name}</h3>
        </div>
        {isCurrent ? (
          <span className="rounded-full bg-accent px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white">
            Current
          </span>
        ) : plan.recommended ? (
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">
            Recommended
          </span>
        ) : null}
      </div>

      <p className="mt-4 font-serif text-4xl tracking-tight text-ink">
        {displayPrice == null ? 'Custom' : formatInr(displayPrice)}
      </p>
      <p className="mt-1 text-xs text-ink-muted">
        {plan.monthlyPrice == null
          ? 'Priced with your team'
          : cycle === 'annual'
            ? 'per month, billed annually'
            : 'per month'}
      </p>
      <p className="mt-4 text-sm leading-relaxed text-ink-muted">{plan.description}</p>

      <ul className="mt-5 flex-1 space-y-2.5 border-t border-line pt-5">
        {plan.features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5 text-sm leading-snug text-ink">
            <CheckIcon />
            {feature}
          </li>
        ))}
      </ul>

      <div className="mt-6">
        {isCurrent ? (
          <button
            type="button"
            disabled
            className="flex h-11 w-full items-center justify-center rounded-full border border-accent bg-accent-soft text-sm font-medium text-accent"
          >
            Current plan
          </button>
        ) : (
          <button
            type="button"
            disabled
            title={STUB_TITLE}
            className="flex h-11 w-full items-center justify-center rounded-full border border-line text-sm font-medium text-ink disabled:cursor-not-allowed disabled:opacity-70"
          >
            {plan.cta}
          </button>
        )}
      </div>
    </article>
  );
}

function CycleToggle({
  cycle,
  setCycle,
}: {
  cycle: BillingCycle;
  setCycle: (cycle: BillingCycle) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Billing cycle"
      className="inline-flex rounded-full border border-line bg-white p-1 shadow-[var(--card-shadow)]"
    >
      {(
        [
          { id: 'monthly', label: 'Monthly' },
          { id: 'annual', label: 'Annual · Save 20%' },
        ] as const
      ).map((opt) => {
        const selected = cycle === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={selected}
            onClick={() => setCycle(opt.id)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition ${
              selected ? 'bg-ink text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function PlansTab({ cycle, setCycle }: { cycle: BillingCycle; setCycle: (c: BillingCycle) => void }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 className="font-serif text-3xl tracking-tight text-ink">Plans built for your team.</h3>
          <p className="mt-1 max-w-xl text-sm text-ink-muted">
            Listen. Learn. Act. Pick the level of intelligence this workspace needs.
          </p>
        </div>
        <CycleToggle cycle={cycle} setCycle={setCycle} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {PLANS.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            cycle={cycle}
            isCurrent={plan.id === CURRENT.planId}
          />
        ))}
      </div>

      <div className="overflow-hidden rounded-[1.35rem] border border-line bg-white shadow-[var(--card-shadow)]">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              <tr>
                <th className="px-5 py-3 font-semibold sm:px-6">Compare</th>
                <th className="px-4 py-3 font-semibold">Team</th>
                <th className="bg-accent-soft/60 px-4 py-3 font-semibold text-accent">Business</th>
                <th className="px-4 py-3 font-semibold sm:pr-6">Enterprise</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="border-t border-line">
                  <td className="px-5 py-3 font-medium text-ink sm:px-6">{row.feature}</td>
                  <td className="px-4 py-3 text-ink-muted">{row.team}</td>
                  <td className="bg-accent-soft/40 px-4 py-3 text-ink">{row.business}</td>
                  <td className="px-4 py-3 text-ink-muted sm:pr-6">{row.enterprise}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-ink-muted">
        Illustrative pricing for product design. Credits, limits, and features need confirmation
        before launch. Plan actions stay disabled until entitlements and billing are wired.
      </p>
    </div>
  );
}

function UsageTab() {
  const used = CURRENT.creditsMonthly - CURRENT.creditsRemaining;
  const peak = Math.max(...USAGE_ROWS.map((row) => row.credits));

  return (
    <div className="space-y-4">
      <section className="rounded-[1.75rem] border border-line bg-white p-6 shadow-[var(--card-shadow)] sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              This cycle
            </p>
            <p className="mt-2 font-serif text-5xl tracking-tight text-ink">
              {used.toLocaleString('en-IN')}
              <span className="ml-2 font-serif text-2xl text-ink-muted">
                / {CURRENT.creditsMonthly.toLocaleString('en-IN')}
              </span>
            </p>
            <p className="mt-2 text-sm text-ink-muted">
              {CURRENT.creditsRemaining.toLocaleString('en-IN')} credits still available before{' '}
              {CURRENT.renewsOn}
            </p>
          </div>
          <p className="text-sm text-ink-muted">{pct(used, CURRENT.creditsMonthly)}% used</p>
        </div>
        <div
          className="mt-6 flex h-3 overflow-hidden rounded-full bg-info-soft"
          role="progressbar"
          aria-label="Credits used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct(used, CURRENT.creditsMonthly)}
        >
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${pct(used, CURRENT.creditsMonthly)}%` }}
          />
        </div>
      </section>

      <section className="rounded-[1.35rem] border border-line bg-white p-5 shadow-[var(--card-shadow)] sm:p-6">
        <h3 className="font-serif text-2xl tracking-tight text-ink">Where credits went</h3>
        <ul className="mt-5 space-y-4">
          {USAGE_ROWS.map((row) => (
            <li key={row.label}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-ink">{row.label}</span>
                <span className="shrink-0 font-medium text-ink-muted">
                  {row.credits.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-info-soft">
                <div
                  className="h-full rounded-full bg-accent/80"
                  style={{ width: `${pct(row.credits, peak)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-[1.35rem] border border-line bg-white p-5 shadow-[var(--card-shadow)] sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-serif text-2xl tracking-tight text-ink">Top up</h3>
            <p className="mt-1 max-w-xl text-sm text-ink-muted">
              Packs add credits to the current cycle. Checkout stays off until a payment provider
              is connected.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {TOP_UPS.map((pack) => (
            <div
              key={pack.credits}
              className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-bg px-4 py-4"
            >
              <div>
                <p className="font-serif text-2xl tracking-tight text-ink">
                  {pack.credits.toLocaleString('en-IN')}
                </p>
                <p className="text-xs text-ink-muted">{pack.note}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-medium text-ink">{formatInr(pack.price)}</p>
                <div className="mt-2">
                  <StubButton>Buy</StubButton>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function BillingTab() {
  const currentUser = useCurrentUser();
  return (
    <div className="space-y-4">
      <section className="grid gap-4 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <div className="flex min-h-44 flex-col justify-between rounded-[1.35rem] border border-dashed border-line bg-white p-5 shadow-[var(--card-shadow)]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Payment method
            </p>
            <p className="mt-3 font-serif text-2xl tracking-tight text-ink">No card on file</p>
            <p className="mt-2 text-sm text-ink-muted">
              Card capture, tax IDs, and invoices land here once billing is wired.
            </p>
          </div>
          <div className="mt-5">
            <StubButton>Add payment method</StubButton>
          </div>
        </div>

        <div className="rounded-[1.35rem] border border-line bg-white p-5 shadow-[var(--card-shadow)] sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            Billing contact
          </p>
          <p className="mt-3 font-serif text-2xl tracking-tight text-ink">Organization admins</p>
          <p className="mt-2 text-sm text-ink">{currentUser?.email ?? 'Your account email'}</p>
          <p className="mt-2 text-sm text-ink-muted">
            Invoice emails go here. A dedicated billing contact can be added after the provider
            ships.
          </p>
        </div>
      </section>

      <section className="overflow-hidden rounded-[1.35rem] border border-line bg-white shadow-[var(--card-shadow)]">
        <div className="flex items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <h3 className="font-serif text-2xl tracking-tight text-ink">Invoices</h3>
          <p className="text-xs text-ink-muted">Last 3 months</p>
        </div>
        <div className="overflow-x-auto border-t border-line">
          <table className="min-w-full text-left text-sm">
            <thead className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              <tr>
                <th className="px-5 py-3 font-semibold sm:px-6">Invoice</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold sm:pr-6">
                  <span className="sr-only">Download</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {INVOICES.map((invoice) => (
                <tr key={invoice.id} className="border-t border-line">
                  <td className="px-5 py-3 font-medium text-ink sm:px-6">{invoice.id}</td>
                  <td className="px-4 py-3 text-ink-muted">{invoice.date}</td>
                  <td className="px-4 py-3 text-ink">{formatInr(invoice.amount)}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent">
                      {invoice.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right sm:pr-6">
                    <StubButton tone="quiet">Download</StubButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function EnterpriseTab() {
  const items = [
    {
      index: '01',
      title: 'SSO & identity',
      body: 'SAML / OIDC single sign-on and SCIM provisioning for directory sync.',
    },
    {
      index: '02',
      title: 'Security policies',
      body: 'Session timeouts, IP allowlists, and enforced MFA for privileged roles.',
    },
    {
      index: '03',
      title: 'Integrations',
      body: 'Custom AI workflows, webhooks, and data export into your warehouse.',
    },
    {
      index: '04',
      title: 'Dedicated support',
      body: 'Named account team, onboarding, and contractual SLA options.',
    },
  ];

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-end justify-between gap-4 rounded-[1.75rem] border border-line bg-bg-elevated px-6 py-6 shadow-[var(--card-shadow)] sm:px-8">
        <div className="max-w-xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            On {CURRENT.planName} today
          </p>
          <h3 className="mt-2 font-serif text-3xl tracking-tight text-ink">
            Enterprise is a conversation, not a checkout.
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Governance, identity, and a named account team. There is no self-serve purchase for
            this tier.
          </p>
        </div>
        <StubButton tone="primary">Contact sales</StubButton>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <article
            key={item.title}
            className="rounded-2xl border border-line bg-white p-5 shadow-[var(--card-shadow)]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              {item.index}
            </p>
            <p className="mt-2 font-serif text-xl tracking-tight text-ink">{item.title}</p>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{item.body}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

export function SubscriptionPanel() {
  const [tab, setTab] = useState<SubTab>('overview');
  const [cycle, setCycle] = useState<BillingCycle>(CURRENT.billingCycle);

  const description = useMemo(() => {
    switch (tab) {
      case 'plans':
        return 'Compare Team, Business, and Enterprise. Plan changes stay off until billing ships.';
      case 'usage':
        return 'See where this cycle’s credits went, and the packs you can add later.';
      case 'billing':
        return 'Invoices and the card on file. No payment provider is connected yet.';
      case 'enterprise':
        return 'SSO, security policies, integrations, and a named account team.';
      default:
        return 'Your plan, open seats, and the credits left in this cycle.';
    }
  }, [tab]);

  return (
    <div className="space-y-5">
      <PanelHeader
        icon="subscription"
        title="Subscription & Credits"
        description={description}
        badge="Demo data"
      />

      <div
        role="tablist"
        aria-label="Subscription sections"
        className="inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-white p-1 shadow-[var(--card-shadow)]"
      >
        {TABS.map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(item.id)}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                selected ? 'bg-accent text-white' : 'text-ink-muted hover:bg-info-soft hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel">
        {tab === 'overview' ? (
          <OverviewTab onViewPlans={() => setTab('plans')} />
        ) : tab === 'plans' ? (
          <PlansTab cycle={cycle} setCycle={setCycle} />
        ) : tab === 'usage' ? (
          <UsageTab />
        ) : tab === 'billing' ? (
          <BillingTab />
        ) : (
          <EnterpriseTab />
        )}
      </div>
    </div>
  );
}
