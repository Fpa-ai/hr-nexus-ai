'use client';

import { useRef, useState } from 'react';
import { uploadSource } from '@/lib/kb-api';
import { Modal } from '@/components/contacts/modal';
import { errorMessage } from './kb-ui';

const ALLOWED_EXTENSIONS = '.txt,.md,.pdf,.docx';

export function UploadSourceModal({
  onClose,
  onUploaded,
}: {
  onClose: () => void;
  onUploaded: (sourceId: string, duplicate: boolean) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose a file to upload.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await uploadSource(file, {
        title: title.trim() || undefined,
        description: description.trim() || undefined,
      });
      onUploaded(result.source.id, result.duplicate);
    } catch (e) {
      setError(errorMessage(e, 'Upload failed'));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Upload a document"
      description="Plain text, Markdown, PDF, or DOCX. Surfaces, collection, and access rules are set after upload."
      onClose={onClose}
      locked={busy}
    >
      <div className="mt-4 flex flex-col gap-3">
        <label className="text-sm">
          <span className="text-ink-muted">File</span>
          <input
            ref={fileRef}
            type="file"
            accept={ALLOWED_EXTENSIONS}
            className="mt-1 block w-full text-sm"
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
          />
          {fileName ? <p className="mt-1 text-xs text-ink-muted">{fileName}</p> : null}
        </label>
        <label className="text-sm">
          <span className="text-ink-muted">Title (optional — defaults to the filename)</span>
          <input
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
          />
        </label>
        <label className="text-sm">
          <span className="text-ink-muted">Description (optional)</span>
          <textarea
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
          />
        </label>
      </div>

      {error ? <p className="mt-3 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}

      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
          {busy ? 'Uploading…' : 'Upload'}
        </button>
      </div>
    </Modal>
  );
}
