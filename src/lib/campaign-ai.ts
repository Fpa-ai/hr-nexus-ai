import type { DraftMasterPromptInput, DraftMasterPromptResult } from '@pulsefeedback/shared';
import { ApiError, apiFetch } from '@/lib/api';

/**
 * Client for the Master Prompt builder of a Linked program. The call goes to the authenticated
 * campaign endpoint, which holds any AI key and applies the caller's org guardrails; nothing here
 * talks to an AI provider directly.
 */
export function requestMasterPrompt(input: DraftMasterPromptInput): Promise<DraftMasterPromptResult> {
  return apiFetch<DraftMasterPromptResult>('/api/campaigns/ai/master-prompt', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** A readable reason for a failed AI call (ApiError messages already come from the server). */
export function aiErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** POST /campaigns/ai/step-name (types are local; the endpoint is not part of @pulsefeedback/shared). */
export interface DraftStepNameInput {
  masterPrompt?: string | null;
  description?: string | null;
  title?: string | null;
  objective?: string | null;
  /** The name currently in the box, so the replacement differs from it. */
  previousName?: string | null;
  sessionType?: 'one_on_one' | 'survey';
}

export interface DraftStepNameResult {
  name: string;
  /** `heuristic` = built-in assistant (no AI model configured, or the provider failed). */
  source: 'openai' | 'heuristic';
}

export async function requestStepName(input: DraftStepNameInput): Promise<DraftStepNameResult> {
  try {
    return await apiFetch<DraftStepNameResult>('/api/campaigns/ai/step-name', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  } catch (err) {
    // An API that predates the step-name route (404) still has the Master Prompt route, which also
    // proposes a Step 1 name. Use that so the button works either way; any other failure is real.
    if (!(err instanceof ApiError) || err.status !== 404) throw err;
    const text = (input.masterPrompt || input.description || input.objective || '').trim().slice(0, 4000);
    if (!text) throw err;
    const res = await requestMasterPrompt({
      description: text,
      title: input.title ?? null,
      objective: input.objective ?? null,
      sessionType: input.sessionType,
    });
    const name = res.suggestedStepTitle?.trim();
    if (!name) throw new Error('AI could not suggest a name. Please try again or type one.');
    return { name, source: res.source };
  }
}
