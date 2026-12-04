import { toDuration, type DiveSettings } from '../defaults.js';
import { centreOf, type DiveScene, type DiveStyle } from './style.js';

/** Keeps a percentage a share of the time. */
function toShare(percent: number): number {
    return Math.min(1, Math.max(0, percent / 100));
}

/** One keyframe of the two properties a dive animates (assignable to the DOM's `Keyframe`). */
type Frame = {
    opacity?: number;
    transform?: string;
    offset?: number;
    easing?: string;
};

/** The animation options a dive sets. */
type Timing = {
    duration: number;
    easing: string;
    fill: 'both';
    direction: 'normal' | 'reverse';
};

/** The old page grows a little and fades out, the new page starts a little small and settles to full size. */
function build(scene: DiveScene, s: DiveSettings): { animations: Animation[]; lead: Animation } {
    const oldBy = toShare(s.oldBy);
    const inFrom = toShare(s.inFrom);
    const inTo = Math.max(inFrom, toShare(s.inTo));
    const small = `scale(${s.newScale / 100})`;
    const big = `scale(${s.oldScale / 100})`;
    const dim = s.oldOpacity / 100;
    // The percentages are of the time, the curves are inside the keyframes: the whole animation is linear.
    const timed: Timing = {
        duration: toDuration(scene.way, s),
        easing: 'linear',
        fill: 'both',
        direction: scene.way === 'up' ? 'reverse' : 'normal',
    };
    const point = s.origin === 'folder' && scene.tile ? centreOf(scene.tile.box) : centreOf(scene.view);

    scene.pivot(scene.parent, point);
    scene.pivot(scene.child, point);

    const run = (part: string, element: HTMLElement, keyframes: Frame[]): Animation => {
        const animation = element.animate(keyframes, timed);

        animation.id = `dive:swap:${part}`;

        return animation;
    };

    const fade: Frame[] =
        inTo < 1
            ? [{ opacity: 0 }, { opacity: 0, offset: inFrom, easing: 'ease-out' }, { opacity: 1, offset: inTo }, { opacity: 1 }]
            : [{ opacity: 0 }, { opacity: 0, offset: inFrom, easing: 'ease-out' }, { opacity: 1, offset: 1 }];
    const animations = [
        run('parent-transform', scene.parent, [
            { transform: 'scale(1)', easing: 'cubic-bezier(.3,0,1,1)' },
            { transform: big, offset: oldBy },
            { transform: big },
        ]),
        run('parent-opacity', scene.parent, [{ opacity: 1 }, { opacity: dim, offset: oldBy }, { opacity: dim }]),
        run('child-transform', scene.child, [{ transform: small }, { transform: small, offset: inFrom, easing: scene.easing }, { transform: 'scale(1)' }]),
        run('child-opacity', scene.child, fade),
    ];

    return { animations, lead: animations[0]! };
}

export const swap: DiveStyle = { build };
