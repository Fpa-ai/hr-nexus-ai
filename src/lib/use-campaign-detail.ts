'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CampaignDetail } from '@pulsefeedback/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { useHasPermission } from '@/lib/use-permissions';

export const CAMPAIGN_READ_DENIED = "You don't have permission to view programs.";

/**
 * Loads GET /api/campaigns/:id (org-scoped, campaigns:read) fresh on mount and on `reload`.
 * Nothing is cached across navigations, so reopening a page always reflects current sessions.
 */
export function useCampaignDetail(campaignId: string | undefined) {
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // UX only: the API enforces campaigns:read itself and answers 403 without it.
  const canRead = useHasPermission('campaigns:read');

  const reload = useCallback(async () => {
    if (!campaignId) return;
    if (!canRead) {
      setDetail(null);
      setError(CAMPAIGN_READ_DENIED);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setDetail(await apiFetch<CampaignDetail>(`/api/campaigns/${encodeURIComponent(campaignId)}`));
    } catch (e) {
      setDetail(null);
      setError(
        e instanceof ApiError && e.status === 403
          ? CAMPAIGN_READ_DENIED
          : e instanceof Error
            ? e.message
            : 'Failed to load campaign',
      );
    } finally {
      setLoading(false);
    }
  }, [campaignId, canRead]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { detail, loading, error, reload, setDetail };
}
