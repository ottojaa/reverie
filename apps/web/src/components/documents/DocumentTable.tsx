import { revealRow, tableNavLayout } from '@/lib/browse/nav/layouts';
import { useNavList } from '@/lib/browse/nav/NavContext';
import { useOpenById } from '@/lib/browse/nav/useOpenById';
import { useVirtualTable } from '@/lib/hooks/useVirtualTable';
import { flattenTree } from '@/lib/folders/tree.js';
import { useSections } from '@/lib/sections';
import { documentKindOf, type Document } from '@reverie/shared';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { DocumentRow } from './DocumentRow';
import { rowHeight, TableShell, tableColumns, type TableDensity } from './TableShell';

interface DocumentTableProps {
    documents: Document[];
    fetchNextPage?: () => void;
    hasNextPage?: boolean;
    /** Add the Folder column: only the library-wide view needs it, inside a folder every row is in that folder. */
    showFolder: boolean;
    /** Open at the scroll position the router remembered; false when the list is a different one than that was kept for. */
    restoreScroll?: boolean;
    /** `compact` is the 44 px rows of the desktop folder page and the Library. */
    density?: TableDensity;
    /** What leads a row: the type badge, the thumbnail, or (`by-kind`) the thumbnail for a photo or video and the badge for a file. */
    leading?: 'badge' | 'thumbnail' | 'by-kind';
    /** Names the table in the offset cache: each sits under a different page header. */
    cacheKey?: string;
}

function toRowLeading(leading: 'badge' | 'thumbnail' | 'by-kind', document: Document): 'badge' | 'thumbnail' {
    if (leading !== 'by-kind') return leading;

    return documentKindOf(document.mime_type) === 'file' ? 'badge' : 'thumbnail';
}

/** The Files view: newest first by upload date (the order the server pages in), so no column sorts. */
export function DocumentTable({
    documents,
    fetchNextPage,
    hasNextPage,
    showFolder,
    restoreScroll = true,
    density = 'comfortable',
    leading = 'badge',
    cacheKey = 'files',
}: DocumentTableProps) {
    const { data: sections } = useSections();
    const folderNames = useMemo(() => new Map(flattenTree(sections ?? []).map(({ folder }) => [folder.id, folder.name])), [sections]);
    const orderedIds = useMemo(() => documents.map((d) => d.id), [documents]);
    const orderedIdsRef = useRef(orderedIds);
    orderedIdsRef.current = orderedIds;
    const getOrderedIds = useCallback(() => orderedIdsRef.current, []);
    const columns = tableColumns(showFolder, density);
    const { bodyRef, virtualizer, virtualItems, scrollMargin } = useVirtualTable({
        cacheKey,
        rowCount: documents.length,
        rowKey: (index) => documents[index]?.id ?? index,
        rowHeight: rowHeight(density),
        hasNextPage,
        fetchNextPage,
        restoreScroll,
    });

    const openById = useOpenById(documents);

    // Only the compact list fades its rows in, and each row once: the ids drawn so far are kept for as long as the list lives.
    const shownIds = useRef(new Set<string>());

    useEffect(() => {
        virtualItems.forEach((item) => {
            const id = documents[item.index]?.id;

            if (id) shownIds.current.add(id);
        });
    }, [virtualItems, documents]);

    useNavList({
        getElement: () => bodyRef.current,
        getLayout: () => tableNavLayout(orderedIds, virtualizer.measurementsCache, scrollMargin, bodyRef.current?.clientWidth ?? 0),
        reveal: (rowIndex) => revealRow(virtualizer, rowIndex),
        open: openById,
    });

    return (
        <TableShell columns={columns} showFolder={showFolder} bodyRef={bodyRef} bodyHeight={virtualizer.getTotalSize()} density={density}>
            {virtualItems.map((virtualRow) => {
                const document = documents[virtualRow.index];

                if (!document) return null;

                return (
                    <DocumentRow
                        key={virtualRow.key}
                        document={document}
                        getOrderedIds={getOrderedIds}
                        columns={columns}
                        density={density}
                        appear={density === 'compact' && !shownIds.current.has(document.id)}
                        leading={toRowLeading(leading, document)}
                        folderName={showFolder ? (document.folder_id ? (folderNames.get(document.folder_id) ?? null) : null) : undefined}
                        style={{ top: virtualRow.start - scrollMargin, height: virtualRow.size }}
                    />
                );
            })}
        </TableShell>
    );
}
