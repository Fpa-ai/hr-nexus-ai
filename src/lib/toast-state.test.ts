import { describe, expect, it } from 'vitest';
import { MAX_TOASTS, pushToast, removeToast, type ToastItem } from './toast-state';

describe('toast state', () => {
  it('appends a toast', () => {
    const { list, id } = pushToast([], { kind: 'error', message: 'Nope' }, 1);
    expect(id).toBe(1);
    expect(list).toEqual([{ id: 1, kind: 'error', message: 'Nope' }]);
  });

  it('does not stack an identical visible toast (double-click on a failing action)', () => {
    const first = pushToast([], { kind: 'error', message: 'Nope' }, 1);
    const second = pushToast(first.list, { kind: 'error', message: 'Nope' }, 2);
    expect(second.list).toHaveLength(1);
    expect(second.id).toBe(1);
  });

  it('keeps a success and an error with the same text separate', () => {
    const a = pushToast([], { kind: 'error', message: 'Same' }, 1);
    const b = pushToast(a.list, { kind: 'success', message: 'Same' }, 2);
    expect(b.list).toHaveLength(2);
  });

  it(`caps the stack at ${MAX_TOASTS}, dropping the oldest`, () => {
    let list: ToastItem[] = [];
    for (let i = 1; i <= MAX_TOASTS + 2; i += 1) {
      list = pushToast(list, { kind: 'info', message: `m${i}` }, i).list;
    }
    expect(list).toHaveLength(MAX_TOASTS);
    expect(list[0].message).toBe('m3');
  });

  it('removes by id', () => {
    const { list } = pushToast([], { kind: 'info', message: 'a' }, 1);
    expect(removeToast(list, 1)).toEqual([]);
    expect(removeToast(list, 9)).toEqual(list);
  });
});
