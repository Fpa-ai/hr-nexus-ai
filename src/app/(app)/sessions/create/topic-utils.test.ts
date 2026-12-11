import { describe, expect, it, vi } from 'vitest';
import type { SessionTopic } from '@pulsefeedback/shared';
import {
  addTopic,
  buildTopicsPatch,
  editTopic,
  hydrateTopics,
  moveTopic,
  removeTopic,
  serializeTopics,
} from './topic-utils';

const t = (id: string, title: string, order = 0): SessionTopic => ({ id, title, order });

const generated: SessionTopic[] = [
  t('a', 'How clear are your goals?', 1),
  t('b', 'What blocks your work?', 2),
  t('c', 'How supported do you feel?', 3),
];

/** Stand-in for apiFetch + the backend: stores what PATCH receives, returns the draft. */
function fakeDraftApi() {
  let draft: { topics: SessionTopic[] } = { topics: [] };
  const patch = vi.fn(async (body: Record<string, unknown>) => {
    const wire = JSON.parse(JSON.stringify(body)) as { topics?: SessionTopic[] };
    if (wire.topics) draft = { topics: wire.topics };
    return draft;
  });
  return { patch, get: () => draft };
}

describe('Describe → Verify persistence', () => {
  it('serializes generated topics into the PATCH payload and hydrates Verify with the same list', async () => {
    const api = fakeDraftApi();
    const saved = await api.patch(buildTopicsPatch(generated, { goalPrompt: 'g', title: 'T' }));
    const body = api.patch.mock.calls[0][0] as { topics: SessionTopic[]; goalPrompt: string };
    expect(body.goalPrompt).toBe('g');
    expect(body.topics).toEqual(generated);
    // Verify mounts from the returned/reloaded draft — same topics, same order, no placeholders.
    expect(hydrateTopics(saved.topics)).toEqual(generated);
    expect(hydrateTopics(api.get().topics).map((x) => x.title)).toEqual(
      generated.map((x) => x.title),
    );
  });

  it('keeps Describe edits (blank rows dropped, titles trimmed, order renumbered)', () => {
    const edited = editTopic(generated, 'b', '  What slows you down?  ');
    const withBlank = editTopic(edited, 'c', '   ');
    expect(serializeTopics(withBlank)).toEqual([
      t('a', 'How clear are your goals?', 1),
      t('b', 'What slows you down?', 2),
    ]);
  });

  it('hydrate sorts by order and never invents topics for an empty draft', () => {
    expect(hydrateTopics([t('x', 'second', 2), t('y', 'first', 1)]).map((x) => x.id)).toEqual([
      'y',
      'x',
    ]);
    expect(hydrateTopics([])).toEqual([]);
    expect(hydrateTopics(undefined)).toEqual([]);
  });

  it('preserves survey fields through serialization', () => {
    const q: SessionTopic = {
      id: 'q',
      title: 'Rate it',
      order: 1,
      responseType: 'scale',
      options: ['Low', 'High'],
    };
    expect(serializeTopics([q])).toEqual([q]);
  });
});

describe('Verify edits are sent via PATCH', () => {
  it('edit, add, remove and reorder each yield the updated list in the PATCH body', async () => {
    const api = fakeDraftApi();
    let list = hydrateTopics(generated);

    list = editTopic(list, 'a', 'Edited goal question');
    list = addTopic(list, '  New question  ', 'd');
    list = removeTopic(list, 'b');
    list = moveTopic(list, 'd', -1);

    await api.patch(buildTopicsPatch(list, { title: 'T' }));
    const sent = (api.patch.mock.calls[0][0] as { topics: SessionTopic[] }).topics;
    expect(sent.map((x) => [x.id, x.title, x.order])).toEqual([
      ['a', 'Edited goal question', 1],
      ['d', 'New question', 2],
      ['c', 'How supported do you feel?', 3],
    ]);
    expect(hydrateTopics(api.get().topics)).toEqual(sent);
  });

  it('moveTopic is a no-op at the edges; addTopic ignores blank input', () => {
    expect(moveTopic(generated, 'a', -1)).toBe(generated);
    expect(moveTopic(generated, 'c', 1)).toBe(generated);
    expect(addTopic(generated, '   ', 'z')).toBe(generated);
  });
});
