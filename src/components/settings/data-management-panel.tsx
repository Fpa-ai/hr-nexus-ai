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
  ToggleRow,
  inputClass,
  useReportDirty,
} from './ui';

// Day counts are kept as typed text so the boxes can be cleared and retyped;
// they are checked and turned into numbers on save.
type FormState = {
  retentionDays: string;
  archiveAfterDays: string;
  softDeleteEnabled: boolean;
};

function toForm(org: Organization): FormState {
  return {
    retentionDays: String(org.retentionDays ?? 365),
    archiveAfterDays: String(org.archiveAfterDays ?? 90),
    softDeleteEnabled: org.softDeleteEnabled ?? true,
  };
}

/** Returns the whole number of days, or null if the text is not one within min–max. */
function parseDays(text: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const days = Number(text.trim());
  return days >= min && days <= max ? days : null;
}

export function DataManagementPanel({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [form, setForm] = useState<FormState | null>(null);
  // What is stored on the server, to tell whether the form has unsaved edits.
  const [saved, setSaved] = useState<FormState | null>(null);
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
        const org = await apiFetch<Organization>('/api/org');
        if (!cancelled) {
          setForm(toForm(org));
          setSaved(toForm(org));
        }
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, 'Failed to load data policies'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSave() {
    if (!form) return;
    setNotice(null);
    const retentionDays = parseDays(form.retentionDays, 30, 3650);
    const archiveAfterDays = parseDays(form.archiveAfterDays, 7, 3650);
    if (retentionDays === null) {
      setError('Retention must be a whole number of days between 30 and 3650.');
      return;
    }
    if (archiveAfterDays === null) {
      setError('Archive after must be a whole number of days between 7 and 3650.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body: UpdateOrganizationInput = {
        retentionDays,
        archiveAfterDays,
        softDeleteEnabled: form.softDeleteEnabled,
      };
      const updated = await apiFetch<Organization>('/api/org', {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setForm(toForm(updated));
      setSaved(toForm(updated));
      setNotice('Data policies saved');
    } catch (e) {
      setError(errorMessage(e, 'Failed to save data policies'));
    } finally {
      setSaving(false);
    }
  }

  const dirty = saved !== null && JSON.stringify(form) !== JSON.stringify(saved);
  useReportDirty(dirty, onDirtyChange);

  if (loading) return <PanelSkeleton />;

  if (!form) {
    return <Alert tone="error">{error ?? 'Data policies unavailable'}</Alert>;
  }

  return (
    <div className="space-y-5">
      <PanelHeader
        icon="data"
        title="Data Management"
        description="Retention, archive, and soft-delete defaults. Jobs that enforce these land in Phase 5."
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <SettingsCard
        title="Retention policies"
        rows
        footer={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void onSave()}
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Save data policies'}
          </button>
        }
      >
        <SettingRow label="Retention (days)" hint="Between 30 and 3650 days.">
          <input
            type="number"
            min={30}
            max={3650}
            className={`${inputClass} sm:max-w-[12rem]`}
            value={form.retentionDays}
            onChange={(e) => setForm({ ...form, retentionDays: e.target.value })}
          />
        </SettingRow>
        <SettingRow label="Archive after (days)" hint="Between 7 and 3650 days.">
          <input
            type="number"
            min={7}
            max={3650}
            className={`${inputClass} sm:max-w-[12rem]`}
            value={form.archiveAfterDays}
            onChange={(e) => setForm({ ...form, archiveAfterDays: e.target.value })}
          />
        </SettingRow>
        <ToggleRow
          label="Soft-delete sessions and responses"
          description="Deleted items stay recoverable."
          checked={form.softDeleteEnabled}
          onChange={(softDeleteEnabled) => setForm({ ...form, softDeleteEnabled })}
        />
      </SettingsCard>
    </div>
  );
}
