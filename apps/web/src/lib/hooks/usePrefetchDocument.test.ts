// @vitest-environment jsdom
import type { Document } from '@reverie/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../testing/render';

const router = vi.hoisted(() => ({ preloadRoute: vi.fn<() => Promise<void>>() }));

vi.mock('@tanstack/react-router', () => ({ useRouter: () => router }));

const doc = { id: 'doc-1', mime_type: 'text/plain', file_url: null } as unknown as Document;

/** Mounts the hook on a fresh copy of the module (the "route is preloaded" flag lives in it) and gives back what it returns. */
async function mountWarmers() {
    vi.resetModules();

    const { usePrefetchDocument } = await import('./usePrefetchDocument');
    const warmers: { current?: ReturnType<typeof usePrefetchDocument> } = {};

    function Probe() {
        warmers.current = usePrefetchDocument(doc);

        return null;
    }

    mount(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Probe)));

    return warmers.current!;
}

beforeEach(() => router.preloadRoute.mockReset());

describe('preloading the document page', () => {
    it('asks the router once, however many tiles are hovered', async () => {
        router.preloadRoute.mockResolvedValue();

        const { preloadRoute } = await mountWarmers();

        preloadRoute();
        preloadRoute();

        expect(router.preloadRoute).toHaveBeenCalledTimes(1);
    });

    it('tries again on the next hover when the first preload failed', async () => {
        router.preloadRoute.mockRejectedValueOnce(new Error('chunk fetch failed')).mockResolvedValue();

        const { preloadRoute } = await mountWarmers();

        preloadRoute();
        await Promise.resolve();
        await Promise.resolve();
        preloadRoute();

        expect(router.preloadRoute).toHaveBeenCalledTimes(2);
    });
});
