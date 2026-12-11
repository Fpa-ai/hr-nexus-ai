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

type FormState = {
  aiSystemPrompt: string;
  blockedTopicsText: string;
  piiRedactionEnabled: boolean;
};

function toForm(org: Organization): FormState {
  return {
    aiSystemPrompt: org.aiSystemPrompt ?? '',
    blockedTopicsText: (org.blockedTopics ?? []).join(', '),
    piiRedactionEnabled: org.piiRedactionEnabled ?? true,
  };
}

export function GuardrailsPanel({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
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
        if (!cancelled) setError(errorMessage(e, 'Failed to load guardrails'));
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
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const blockedTopics = form.blockedTopicsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const body: UpdateOrganizationInput = {
        aiSystemPrompt: form.aiSystemPrompt.trim() || null,
        blockedTopics,
        piiRedactionEnabled: form.piiRedactionEnabled,
      };
      const updated = await apiFetch<Organization>('/api/org', {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setForm(toForm(updated));
      setSaved(toForm(updated));
      setNotice('Guardrails saved');
    } catch (e) {
      setError(errorMessage(e, 'Failed to save guardrails'));
    } finally {
      setSaving(false);
    }
  }

  const dirty = saved !== null && JSON.stringify(form) !== JSON.stringify(saved);
  useReportDirty(dirty, onDirtyChange);

  if (loading) return <PanelSkeleton />;

  if (!form) {
    return <Alert tone="error">{error ?? 'Guardrails unavailable'}</Alert>;
  }

  return (
    <div className="space-y-5">
      <PanelHeader
        icon="guardrails"
        title="Corporate Guardrails"
        description="Org-wide AI and privacy standards. Enforced in AI jobs in Phase 4."
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <SettingsCard
        title="AI and privacy standards"
        rows
        footer={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void onSave()}
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Save guardrails'}
          </button>
        }
      >
        <SettingRow label="AI system prompt">
          <textarea
            className={`${inputClass} min-h-32`}
            maxLength={4000}
            value={form.aiSystemPrompt}
            onChange={(e) => setForm({ ...form, aiSystemPrompt: e.target.value })}
          />
        </SettingRow>
        <SettingRow label="Blocked topics" hint="Comma-separated.">
          <input
            className={inputClass}
            value={form.blockedTopicsText}
            onChange={(e) => setForm({ ...form, blockedTopicsText: e.target.value })}
            placeholder="salary negotiations, medical diagnoses"
          />
        </SettingRow>
        <ToggleRow
          label="Redact PII from AI logs"
          checked={form.piiRedactionEnabled}
          onChange={(piiRedactionEnabled) => setForm({ ...form, piiRedactionEnabled })}
        />
      </SettingsCard>
    </div>
  );
}
