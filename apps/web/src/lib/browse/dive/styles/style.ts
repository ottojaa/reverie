import type { DiveSettings } from '../defaults.js';

/** 'in' goes into a folder, 'up' comes out of one. */
export type DiveWay = 'in' | 'up';

/** A box in viewport pixels. */
export interface Rect {
    left: number;
    top: number;
    width: number;
    height: number;
}

export interface Point {
    x: number;
    y: number;
}

export function centreOf(rect: Rect): Point {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** The two pages of a dive. A page is the content under the page header: the header itself is never part of one. */
export interface DivePages {
    way: DiveWay;
    /** The old content: always a frozen copy's box (`freeze.ts`). */
    leaving: HTMLElement;
    /** The new content: the live page, or under a push its preview. */
    arriving: HTMLElement;
    /** The folder gone into or come out of: its tile is looked up on the parent side. None: no tile. */
    folderId?: string;
}

/** A folder's tile or row as the dive sees it. */
export interface SceneTile {
    /** The whole tile or row, as it sits now. */
    box: Rect;
    /** Its picture box (the row itself for a list row), cut to the area under the new page's header. */
    picture: Rect;
    /** The gap between the pictures in the picture box, in pixels. */
    gap: number;
}

/** A picture of the tile that flies to the card showing the same document. Boxes are in viewport pixels. */
export interface Flight {
    /** What flies: a copy of the tile's picture. */
    clone: HTMLElement;
    /** The tile's picture and the card's, both hidden while the copy is in the air. */
    origin: HTMLElement;
    target: HTMLElement;
    from: Rect;
    to: Rect;
    /** The card picture's corner radius, as CSS. */
    radius: string;
}

/** The copies of the tile's pictures a dive makes once and puts back in place on every build. */
export interface ScenePictures {
    /** A box over the area under the header that nothing in it can leave: where copies that fly or fade over the pages live. */
    stage: HTMLElement;
    /** A copy of the tile's picture box with its pictures, for whatever stays on the tile and fades. */
    still: HTMLElement;
}

/** What a style reads and puts on the pages; whatever it adds or styles is put back when the dive ends. */
export interface DiveScene extends DivePages {
    /** Whichever of the two pages is the folder's parent and which is inside it, whichever way the dive goes. */
    parent: HTMLElement;
    child: HTMLElement;
    /** The folder's tile or row at rest; null when off screen, filtered out or gone. */
    tile: SceneTile | null;
    /** The scroller's visible area. */
    view: Rect;
    /** The visible area under the header of the page that has arrived: where nothing may be drawn outside of. */
    area: Rect;
    /**
     * The child page's own element (the page, or the copy of it), where it sits at rest, and what is inside it: the content
     * moves or fades apart from the page's box. A page that is not on screen yet has the area's size.
     */
    carrier: HTMLElement;
    carrierBox: Rect;
    content: HTMLElement;
    /** The tile's pictures as copies; null when the tile has none (a padlock, a loading tile, a list row). */
    pictures: ScenePictures | null;
    /** The pictures that fly: all of the tile's, each to a card on the child page, or none. */
    flights: Flight[];
    /** The easing setting, resolved to a CSS timing function. */
    easing: string;
    /** Grows `element` around a viewport point; looked up again once the arriving page has settled. */
    pivot(element: HTMLElement, point: Point): void;
    add(element: HTMLElement, into?: HTMLElement): void;
    style(element: HTMLElement, props: Partial<CSSStyleDeclaration>): void;
}

export interface DiveStyle {
    /**
     * Which page is drawn over the other: the leaving one when left out (as `swap` has it), or the child page, whichever
     * way the dive goes, which is how the tuner draws it: going in the arriving page is raised over the copy of the old one.
     */
    front?: 'leaving' | 'child';
    /**
     * What a push's progress is a share of. 'time' (the default): the clock, as `swap` and `through` have it, whose
     * percentages are of the time. 'move': the eased move of the lead animation, so equal pushes look like equal steps
     * whatever the curve (a soft landing covers most of its distance early).
     */
    seekBy?: 'time' | 'move';
    /** Needs the folder's tile: with none on screen, `swap` plays in its place. */
    anchored?: boolean;
    /** Whether, with these settings, the tile's pictures fly to cards on the new page (the dive then looks for the cards). */
    flies?: (settings: DiveSettings) => boolean;
    /** The animations, paused by the caller at the first frame. `lead` is the one whose time is the dive's (the first when left out). */
    build(scene: DiveScene, settings: DiveSettings): { animations: Animation[]; lead?: Animation };
}
