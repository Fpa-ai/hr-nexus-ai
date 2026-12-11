'use client';

import { useState } from 'react';
import { Modal, errorMessage } from './modal';

/** Destructive-action confirmation. Stays open and shows the error if `onConfirm` rejects. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(errorMessage(err, 'Something went wrong'));
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose} locked={busy}>
      <div className="mt-3 text-sm text-ink-muted">{message}</div>

      {error ? (
        <p className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p>
      ) : null}

      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="btn bg-red-700 text-white hover:bg-red-800"
          onClick={confirm}
          disabled={busy}
          autoFocus
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
