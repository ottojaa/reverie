import { Loader2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { memo } from 'react';

/**
 * Shown while ⌘A loads the rest of a long list: the count so far, and that Esc stops it. Memoised: its one prop is a number or null, and the
 * page frame re-renders on every selection change, which should not touch this.
 */
export const SelectAllProgress = memo(function SelectAllProgress({ loaded }: { loaded: number | null }) {
    const reduceMotion = useReducedMotion();

    return (
        <AnimatePresence>
            {loaded !== null && (
                <motion.div
                    data-no-box
                    role="status"
                    initial={{ y: reduceMotion ? 0 : 16, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: reduceMotion ? 0 : 16, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                    className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center"
                >
                    <div className="flex items-center gap-2.5 rounded-full border border-border bg-card/95 px-4 py-2 text-sm shadow-lg backdrop-blur-sm">
                        <Loader2 className="size-4 animate-spin text-primary motion-reduce:animate-none" aria-hidden />
                        <span>
                            Selecting everything… <span className="font-mono tabular-nums text-muted-foreground">{loaded.toLocaleString()} loaded</span>
                        </span>
                        <span className="text-xs text-muted-foreground">Esc to stop</span>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
});
