// @vitest-environment jsdom
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, settle } from '../../testing/render';
import { noteShown, noteStepped, takeShown } from './memory.js';
import type { StepSource } from './sources.js';
import { StepList } from './StepList';

const router = vi.hoisted(() => ({
    state: { location: { state: { __TSR_key: 'entry-1' } } },
    subscribe: vi.fn(() => () => {}),
}));

vi.mock('@tanstack/react-router', () => ({ useRouter: () => router }));

const sourceA: StepSource = { kind: 'ids', ids: ['a', 'b', 'c'] };
const sourceB: StepSource = { kind: 'ids', ids: ['x', 'y'] };

function listOf(source: StepSource, onReturn: (id: string, moved: boolean) => boolean) {
    return createElement(StepList, { source, onReturn }, null);
}

beforeEach(() => {
    takeShown('entry-1', JSON.stringify(sourceA));
    takeShown('entry-1', JSON.stringify(sourceB));
});

describe('StepList return', () => {
    it('shows the item last seen once, and does not show it again when the source changes under the page', async () => {
        const onReturn = vi.fn(() => true);

        noteShown('entry-1', JSON.stringify(sourceA), 'b');
        noteStepped();

        const view = mount(listOf(sourceA, onReturn));

        // The router never says it rendered in the test; the list goes on by itself after its wait.
        await settle(600);

        expect(onReturn).toHaveBeenCalledTimes(1);
        expect(onReturn).toHaveBeenCalledWith('b', true);

        await view.render(listOf(sourceB, onReturn));
        await settle(600);

        expect(onReturn).toHaveBeenCalledTimes(1);

        view.unmount();
    });

    it('takes nothing for a plain open and back', async () => {
        const onReturn = vi.fn(() => true);

        noteShown('entry-1', JSON.stringify(sourceA), 'b');

        const view = mount(listOf(sourceA, onReturn));

        await settle(600);

        expect(onReturn).not.toHaveBeenCalled();

        view.unmount();
    });
});
