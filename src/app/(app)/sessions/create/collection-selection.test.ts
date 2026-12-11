import { describe, expect, it } from 'vitest';
import { MAX_KNOWLEDGE_COLLECTIONS, pruneSelection, toggleCollection } from './collection-selection';

describe('toggleCollection', () => {
  it('adds and removes ids', () => {
    const a = toggleCollection(new Set(), 'a');
    expect([...a]).toEqual(['a']);
    expect([...toggleCollection(a, 'a')]).toEqual([]);
  });

  it('stops adding at the cap but still allows removing', () => {
    const full = new Set(Array.from({ length: MAX_KNOWLEDGE_COLLECTIONS }, (_, i) => `c${i}`));
    expect(toggleCollection(full, 'extra')).toBe(full);
    expect(toggleCollection(full, 'c0').size).toBe(MAX_KNOWLEDGE_COLLECTIONS - 1);
  });
});

describe('pruneSelection (restoring a saved draft)', () => {
  const available = [{ id: 'a' }, { id: 'b' }];

  it('keeps saved ids that exist in this org', () => {
    const saved = new Set(['a', 'b']);
    expect(pruneSelection(saved, available)).toBe(saved);
  });

  it('drops deleted / foreign ids so they are not counted or re-sent', () => {
    expect([...pruneSelection(new Set(['a', 'gone', 'other-org']), available)]).toEqual(['a']);
  });

  it('prunes to empty (unscoped) when none of the saved ids exist', () => {
    expect(pruneSelection(new Set(['x']), available).size).toBe(0);
  });

  it('with an empty collection list everything saved is dropped', () => {
    expect(pruneSelection(new Set(['a']), []).size).toBe(0);
  });
});
