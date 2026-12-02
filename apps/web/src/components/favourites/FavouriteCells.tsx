import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react';
import type { ReactNode } from 'react';

const LEAVE: Transition = { duration: 0.16, ease: 'easeOut' };
const CLOSE_GAP: Transition = { type: 'spring', stiffness: 320, damping: 30 };

/**
 * The items of the Favourites view. One that is un-starred fades out and the rest slide into the gap; one that turns up
 * later (starred on the phone) fades in. What is there on arrival just appears. Reduced motion takes all of it away.
 */
export function FavouriteCells({ children }: { children: ReactNode }) {
    return (
        <AnimatePresence initial={false} mode="popLayout">
            {children}
        </AnimatePresence>
    );
}

/** One item of the view: give it a `key` of the item's own. */
export function FavouriteCell({ children }: { children: ReactNode }) {
    const reduceMotion = useReducedMotion();

    if (reduceMotion) return <div className="min-w-0">{children}</div>;

    return (
        <motion.div
            layout="position"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: LEAVE }}
            exit={{ opacity: 0, transition: LEAVE }}
            transition={{ layout: CLOSE_GAP }}
            className="min-w-0"
        >
            {children}
        </motion.div>
    );
}
