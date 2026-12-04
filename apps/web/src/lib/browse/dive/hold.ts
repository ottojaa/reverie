import type { DiveSettings } from './defaults.js';
import { blockHiddenPage } from './hiddenPage.js';
import { findScroller, freezePage, toClipGeometry, type Ghost } from './freeze.js';
import { stageDive, type DiveWay, type StagedDive } from './play.js';
import { showPreview, type PreviewTarget } from './previewHost.js';

/**
 * One dive at a time, whichever way it started. A page here is the content under the page header: the header is never
 * copied or animated, it is simply the new page's.
 *
 * The old page is a frozen copy in a box (`ghost`), except for a push that has nothing to show yet (`isLive`), which
 * moves the live page itself until it commits. The new page is the preview under a push that can show one, then the
 * live page, which the dive is restaged onto when it has mounted.
 *
 * `held`: a push is under the fingers. `armed`: the navigation is under way and the new page has not mounted.
 * `playing`: the new page has mounted and both animate.
 */
export interface Session {
    way: DiveWay;
    folderId: string | undefined;
    /** What the dive plays: read once when it began, so a change in the panel never reaches a dive that is under way. */
    settings: DiveSettings;
    /** The live page the dive started from. */
    from: HTMLElement;
    ghost: Ghost | undefined;
    staged: StagedDive;
    phase: 'held' | 'armed' | 'playing';
    /** How far the push has gone, 0 to 1. */
    progress: number;
    /** The live page was moved or hidden by a push (so it needs giving back), and how. */
    hidden: { element: HTMLElement; property: 'opacity' | 'visibility' } | undefined;
    hasPreview: boolean;
    /** Where the parent page is left, going up under a preview: the live scroller is put there when the dive lands. */
    scrollTop: number | undefined;
    unblock: (() => void) | undefined;
    /** The live page is waiting to take over from its preview: puts it back and stops waiting. */
    cancelHandOver?: (() => void) | undefined;
    guard: ReturnType<typeof setTimeout> | undefined;
    frame: number;
}

/** What a push needs to know about the page it is heading to. */
export interface HoldTarget {
    /** The settings this push plays. */
    settings: DiveSettings;
    /** The folder gone into, or come out of: its tile is the origin when the settings say so. */
    folderId?: string | undefined;
    /** The page to show under the push; none (not cached, locked, an error) moves the live page alone, as always. */
    preview?: PreviewTarget | undefined;
}

/** Stands in for the new page until it has mounted: the animations need an element, and nothing of it is ever drawn. */
export function toPlaceholder(): HTMLElement {
    return document.createElement('div');
}

/** A push that has a preview to show: the old page is frozen, the live page hidden, the new page drawn under it. */
export function holdWithPreview(way: DiveWay, from: HTMLElement, target: HoldTarget, preview: PreviewTarget): Session | null {
    const scroller = findScroller();

    if (!scroller) return null;

    const ghost = freezePage(from, scroller);
    const content = showPreview(preview, toClipGeometry(from, scroller));

    if (!content) {
        ghost.remove();

        return null;
    }

    // Not `visibility`: the push's wheel listeners sit on elements inside the live page, which must stay under the pointer.
    from.style.opacity = '0';

    return {
        way,
        folderId: target.folderId,
        settings: target.settings,
        from,
        ghost,
        staged: stageDive({ way, leaving: ghost.box, arriving: content, folderId: target.folderId }, target.settings),
        phase: 'held',
        progress: 0,
        hidden: { element: from, property: 'opacity' },
        hasPreview: true,
        scrollTop: way === 'up' ? preview.scrollTop : undefined,
        unblock: blockHiddenPage(from),
        guard: undefined,
        frame: 0,
    };
}

/** A push with nothing to show yet: the live page's own animation, held at its first frame for the fingers to move. */
export function holdLive(way: DiveWay, from: HTMLElement, target: HoldTarget): Session {
    return {
        way,
        folderId: target.folderId,
        settings: target.settings,
        from,
        ghost: undefined,
        staged: stageDive({ way, leaving: from, arriving: toPlaceholder(), folderId: target.folderId }, target.settings),
        phase: 'held',
        progress: 0,
        hidden: undefined,
        hasPreview: false,
        scrollTop: undefined,
        unblock: undefined,
        guard: undefined,
        frame: 0,
    };
}
