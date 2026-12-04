// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { toTestFolder } from '../../testing/folders';
import { mount, waitFor } from '../../testing/render';
import { FolderContextMenu } from './FolderRowMenu';

const actions = {
    onNewFolder: vi.fn(),
    onEdit: vi.fn(),
    onTogglePrivate: vi.fn(),
    onDelete: vi.fn(),
    isFavourite: vi.fn(() => false),
    onToggleFavourite: vi.fn(),
};

/** The menu's entries, once the menu is drawn. */
function drawnItems() {
    return waitFor(() => {
        const items = [...document.querySelectorAll('[role="menuitem"]')];

        if (items.length === 0) throw new Error('The menu is not drawn yet');

        return items;
    });
}

/** The row menu's entries for a folder, as a right click shows them. */
async function openMenu(folder: ReturnType<typeof toTestFolder>) {
    const view = mount(createElement(FolderContextMenu, { folder, actions, children: createElement('div', { id: 'row' }, folder.name) }));

    document.getElementById('row')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    const entries = (await drawnItems()).map((item) => ({ label: item.textContent, isDisabled: item.hasAttribute('data-disabled') }));
    view.unmount();

    return entries;
}

describe('the row menu of a private folder', () => {
    it('does not offer to make public a folder that a private folder above keeps private', async () => {
        const entries = await openMenu(toTestFolder('statements', { is_private: true, lock_id: 'taxes' }));

        expect(entries).toContainEqual({ label: 'Private (inherited)', isDisabled: true });
        expect(entries.map((entry) => entry.label)).not.toContain('Remove from private');
    });

    it('offers it on the outermost private folder, whose flag is the one that counts', async () => {
        const entries = await openMenu(toTestFolder('taxes', { is_private: true, lock_id: 'taxes' }));

        expect(entries).toContainEqual({ label: 'Remove from private', isDisabled: false });
    });
});

describe('the favourites entry of the row menu', () => {
    it('sits between the private entry and Delete, and offers to add a folder that is not starred', async () => {
        const entries = (await openMenu(toTestFolder('taxes'))).map((entry) => entry.label);

        expect(entries.slice(-3)).toEqual(['Make private', 'Add to favourites', 'Delete']);
    });

    it('offers to remove a folder that is starred', async () => {
        actions.isFavourite.mockReturnValueOnce(true);

        const entries = (await openMenu(toTestFolder('taxes'))).map((entry) => entry.label);

        expect(entries).toContain('Remove from favourites');
        expect(entries).not.toContain('Add to favourites');
    });

    it('leaves out New folder inside where there is no way to make one', async () => {
        const { onNewFolder: _onNewFolder, ...withoutNewFolder } = actions;
        const view = mount(
            createElement(FolderContextMenu, {
                folder: toTestFolder('taxes'),
                actions: withoutNewFolder,
                children: createElement('div', { id: 'row' }, 'row'),
            }),
        );

        document.getElementById('row')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
        const labels = (await drawnItems()).map((item) => item.textContent);
        view.unmount();

        expect(labels).not.toContain('New folder inside');
        expect(labels).toContain('Edit');
    });
});
