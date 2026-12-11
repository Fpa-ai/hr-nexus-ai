import { describe, expect, it } from 'vitest';
import { MAX_BLOCKED_TOPICS, MAX_BLOCKED_TOPIC_LENGTH } from '@pulsefeedback/shared';
import {
  addBlockedTopic,
  blockedTopicsPatch,
  isAtBlockedTopicLimit,
  normalizeBlockedTopics,
  removeBlockedTopic,
} from './blocked-topics';

describe('blocked topics list', () => {
  it('adds subjects, trimming and ignoring blanks and case/punctuation duplicates', () => {
    let list: string[] = [];
    list = addBlockedTopic(list, '  Compensation ');
    list = addBlockedTopic(list, 'compensation');
    list = addBlockedTopic(list, 'COMPENSATION!');
    list = addBlockedTopic(list, '   ');
    list = addBlockedTopic(list, 'Union   organizing');
    expect(list).toEqual(['Compensation', 'Union organizing']);
  });

  it('removes a subject (case-insensitively) and keeps the rest in order', () => {
    const list = ['Compensation', 'Medical details', 'Rumours'];
    expect(removeBlockedTopic(list, 'medical DETAILS')).toEqual(['Compensation', 'Rumours']);
    expect(removeBlockedTopic(list, 'not there')).toEqual(list);
  });

  it('caps the count and the length like the API does', () => {
    const many = Array.from({ length: MAX_BLOCKED_TOPICS + 5 }, (_, i) => `subject ${i}`);
    expect(normalizeBlockedTopics(many)).toHaveLength(MAX_BLOCKED_TOPICS);
    expect(isAtBlockedTopicLimit(normalizeBlockedTopics(many))).toBe(true);
    expect(normalizeBlockedTopics(['x'.repeat(500)])[0]).toHaveLength(MAX_BLOCKED_TOPIC_LENGTH);
    // adding past the limit is a no-op
    const full = normalizeBlockedTopics(many);
    expect(addBlockedTopic(full, 'one more')).toEqual(full);
  });

  it('tolerates missing data from older drafts', () => {
    expect(normalizeBlockedTopics(undefined)).toEqual([]);
    expect(normalizeBlockedTopics(null)).toEqual([]);
  });
});

describe('blocked topics persist with the draft', () => {
  /** Stand-in for PATCH /api/sessions/:id: stores the body, returns the draft like the API. */
  function fakeApi() {
    let draft: { blockedTopics: string[] } = { blockedTopics: [] };
    return {
      patch(body: Record<string, unknown>) {
        const wire = JSON.parse(JSON.stringify(body)) as { blockedTopics?: string[] };
        if (wire.blockedTopics) draft = { blockedTopics: normalizeBlockedTopics(wire.blockedTopics) };
        return draft;
      },
      get: () => draft,
    };
  }

  it('Continue sends the list in the PATCH body and reopening the draft restores it', () => {
    const api = fakeApi();
    let list: string[] = [];
    list = addBlockedTopic(list, 'Compensation');
    list = addBlockedTopic(list, 'Union organizing');
    list = removeBlockedTopic(list, 'Compensation');
    list = addBlockedTopic(list, 'Medical details');

    const body = { title: 'T', ...blockedTopicsPatch(list) };
    expect(body.blockedTopics).toEqual(['Union organizing', 'Medical details']);

    const saved = api.patch(body);
    // reopening the draft: wizard state is initialised from session.blockedTopics
    expect(normalizeBlockedTopics(saved.blockedTopics)).toEqual(['Union organizing', 'Medical details']);
    expect(normalizeBlockedTopics(api.get().blockedTopics)).toEqual(list);
  });

  it('removing the last subject sends [] so the saved list is cleared', () => {
    const api = fakeApi();
    api.patch(blockedTopicsPatch(['x']));
    const saved = api.patch(blockedTopicsPatch(removeBlockedTopic(['x'], 'x')));
    expect(saved.blockedTopics).toEqual([]);
  });
});
