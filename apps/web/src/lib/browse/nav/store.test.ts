import { describe, expect, it, vi } from 'vitest';
import { createNavStore } from './store.js';

describe('nav store', () => {
    it('tells only the item the ring leaves and the one it lands on', () => {
        const store = createNavStore();
        const a = vi.fn();
        const b = vi.fn();
        const c = vi.fn();
        store.subscribe('a', a);
        store.subscribe('b', b);
        store.subscribe('c', c);

        store.show('a', 10);
        expect([a.mock.calls.length, b.mock.calls.length, c.mock.calls.length]).toEqual([1, 0, 0]);

        store.show('b', 10);
        expect([a.mock.calls.length, b.mock.calls.length, c.mock.calls.length]).toEqual([2, 1, 0]);
        expect(store.isRing('b')).toBe(true);
        expect(store.isRing('a')).toBe(false);
    });

    it('hides the ring but remembers the item, and stops telling after unsubscribe', () => {
        const store = createNavStore();
        const a = vi.fn();
        const stop = store.subscribe('a', a);
        store.show('a', 5);
        store.hide();

        expect(store.isRing('a')).toBe(false);
        expect(store.get().key).toBe('a');
        expect(a).toHaveBeenCalledTimes(2);

        stop();
        store.show('a', 5);
        expect(a).toHaveBeenCalledTimes(2);
    });

    it('does not notify when hiding a ring that is not showing', () => {
        const store = createNavStore();
        const a = vi.fn();
        store.subscribe('a', a);
        store.hide();
        expect(a).not.toHaveBeenCalled();
    });
});
