import { describe, expect, it } from 'vitest';
import { boardState } from './campaign-board';

describe('boardState', () => {
  it('is loading while the first request is in flight', () => {
    expect(boardState({ loading: true, hasData: false, total: 0 })).toBe('loading');
  });

  it('is an error — never empty — when the first request failed', () => {
    expect(boardState({ loading: false, hasData: false, total: 0 })).toBe('error');
  });

  it('is empty only for a successful response with zero programs', () => {
    expect(boardState({ loading: false, hasData: true, total: 0 })).toBe('empty');
  });

  it('does not flash the empty state while a refresh is running', () => {
    expect(boardState({ loading: true, hasData: true, total: 0 })).toBe('loading');
  });

  it('is ready when there are programs, including during a refresh or after a failed refresh', () => {
    expect(boardState({ loading: false, hasData: true, total: 3 })).toBe('ready');
    expect(boardState({ loading: true, hasData: true, total: 3 })).toBe('ready');
  });
});
