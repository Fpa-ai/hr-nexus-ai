import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MAX_BLOCKED_TOPICS } from '@pulsefeedback/shared';
import { BlockedTopicsInput } from './blocked-topics-input';

const render = (value: string[], extra: Partial<Parameters<typeof BlockedTopicsInput>[0]> = {}) =>
  renderToStaticMarkup(<BlockedTopicsInput value={value} onChange={vi.fn()} {...extra} />);

describe('<BlockedTopicsInput />', () => {
  it('shows the guardrail heading and an empty state', () => {
    const html = render([]);
    expect(html).toContain('Blocked topics (guardrail)');
    expect(html).toContain('None yet');
    expect(html).not.toContain('Remove blocked topic');
  });

  it('restores saved subjects as chips with a remove control each (draft reopened)', () => {
    const html = render(['Compensation', 'Union organizing']);
    expect(html).toContain('Compensation');
    expect(html).toContain('Union organizing');
    expect(html).toContain('aria-label="Remove blocked topic Compensation"');
    expect(html).toContain('aria-label="Remove blocked topic Union organizing"');
    expect(html).toContain('2 blocked');
    expect(html).not.toContain('None yet');
  });

  it('uses the wizard design tokens', () => {
    const html = render(['Compensation']);
    expect(html).toContain('bg-bg-elevated');
    expect(html).toContain('border-line');
    expect(html).toContain('rounded-xl');
  });

  it('disables adding at the limit and while saving', () => {
    const full = Array.from({ length: MAX_BLOCKED_TOPICS }, (_, i) => `subject ${i}`);
    expect(render(full)).toContain(`Limit of ${MAX_BLOCKED_TOPICS} reached`);
    const saving = render(['a'], { disabled: true });
    expect(saving).toMatch(/aria-label="Remove blocked topic a"[^>]*disabled|disabled=""[^>]*aria-label="Remove blocked topic a"/);
  });
});
