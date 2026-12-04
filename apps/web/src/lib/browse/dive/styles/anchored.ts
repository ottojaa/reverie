import { toDuration, type DiveSettings } from '../defaults.js';
import type { DiveScene, Rect } from './style.js';

/** Keeps a percentage a share of the move. */
export function toShare(percent: number): number {
    return Math.min(1, Math.max(0, percent / 100));
}

/** One keyframe of what these styles animate (assignable to the DOM's `Keyframe`). */
export type Frame = Record<string, string | number | undefined>;

/** The timing `Element.animate` takes. */
export type AnimationTiming = NonNullable<Parameters<Element['animate']>[1]>;

/** The timing every animation of a dive has: one duration, one easing, played backwards going up. */
export function toOptions(scene: DiveScene, s: DiveSettings): AnimationTiming {
    return {
        duration: toDuration(scene.way, s),
        easing: scene.easing,
        fill: 'both',
        direction: scene.way === 'up' ? 'reverse' : 'normal',
    };
}

/** Runs `keyframes` on `element` as the dive's part `style:part`. */
export function run(style: string, part: string, element: HTMLElement, keyframes: Frame[], options: AnimationTiming): Animation {
    const animation = element.animate(keyframes as Parameters<Element['animate']>[0], options);

    animation.id = `dive:${style}:${part}`;

    return animation;
}

/** Hidden until `inFrom`, in by `inTo`: the new page's content (or the page itself) coming in. */
export function toFadeIn(s: DiveSettings): Frame[] {
    const inFrom = toShare(s.inFrom);
    const inTo = Math.max(inFrom, toShare(s.inTo));

    return [{ opacity: 0 }, { opacity: 0, offset: inFrom }, { opacity: 1, offset: inTo }, { opacity: 1 }];
}

/** The tile's pictures: there at the start, gone by `ghostOut`. */
export function toFadeOut(s: DiveSettings): Frame[] {
    return [{ opacity: 1 }, { opacity: 0, offset: toShare(s.ghostOut) }, { opacity: 0 }];
}

/**
 * What the opening is filled with, from start to end. Both are the page's own colours (so right in either theme): the
 * page's background, which it starts in unless the setting asks for the card colour, a shade away, that darkens to it.
 */
export function toFill(s: DiveSettings): { from: string; to: string } {
    return { from: s.tint === 'yes' ? 'var(--card)' : 'var(--background)', to: 'var(--background)' };
}

/** The old page grows and fades meanwhile, as in `zoom`, around the tile's pictures. */
export function toParentFrames(s: DiveSettings): Frame[] {
    const dim = s.oldOpacity / 100;

    return [
        { transform: 'scale(1)', opacity: 1 },
        { opacity: dim, offset: toShare(s.oldBy) },
        { transform: `scale(${s.oldScale / 100})`, opacity: dim },
    ];
}

/**
 * A page's bottom edge as the distance up from its own bottom: a percentage of its height, so a page that grows after the
 * dive was built (a live page drawing its cards) still cuts where it was meant to.
 */
function fromBottom(page: Rect, y: number): string {
    return `calc(100% - ${y - page.top}px)`;
}

/** `inset()` that cuts `page` down to `box`, in the page's own pixels. */
export function toInset(page: Rect, box: Rect, round: number): string {
    const right = page.left + page.width - box.left - box.width;

    return `inset(${box.top - page.top}px ${right}px ${fromBottom(page, box.top + box.height)} ${box.left - page.left}px round ${round}px)`;
}

/** `inset()` that cuts `page` down to its top `height` pixels. */
export function toTopInset(page: Rect, height: number, round: number): string {
    return `inset(0px 0px ${fromBottom(page, page.top + height)} 0px round ${round}px)`;
}

/**
 * The inset that shows all of `page` and reaches out to the edges of `area` above and to the sides, where the page's
 * padding is: what an opening ends on. Below it stops at the page's bottom or the area's, whichever is further up, so a
 * page taller than the area is cut where the screen ends and a short one is not cut at all.
 */
export function toOpenInset(page: Rect, area: Rect): string {
    const right = Math.min(0, page.left + page.width - area.left - area.width);
    const left = Math.min(0, area.left - page.left);

    return `inset(${area.top - page.top}px ${right}px ${fromBottom(page, area.top + area.height)} ${left}px round 0px)`;
}

/** Puts `element` where `box` is inside the stage, which starts at `area`'s corner. */
export function toStageBox(box: Rect, area: Rect): Partial<CSSStyleDeclaration> {
    return {
        position: 'absolute',
        margin: '0',
        left: `${box.left - area.left}px`,
        top: `${box.top - area.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
    };
}
