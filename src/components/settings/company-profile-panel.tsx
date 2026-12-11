'use client';

import { useEffect, useState } from 'react';
import type { Organization, UpdateOrganizationInput } from '@pulsefeedback/shared';
import { errorMessage } from '@/components/contacts/modal';
import { apiFetch } from '@/lib/api';
import {
  Alert,
  Initials,
  PanelSkeleton,
  SettingRow,
  SettingsCard,
  inputClass,
  useReportDirty,
} from './ui';

// Same limits the API enforces, so over-long values can't be typed in the first place.
const MAX_LENGTH: Record<keyof FormState, number> = {
  name: 120,
  address: 240,
  country: 80,
  description: 2000,
  website: 200,
  domain: 200,
  phone: 40,
  timezone: 80,
  foundedYear: 8,
};

type FormState = {
  name: string;
  address: string;
  country: string;
  description: string;
  website: string;
  domain: string;
  phone: string;
  timezone: string;
  foundedYear: string;
};

function orgToForm(org: Organization): FormState {
  return {
    name: org.name ?? '',
    address: org.address ?? '',
    country: org.country ?? '',
    description: org.description ?? '',
    website: org.website ?? '',
    domain: org.domain ?? '',
    phone: org.phone ?? '',
    timezone: org.timezone ?? '',
    foundedYear: org.foundedYear ?? '',
  };
}

function websiteHref(website: string) {
  if (!website) return '#';
  return website.startsWith('http') ? website : `https://${website}`;
}

export function CompanyProfilePanel({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [org, setOrg] = useState<Organization | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<Organization>('/api/org');
        if (!cancelled) {
          setOrg(data);
          setForm(orgToForm(data));
        }
      } catch (e) {
        if (!cancelled) {
          setError(errorMessage(e, 'Failed to load company profile'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function onSave() {
    if (!form) return;
    setSavedMsg(null);
    if (!form.name.trim()) {
      setError('Company name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body: UpdateOrganizationInput = {
        name: form.name.trim(),
        address: form.address.trim() || null,
        country: form.country.trim() || null,
        description: form.description.trim() || null,
        website: form.website.trim() || null,
        domain: form.domain.trim() || null,
        phone: form.phone.trim() || null,
        timezone: form.timezone.trim() || null,
        foundedYear: form.foundedYear.trim() || null,
      };
      const updated = await apiFetch<Organization>('/api/org', {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setOrg(updated);
      setForm(orgToForm(updated));
      setEditing(false);
      setSavedMsg('Profile saved');
    } catch (e) {
      setError(errorMessage(e, 'Failed to save profile'));
    } finally {
      setSaving(false);
    }
  }

  function onCancel() {
    if (org) setForm(orgToForm(org));
    setEditing(false);
    setError(null);
  }

  const dirty =
    editing && org !== null && JSON.stringify(form) !== JSON.stringify(orgToForm(org));
  useReportDirty(dirty, onDirtyChange);

  if (loading) return <PanelSkeleton />;

  if (!org || !form) {
    return <Alert tone="error">{error ?? 'Company profile unavailable'}</Alert>;
  }

  // One row per field: an input while editing, the saved value otherwise.
  const row = (
    key: keyof FormState,
    label: string,
    opts: { multiline?: boolean; view?: React.ReactNode } = {},
  ) => (
    <SettingRow label={label} as={editing ? 'label' : 'div'}>
      {editing ? (
        opts.multiline ? (
          <textarea
            className={`${inputClass} min-h-24`}
            maxLength={MAX_LENGTH[key]}
            value={form[key]}
            onChange={(e) => setField(key, e.target.value)}
          />
        ) : (
          <input
            className={inputClass}
            maxLength={MAX_LENGTH[key]}
            value={form[key]}
            onChange={(e) => setField(key, e.target.value)}
          />
        )
      ) : (
        (opts.view ?? (org[key] || <span className="text-ink-muted">—</span>))
      )}
    </SettingRow>
  );

  const tagline = [org.domain, org.country].filter(Boolean).join(' · ');

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl border border-line bg-white shadow-sm">
        <div
          className="h-24 bg-accent"
          style={{
            backgroundImage:
              'radial-gradient(circle at 88% 10%, rgba(255,255,255,0.22), transparent 42%), radial-gradient(circle at 12% 120%, rgba(255,255,255,0.14), transparent 45%)',
          }}
        />
        <div className="flex flex-wrap items-end justify-between gap-4 px-5 pb-5 sm:px-6">
          <div className="flex min-w-0 items-end gap-4">
            <Initials
              name={org.name}
              className="-mt-10 h-20 w-20 rounded-2xl border-4 border-white font-serif text-3xl shadow-sm"
            />
            <div className="min-w-0 pb-1">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-ink-muted">
                Company Profile
              </p>
              <h2 className="truncate font-serif text-3xl tracking-tight text-ink">{org.name}</h2>
              {tagline ? <p className="mt-0.5 truncate text-sm text-ink-muted">{tagline}</p> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pb-1">
            {editing ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onCancel}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void onSave()}
                  disabled={saving}
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSavedMsg(null);
                  setEditing(true);
                }}
              >
                Edit Profile
              </button>
            )}
          </div>
        </div>
      </section>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {savedMsg ? <Alert tone="success">{savedMsg}</Alert> : null}

      <SettingsCard title="Company details" rows>
        {row('name', 'Company Name')}
        {row('address', 'Address')}
        {row('country', 'Country')}
        {row('description', 'Description', { multiline: true })}
      </SettingsCard>

      <SettingsCard title="Contact Information" rows>
        {row('website', 'Website', {
          view: org.website ? (
            <a
              href={websiteHref(org.website)}
              className="text-accent underline-offset-2 hover:underline"
              target="_blank"
              rel="noreferrer"
            >
              {org.website}
            </a>
          ) : undefined,
        })}
        {row('domain', 'Domain')}
        {row('phone', 'Phone')}
        {row('timezone', 'Timezone')}
        {row('foundedYear', 'Founded Year')}
      </SettingsCard>
    </div>
  );
}
