/** How long past its own clock a dive waits for the browser to report the end of an animation before it looks at the clock. */
const FINISH_SLACK_MS = 150;

/** How long the animations have left on their clocks, at their rates, plus a margin. */
export function toTimeLeft(animations: Animation[]): number {
    const lefts = animations.map((animation) => {
        const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
        const now = Number(animation.currentTime ?? 0);

        return (animation.playbackRate < 0 ? now : end - now) / Math.abs(animation.playbackRate || 1);
    });

    return Math.max(0, ...lefts) + FINISH_SLACK_MS;
}

/** The animation's clock is at the end it is going to (or it was cancelled), whatever the browser has reported. */
export function hasReachedEnd(animation: Animation): boolean {
    if (animation.playState === 'idle') return true;

    const now = Number(animation.currentTime ?? 0);

    return animation.playbackRate < 0 ? now <= 0 : now >= Number(animation.effect?.getComputedTiming().endTime ?? 0);
}

/**
 * Starts an animation, unless its clock is already at the end it is going to: `play()` on one that is takes it back to the
 * other end and plays it all over again, which is what the live page taking over from a dive that had already finished would do.
 * Such an animation is finished instead, which leaves it where it is and settles it.
 */
export function startOrFinish(animation: Animation): void {
    if (animation.playState === 'idle' || !hasReachedEnd(animation)) return animation.play();

    animation.finish();
}
