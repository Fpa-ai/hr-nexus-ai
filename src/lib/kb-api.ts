import type {
  CreateKnowledgeCollectionInput,
  CreateWebApprovalInput,
  IngestApprovedWebPageInput,
  KbSurface,
  KnowledgeAuditEvent,
  KnowledgeChunk,
  KnowledgeCollectionRecord,
  KnowledgeFeedback,
  KnowledgeSource,
  KnowledgeWebApproval,
  ResolveKnowledgeFeedbackInput,
  SupersedeKnowledgeSourceInput,
  SubmitKnowledgeFeedbackInput,
  UpdateKnowledgeCollectionInput,
  UpdateKnowledgeSourceInput,
} from '@pulsefeedback/shared';
import { apiFetch, getAccessToken } from './api';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/**
 * Every list/detail/mutation endpoint under /api/knowledge/* returns its
 * payload directly (a bare array, or the entity itself) — never wrapped in
 * an `{ items: [...] }` envelope, even though some shared types (e.g.
 * KnowledgeSourceListResponse) describe that shape. Confirmed by reading
 * the backend's controllers/services directly rather than assuming the
 * shared type matches reality; this file's return types follow the real
 * responses, not those unused wrapper types.
 */

// ---------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------

export function listSources(filter: {
  status?: string;
  surface?: KbSurface;
  reviewOverdue?: boolean;
} = {}): Promise<KnowledgeSource[]> {
  const qs = new URLSearchParams();
  if (filter.status) qs.set('status', filter.status);
  if (filter.surface) qs.set('surface', filter.surface);
  if (filter.reviewOverdue) qs.set('reviewOverdue', 'true');
  const q = qs.toString();
  return apiFetch<KnowledgeSource[]>(`/api/knowledge/sources${q ? `?${q}` : ''}`);
}

export function getSource(id: string): Promise<KnowledgeSource> {
  return apiFetch<KnowledgeSource>(`/api/knowledge/sources/${id}`);
}

export function listChunks(id: string): Promise<KnowledgeChunk[]> {
  return apiFetch<KnowledgeChunk[]>(`/api/knowledge/sources/${id}/chunks`);
}

export function getAuditLog(id: string): Promise<KnowledgeAuditEvent[]> {
  return apiFetch<KnowledgeAuditEvent[]>(`/api/knowledge/sources/${id}/audit`);
}

export type UploadSourceMetadata = {
  title?: string;
  description?: string;
};

/**
 * File upload bypasses apiFetch's JSON helper: the request body is
 * FormData, and the browser must set its own multipart Content-Type
 * (with boundary) — apiFetch would otherwise overwrite it with
 * application/json. Follows the same manual-fetch pattern the dashboard
 * already uses for CSV export (contacts/page.tsx's onExport).
 *
 * Deliberately sends only title/description alongside the file — every
 * other field (surfaces, category, accessRoleIds, owner, effective/expiry/
 * review dates) is applied via a follow-up updateSource() PATCH call
 * (plain JSON), avoiding any multipart array-encoding ambiguity for
 * surfaces[]/accessRoleIds[].
 */
export async function uploadSource(
  file: File,
  meta: UploadSourceMetadata,
): Promise<{ source: KnowledgeSource; duplicate: boolean }> {
  const token = await getAccessToken();
  const form = new FormData();
  form.append('file', file);
  if (meta.title) form.append('title', meta.title);
  if (meta.description) form.append('description', meta.description);

  const res = await fetch(`${API}/api/knowledge/sources`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Upload failed (${res.status})`);
  }
  return res.json();
}

export function ingestWebPage(dto: IngestApprovedWebPageInput): Promise<{
  source: KnowledgeSource;
  duplicate: boolean;
}> {
  return apiFetch(`/api/knowledge/sources/web-ingest`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });
}

export function updateSource(id: string, dto: UpdateKnowledgeSourceInput): Promise<KnowledgeSource> {
  return apiFetch<KnowledgeSource>(`/api/knowledge/sources/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });
}

export function publishSource(id: string): Promise<KnowledgeSource> {
  return apiFetch<KnowledgeSource>(`/api/knowledge/sources/${id}/publish`, { method: 'POST' });
}

export function archiveSource(id: string): Promise<KnowledgeSource> {
  return apiFetch<KnowledgeSource>(`/api/knowledge/sources/${id}/archive`, { method: 'POST' });
}

export function supersedeSource(
  id: string,
  dto: SupersedeKnowledgeSourceInput,
): Promise<KnowledgeSource> {
  return apiFetch<KnowledgeSource>(`/api/knowledge/sources/${id}/supersede`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });
}

export function reprocessSource(id: string): Promise<KnowledgeSource> {
  return apiFetch<KnowledgeSource>(`/api/knowledge/sources/${id}/reprocess`, { method: 'POST' });
}

export function reindexEmbeddings(id: string): Promise<KnowledgeSource> {
  return apiFetch<KnowledgeSource>(`/api/knowledge/sources/${id}/reindex-embeddings`, {
    method: 'POST',
  });
}

/** Deletion is explicit/irreversible; the caller must pass confirm:true (see shared DeleteKnowledgeSourceInput doc). */
export function deleteSource(id: string): Promise<KnowledgeSource> {
  return apiFetch<KnowledgeSource>(`/api/knowledge/sources/${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ confirm: true }),
  });
}

// ---------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------

export function listCollections(): Promise<KnowledgeCollectionRecord[]> {
  return apiFetch<KnowledgeCollectionRecord[]>(`/api/knowledge/collections`);
}

export function createCollection(
  dto: CreateKnowledgeCollectionInput,
): Promise<KnowledgeCollectionRecord> {
  return apiFetch<KnowledgeCollectionRecord>(`/api/knowledge/collections`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });
}

export function updateCollection(
  id: string,
  dto: UpdateKnowledgeCollectionInput,
): Promise<KnowledgeCollectionRecord> {
  return apiFetch<KnowledgeCollectionRecord>(`/api/knowledge/collections/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });
}

export function archiveCollection(id: string): Promise<KnowledgeCollectionRecord> {
  return apiFetch<KnowledgeCollectionRecord>(`/api/knowledge/collections/${id}/archive`, {
    method: 'POST',
  });
}

// ---------------------------------------------------------------------
// Web approvals
// ---------------------------------------------------------------------

export function listWebApprovals(): Promise<KnowledgeWebApproval[]> {
  return apiFetch<KnowledgeWebApproval[]>(`/api/knowledge/web-approvals`);
}

export function createWebApproval(dto: CreateWebApprovalInput): Promise<KnowledgeWebApproval> {
  return apiFetch<KnowledgeWebApproval>(`/api/knowledge/web-approvals`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });
}

export function revokeWebApproval(id: string): Promise<KnowledgeWebApproval> {
  return apiFetch<KnowledgeWebApproval>(`/api/knowledge/web-approvals/${id}`, { method: 'DELETE' });
}

// ---------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------

export function listFeedback(filter: { status?: string } = {}): Promise<KnowledgeFeedback[]> {
  const qs = new URLSearchParams();
  if (filter.status) qs.set('status', filter.status);
  const q = qs.toString();
  return apiFetch<KnowledgeFeedback[]>(`/api/knowledge/feedback${q ? `?${q}` : ''}`);
}

export function submitFeedback(dto: SubmitKnowledgeFeedbackInput): Promise<KnowledgeFeedback> {
  return apiFetch<KnowledgeFeedback>(`/api/knowledge/feedback`, {
    method: 'POST',
    body: JSON.stringify(dto),
  });
}

export function resolveFeedback(
  id: string,
  dto: ResolveKnowledgeFeedbackInput,
): Promise<KnowledgeFeedback> {
  return apiFetch<KnowledgeFeedback>(`/api/knowledge/feedback/${id}/resolve`, {
    method: 'PATCH',
    body: JSON.stringify(dto),
  });
}
