'use client';

import { useEffect, useState } from 'react';
import type { Organization, UpdateOrganizationInput } from '@pulsefeedback/shared';
import { errorMessage } from '@/components/contacts/modal';
import { apiFetch } from '@/lib/api';
import {
  Alert,
  PanelHeader,
  PanelSkeleton,
  SettingRow,
  SettingsCard,
  inputClass,
  useReportDirty,
} from './ui';

const DEFAULT_ACCENT = '#2f5d4a';
const DEFAULT_ACCENT_SOFT = '#d9ebe2';

type BrandForm = {
  logoUrl: string;
  accentColor: string;
  accentSoft: string;
  tagline: string;
};

function toForm(org: Organization): BrandForm {
  return {
    logoUrl: org.logoUrl ?? '',
    accentColor: org.accentColor ?? DEFAULT_ACCENT,
    accentSoft: org.accentSoft ?? DEFAULT_ACCENT_SOFT,
    tagline: org.tagline ?? '',
  };
}

function isHex(color: string) {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color.trim());
}

export function BrandingPanel({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
  const [org, setOrg] = useState<Organization | null>(null);
  const [form, setForm] = useState<BrandForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<Organization>('/api/org');
        if (!cancelled) {
          setOrg(data);
          setForm(toForm(data));
        }
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, 'Failed to load branding'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function setField<K extends keyof BrandForm>(key: K, value: BrandForm[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function onSave() {
    if (!form) return;
    if (!isHex(form.accentColor) || !isHex(form.accentSoft)) {
      setNotice(null);
      setError('Accent colors must be hex values like #2f5d4a');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const body: UpdateOrganizationInput = {
        logoUrl: form.logoUrl.trim() || null,
        accentColor: form.accentColor.trim(),
        accentSoft: form.accentSoft.trim(),
        tagline: form.tagline.trim() || null,
      };
      const updated = await apiFetch<Organization>('/api/org', {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setOrg(updated);
      setForm(toForm(updated));
      setNotice('Branding saved');
    } catch (e) {
      setError(errorMessage(e, 'Failed to save branding'));
    } finally {
      setSaving(false);
    }
  }

  function onResetDefaults() {
    setForm({
      logoUrl: '',
      accentColor: DEFAULT_ACCENT,
      accentSoft: DEFAULT_ACCENT_SOFT,
      tagline: 'Listen · Learn · Act',
    });
  }

  const dirty = org !== null && JSON.stringify(form) !== JSON.stringify(toForm(org));
  useReportDirty(dirty, onDirtyChange);

  if (loading) return <PanelSkeleton />;

  if (!org || !form) {
    return <Alert tone="error">{error ?? 'Branding unavailable'}</Alert>;
  }

  const accent = isHex(form.accentColor) ? form.accentColor : DEFAULT_ACCENT;
  const soft = isHex(form.accentSoft) ? form.accentSoft : DEFAULT_ACCENT_SOFT;

  const colorRow = (key: 'accentColor' | 'accentSoft', label: string, fallback: string) => (
    <SettingRow label={label} hint="Hex value, e.g. #2f5d4a">
      <div className="flex items-center gap-2">
        <input
          type="color"
          className="h-11 w-12 shrink-0 cursor-pointer rounded-xl border border-line bg-bg p-1"
          value={isHex(form[key]) ? form[key] : fallback}
          onChange={(e) => setField(key, e.target.value)}
          aria-label={`${label} color picker`}
        />
        <input
          className={`${inputClass} font-mono`}
          value={form[key]}
          onChange={(e) => setField(key, e.target.value)}
        />
      </div>
    </SettingRow>
  );

  return (
    <div className="space-y-5">
      <PanelHeader
        icon="branding"
        title="Branding"
        description="Logo URL and accent tokens for this org. Applied to employee app in a later pass."
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <SettingsCard
          title="Brand identity"
          rows
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onResetDefaults}
                disabled={saving}
              >
                Reset defaults
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void onSave()}
                disabled={saving}
              >
                {saving ? 'Saving…' : 'Save branding'}
              </button>
            </>
          }
        >
          <SettingRow label="Logo URL">
            <input
              className={inputClass}
              maxLength={500}
              value={form.logoUrl}
              onChange={(e) => setField('logoUrl', e.target.value)}
              placeholder="https://…"
            />
          </SettingRow>
          <SettingRow label="Tagline">
            <input
              className={inputClass}
              maxLength={120}
              value={form.tagline}
              onChange={(e) => setField('tagline', e.target.value)}
              placeholder="Listen · Learn · Act"
            />
          </SettingRow>
          {colorRow('accentColor', 'Accent', DEFAULT_ACCENT)}
          {colorRow('accentSoft', 'Accent soft', DEFAULT_ACCENT_SOFT)}
        </SettingsCard>

        <SettingsCard title="Live preview" description="Updates as you type.">
          <div className="overflow-hidden rounded-2xl border border-line">
            <div className="flex items-center gap-3 px-5 py-4" style={{ background: soft }}>
              {form.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={form.logoUrl}
                  alt={`${org.name} logo`}
                  className="h-11 w-11 shrink-0 rounded-xl bg-bg object-cover"
                />
              ) : (
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-base font-semibold text-white"
                  style={{ background: accent }}
                >
                  {org.name.slice(0, 1)}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-serif text-xl text-ink">{org.name}</p>
                <p className="break-words text-xs uppercase tracking-[0.14em] text-ink-muted">
                  {form.tagline || 'Listen · Learn · Act'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 bg-white px-5 py-5">
              <button
                type="button"
                className="rounded-xl px-4 py-2.5 text-sm font-medium text-white"
                style={{ background: accent }}
              >
                Primary button
              </button>
              <span
                className="rounded-full px-3 py-1 text-xs font-medium"
                style={{ background: soft, color: accent }}
              >
                Soft highlight
              </span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {[
              { name: 'Accent', value: accent },
              { name: 'Accent soft', value: soft },
            ].map((swatch) => (
              <div key={swatch.name} className="flex items-center gap-2.5">
                <span
                  className="h-9 w-9 shrink-0 rounded-lg border border-line"
                  style={{ background: swatch.value }}
                />
                <span className="min-w-0">
                  <span className="block text-xs text-ink-muted">{swatch.name}</span>
                  <span className="block font-mono text-xs text-ink">{swatch.value}</span>
                </span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-ink-muted">
            Tokens save on the org record. Dashboard shell still uses global CSS until a later
            apply step.
          </p>
        </SettingsCard>
      </div>
    </div>
  );
}
