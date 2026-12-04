import { ensureDocument } from '@/lib/hooks/usePrefetchDocument';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { noteShown, noteStepped } from './memory.js';
import { isCoarsePointer } from './pointer.js';
import { locateShown, neighbourIndex, positionOf } from './position.js';
import { NO_SOURCE, sourceKey, type StepFrom } from './sources.js';
import { useSequence } from './useSequence.js';

export interface Stepping {
    /** The place of the shown document in its list, counted from 1. */
    position: number;
    /** How many the list holds in all, as the server counts them. */
    total: number;
    hasPrevious: boolean;
    hasNext: boolean;
    /** Opens the previous (-1) or next (1) item, replacing the history entry so Back still returns to the list in one step. */
    step: (by: -1 | 1) => void;
}

/** The list this document page was opened from, as the history entry holds it; undefined with none behind it or on a touch screen. */
export function useStepFrom(): StepFrom | undefined {
    const stepFrom = useRouterState({ select: (state) => state.location.state.stepFrom });

    return stepFrom !== undefined && !isCoarsePointer() ? stepFrom : undefined;
}

/**
 * The list the document page was opened from, as far as stepping through it goes. Null when there is no list behind the
 * page (a link, a new tab, a touch screen), while the list's first page is still loading, and when the document is not in what
 * the list has loaded (after a reload, a document far down a paged list).
 */
export function useStepping(documentId: string): Stepping | null {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const stepFrom = useStepFrom();
    const isStepping = stepFrom !== undefined;
    const source = stepFrom?.source ?? NO_SOURCE;
    const list = useMemo(() => sourceKey(source), [source]);
    const sequence = useSequence(source);
    const { ids, total, ready } = sequence;

    // Where the document last was in the list: if it leaves a live list (moved, deleted, a refetch) its slot is kept.
    const lastSeen = useRef<{ id: string; index: number } | null>(null);
    const at = ready && isStepping ? locateShown(ids, documentId, lastSeen.current?.id === documentId ? lastSeen.current.index : null) : null;

    useEffect(() => {
        if (at?.present) lastSeen.current = { id: documentId, index: at.index };
    }, [at?.present, at?.index, documentId]);

    // Left for the list to find again when Back comes: the document shown, or what took its place once it has left the list.
    const isInList = at !== null;
    const shownId = at === null ? null : at.present ? documentId : (ids[at.index] ?? null);
    const entry = stepFrom?.entry;

    useEffect(() => {
        if (!isInList || entry === undefined) return;

        noteShown(entry, list, shownId);
    }, [isInList, entry, list, shownId]);

    // The neighbours are fetched ahead, so a step finds them in the cache.
    const nextId = at ? ids[neighbourIndex(at, 1)] : undefined;
    const previousId = at ? ids[neighbourIndex(at, -1)] : undefined;

    useEffect(() => {
        for (const id of [nextId, previousId]) {
            if (id) void ensureDocument(queryClient, id).catch(() => undefined);
        }
    }, [queryClient, nextId, previousId]);

    // The index being stepped to while a step is under way, so presses that come in quick succession each move one more.
    const target = useRef<number | null>(null);
    const latest = useRef({ at, ids, total, sequence, stepFrom });
    latest.current = { at, ids, total, sequence, stepFrom };

    useEffect(() => {
        target.current = null;
    }, [documentId]);

    const step = useCallback(
        async (by: -1 | 1) => {
            const { at: from, ids: loaded, total: count, sequence: seq, stepFrom: origin } = latest.current;

            if (!from || !origin) return;

            const index = target.current === null ? neighbourIndex(from, by) : target.current + by;

            if (index < 0 || index >= count) return;

            target.current = index;

            const idsNow = index < loaded.length ? loaded : await seq.loadMore();
            const id = idsNow[index];

            if (!id) {
                target.current = null;

                return;
            }

            // Not shown until its detail is in the cache: the page would otherwise swap to its loading state under the top bar.
            const ready = await ensureDocument(queryClient, id).then(
                () => true,
                () => false,
            );

            if (!ready) {
                target.current = null;

                return;
            }

            // A later press has moved on from this one.
            if (target.current !== index) return;

            noteStepped();
            void navigate({ to: '/document/$id', params: { id }, replace: true, state: { stepFrom: { ...origin, opened: id } } });
        },
        [queryClient, navigate],
    );

    const position = at ? positionOf(at, total) : 0;
    const hasPrevious = at ? neighbourIndex(at, -1) >= 0 : false;
    const hasNext = at ? neighbourIndex(at, 1) < total : false;
    const stepBy = useCallback((by: -1 | 1) => void step(by), [step]);

    return useMemo(
        () => (isInList && isStepping ? { position, total, hasPrevious, hasNext, step: stepBy } : null),
        [isInList, isStepping, position, total, hasPrevious, hasNext, stepBy],
    );
}
