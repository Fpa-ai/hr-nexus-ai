'use client';

import { FormEvent, useId, useState } from 'react';
import type { DuplicateSessionTemplateInput, SessionTemplate } from '@pulsefeedback/shared';
import { Modal, errorMessage } from '../contacts/modal';

const INPUT =
  'mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent';
const LABEL = 'block text-xs font-medium text-ink-muted';

export function DuplicateTemplateModal({
  template,
  onClose,
  onDuplicate,
}: {
  template: SessionTemplate;
  onClose: () => void;
  onDuplicate: (input: DuplicateSessionTemplateInput) => Promise<void>;
}) {
  const ids = useId();
  const [name, setName] = useState(`${template.name} (copy)`);
  const [visibility, setVisibility] =
    useState<NonNullable<DuplicateSessionTemplateInput['visibility']>>('organization');
  const [status, setStatus] =
    useState<NonNullable<DuplicateSessionTemplateInput['status']>>('draft');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onDuplicate({ name: name.trim(), visibility, status });
    } catch (err) {
      setError(errorMessage(err, 'Duplicate failed'));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Duplicate template"
      description={`Creates an editable copy of “${template.name}” in your organization.`}
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={onSubmit} noValidate>
        <label htmlFor={`${ids}-name`} className={`${LABEL} mt-5`}>
          Name <span className="text-accent">*</span>
        </label>
        <input
          id={`${ids}-name`}
          className={INPUT}
          value={name}
          maxLength={200}
          onChange={(e) => setName(e.target.value)}
        />

        <label htmlFor={`${ids}-vis`} className={`${LABEL} mt-4`}>
          Visibility
        </label>
        <select
          id={`${ids}-vis`}
          className={INPUT}
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as typeof visibility)}
        >
          <option value="organization">Organization — everyone in your org</option>
          <option value="private">Private — only you</option>
        </select>

        <label htmlFor={`${ids}-status`} className={`${LABEL} mt-4`}>
          Status
        </label>
        <select
          id={`${ids}-status`}
          className={INPUT}
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
        >
          <option value="draft">Draft — customize before using it</option>
          <option value="published">Published — available in the wizard now</option>
        </select>

        {error ? (
          <p className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">
            {error}
          </p>
        ) : null}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Duplicating…' : 'Duplicate and edit'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
