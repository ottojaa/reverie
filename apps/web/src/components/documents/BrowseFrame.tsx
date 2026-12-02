import { useSelectionOptional } from '@/lib/selection';
import { useReportViewCount } from '@/lib/viewCount';
import type { Document } from '@reverie/shared';
import { useEffect, type ReactNode } from 'react';

/** How long a load lasts before it is worth drawing placeholders: a fast load shows none. */
export const SKELETON_DELAY_MS = 200;

/** The banner a Browse view shows when its documents fail to load (a locked folder has its own notice). */
export function LoadFailedBanner() {
    return <div className="rounded-lg border border-destructive bg-destructive/10 p-4 text-destructive">Failed to load documents. Please try again.</div>;
}

interface BrowseFrameProps {
    /** The documents the page has loaded: the status bar counts the selection out of them. */
    documents: Document[];
    /** How many documents the page lists in all, when it pages and knows; the status bar counts out of this instead. */
    total?: number | undefined;
    children: ReactNode;
}

/**
 * What the dashboard and the kind views share: the page padding, and a click on empty space clearing the selection.
 * "Empty space" is a click inside the content area that lands on no document. A click anywhere else (the toolbar, the
 * details pane, the status bar, the sidebar, a dialog or menu opened from them) leaves the selection alone.
 */
export function BrowseFrame({ documents, total, children }: BrowseFrameProps) {
    const selection = useSelectionOptional();

    useReportViewCount(Math.max(total ?? 0, documents.length));

    useEffect(() => {
        if (!selection) return;

        const handler = (e: MouseEvent) => {
            const target = e.target instanceof Element ? e.target : null;

            if (!target?.closest('#main-scroll-area')) return;

            if (target.closest('[data-document-card]')) return;

            selection.clear();
        };

        document.addEventListener('click', handler);

        return () => document.removeEventListener('click', handler);
    }, [selection]);

    return (
        <div className="relative flex min-h-full flex-col">
            <div className="flex-1 p-4">{children}</div>
        </div>
    );
}
