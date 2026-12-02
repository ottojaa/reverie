import { useFavouriteKeys } from '@/lib/api/favourites';
import { toFavouriteKey } from '@/lib/favourites/cache.js';
import { cn } from '@/lib/utils';
import type { FavouriteType } from '@reverie/shared';
import { Star } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';

type BadgeSize = 'md' | 'sm';

const SIZES: Record<BadgeSize, string> = { md: 'size-6', sm: 'size-5' };
const STAR_SIZES: Record<BadgeSize, string> = { md: 'size-3', sm: 'size-2.5' };

interface StarBadgeProps {
    size?: BadgeSize;
    /** Scales in from 0.6 over 180 ms; off for a badge that was already there. */
    shouldPop?: boolean;
    className?: string;
}

/** The phone's marker: a white star on a dark circle. Position it with `className` (the circle itself takes no space of its own). */
export function StarBadge({ size = 'md', shouldPop = false, className }: StarBadgeProps) {
    const reduceMotion = useReducedMotion();
    const pops = shouldPop && !reduceMotion;

    return (
        <motion.span
            role="img"
            aria-label="Favourite"
            data-favourite-badge
            initial={pops ? { scale: 0.6, opacity: 0 } : false}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
                'pointer-events-none flex shrink-0 items-center justify-center rounded-full bg-black/60 text-white shadow-sm',
                SIZES[size],
                className,
            )}
        >
            <Star className={cn('fill-current', STAR_SIZES[size])} aria-hidden />
        </motion.span>
    );
}

interface FavouriteStarProps extends Omit<StarBadgeProps, 'shouldPop'> {
    type: FavouriteType;
    id: string;
}

/**
 * Whether to show the badge, and whether it should pop: only when the item goes from not starred to starred while it is on
 * screen and the list has loaded. A star that arrives with the first load, or on a remount while scrolling, just appears.
 */
function useStarState(isStarredIn: (keys: ReadonlySet<string>) => boolean): { isStarred: boolean; shouldPop: boolean } {
    const { keys, isLoaded } = useFavouriteKeys();
    const isStarred = isStarredIn(keys);
    // What this item was at the last render: null until the list has loaded.
    const before = useRef<boolean | null>(isLoaded ? isStarred : null);

    useEffect(() => {
        before.current = isLoaded ? isStarred : null;
    });

    return { isStarred, shouldPop: isStarred && before.current === false };
}

/** The badge of a starred item, shown only while it is starred. */
export function FavouriteStar({ type, id, ...badge }: FavouriteStarProps) {
    const { isStarred, shouldPop } = useStarState((keys) => keys.has(toFavouriteKey(type, id)));

    return <AnimatePresence initial={false}>{isStarred && <StarBadge key="badge" shouldPop={shouldPop} {...badge} />}</AnimatePresence>;
}

/** The badge of a row that stands for several documents: shown only when every one of them is starred. */
export function FavouriteStarAll({ documentIds, ...badge }: { documentIds: string[] } & Omit<StarBadgeProps, 'shouldPop'>) {
    const { isStarred, shouldPop } = useStarState((keys) => documentIds.length > 0 && documentIds.every((id) => keys.has(toFavouriteKey('document', id))));

    return <AnimatePresence initial={false}>{isStarred && <StarBadge key="badge" shouldPop={shouldPop} {...badge} />}</AnimatePresence>;
}
