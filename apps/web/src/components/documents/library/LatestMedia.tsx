import { FavouriteStar } from '@/components/favourites/StarBadge';
import { useOpenDocument } from '@/lib/hooks/useOpenDocument';
import { focusItem } from '@/lib/stepping/focusItem';
import { StepList } from '@/lib/stepping/StepList';
import { cn } from '@/lib/utils';
import type { Document } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { motion, useReducedMotion } from 'motion/react';
import { useMemo, useRef, type MouseEvent } from 'react';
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
    const gridRef = useRef<HTMLDivElement>(null);
    const shown = useMemo(() => documents?.slice(0, GRID_TILES), [documents]);
    // A document opened from a tile steps through these tiles, in the order they are drawn.
    const source = useMemo(() => ({ kind: 'ids' as const, ids: shown?.map((document) => document.id) ?? [] }), [shown]);

    return (
        <StepList source={source} onReturn={(id, moved) => focusItem(gridRef.current, id, moved)}>
            <div ref={gridRef} className="grid grid-cols-3 gap-2 rounded-xl bg-card p-4">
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
                    : Array.from({ length: GRID_TILES }, (_, index) => (
                          <div key={index} className="aspect-square animate-pulse rounded-lg bg-muted" aria-hidden />
                      ))}
            </div>
        </StepList>
    );
}

function MediaTile({ document }: { document: Document }) {
    const openDocument = useOpenDocument();

    // A plain click goes through the opener (it tells the page which list it came from); a modified click is left to the link.
    const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        event.preventDefault();
        openDocument(document.id);
    };

    return (
        <Link
            data-document-id={document.id}
            onClick={handleClick}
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
