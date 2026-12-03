import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

const FADE_OUT_S = 0.08;
const FADE_IN_S = 0.16;

interface CrossFadeProps {
    /** What is shown: when it changes, the old content fades out and the new fades in. Not on the first showing. */
    id: string;
    children: ReactNode;
}

/** A swap of one part of a page for another, which a glide cannot do (a list is not made of the cards it replaces). Instant for reduced motion. */
export function CrossFade({ id, children }: CrossFadeProps) {
    const reduced = useReducedMotion();

    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.div
                key={id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: reduced ? 0 : FADE_IN_S } }}
                exit={{ opacity: 0, transition: { duration: reduced ? 0 : FADE_OUT_S } }}
            >
                {children}
            </motion.div>
        </AnimatePresence>
    );
}
