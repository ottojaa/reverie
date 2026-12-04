/** How much of the gap to the fingers one frame closes. */
const SHARE_PER_FRAME = 0.35;

/** Within this much of the fingers (of a full push) the dive is simply put there. */
const SNAP_WITHIN = 0.03;

export interface CatchUp {
    /** Where the fingers are now (0 to 1 of the push). */
    to(target: number): void;
    cancel(): void;
}

/**
 * A push that begins late (its page had to be waited for) has fingers well ahead of the dive, which sits at rest. Put
 * there in one frame, the page would jump; this closes the gap over a few frames, then hands over (`onDone`) to the
 * plain seek. `apply` shows the dive at a progress.
 */
export function createCatchUp(apply: (progress: number) => void, onDone: () => void): CatchUp {
    let shown = 0;
    let target = 0;
    let frame = 0;

    const step = () => {
        frame = 0;

        if (target - shown < SNAP_WITHIN && shown - target < SNAP_WITHIN) {
            apply(target);
            onDone();

            return;
        }

        shown += (target - shown) * SHARE_PER_FRAME;
        apply(shown);
        frame = requestAnimationFrame(step);
    };

    return {
        to(next) {
            target = next;

            if (!frame) frame = requestAnimationFrame(step);
        },
        cancel() {
            cancelAnimationFrame(frame);
            frame = 0;
        },
    };
}
