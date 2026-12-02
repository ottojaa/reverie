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
    /** The documents the page lists: the status bar counts the selection out of them. */
    documents: Document[];
    children: ReactNode;
}

/**
 * What the dashboard and the kind views share: the page padding, and a click outside a document clearing the selection.
 * The shell's own controls (toolbar, details pane, status bar, and the dialogs and popovers they open) mark themselves
 * `data-keep-selection`, and a click inside one leaves the selection alone.
 */
export function BrowseFrame({ documents, children }: BrowseFrameProps) {
    const selection = useSelectionOptional();

    useReportViewCount(documents.length);

    useEffect(() => {
        if (!selection) return;

        const handler = (e: MouseEvent) => {
            const target = e.target instanceof Node ? e.target : null;

            if (target && (target as Element).closest?.('[data-document-card], [data-keep-selection]')) return;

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
