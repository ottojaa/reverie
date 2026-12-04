// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRestoredScroll } from './useRestoredScroll';

const mocks = vi.hoisted(() => ({
    preview: null as { scrollTop: number } | null,
    entry: { scrollY: 480 } as { scrollY: number } | undefined,
    restoration: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
}));

vi.mock('@/lib/browse/dive/preview-context', () => ({ usePreview: () => mocks.preview }));
vi.mock('@/lib/ScrollContainerContext', () => ({ useScrollContainer: () => ({ current: null }) }));
vi.mock('@tanstack/react-router', () => ({
    useRouter: () => ({ state: { location: { state: { __TSR_key: 'k' } } }, subscribe: mocks.subscribe }),
    useElementScrollRestoration: (options: unknown) => {
        mocks.restoration(options);

        return mocks.entry;
    },
}));

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

let host: HTMLDivElement;
let root: Root;
let seen: Array<number | undefined>;

function Probe({ restore }: { restore: boolean }) {
    seen.push(useRestoredScroll(restore));

    return null;
}

const render = (restore: boolean) => act(async () => root.render(createElement(Probe, { restore })));

beforeEach(() => {
    mocks.preview = null;
    mocks.entry = { scrollY: 480 };
    mocks.restoration.mockClear();
    mocks.subscribe.mockClear();
    seen = [];
    host = document.createElement('div');
    root = createRoot(host);
});

afterEach(async () => {
    await act(async () => root.unmount());
});

describe('useRestoredScroll', () => {
    it("gives the router's remembered offset when restoring", async () => {
        await render(true);

        expect(seen.at(-1)).toBe(480);
    });

    it('gives nothing when it is not asked to restore', async () => {
        await render(false);

        expect(seen.at(-1)).toBeUndefined();
    });

    it("gives a preview's own offset, and reads nothing of the router's", async () => {
        mocks.preview = { scrollTop: 120 };

        await render(true);

        expect(seen.at(-1)).toBe(120);
        // The router's side effect (putting the offset back after the navigation) stays idle for a preview.
        expect(mocks.subscribe).not.toHaveBeenCalled();
    });

    it("gives a preview opened at the top its zero, not the router's offset", async () => {
        mocks.preview = { scrollTop: 0 };

        await render(true);

        expect(seen.at(-1)).toBe(0);
    });

    it('puts the offset back after the navigation it mounted in, once', async () => {
        await render(true);

        expect(mocks.subscribe).toHaveBeenCalledTimes(1);
        expect(mocks.subscribe).toHaveBeenCalledWith('onRendered', expect.any(Function));
    });
});
