// @vitest-environment jsdom
import { SelectionProvider, useSelection } from '@/lib/selection';
import type { Document } from '@reverie/shared';
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findByText, mount, press, settle } from '../../../testing/render';
import { DocumentMenuHost } from './DocumentMenuHost';

const starred = vi.hoisted(() => new Set<string>());

// The favourite entry's label follows the starred state of every target, as the real hook's does.
vi.mock('@/lib/api/favourites', () => ({
    useFavouriteAction: (targets: { id: string }[]) => ({
        label: targets.every((target) => starred.has(target.id)) ? 'Remove from favourites' : 'Add to favourites',
        isStarred: false,
        toggle: () => {},
    }),
}));
vi.mock('@/lib/hooks/useConfirmedDelete', () => ({ useConfirmedDelete: () => () => {} }));
vi.mock('@/lib/downloadDocument', () => ({ downloadDocument: () => {} }));
vi.mock('./RenameDialog', () => ({
    RenameDialog: ({ document }: { document: { id: string } }) => createElement('div', { 'data-testid': 'rename' }, document.id),
}));
vi.mock('./MoveToFolderDialog', () => ({
    MoveToFolderDialog: ({ documentIds }: { documentIds: string[] }) => createElement('div', { 'data-testid': 'move' }, documentIds.join(',')),
}));

const documents = ['a', 'b', 'c'].map((id) => ({ id, original_filename: id + '.txt', mime_type: 'text/plain' }) as Document);

let selection: ReturnType<typeof useSelection>;

function Spy() {
    selection = useSelection();

    return null;
}

function Page() {
    return createElement(
        SelectionProvider,
        null,
        createElement(Spy),
        createElement(
            DocumentMenuHost,
            { documents },
            createElement(
                'div',
                { 'data-testid': 'grid' },
                ...documents.map((d) =>
                    createElement('div', { key: d.id, 'data-document-card': d.id, 'data-testid': 'tile-' + d.id }, createElement('a', { href: '#' }, d.id)),
                ),
            ),
        ),
    );
}

let view: ReturnType<typeof mount>;

const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;

/** A right-click: the press (which a real browser sends first) and then the `contextmenu` event. */
async function rightClick(target: Element) {
    const init = { bubbles: true, cancelable: true, button: 2, clientX: 10, clientY: 10 };

    await act(async () => {
        target.dispatchEvent(new MouseEvent('pointerdown', init));
        target.dispatchEvent(new MouseEvent('contextmenu', init));
    });
    await settle();
}

async function choose(label: string) {
    await press(findByText('[role="menuitem"]', label));
}

function mountPage(): void {
    view = mount(createElement(Page));
}

afterEach(() => {
    view.unmount();
    starred.clear();
    document.body.innerHTML = '';
});

describe('the menu host', () => {
    it('opens the menu for the tile that was right-clicked, with all five entries', async () => {
        mountPage();

        await rightClick(byId('tile-b').querySelector('a')!);

        const labels = Array.from(document.querySelectorAll('[role="menuitem"]')).map((item) => item.textContent);

        expect(labels).toEqual(['Download', 'Rename', 'Move to…', 'Add to favourites', 'Delete']);

        await choose('Rename');

        expect(byId('rename').textContent).toBe('b');
        // The first test of the file loads the menu code, which on a busy machine takes longer than the default 5 s; a timeout here would unmount the page under the tests after it.
    }, 30_000);

    it('acts on the whole selection when the tile is in it, and on the tile alone when it is not', async () => {
        mountPage();
        act(() => selection.selectAll(['a', 'b']));

        await rightClick(byId('tile-b'));
        await choose('Move to…');

        expect(byId('move').textContent).toBe('a,b');

        view.unmount();
        mountPage();
        act(() => selection.selectAll(['a', 'b']));

        await rightClick(byId('tile-c'));
        await choose('Move to…');

        expect(byId('move').textContent).toBe('c');
    });

    it('follows the selection while the menu is open, and a tile that is pressed next', async () => {
        starred.add('a');
        mountPage();

        // Opened on a, which is starred and alone: the entry removes.
        await rightClick(byId('tile-a'));

        expect(findByText('[role="menuitem"]', 'favourites')?.textContent).toBe('Remove from favourites');

        // a joins b (not starred) in the selection: the entry now speaks for both, so it adds.
        act(() => selection.selectAll(['a', 'b']));
        await settle();

        expect(findByText('[role="menuitem"]', 'favourites')?.textContent).toBe('Add to favourites');

        await choose('Move to…');

        expect(byId('move').textContent).toBe('a,b');
    });

    it('opens on another tile afterwards with that tile as its target', async () => {
        starred.add('a');
        mountPage();

        await rightClick(byId('tile-a'));
        await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        await settle();
        await rightClick(byId('tile-c'));

        expect(findByText('[role="menuitem"]', 'favourites')?.textContent).toBe('Add to favourites');

        await choose('Rename');

        expect(byId('rename').textContent).toBe('c');
    });

    it('does not open between the tiles, and leaves the browser its own menu there', async () => {
        mountPage();

        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });

        await act(async () => void byId('grid').dispatchEvent(event));
        await settle();

        expect(document.querySelector('[role="menu"]')).toBeNull();
        expect(event.defaultPrevented).toBe(false);
    });
});
