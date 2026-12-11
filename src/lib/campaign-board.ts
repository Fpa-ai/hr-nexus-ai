export type BoardState = 'loading' | 'error' | 'empty' | 'ready';

/**
 * What the board body should show.
 *  - 'loading': a request is in flight and there is nothing trustworthy to show yet.
 *  - 'error':   the request failed and nothing has ever loaded — never shown as "empty", offer a retry.
 *  - 'empty':   a successful response that genuinely contained no programs.
 *  - 'ready':   there are programs to show (a later failed refresh keeps them on screen).
 * `hasData` means a response has been received at least once — not that it contained programs.
 */
export function boardState(input: { loading: boolean; hasData: boolean; total: number }): BoardState {
  if (!input.hasData) return input.loading ? 'loading' : 'error';
  if (input.total > 0) return 'ready';
  // Empty so far: while a refresh is running, don't flash "no programs" if one is about to appear.
  return input.loading ? 'loading' : 'empty';
}
