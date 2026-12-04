import { toKeptSearch, toUpTarget, isBackToDivePage, isDivedFrom } from '@/lib/browse/dive/dive-route';
import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { usePrefetchFolder } from '@/lib/browse/dive/usePrefetchFolder';
import { waitUpTo } from '@/lib/browse/dive/wait';
import type { Push, PushHandlers } from '@/lib/gestures/push';
import { useSelectionOptional } from '@/lib/selection';
import type { FolderWithChildren } from '@reverie/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { useLatest } from '@/lib/browse/nav/useLatest';
import { canDive, commitDive, holdDive, isArmed, noteNavigation, releaseDive, seekDive, startDive } from './controller';
import type { DiveWay } from './swap';

/** A click on a folder's tile or row waits at most this long for its first page. */
export const CLICK_WAIT_MS = 100;

/** What a tile or row does to open its folder with a dive; the same object for as long as the page's filter and folder are. */
export interface FolderDive {
    open(folder: FolderWithChildren, event: MouseEvent<HTMLElement>): void;
    /** The pointer or focus reached the folder: fetch what its page will show. */
    warm(folder: FolderWithChildren): void;
}

export interface Dive {
    folder: FolderDive;
    /** For the Folders section: in over a tile opens it, out goes up. */
    foldersPush: PushHandlers | null;
    /** For the page title: out goes up. */
    titlePush: PushHandlers | null;
}

interface Intent {
    way: DiveWay;
    folderId?: string;
}

function isPlainClick(event: MouseEvent): boolean {
    return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** The folder tile or row under a push, if any. */
function toFolderUnder(push: Push): string | undefined {
    const tile = document.elementFromPoint(push.x, push.y)?.closest('[data-folder-id]');

    return tile?.getAttribute('data-folder-id') ?? undefined;
}

/**
 * Going into a folder from its tile or row, and out of it, as a dive: by click, by a push over the Folders section
 * (in over a tile, out anywhere in it) or over the title (out), and by the history's back button.
 */
export function useDive({ section, kind }: { section: FolderWithChildren | null; kind: BrowseKind }): Dive {
    const navigate = useNavigate();
    const router = useRouter();
    // Read when needed, never a dependency: a selection click must not rebuild every tile's handlers.
    const selection = useLatest(useSelectionOptional());
    const prefetch = usePrefetchFolder();
    const intent = useRef<Intent | null>(null);
    const isClicking = useRef(false);
    const up = useMemo(() => toUpTarget(section, kind), [section, kind]);

    useEffect(
        () =>
            router.subscribe('onBeforeNavigate', (event) => {
                noteNavigation(isBackToDivePage(event.fromLocation?.state, event.toLocation.state));
            }),
        [router],
    );

    return useMemo(() => {
        const warm = (folder: FolderWithChildren) => {
            if (folder.locked) return;

            void prefetch(folder.id, kind);
        };

        const goIn = (folderId: string) => {
            selection.current?.clear();
            void navigate({ to: '/browse/$sectionId', params: { sectionId: folderId }, search: toKeptSearch(kind), state: { diveFrom: { kind } } });
        };

        const goUp = () => {
            if (!up) return;

            // Opened by a dive from the page before: back is up, and puts the parent's scroll position back.
            if (isDivedFrom(router.state.location.state, kind)) return router.history.back();

            void navigate(
                up.folderId ? { to: '/browse/$sectionId', params: { sectionId: up.folderId }, search: up.search } : { to: '/browse', search: up.search },
            );
        };

        const go = (way: DiveWay, folderId: string | undefined) => (way === 'in' && folderId ? () => goIn(folderId) : goUp);

        const toIntent = (push: Push): Intent | null => {
            if (push.direction === 'out') return up ? { way: 'up' } : null;

            const folderId = toFolderUnder(push);

            return folderId ? { way: 'in', folderId } : null;
        };

        const onProgress: PushHandlers['onProgress'] = (progress, push) => {
            const next = toIntent(push);

            if (intent.current && intent.current.way !== next?.way) {
                releaseDive();
                intent.current = null;
            }

            if (!next) return;

            if (!intent.current && holdDive(next.way)) {
                intent.current = next;

                if (next.folderId) void prefetch(next.folderId, kind);
            }

            seekDive(progress);
        };

        const onCommit: PushHandlers['onCommit'] = (push) => {
            const chosen = intent.current ?? toIntent(push);

            intent.current = null;

            if (!chosen) return releaseDive();

            commitDive(go(chosen.way, chosen.folderId));
        };

        const onCancel = () => {
            intent.current = null;
            releaseDive();
        };

        const folder: FolderDive = {
            warm,
            open(target, event) {
                if (!isPlainClick(event) || !canDive()) return;

                event.preventDefault();

                // A second click before the page has come is the same click again.
                if (isClicking.current || isArmed()) return;

                isClicking.current = true;
                selection.current?.clear();

                const ready = target.locked ? Promise.resolve() : prefetch(target.id, kind);

                void waitUpTo(ready, CLICK_WAIT_MS).then(() => {
                    isClicking.current = false;

                    if (!startDive('in', () => goIn(target.id))) goIn(target.id);
                });
            },
        };
        const handlers = { onProgress, onCommit, onCancel };

        return { folder, foldersPush: handlers, titlePush: up ? { onProgress, onCommit, onCancel } : null };
    }, [kind, navigate, prefetch, router, selection, up]);
}
