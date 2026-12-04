import type { DiveSettings } from '../settings.js';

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

/** What a style reads and puts on the pages; whatever it adds or styles is put back when the dive ends. */
export interface DiveScene extends DivePages {
    /** Whichever of the two pages is the folder's parent and which is inside it, whichever way the dive goes. */
    parent: HTMLElement;
    child: HTMLElement;
    /** The folder's tile or row at rest; null when off screen, filtered out or gone. */
    tile: { box: Rect } | null;
    /** The scroller's visible area. */
    view: Rect;
    /** The easing setting, resolved to a CSS timing function. */
    easing: string;
    /** Grows `element` around a viewport point; looked up again once the arriving page has settled. */
    pivot(element: HTMLElement, point: Point): void;
    add(element: HTMLElement, into?: HTMLElement): void;
    style(element: HTMLElement, props: Partial<CSSStyleDeclaration>): void;
}

export interface DiveStyle {
    /** Which page is drawn over the other; the leaving one when left out. */
    front?: 'leaving' | 'arriving';
    /** Needs the tile: with none on screen `swap` plays instead. */
    anchored?: boolean;
    /** The animations, paused by the caller at the first frame. `lead` is the one whose time is the dive's (the first when left out). */
    build(scene: DiveScene, settings: DiveSettings): { animations: Animation[]; lead?: Animation };
}
