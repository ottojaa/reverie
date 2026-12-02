import { FavouriteStar } from '@/components/favourites/StarBadge';
import { cn } from '@/lib/utils';
import type { Document } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { motion, useReducedMotion } from 'motion/react';
import { DocumentThumbnail } from '../DocumentCard/DocumentThumbnail';

const GRID_TILES = 9;
const STAGGER_SECONDS = 0.03;

interface LatestMediaProps {
    /** The newest photos and videos together, newest first; undefined while they load. */
    documents: Document[] | undefined;
}

/** A 3×3 of the newest photos and videos; each opens its document, a video shows its length. */
export function LatestMedia({ documents }: LatestMediaProps) {
    const reduceMotion = useReducedMotion();

    return (
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-card p-4">
            {documents
                ? documents.slice(0, GRID_TILES).map((document, index) => (
                      <motion.div
                          key={document.id}
                          initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.2, delay: index * STAGGER_SECONDS, ease: 'easeOut' }}
                      >
                          <MediaTile document={document} />
                      </motion.div>
                  ))
                : Array.from({ length: GRID_TILES }, (_, index) => <div key={index} className="aspect-square animate-pulse rounded-lg bg-muted" aria-hidden />)}
        </div>
    );
}

function MediaTile({ document }: { document: Document }) {
    return (
        <Link
            to="/document/$id"
            params={{ id: document.id }}
            preload="intent"
            draggable={false}
            aria-label={document.original_filename}
            title={document.original_filename}
            className={cn('group relative block aspect-square overflow-hidden rounded-lg outline-none', 'focus-visible:ring-2 focus-visible:ring-primary')}
        >
            <DocumentThumbnail document={document} variant="tile" size="md" />
            <FavouriteStar type="document" id={document.id} size="sm" className="absolute top-1.5 right-1.5 z-10" />
        </Link>
    );
}
