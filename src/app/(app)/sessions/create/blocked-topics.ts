import { MAX_BLOCKED_TOPICS, MAX_BLOCKED_TOPIC_LENGTH } from '@pulsefeedback/shared';

/** Same key the API uses to dedupe: case-insensitive, punctuation-insensitive. */
function keyOf(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Mirror of the API's normalization (trim, collapse spaces, cap length, drop blanks and
 * case-insensitive duplicates, cap count) so the list on screen is exactly what gets saved.
 */
export function normalizeBlockedTopics(input: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input ?? []) {
    if (typeof raw !== 'string') continue;
    const value = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_BLOCKED_TOPIC_LENGTH).trim();
    const key = keyOf(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= MAX_BLOCKED_TOPICS) break;
  }
  return out;
}

/** Add a subject (no-op for blanks, duplicates, or when the cap is reached). */
export function addBlockedTopic(list: readonly string[], raw: string): string[] {
  return normalizeBlockedTopics([...list, raw]);
}

export function removeBlockedTopic(list: readonly string[], topic: string): string[] {
  const key = keyOf(topic);
  return list.filter((t) => keyOf(t) !== key);
}

export function isAtBlockedTopicLimit(list: readonly string[]): boolean {
  return list.length >= MAX_BLOCKED_TOPICS;
}

/** Fields to merge into a draft PATCH / AI call so blockedTopics always travels together. */
export function blockedTopicsPatch(list: readonly string[]): { blockedTopics: string[] } {
  return { blockedTopics: normalizeBlockedTopics(list) };
}
