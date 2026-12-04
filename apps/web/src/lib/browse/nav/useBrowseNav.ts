import { useConfirmedDelete } from '@/lib/hooks/useConfirmedDelete';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useSelectionOptional } from '@/lib/selection';
import type { Document } from '@reverie/shared';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { flatIndexOf, flatItems, itemAt, locate, moveFocus, startKey, type NavMove } from './geometry.js';
import { hasOverlayOpen, isActivatableTarget, isPageKeyTarget } from './guards.js';
import type { NavContextValue } from './NavContext.js';
import type { DocumentPaging } from './paging.js';
import { createNavRegistry } from './registry.js';
import { createNavStore } from './store.js';
import { useLatest } from './useLatest.js';
import { useSelectAll } from './useSelectAll.js';

const MOVES: Record<string, NavMove> = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'up',
    ArrowDown: 'down',
    Home: 'home',
    End: 'end',
    PageUp: 'pageUp',
    PageDown: 'pageDown',
};

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** The frame's store, registry and context, made once: effects depend on this object, so it must not change between renders. */
export function useNavModel() {
    const scrollerRef = useScrollContainer();
    const [model] = useState(() => {
        const store = createNavStore();
        const registry = createNavRegistry();

        const focus = (key: string, reveal: boolean) => {
            const scroller = scrollerRef.current;

            if (!scroller) return false;

            const snapshot = registry.snapshot(scroller);

            if (!locate(snapshot.layout, key)) return false;

            store.show(key, null);

            if (reveal) snapshot.reveal(key);

            return true;
        };

        const context: NavContextValue = { store, register: registry.register, focus };

        return { store, registry, context };
    });

    return model;
}

export type NavModel = ReturnType<typeof useNavModel>;

interface BrowseNavOptions {
    model: NavModel;
    frameRef: RefObject<HTMLElement | null>;
    documents: Document[];
    paging: DocumentPaging | undefined;
}

/**
 * The keyboard on a browse page: arrows move the ring through the lists, Shift extends the selection, ⌘A selects every
 * document, Esc clears, Delete trashes, Enter opens and Space selects the ringed item. Everything is read from the lists'
 * geometry rather than the DOM, because rows that are not on screen are not in it.
 */
export function useBrowseNav({ model, frameRef, documents, paging }: BrowseNavOptions) {
    const scrollerRef = useScrollContainer();
    const selection = useSelectionOptional();
    const deleteWithConfirm = useConfirmedDelete();
    const everything = useSelectAll({ documents, paging, onSelect: (ids) => selection?.selectAll(ids) });
    const live = useLatest({
        selection,
        deleteWithConfirm,
        paging,
        selectAll: everything.selectAll,
        cancelSelectAll: everything.cancel,
        isSelecting: everything.isRunning,
    });
    const busy = useRef(false);

    useEffect(() => {
        const { store, registry } = model;

        const moveTo = (move: NavMove, from: { key: string; x: number | undefined }, scroller: HTMLElement) => {
            const snapshot = registry.snapshot(scroller);
            const rows = snapshot.layout.rows;
            const pitch = rows.length > 1 ? rows[1]!.top - rows[0]!.top : (rows[0]?.height ?? 1);
            const result = moveFocus(snapshot.layout, from.key, move, Math.floor(scroller.clientHeight / Math.max(1, pitch)), from.x);

            return { snapshot, result };
        };

        const extend = (snapshot: ReturnType<typeof moveTo>['snapshot'], fromKey: string, toKey: string) => {
            const { selection: current } = live.current;
            const { layout } = snapshot;
            const start = itemAt(layout, locate(layout, fromKey)!);
            const target = itemAt(layout, locate(layout, toKey)!);

            if (!current || !start || !target || fromKey === toKey) return;

            const anchor = current.anchorId && layout.order.includes(current.anchorId) ? current.anchorId : start.ids[0]!;
            const forward = flatIndexOf(layout, toKey) > flatIndexOf(layout, fromKey);

            if (anchor !== current.anchorId) current.selectOnly(anchor);

            current.selectRange(anchor, forward ? target.ids[target.ids.length - 1]! : target.ids[0]!, layout.order);
        };

        const handleMove = async (move: NavMove, shift: boolean, scroller: HTMLElement) => {
            const focus = store.get();
            const first = registry.snapshot(scroller);
            const items = flatItems(first.layout);

            if (items.length === 0) return false;

            const ringed = focus.visible && focus.key !== null && locate(first.layout, focus.key) !== null;
            const selected = live.current.selection?.selectedIds ?? new Set<string>();
            const start = ringed
                ? { key: focus.key!, fromContext: true }
                : startKey(first.layout, live.current.selection?.anchorId ?? null, selected, focus.key, scroller.scrollTop);

            if (!start) return false;

            if (!start.fromContext) {
                store.show(start.key, null);
                first.reveal(start.key);

                return true;
            }

            let { snapshot, result } = moveTo(move, { key: start.key, x: ringed ? (focus.x ?? undefined) : undefined }, scroller);
            const pager = live.current.paging;

            if (result?.hitEnd && pager?.hasMore()) {
                // Past the last loaded row: bring the next page in, wait for the list to lay it out, then go on from there.
                busy.current = true;
                await pager.loadMore().finally(() => (busy.current = false));
                await nextFrame();
                await nextFrame();
                ({ snapshot, result } = moveTo(move, { key: start.key, x: result.x }, scroller));
            }

            if (!result) return true;

            store.show(result.key, result.x);
            snapshot.reveal(result.key);

            if (shift) extend(snapshot, start.key, result.key);

            return true;
        };

        const toggleRinged = (scroller: HTMLElement) => {
            const key = store.get().key;
            const layout = registry.snapshot(scroller).layout;
            const at = key && store.get().visible ? locate(layout, key) : null;
            const item = at ? itemAt(layout, at) : null;
            const current = live.current.selection;

            if (!item || !current) return false;

            if (item.ids.length === 1) current.toggle(item.ids[0]!);
            else if (item.ids.every((id) => current.isSelected(id))) item.ids.forEach((id) => current.deselect(id));
            else current.selectMany(item.ids);

            return true;
        };

        const onKeyDown = (e: KeyboardEvent) => {
            const scroller = scrollerRef.current;
            const current = live.current.selection;

            if (e.defaultPrevented || e.isComposing || !scroller || !current) return;

            if (!isPageKeyTarget(e.target, scroller) || hasOverlayOpen(document)) return;

            const command = e.metaKey || e.ctrlKey;
            // Enter and Space belong to the page only when the key is not aimed at a card (it opens itself) or a button/link (it acts itself, e.g. the bottom bar's).
            const ownKey = (e.target instanceof Element && e.target.closest('[data-document-card]') !== null) || isActivatableTarget(e.target);
            let handled = false;

            if (command && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') {
                handled = flatItems(registry.snapshot(scroller).layout).length > 0;

                if (handled) void live.current.selectAll();
            } else if (!command && !e.altKey && MOVES[e.key]) {
                // While a page loads the key is swallowed, or the browser would scroll the page under the ring.
                handled = busy.current || flatItems(registry.snapshot(scroller).layout).length > 0;

                if (handled && !busy.current) void handleMove(MOVES[e.key]!, e.shiftKey, scroller);
            } else if (!command && !e.altKey && !e.shiftKey) {
                if (e.key === 'Escape') {
                    const selecting = live.current.isSelecting();
                    const hadSelection = current.selectedIds.size > 0;

                    if (selecting) live.current.cancelSelectAll();
                    else if (hadSelection) current.clear();

                    store.hide();
                    handled = hadSelection || selecting;
                } else if ((e.key === 'Delete' || e.key === 'Backspace') && current.selectedIds.size > 0) {
                    handled = true;

                    if (!e.repeat) void live.current.deleteWithConfirm(Array.from(current.selectedIds));
                } else if (e.key === ' ' && !ownKey && store.get().visible) {
                    handled = !e.repeat && toggleRinged(scroller);
                } else if (e.key === 'Enter' && !ownKey && store.get().visible && store.get().key) {
                    handled = registry.snapshot(scroller).open(store.get().key!);
                }
            }

            if (!handled) return;

            e.preventDefault();

            // DOM focus must follow the ring, or the next key goes to what still has it. A click leaves it on the item's link, and the next
            // key would then paint the browser's own focus ring beside ours; a button in the page (say the bottom bar's) would keep its
            // Enter and Space after the arrows moved on. Only an explicit Tab back to a button hands it Enter again.
            const active = document.activeElement;
            const holdsFocus =
                active instanceof HTMLElement && (active.closest('[data-document-card]') || (isActivatableTarget(active) && scroller.contains(active)));

            if (holdsFocus) frameRef.current?.focus({ preventScroll: true });
        };

        const onPointerDown = () => store.hide();

        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('pointerdown', onPointerDown, true);

        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('pointerdown', onPointerDown, true);
        };
    }, [model, scrollerRef, frameRef, live]);

    return { selectingLoaded: everything.loaded, cancelSelectAll: everything.cancel };
}
