import { toDuration, type DiveSettings } from '../defaults.js';
import { centreOf, type DiveScene, type DiveStyle } from './style.js';

/** Keeps a percentage a share of the move. */
function toShare(percent: number): number {
    return Math.min(1, Math.max(0, percent / 100));
}

/** One keyframe of the two properties a dive animates (assignable to the DOM's `Keyframe`). */
type Frame = {
    opacity?: number;
    transform?: string;
    offset?: number;
};

/**
 * The new page grows from a little small to full size while it fades in, around the folder (or the middle of the page);
 * the old page fades out and grows meanwhile. Each page has one animation and the chosen easing is the animation's, so
 * the percentages are shares of the eased move. Going up is the same animations played backwards.
 */
function build(scene: DiveScene, s: DiveSettings): { animations: Animation[]; lead: Animation } {
    const options = {
        duration: toDuration(scene.way, s),
        easing: scene.easing,
        fill: 'both' as const,
        direction: scene.way === 'up' ? ('reverse' as const) : ('normal' as const),
    };
    const point = s.origin === 'folder' && scene.tile ? centreOf(scene.tile.box) : centreOf(scene.view);
    const dim = s.oldOpacity / 100;

    scene.pivot(scene.parent, point);
    scene.pivot(scene.child, point);

    const run = (part: string, element: HTMLElement, keyframes: Frame[]): Animation => {
        const animation = element.animate(keyframes, options);

        animation.id = `dive:zoom:${part}`;

        return animation;
    };

    const child = run('child', scene.child, [
        { transform: `scale(${s.newScale / 100})`, opacity: 0 },
        { opacity: 1, offset: toShare(s.newBy) },
        { transform: 'scale(1)', opacity: 1 },
    ]);
    const parent = run('parent', scene.parent, [
        { transform: 'scale(1)', opacity: 1 },
        { opacity: dim, offset: toShare(s.oldBy) },
        { transform: `scale(${s.oldScale / 100})`, opacity: dim },
    ]);

    return { animations: [child, parent], lead: child };
}

export const zoom: DiveStyle = { front: 'child', seekBy: 'move', build };
