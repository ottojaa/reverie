import { takeQuietStep } from '@/lib/browse/zoom/zoom-anchor';
import { useAnimate, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** How far the grid dips when a zoom step lands, and for how long. Light: it hides the swap, it is not a flash. */
const DIP_FROM = 0.8;
const DIP_SECONDS = 0.18;

/**
 * Wraps the grid so a zoom step lands with a short, light dip in opacity. The cards are not glided to their new places:
 * a step changes every card on screen, and with hundreds of them a glide stutters (the design rule's cross-fade fallback).
 * `step` is whatever identifies the step; the first one, a pinch's landing (its drawn layout already looks as the grid
 * will) and reduced motion play nothing.
 */
export function ZoomStage({ step, children }: { step: number | undefined; children: ReactNode }) {
    const [scope, animate] = useAnimate<HTMLDivElement>();
    const isReduced = useReducedMotion();
    const previous = useRef(step);

    useLayoutEffect(() => {
        if (previous.current === step) return;

        previous.current = step;

        if (takeQuietStep() || isReduced || !scope.current) return;

        animate(scope.current, { opacity: [DIP_FROM, 1] }, { duration: DIP_SECONDS, ease: 'easeOut' });
    }, [step, isReduced, animate, scope]);

    return <div ref={scope}>{children}</div>;
}
