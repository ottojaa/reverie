import { createPictures, findTile, hasContent, isLoading, resolveFlights, toArea, toView, type FoundTile, type Pictures } from './anchor.js';
import type { DiveSettings } from './defaults.js';
import type { Facts } from './build.js';
import { swap } from './styles/swap.js';
import type { DivePages, DiveStyle, Flight } from './styles/style.js';

/** What the dive should be built from now, and whether it is still waiting for the pages to show what it needs. */
export interface Resolved {
    style: DiveStyle;
    facts: Facts;
    pending: boolean;
}

/** How many times a page that is still drawing its cards is looked at, once it has any, before the dive stops waiting for the rest. */
const SETTLE_LOOKS = 2;

/**
 * Decides, once each, what a dive that is anchored to the folder's tile needs to know, and looks the rest up again on
 * every call. Two choices are made the first time the pages allow it and are never taken back:
 * - whether the style can play at all (it needs the folder's tile; with none on screen `swap` plays), and
 * - whether the tile's pictures fly (every one of them has a card on the new page) or fade (not every one does).
 * Pictures that fly keep flying, whatever a later look finds: with the tile, its cells or the cards missing or off
 * screen, every picture stays on its way, from the box it left to the box it had, and every look returns one flight per picture.
 * A page that is still drawing has no tile or no cards yet, so the choice waits (`pending`) until the page shows its
 * content, or until `force`. A dive that has already moved keeps whatever it is playing: a style changing in the middle
 * of a move would step (`hasMoved`: the dive's clock has left its first frame).
 */
export function createAnchoring(named: DiveStyle, settings: DiveSettings): (pages: DivePages, hasMoved: boolean, force: boolean) => Resolved {
    let style: DiveStyle | null = named.anchored ? null : named;
    let mode: 'pending' | 'fly' | 'fade' = named.flies?.(settings) ? 'pending' : 'fade';
    let pictures: Pictures | null = null;
    let flying: Flight[] = [];
    let seen: FoundTile | null = null;
    let looks = 0;

    return (pages, hasMoved, force) => {
        const view = toView();
        const area = toArea(pages, view);
        const found = findTile(pages, view, area);

        if (found) seen = found;

        // Pictures in the air go on without the tile when the page does not show it (not restored yet, scrolled away): its last box, no cells.
        const tile = found ?? (mode === 'fly' && seen ? { ...seen, cells: [] } : null);
        const parent = pages.way === 'in' ? pages.leaving : pages.arriving;
        const child = pages.way === 'in' ? pages.arriving : pages.leaving;

        if (!style && (tile || force || hasContent(parent))) style = tile && !hasMoved ? named : swap;

        const chosen = style ?? swap;
        const base: Facts = { view, area, tile, pictures: null, flights: [] };

        if (!chosen.anchored || !tile) return { style: chosen, facts: base, pending: !style };

        // The old page's copy never changes; the live parent a dive going up arrives on may still be drawing its tiles.
        const isDrawing = pages.way === 'up' && !force && isLoading(tile);

        if (!pictures && !isDrawing) pictures = createPictures(tile);

        let flights: Flight[] = [];

        if (mode === 'pending' && !pictures) mode = isDrawing ? 'pending' : 'fade';

        if (mode !== 'fade' && pictures) flights = resolveFlights(pictures, tile, child, area, mode === 'fly' ? flying : []);

        if (mode === 'pending' && flights.length > 0) mode = hasMoved ? 'fade' : 'fly';

        if (mode === 'pending' && pictures && (force || (hasContent(child) && ++looks > SETTLE_LOOKS))) mode = 'fade';

        const isFlying = mode === 'fly';

        if (isFlying) flying = flights;

        return {
            style: chosen,
            facts: { ...base, pictures, flights: isFlying ? flights : [] },
            pending: mode === 'pending' || (!pictures && isDrawing),
        };
    };
}
