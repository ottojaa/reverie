import type { Document } from '@reverie/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { DocumentPaging } from './paging.js';
import { useLatest } from './useLatest.js';

/** A load shorter than this shows nothing: a flash of progress is noise. */
const PROGRESS_DELAY_MS = 250;

interface SelectAllOptions {
    documents: Document[];
    paging: DocumentPaging | undefined;
    onSelect: (ids: string[]) => void;
}

/**
 * ⌘A: loads the pages still to come, then selects every document, so the bar and the delete confirmation count the true
 * total. `loaded` is the number of documents so far once the load has lasted a moment, null otherwise.
 */
export function useSelectAll({ documents, paging, onSelect }: SelectAllOptions) {
    const [loaded, setLoaded] = useState<number | null>(null);
    const live = useLatest({ documents, paging, onSelect });
    const run = useRef<{ cancelled: boolean } | null>(null);

    const cancel = useCallback(() => {
        if (run.current) run.current.cancelled = true;
    }, []);

    useEffect(() => cancel, [cancel]);

    /** Whether a ⌘A run is under way, from its first instant: `loaded` stays null for the first moment, but Esc must already cancel. */
    const isRunning = useCallback(() => run.current !== null && !run.current.cancelled, []);

    const selectAll = useCallback(async () => {
        if (run.current && !run.current.cancelled) return;

        const mine = { cancelled: false };
        run.current = mine;
        const { paging: source } = live.current;
        let documents = live.current.documents;
        const timer = window.setTimeout(() => setLoaded(documents.length), PROGRESS_DELAY_MS);

        try {
            let more = source?.hasMore() ?? false;

            while (source && more && !mine.cancelled) {
                const page = await source.loadMore();
                documents = page.documents;
                more = page.hasMore;
                setLoaded((current) => (current === null ? current : documents.length));
            }
        } catch {
            mine.cancelled = true;
            toast.error('Could not load every document: nothing was selected.');
        } finally {
            window.clearTimeout(timer);
            setLoaded(null);

            // A cancelled run ends later than the ⌘A that replaced it may have started: only clear the run that is still this one.
            if (run.current === mine) run.current = null;
        }

        if (!mine.cancelled) live.current.onSelect(documents.map((doc) => doc.id));
    }, [live]);

    return { selectAll, cancel, isRunning, loaded };
}
