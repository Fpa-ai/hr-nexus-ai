import type { SessionTopic } from '@pulsefeedback/shared';

/** Mirrors the backend TopicDto (`title` is required and capped at 300 chars). */
export const MAX_TOPIC_TITLE = 300;

/** Re-number `order` 1..n, preserving array order. */
export function renumber(topics: SessionTopic[]): SessionTopic[] {
  return topics.map((t, i) => ({ ...t, order: i + 1 }));
}

/**
 * Topics as stored on the draft → editable list. Sorted by `order` (stable, so rows without one
 * keep their stored position) and renumbered. Never substitutes placeholders: an empty draft
 * yields an empty list.
 */
export function hydrateTopics(stored: SessionTopic[] | null | undefined): SessionTopic[] {
  if (!Array.isArray(stored)) return [];
  const indexed = stored.map((t, i) => ({ t, i }));
  indexed.sort((a, b) => (a.t.order ?? a.i + 1) - (b.t.order ?? b.i + 1) || a.i - b.i);
  return renumber(indexed.map(({ t }) => t));
}

/**
 * The exact list sent to `PATCH /api/sessions/:id`: titles trimmed/capped, blank rows dropped
 * (the API rejects an empty title only by way of the user's edit being lost, so we drop them
 * client-side), order renumbered. Everything else on the topic (id, responseType, …) is kept.
 */
export function serializeTopics(topics: SessionTopic[]): SessionTopic[] {
  return renumber(
    topics
      .map((t) => ({ ...t, title: t.title.trim().slice(0, MAX_TOPIC_TITLE) }))
      .filter((t) => t.title.length > 0),
  );
}

export function addTopic(topics: SessionTopic[], title: string, id: string): SessionTopic[] {
  const t = title.trim();
  if (!t) return topics;
  return renumber([...topics, { id, title: t.slice(0, MAX_TOPIC_TITLE), order: topics.length + 1 }]);
}

export function removeTopic(topics: SessionTopic[], id: string): SessionTopic[] {
  return renumber(topics.filter((t) => t.id !== id));
}

export function editTopic(topics: SessionTopic[], id: string, title: string): SessionTopic[] {
  return topics.map((t) => (t.id === id ? { ...t, title } : t));
}

export function moveTopic(topics: SessionTopic[], id: string, direction: -1 | 1): SessionTopic[] {
  const from = topics.findIndex((t) => t.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= topics.length) return topics;
  const next = [...topics];
  [next[from], next[to]] = [next[to], next[from]];
  return renumber(next);
}

/** Body for the draft PATCH: caller's extra fields plus the serialized topics. */
export function buildTopicsPatch<T extends Record<string, unknown>>(
  topics: SessionTopic[],
  extra: T,
): T & { topics: SessionTopic[] } {
  return { ...extra, topics: serializeTopics(topics) };
}
