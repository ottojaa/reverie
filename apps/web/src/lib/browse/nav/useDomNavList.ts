import { NAV_SCROLL_PADDING_END } from '@/lib/browse/nav/layouts';
import { useNavList } from '@/lib/browse/nav/NavContext';
import { useOpenDocument } from '@/lib/hooks/useOpenDocument';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import type { Document } from '@reverie/shared';
import type { RefObject } from 'react';
import { measureDomLayout } from './domLayout.js';

const EDGE_MARGIN = 8;

/** The keyboard and the drag box for a plain (not virtualized) grid of document cards: its layout is read from the page. */
export function useDomNavList(ref: RefObject<HTMLElement | null>, documents: Document[]): void {
    const scrollContainerRef = useScrollContainer();
    const openDocument = useOpenDocument();

    useNavList({
        getElement: () => ref.current,
        getLayout: () => (ref.current ? measureDomLayout(ref.current).layout : { rows: [], order: [] }),
        reveal: (rowIndex) => {
            const scroller = scrollContainerRef.current;
            const element = ref.current ? measureDomLayout(ref.current).elements[rowIndex]?.[0] : undefined;

            if (!scroller || !element) return;

            const bounds = scroller.getBoundingClientRect();
            const rect = element.getBoundingClientRect();

            if (rect.top < bounds.top) return scroller.scrollBy({ top: rect.top - bounds.top - EDGE_MARGIN });

            const limit = bounds.bottom - NAV_SCROLL_PADDING_END;

            if (rect.bottom > limit) scroller.scrollBy({ top: rect.bottom - limit + EDGE_MARGIN });
        },
        open: (key) => {
            const document = documents.find((candidate) => candidate.id === key);

            if (document) openDocument(document);
        },
    });
}
