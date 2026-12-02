import { storageSegments, type StorageSegment } from '@/lib/browse/library-storage';
import { formatFileSize } from '@/lib/commonhelpers';
import { cn } from '@/lib/utils';
import type { DocumentKind, DocumentSummaryResponse } from '@reverie/shared';
import { motion, useReducedMotion } from 'motion/react';

/** Each kind's colour, shared by its slice of the bar and its legend dot. */
const KIND_COLORS: Record<DocumentKind, string> = {
    image: 'bg-amber-500',
    video: 'bg-indigo-500',
    file: 'bg-teal-500',
};

/** A kind too small to see at its share still shows as a sliver, so the bar says it is there. */
const MIN_SEGMENT_PX = 3;

interface StorageCardProps {
    summary: DocumentSummaryResponse;
}

/** The library's weight by kind: one bar of the three kinds' shares, and a legend with their sizes, largest first. */
export function StorageCard({ summary }: StorageCardProps) {
    const reduceMotion = useReducedMotion();
    const segments = storageSegments(summary);

    return (
        <div className="rounded-xl bg-card p-4">
            {/* The track shows through while the library is empty; the bar grows out of its left edge when the card appears. */}
            <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={barLabel(segments)}>
                <motion.div
                    className="flex h-full origin-left gap-px"
                    initial={reduceMotion ? false : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                >
                    {segments
                        .filter((segment) => segment.bytes > 0)
                        .map((segment) => (
                            <div
                                key={segment.kind}
                                className={cn('h-full', KIND_COLORS[segment.kind])}
                                style={{ width: `${segment.percent}%`, minWidth: MIN_SEGMENT_PX }}
                            />
                        ))}
                </motion.div>
            </div>
            <ul className="mt-4 flex flex-col gap-1.5 text-[13px]">
                {segments.map((segment) => (
                    <li key={segment.kind} className="flex items-center gap-2">
                        <span className={cn('size-2 shrink-0 rounded-[2px]', KIND_COLORS[segment.kind])} aria-hidden />
                        <span className="text-muted-foreground">{segment.label}</span>
                        <span className="ml-auto font-mono">{formatFileSize(segment.bytes)}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function barLabel(segments: StorageSegment[]): string {
    return `Storage by kind: ${segments.map((segment) => `${segment.label} ${formatFileSize(segment.bytes)}`).join(', ')}`;
}
