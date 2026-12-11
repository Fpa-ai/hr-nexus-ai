'use client';

import { useEffect, useState } from 'react';
import type { WebApprovalType } from '@pulsefeedback/shared';
import type { KnowledgeWebApproval } from '@pulsefeedback/shared';
import { useHasPermission } from '@/lib/use-permissions';
import { createWebApproval, ingestWebPage, listWebApprovals, revokeWebApproval } from '@/lib/kb-api';
import { Modal } from '@/components/contacts/modal';
import { ConfirmDialog } from '@/components/contacts/confirm-dialog';
import { errorMessage, formatDateTime } from './kb-ui';

export function WebApprovalsPanel() {
  const canManage = useHasPermission('kb:web_manage');
  const canIngest = useHasPermission('kb:web_ingest');

  const [items, setItems] = useState<KnowledgeWebApproval[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<KnowledgeWebApproval | null>(null);

  async function load() {
    setError(null);
    try {
      setItems(await listWebApprovals());
    } catch (e) {
      setError(errorMessage(e, 'Failed to load approved web sources'));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl tracking-tight text-ink">Approved web sources</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Only URLs/domains approved here can ever be fetched for AI ingestion — HTTPS only, no
            exceptions.
          </p>
        </div>
        <div className="flex gap-2">
          {canIngest ? (
            <button type="button" className="btn btn-secondary" onClick={() => setIngesting(true)}>
              Ingest a page
            </button>
          ) : null}
          {canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
              Approve URL/domain
            </button>
          ) : null}
        </div>
      </div>

      {error ? <p className="rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-line bg-accent-soft px-4 py-2 text-sm">{notice}</p> : null}

      <div className="overflow-x-auto rounded-2xl border border-line bg-bg-elevated">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-info-soft/60 text-xs uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Value</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Created</th>
              {canManage ? <th className="px-4 py-3 text-right font-medium"><span className="sr-only">Actions</span></th> : null}
            </tr>
          </thead>
          <tbody>
            {items === null ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-ink-muted">Loading…</td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-ink-muted">
                  No approved web sources yet.
                </td>
              </tr>
            ) : (
              items.map((a) => (
                <tr key={a.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 capitalize text-ink">{a.type.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-ink-muted">{a.value}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs ${
                        a.status === 'active' ? 'bg-accent-soft text-accent' : 'bg-warn-soft text-ink'
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{formatDateTime(a.createdAt)}</td>
                  {canManage ? (
                    <td className="px-4 py-3 text-right">
                      {a.status === 'active' ? (
                        <button
                          type="button"
                          className="rounded-lg px-2 py-1 text-xs text-red-700 hover:bg-warn-soft"
                          onClick={() => setRevokeTarget(a)}
                        >
                          Revoke
                        </button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {adding ? (
        <AddApprovalModal
          onClose={() => setAdding(false)}
          onSubmit={async (type, value) => {
            await createWebApproval({ type, value });
            setAdding(false);
            setNotice(`Approved ${value}.`);
            await load();
          }}
        />
      ) : null}

      {ingesting ? (
        <IngestPageModal
          onClose={() => setIngesting(false)}
          onSubmit={async (url) => {
            const result = await ingestWebPage({ url });
            setIngesting(false);
            setNotice(
              result.duplicate
                ? 'This page was already ingested — opened the existing source.'
                : `Ingested "${result.source.title}". Review it under Sources.`,
            );
          }}
        />
      ) : null}

      {revokeTarget ? (
        <ConfirmDialog
          title="Revoke approval"
          message={
            <>
              Revoke approval for <strong className="text-ink">{revokeTarget.value}</strong>? Already-
              ingested pages are unaffected; future ingestion attempts for this entry will be blocked.
            </>
          }
          confirmLabel="Revoke"
          onConfirm={async () => {
            await revokeWebApproval(revokeTarget.id);
            setRevokeTarget(null);
            setNotice(`Revoked ${revokeTarget.value}.`);
            await load();
          }}
          onClose={() => setRevokeTarget(null)}
        />
      ) : null}
    </div>
  );
}

function AddApprovalModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (type: WebApprovalType, value: string) => Promise<void>;
}) {
  const [type, setType] = useState<WebApprovalType>('exact_url');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(type, value.trim());
    } catch (e) {
      setError(errorMessage(e, 'Failed to approve'));
      setBusy(false);
    }
  }

  return (
    <Modal title="Approve a URL or domain" onClose={onClose} locked={busy}>
      <div className="mt-4 flex flex-col gap-3">
        <label className="text-sm">
          <span className="text-ink-muted">Type</span>
          <select
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
            value={type}
            onChange={(e) => setType(e.target.value as WebApprovalType)}
          >
            <option value="exact_url">Exact URL (only this one page)</option>
            <option value="domain">Domain (any page on this exact origin)</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="text-ink-muted">HTTPS URL</span>
          <input
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
            placeholder="https://example.com/policy"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={2000}
          />
        </label>
      </div>
      {error ? <p className="mt-3 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || !value.trim()}>
          {busy ? 'Saving…' : 'Approve'}
        </button>
      </div>
    </Modal>
  );
}

function IngestPageModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (url: string) => Promise<void>;
}) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(url.trim());
    } catch (e) {
      setError(errorMessage(e, 'Ingestion failed'));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Ingest an approved page"
      description="The URL must match an active approval entry exactly, or its approved domain."
      onClose={onClose}
      locked={busy}
    >
      <div className="mt-4">
        <label className="text-sm">
          <span className="text-ink-muted">HTTPS URL</span>
          <input
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm"
            placeholder="https://example.com/policy"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            maxLength={2000}
          />
        </label>
      </div>
      {error ? <p className="mt-3 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">{error}</p> : null}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || !url.trim()}>
          {busy ? 'Ingesting…' : 'Ingest'}
        </button>
      </div>
    </Modal>
  );
}
