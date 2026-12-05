import type { DiveSettings } from './defaults.js';
import { toEasing } from './easing.js';
import { toRestingBox } from './freeze.js';
import { placeStage, type FoundTile, type Pictures } from './anchor.js';
import type { DivePages, DiveScene, DiveStyle, Flight, Point, Rect } from './styles/style.js';

/** What one build of a dive left behind: its animations, and how to look its origins up again or put it all back. */
export interface Build {
    animations: Animation[];
    lead: Animation;
    seekBy: NonNullable<DiveStyle['seekBy']>;
    settle(): void;
    release(): void;
}

/** What the dive found out about the pages before this build. */
export interface Facts {
    view: Rect;
    area: Rect;
    tile: FoundTile | null;
    pictures: Pictures | null;
    flights: Flight[];
}

/** Above the frozen copy of the old page (10) and the preview (9), below the stage (12), the selection bar (20) and the upload button (30). */
const RAISED_Z_INDEX = '11';

/**
 * Draws the arriving page over the copy of the old one. The preview is a fixed box of its own, so that box is raised; the
 * live page is raised in place (no ancestor up to the document makes a stacking context, so its z-index meets the copy's).
 */
function raise(arriving: HTMLElement, style: DiveScene['style']): void {
    const preview = arriving.closest<HTMLElement>('[data-dive-preview]');

    if (preview) return style(preview, { zIndex: RAISED_Z_INDEX });

    style(arriving, { position: 'relative', zIndex: RAISED_Z_INDEX });
}

/** The page's own element: the copy of an old page is inside the box that is clipped and animated, the others are the page. */
function toCarrier(child: HTMLElement): HTMLElement {
    return child.querySelector<HTMLElement>(':scope > [data-dive-copy]') ?? child;
}

/** The box `carrier` takes at rest, in viewport pixels; a page not on screen yet takes the area. */
function toCarrierBox(carrier: HTMLElement, area: Rect): Rect {
    const rest = toRestingBox(carrier);

    return { left: rest.left, top: rest.top, width: carrier.offsetWidth || area.width, height: carrier.offsetHeight || area.height };
}

/** Builds the style's dive on the pages, paused, with the means to settle its origins and put everything back. */
export function buildDive(pages: DivePages, settings: DiveSettings, diveStyle: DiveStyle, facts: Facts): Build {
    const saved = new Map<HTMLElement, Record<string, string>>();
    const added: HTMLElement[] = [];
    const pivots: Array<[HTMLElement, Point]> = [];

    const style: DiveScene['style'] = (element, props) => {
        const before = saved.get(element) ?? {};

        for (const [key, value] of Object.entries(props)) {
            before[key] ??= String(Reflect.get(element.style, key) ?? '');
            Reflect.set(element.style, key, value);
        }

        saved.set(element, before);
    };

    const place = ([element, point]: [HTMLElement, Point]) => {
        const rest = toRestingBox(element);

        style(element, { transformOrigin: `${point.x - rest.left}px ${point.y - rest.top}px` });
    };

    const child = pages.way === 'in' ? pages.arriving : pages.leaving;
    const carrier = toCarrier(child);
    const scene: DiveScene = {
        ...pages,
        parent: pages.way === 'in' ? pages.leaving : pages.arriving,
        child,
        tile: facts.tile,
        view: facts.view,
        area: facts.area,
        carrier,
        carrierBox: toCarrierBox(carrier, facts.area),
        content: carrier.querySelector<HTMLElement>('[data-page-content]') ?? carrier,
        pictures: facts.pictures,
        flights: facts.flights,
        easing: toEasing(settings),
        style,
        pivot(element, point) {
            pivots.push([element, point]);
            place([element, point]);
        },
        add(element, into) {
            (into ?? document.body).append(element);
            added.push(element);
        },
    };

    if (facts.pictures) placeStage(facts.pictures.stage, facts.area);

    if (diveStyle.front === 'child' && pages.way === 'in') raise(pages.arriving, style);

    const built = diveStyle.build(scene, settings);

    for (const animation of built.animations) {
        animation.pause();
        animation.playbackRate = settings.rate;
    }

    return {
        animations: built.animations,
        lead: built.lead ?? built.animations[0]!,
        seekBy: diveStyle.seekBy ?? 'time',
        settle: () => pivots.forEach(place),
        release() {
            for (const animation of built.animations) animation.cancel();

            for (const element of added) element.remove();

            for (const [element, before] of saved) {
                for (const [key, value] of Object.entries(before)) Reflect.set(element.style, key, value);

                // Styles put back to nothing leave an empty attribute; the page is as it was without it.
                if (element.getAttribute('style') === '') element.removeAttribute('style');
            }
        },
    };
}

/** How long the dive lasts on its clock: the end of whichever animation ends last (a delay counts). */
export function toEnd(animations: Animation[]): number {
    return Math.max(...animations.map((animation) => Number(animation.effect?.getComputedTiming().endTime ?? 0)));
}

/** How many times the search for a move's time halves its range: well under a frame for a long dive. */
const MOVE_SEARCH_STEPS = 14;

/**
 * The time on the clock at which the lead has covered `share` of its eased move, searched for because a soft-landing
 * curve covers most of its distance early. Going up the animations play in reverse, so the move covered is what is left
 * of the progress. Leaves every animation at that time.
 */
export function seekMove(build: Build, share: number, isUp: boolean): void {
    let low = 0;
    let high = toEnd(build.animations);
    let time = high * share;

    for (let step = 0; step < MOVE_SEARCH_STEPS; step++) {
        time = (low + high) / 2;
        build.lead.currentTime = time;

        const progress = build.lead.effect?.getComputedTiming().progress ?? 1;

        if ((isUp ? 1 - progress : progress) < share) low = time;
        else high = time;
    }

    for (const animation of build.animations) animation.currentTime = time;
}
