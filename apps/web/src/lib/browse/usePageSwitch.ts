import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useSelectionOptional } from '@/lib/selection';
import { useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { collectSwitchOrigins, SWITCH_DURATION_MS, type SwitchOrigins } from './grid-switch';

/**
 * What a switch on the folder page (a layout, a filter) does to the page around it: the selection is cleared, the page
 * goes back to the top, and the router's remembered scroll position stops applying (it belonged to what was open).
 * A switch between two picture layouts also reads where the pictures are, so each glides to its place in the new one;
 * the origins are dropped once the glide is over, so scrolling never animates.
 */
export function usePageSwitch() {
    const selection = useSelectionOptional();
    const scrollContainerRef = useScrollContainer();
    const prefersReducedMotion = useReducedMotion();
    const [origins, setOrigins] = useState<SwitchOrigins>();
    const [hasSwitched, setHasSwitched] = useState(false);
    const timer = useRef<number | undefined>(undefined);

    useEffect(() => () => window.clearTimeout(timer.current), []);

    const begin = useCallback(
        (glide: boolean) => {
            const container = scrollContainerRef.current;

            if (glide && container && !prefersReducedMotion) {
                setOrigins(collectSwitchOrigins(container));
                window.clearTimeout(timer.current);
                timer.current = window.setTimeout(() => setOrigins(undefined), SWITCH_DURATION_MS);
            }

            selection?.clear();
            container?.scrollTo({ top: 0 });
            setHasSwitched(true);
        },
        [scrollContainerRef, prefersReducedMotion, selection],
    );

    return { origins, hasSwitched, begin };
}
