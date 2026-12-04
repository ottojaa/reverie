import { toUpTarget, isBackToDivePage, isDivedFrom } from '@/lib/browse/dive/dive-route';
import { toKindSearch, type BrowseKind } from '@/lib/browse/browse-kinds';
import { usePrefetchFolder } from '@/lib/browse/dive/usePrefetchFolder';
import { waitUpTo } from '@/lib/browse/dive/wait';
import type { Push, PushHandlers } from '@/lib/gestures/push';
import { useSelectionOptional } from '@/lib/selection';
import { useSections } from '@/lib/sections';
import { findFolder } from '@/lib/folders/tree';
import type { FolderWithChildren } from '@reverie/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { useLatest } from '@/lib/browse/nav/useLatest';
import { canDive, commitDive, holdDive, isArmed, noteNavigation, releaseDive, seekDive, startDive } from './controller';
import type { DiveSettings } from './defaults';
import { findScroller } from './freeze';
import type { DiveWay } from './play';
import { toFolderPreview, toParentScroll, toUpPreview } from './preview-target';
import type { PreviewTarget } from './previewHost';
import { currentSettings, followsPush } from './settings';
import { stageSwell, type Swell } from './swell';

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

/**
 * A push that has begun: which way, over which folder, the settings it plays (read once, when it began), and whether the
 * controller holds it yet (it waits for a cold page). A push whose settings do not follow it holds no dive: the folder's
 * tile swells instead.
 */
interface Intent {
    way: DiveWay;
    settings: DiveSettings;
    folderId?: string;
    isHeld?: boolean;
    swell?: Swell;
}

/** The page a push leads to, as a preview, and what to wait for when it is not on hand yet (a folder's first page). */
interface Destination {
    preview: PreviewTarget | null;
    fetchFirst?: () => Promise<unknown>;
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
    const queryClient = useQueryClient();
    const { data: tree } = useSections();
    const intent = useRef<Intent | null>(null);
    const latest = useRef(0);
    const isClicking = useRef(false);
    const up = useMemo(() => toUpTarget(section, kind), [section, kind]);

    useEffect(
        () =>
            router.subscribe('onBeforeNavigate', (event) => {
                noteNavigation(isBackToDivePage(event.fromLocation?.state, event.toLocation.state), section?.id);
            }),
        [router, section?.id],
    );

    return useMemo(() => {
        const warm = (folder: FolderWithChildren) => {
            if (folder.locked) return;

            void prefetch(folder.id, kind);
        };

        const goIn = (folderId: string) => {
            selection.current?.clear();
            // The parent's scroll position goes with the entry: going up shows the parent there, under the push.
            const parentScroll = findScroller()?.scrollTop ?? 0;

            void navigate({
                to: '/browse/$sectionId',
                params: { sectionId: folderId },
                search: toKindSearch(kind),
                state: { diveFrom: { kind, parentScroll } },
            });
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
            // Going up, the folder left is the one the dive is anchored to (the tile it came from on the page above).
            if (push.direction === 'out') return up ? { way: 'up', folderId: section?.id, settings: currentSettings() } : null;

            const folderId = toFolderUnder(push);

            return folderId ? { way: 'in', folderId, settings: currentSettings() } : null;
        };

        const toDestination = (next: Intent): Destination => {
            if (next.way === 'up') return toUpDestination();

            const target = findFolder(tree ?? [], next.folderId);

            // A locked folder, or one the tree does not know: no preview, and nothing to wait for.
            if (!target || target.locked) return { preview: null };

            const preview = toFolderPreview(queryClient, tree, target.id, kind, 0);

            return preview ? { preview } : { preview: null, fetchFirst: () => prefetch(target.id, kind) };
        };

        const toUpDestination = (): Destination => {
            const scroll = toParentScroll(router.state.location.state, kind);

            if (!up || scroll === null) return { preview: null };

            const preview = toUpPreview(queryClient, tree, up, kind, scroll);

            const parent = up.folderId;

            // The library itself (the dashboard, or a filtered list) has no first page to fetch ahead.
            if (preview || parent === null) return { preview };

            return { preview: null, fetchFirst: () => prefetch(parent, kind) };
        };

        const hold = (next: Intent, preview: PreviewTarget | null) => {
            next.isHeld = holdDive(next.way, { settings: next.settings, folderId: next.folderId, preview: preview ?? undefined });

            if (!next.isHeld && intent.current === next) intent.current = null;
        };

        // A cold page is waited for with the old page at rest (as a click does), then the push begins where the fingers are.
        const begin = (next: Intent) => {
            intent.current = next;

            if (!followsPush(next.settings)) return swell(next);

            const destination = toDestination(next);

            if (!destination.fetchFirst) return hold(next, destination.preview);

            void waitUpTo(destination.fetchFirst(), CLICK_WAIT_MS).then(() => {
                if (intent.current !== next || next.isHeld) return;

                hold(next, toDestination(next).preview);
                seekDive(latest.current, true);
            });
        };

        // The dive does not follow the push: the folder's tile swells going in, and going up nothing moves.
        const swell = (next: Intent) => {
            const tile = next.way === 'in' && next.folderId ? document.querySelector<HTMLElement>(`[data-folder-id="${CSS.escape(next.folderId)}"]`) : null;

            if (tile) next.swell = stageSwell(tile);
        };

        // A push whose dive did not follow it ends as a click does: the first page is waited for briefly, then the dive plays from its start.
        const open = (chosen: Intent) => {
            const navigateTo = go(chosen.way, chosen.folderId);
            const ready = toDestination(chosen).fetchFirst?.() ?? Promise.resolve();

            void waitUpTo(ready, CLICK_WAIT_MS).then(() => {
                if (!startDive(chosen.way, navigateTo, chosen.folderId, chosen.settings)) navigateTo();
            });
        };

        const dropIntent = () => {
            intent.current?.swell?.release();
            intent.current = null;
        };

        const onProgress: PushHandlers['onProgress'] = (progress, push) => {
            const next = toIntent(push);

            if (intent.current && intent.current.way !== next?.way) {
                releaseDive();
                dropIntent();
            }

            if (!next) return;

            latest.current = progress;

            if (!intent.current) begin(next);

            if (intent.current?.isHeld) seekDive(progress);

            intent.current?.swell?.to(progress);
        };

        const onCommit: PushHandlers['onCommit'] = (push) => {
            const chosen = intent.current ?? toIntent(push);

            dropIntent();

            if (!chosen) return releaseDive();

            // The dive did not follow the push: it plays from its start, as after a click.
            if (!followsPush(chosen.settings)) return open(chosen);

            // Pushed through before a cold page came: nothing was held, so the dive begins at the commit, from rest, on the live page.
            if (!chosen.isHeld) holdDive(chosen.way, { settings: chosen.settings, folderId: chosen.folderId });

            commitDive(go(chosen.way, chosen.folderId));
        };

        const onCancel = () => {
            dropIntent();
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

                const settings = currentSettings();
                const ready = target.locked ? Promise.resolve() : prefetch(target.id, kind);

                void waitUpTo(ready, CLICK_WAIT_MS).then(() => {
                    isClicking.current = false;

                    if (!startDive('in', () => goIn(target.id), target.id, settings)) goIn(target.id);
                });
            },
        };
        const handlers = { onProgress, onCommit, onCancel };

        return { folder, foldersPush: handlers, titlePush: up ? { onProgress, onCommit, onCancel } : null };
    }, [kind, navigate, prefetch, queryClient, router, selection, tree, up]);
}
