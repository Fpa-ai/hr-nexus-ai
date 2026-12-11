'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { BrandingPanel } from '@/components/settings/branding-panel';
import { CompanyProfilePanel } from '@/components/settings/company-profile-panel';
import { DataManagementPanel } from '@/components/settings/data-management-panel';
import { GuardrailsPanel } from '@/components/settings/guardrails-panel';
import { RolesPermissionsPanel } from '@/components/settings/roles-permissions-panel';
import { SubscriptionPanel } from '@/components/settings/subscription-panel';
import { SupportPanel } from '@/components/settings/support-panel';
import { SettingsIcon } from '@/components/settings/ui';
import { UserManagementPanel } from '@/components/settings/user-management-panel';

type SettingsSectionId =
  | 'company'
  | 'branding'
  | 'users'
  | 'roles'
  | 'subscription'
  | 'guardrails'
  | 'data'
  | 'support';

const SECTIONS: {
  id: SettingsSectionId;
  title: string;
  description: string;
  phase: string;
}[] = [
  {
    id: 'company',
    title: 'Company Profile',
    description: 'Update your company details, contact information, and key business info in one place.',
    phase: 'S0 / S2',
  },
  {
    id: 'branding',
    title: 'Branding',
    description: 'Customize your brand identity — logo, colors, and style to make the platform truly yours.',
    phase: 'Phase S4',
  },
  {
    id: 'users',
    title: 'User Management',
    description: 'Manage user accounts and assign roles to team members.',
    phase: 'Phase S3',
  },
  {
    id: 'roles',
    title: 'Roles & Permissions',
    description: 'Create and manage custom roles with specific permissions for your organization.',
    phase: 'Phase S1',
  },
  {
    id: 'subscription',
    title: 'Subscription & Credits',
    description: 'Keep track of your plan and credits — upgrade, renew, or top up anytime.',
    phase: 'Phase S6',
  },
  {
    id: 'guardrails',
    title: 'Corporate Guardrails',
    description: 'Set organization-wide AI and privacy standards.',
    phase: 'Phase S5',
  },
  {
    id: 'data',
    title: 'Data Management',
    description: 'Configure data retention, archiving, and deletion policies.',
    phase: 'Phase S5',
  },
  {
    id: 'support',
    title: 'Support & Troubleshooting',
    description: 'Get solutions for common issues and best practices.',
    phase: 'Phase S6',
  },
];

const GROUPS: { label: string; ids: SettingsSectionId[] }[] = [
  { label: 'Organization', ids: ['company', 'branding'] },
  { label: 'People & access', ids: ['users', 'roles'] },
  { label: 'Policies', ids: ['guardrails', 'data'] },
  { label: 'Billing & help', ids: ['subscription', 'support'] },
];

const SECTION_BY_ID = new Map(SECTIONS.map((s) => [s.id, s]));

const VALID = new Set<SettingsSectionId>(SECTIONS.map((s) => s.id));

function parseTab(raw: string | null): SettingsSectionId {
  if (raw && VALID.has(raw as SettingsSectionId)) return raw as SettingsSectionId;
  return 'company';
}

export default function SettingsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [activeId, setActiveId] = useState<SettingsSectionId>(() => parseTab(searchParams.get('tab')));

  useEffect(() => {
    setActiveId(parseTab(searchParams.get('tab')));
  }, [searchParams]);

  // Set by the panel on screen while it holds edits that have not been saved.
  const dirtyRef = useRef(false);
  const onDirtyChange = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  // Refreshing or closing the tab with unsaved edits asks the browser to confirm.
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (dirtyRef.current) e.preventDefault();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const selectSection = useCallback(
    (id: SettingsSectionId) => {
      if (id === activeId) return;
      if (
        dirtyRef.current &&
        !window.confirm('You have unsaved changes in this section. Leave without saving?')
      ) {
        return;
      }
      dirtyRef.current = false;
      setActiveId(id);
      const params = new URLSearchParams(searchParams.toString());
      if (id === 'company') params.delete('tab');
      else params.set('tab', id);
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [activeId, pathname, router, searchParams],
  );

  return (
    <div className="w-full">
      <header
        className="overflow-hidden rounded-3xl bg-accent px-6 py-7 text-white shadow-sm sm:px-8 sm:py-8"
        style={{
          backgroundImage:
            'radial-gradient(circle at 92% -10%, rgba(255,255,255,0.24), transparent 40%), radial-gradient(circle at 70% 130%, rgba(255,255,255,0.12), transparent 45%)',
        }}
      >
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-white/70">Workspace</p>
        <h1 className="mt-1 font-serif text-4xl tracking-tight sm:text-5xl">Settings</h1>
        <p className="mt-2 max-w-xl text-sm text-white/85 sm:text-base">
          Manage your organization, team access, and policies.
        </p>
      </header>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-6">
        {/* Small screens: one scrollable row of pills. Large screens: a grouped, sticky sidebar. */}
        <nav
          aria-label="Settings sections"
          className="-mx-6 flex shrink-0 gap-2 overflow-x-auto px-6 pb-1 lg:sticky lg:top-5 lg:mx-0 lg:w-52 lg:flex-col lg:gap-5 lg:overflow-visible lg:px-0 lg:pb-0"
        >
          {GROUPS.map((group) => (
            <div key={group.label} className="contents lg:block">
              <p className="hidden px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted lg:block">
                {group.label}
              </p>
              <div className="contents lg:mt-1.5 lg:flex lg:flex-col lg:gap-0.5">
                {group.ids.map((id) => {
                  const section = SECTION_BY_ID.get(id);
                  if (!section) return null;
                  const selected = id === activeId;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectSection(id)}
                      aria-current={selected ? 'page' : undefined}
                      title={section.description}
                      className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full border px-3.5 py-2 text-left text-sm font-medium transition lg:w-full lg:rounded-xl lg:px-2.5 ${
                        selected
                          ? 'border-accent bg-white text-accent shadow-sm lg:border-line'
                          : 'border-line bg-white text-ink hover:bg-info-soft lg:border-transparent lg:bg-transparent'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
                          selected ? 'bg-accent text-white' : 'bg-info-soft text-ink-muted'
                        }`}
                      >
                        <SettingsIcon name={id} size={15} />
                      </span>
                      {section.title}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="min-w-0 flex-1">
          {activeId === 'company' ? (
            <CompanyProfilePanel onDirtyChange={onDirtyChange} />
          ) : activeId === 'roles' ? (
            <RolesPermissionsPanel />
          ) : activeId === 'users' ? (
            <UserManagementPanel />
          ) : activeId === 'branding' ? (
            <BrandingPanel onDirtyChange={onDirtyChange} />
          ) : activeId === 'guardrails' ? (
            <GuardrailsPanel onDirtyChange={onDirtyChange} />
          ) : activeId === 'data' ? (
            <DataManagementPanel onDirtyChange={onDirtyChange} />
          ) : activeId === 'subscription' ? (
            <SubscriptionPanel />
          ) : (
            <SupportPanel />
          )}
        </div>
      </div>
    </div>
  );
}
