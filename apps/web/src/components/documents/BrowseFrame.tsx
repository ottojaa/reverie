import { UploadFAB } from '@/components/upload';
import { registerPage } from '@/lib/browse/dive/controller';
import { NavContext } from '@/lib/browse/nav/NavContext';
import type { DocumentPaging } from '@/lib/browse/nav/paging';
import { SelectAllProgress } from '@/lib/browse/nav/SelectAllProgress';
import { SelectionBox } from '@/lib/browse/nav/SelectionBox';
import { useBoxSelect } from '@/lib/browse/nav/useBoxSelect';
import { useBrowseNav, useNavModel } from '@/lib/browse/nav/useBrowseNav';
import { useSelectionOptional } from '@/lib/selection';
import type { Document } from '@reverie/shared';
import { useEffect, useRef, type ReactNode } from 'react';
import { SelectionBanner } from './SelectionBanner';

/** How long a load lasts before it is worth drawing placeholders: a fast load shows none. */
export const SKELETON_DELAY_MS = 200;

/** The banner a Browse view shows when its documents fail to load (a locked folder has its own notice). */
export function LoadFailedBanner() {
    return <div className="rounded-lg border border-destructive bg-destructive/10 p-4 text-destructive">Failed to load documents. Please try again.</div>;
}

interface BrowseFrameProps {
    /** The documents the selection banner can act on (download needs their URLs). */
    documents: Document[];
    /** How to load the rest of `documents`, for ⌘A and for arrowing past the last loaded row; omit when everything is loaded. */
    paging?: DocumentPaging;
    /** The page's header (`BrowseHeader`): a dive never moves it, only the `children` under it. */
    header: ReactNode;
    children: ReactNode;
}

/**
 * What the dashboard and the kind views share: the page padding, the upload button, the selection banner, a click outside
 * a document clearing the selection, and the keyboard and drag box that act on the lists inside. The header sits above
 * the content as its own block: the content is what a dive moves.
 */
export function BrowseFrame({ documents, paging, header, children }: BrowseFrameProps) {
    const selection = useSelectionOptional();
    const frameRef = useRef<HTMLDivElement>(null);
    const boxRef = useRef<HTMLDivElement>(null);
    const model = useNavModel();
    const { selectingLoaded } = useBrowseNav({ model, frameRef, documents, paging });
    const { consumeClick } = useBoxSelect({ model, frameRef, boxRef });

    useEffect(() => {
        if (!selection) return;

        const handler = (e: MouseEvent) => {
            // The click that ends a drag box is not a click on empty space.
            if (consumeClick()) return;

            const target = e.target instanceof Node ? e.target : null;

            if (target && (target as Element).closest?.('[data-document-card]')) return;

            selection.clear();
        };

        document.addEventListener('click', handler);

        return () => document.removeEventListener('click', handler);
    }, [selection, consumeClick]);

    const hasSelection = (selection?.selectedIds.size ?? 0) > 0;

    return (
        <NavContext.Provider value={model.context}>
            {/* Focusable (not tabbable) so a key press can take focus off a clicked card and the browser's own ring stays away. */}
            <div ref={frameRef} tabIndex={-1} className="relative flex min-h-full flex-col outline-none">
                <div className={`flex-1 p-6 transition-[padding-bottom] duration-200 ${hasSelection ? 'pb-24' : ''}`}>
                    {/* Plain blocks, no padding or border: the header's bottom margin and the content's first margin collapse as if they were siblings. */}
                    <div data-page-header>{header}</div>
                    {/* What a dive moves; the upload button (fixed) stays outside it, so a transform on the content cannot carry it. */}
                    <div ref={registerPage}>
                        {/* The page's content in a plain block of its own, so a dive can scale or fade it apart from the page's box. */}
                        <div data-page-content>{children}</div>
                    </div>
                </div>
                <UploadFAB />
                <SelectionBox boxRef={boxRef} />
                <SelectAllProgress loaded={selectingLoaded} />
                <SelectionBanner documents={documents} frameRef={frameRef} />
            </div>
        </NavContext.Provider>
    );
}
