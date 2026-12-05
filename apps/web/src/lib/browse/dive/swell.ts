import { isReducedMotion } from './controller.js';

/** How much bigger a tile gets under a full push when the dive does not follow the push. */
export const SWELL = 0.06;

export interface Swell {
    /** The push's progress, 0 to 1: the tile is that far on its way to its full size. */
    to(progress: number): void;
    /** Gives the tile back: no inline style is left, and the tile's own transition brings it home. */
    release(): void;
}

/**
 * The tile swells under the fingers instead of a dive: its size follows the push at once (its own transition is off
 * meanwhile) and goes back the way it came when the push is let go. With reduced motion on it moves nothing.
 */
export function stageSwell(tile: HTMLElement): Swell {
    if (isReducedMotion()) return { to: () => undefined, release: () => undefined };

    function release(): void {
        tile.style.removeProperty('transition');
        tile.style.removeProperty('transform');
    }

    return {
        to(progress) {
            if (progress <= 0) return release();

            tile.style.transition = 'none';
            tile.style.transform = `scale(${1 + SWELL * Math.min(1, progress)})`;
        },
        release,
    };
}
