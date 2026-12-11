/** Max Knowledge Base collections a session can be scoped to (matches the API's ArrayMaxSize). */
export const MAX_KNOWLEDGE_COLLECTIONS = 6;

/** Toggle a collection in the selection, respecting the cap. Returns the same Set when nothing changes. */
export function toggleCollection(
  selected: ReadonlySet<string>,
  id: string,
  max = MAX_KNOWLEDGE_COLLECTIONS,
): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else if (next.size < max) next.add(id);
  return next.size === selected.size && [...next].every((x) => selected.has(x))
    ? (selected as Set<string>)
    : next;
}

/**
 * Drop saved selections that no longer exist in this org's collection list (deleted, or an id
 * that never belonged here), so the UI never counts, or sends, a collection it can't show.
 * Returns the same Set when nothing was pruned.
 */
export function pruneSelection(
  selected: ReadonlySet<string>,
  available: readonly { id: string }[],
): Set<string> {
  const ids = new Set(available.map((c) => c.id));
  const kept = [...selected].filter((id) => ids.has(id));
  return kept.length === selected.size ? (selected as Set<string>) : new Set(kept);
}
