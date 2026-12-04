/**
 * Preset 1 of the dive tuner (design/folder-dive.html, `buildSwap`), as keyframes. Two pages: the parent (the folder
 * that was opened, or the one arrived at on the way up) and the child (the folder inside it). Going in, the parent
 * leaves and the child arrives; going up is the same animations played backwards, so the child leaves and the parent
 * arrives. Only `opacity` and `transform`, so it runs on the compositor while the new page mounts.
 */
export const DIVE_MS = 260;

/** A push moves the dive through this share of its time. */
export const FOLLOW_TO = 0.35;

/** A push let go early runs back this much faster than it came. */
export const RUN_BACK_RATE = 1.5;

/** The parent is gone (opacity 0) by this share of the time. */
const PARENT_GONE_BY = 0.6;

/** The child starts to appear at this share of the time and is whole at the end. */
const CHILD_FROM = 0.25;

const CHILD_SCALE = 0.93;

/** `easing: 'out'` of the preset, the child's soft landing. */
const LANDING = 'cubic-bezier(.16,1,.3,1)';

export type DiveRole = 'parent' | 'child';

/** 'in' goes into a folder, 'up' comes out of one: the same animations, the second one played backwards. */
export type DiveWay = 'in' | 'up';

/** One keyframe of the two properties a dive animates (assignable to the DOM's `Keyframe`). */
export type DiveFrame = {
    offset?: number;
    easing?: string;
    opacity?: number;
    transform?: string;
};

/** Fields of `KeyframeAnimationOptions` the dive sets. */
export type DiveOptions = {
    duration: number;
    easing: string;
    fill: 'both';
    direction: 'normal' | 'reverse';
};

export interface DiveKeyframes {
    transform: DiveFrame[];
    opacity: DiveFrame[];
}

export function swapKeyframes(role: DiveRole): DiveKeyframes {
    if (role === 'parent') {
        return {
            transform: [
                { transform: 'scale(1)', easing: 'cubic-bezier(.3,0,1,1)' },
                { transform: 'scale(1)', offset: PARENT_GONE_BY },
                { transform: 'scale(1)' },
            ],
            opacity: [{ opacity: 1 }, { opacity: 0, offset: PARENT_GONE_BY }, { opacity: 0 }],
        };
    }

    const small = `scale(${CHILD_SCALE})`;

    return {
        transform: [{ transform: small }, { transform: small, offset: CHILD_FROM, easing: LANDING }, { transform: 'scale(1)' }],
        opacity: [{ opacity: 0 }, { opacity: 0, offset: CHILD_FROM, easing: 'ease-out' }, { opacity: 1, offset: 1 }],
    };
}

/** Whole animation linear: the percentages are of the time, the curves are inside the keyframes. */
export function swapOptions(way: DiveWay): DiveOptions {
    return { duration: DIVE_MS, easing: 'linear', fill: 'both', direction: way === 'up' ? 'reverse' : 'normal' };
}

/** The role the page that leaves plays, and the one the page that arrives plays. */
export function toRoles(way: DiveWay): { leaving: DiveRole; arriving: DiveRole } {
    return way === 'in' ? { leaving: 'parent', arriving: 'child' } : { leaving: 'child', arriving: 'parent' };
}

/** The time of the animation a push of `progress` (0 to 1) has moved it to. */
export function followTime(progress: number): number {
    return Math.max(0, Math.min(1, progress)) * FOLLOW_TO * DIVE_MS;
}
