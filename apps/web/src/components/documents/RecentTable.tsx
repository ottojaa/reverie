import { useExpandedGroups } from '@/lib/browse/expanded-groups';
import { groupFolderId, recentEntries, recentRows, rowDocumentIds, type RecentEntry } from '@/lib/browse/recent-rows';
import { tableNavLayout, type TableEntry } from '@/lib/browse/nav/layouts';
import { useNavList } from '@/lib/browse/nav/NavContext';
import { useOpenDocument } from '@/lib/hooks/useOpenDocument';
import { useVirtualTable } from '@/lib/hooks/useVirtualTable';
import { flattenTree } from '@/lib/folders/tree.js';
import { useSections } from '@/lib/sections';
import type { Document } from '@reverie/shared';
import { useEffect, useMemo, useRef } from 'react';
import { DocumentRow } from './DocumentRow';
import { groupNavKey, RecentGroupRow } from './RecentGroupRow';
import { rowHeight, TableShell, tableColumns, type TableDensity } from './TableShell';

interface RecentTableProps {
    /** The loaded documents, newest first. */
    documents: Document[];
    /** 'library', or the folder's id: names the list whose opened groups are remembered. */
    scope: string;
    showFolder: boolean;
    fetchNextPage?: () => void;
    hasNextPage?: boolean;
    density?: TableDensity;
}

/** What the keyboard calls a row: a group by its own key, a document by its id (a member of an open group is its document). */
function toTableEntry(entry: RecentEntry<Document>): TableEntry {
    if (entry.type === 'member') return { key: entry.doc.id, ids: [entry.doc.id] };

    if (entry.row.type === 'group') return { key: groupNavKey(entry.row.key), ids: rowDocumentIds(entry.row) };

    return { key: entry.row.doc.id, ids: [entry.row.doc.id] };
}

/** Recently added: the newest documents with batches of media folded into one row and same-name files stacked. */
export function RecentTable({ documents, scope, showFolder, fetchNextPage, hasNextPage, density = 'comfortable' }: RecentTableProps) {
    const { data: sections } = useSections();
    const folderNames = useMemo(() => new Map(flattenTree(sections ?? []).map(({ folder }) => [folder.id, folder.name])), [sections]);
    const { open, toggle } = useExpandedGroups(scope);
    const rows = useMemo(() => recentRows(documents), [documents]);
    const entries = useMemo(() => recentEntries(rows, open), [rows, open]);
    // Range selection runs over every loaded document in the order the list shows them, collapsed members included.
    const orderedIds = useMemo(() => rows.flatMap(rowDocumentIds), [rows]);
    const columns = tableColumns(showFolder, density);
    const isCompact = density === 'compact';
    const { bodyRef, virtualizer, virtualItems, scrollMargin } = useVirtualTable({
        cacheKey: `recent:${scope}`,
        rowCount: entries.length,
        rowKey: (index) => entries[index]?.key ?? index,
        rowHeight: rowHeight(density),
        hasNextPage,
        fetchNextPage,
    });

    const openDocument = useOpenDocument();

    useNavList({
        getElement: () => bodyRef.current,
        getLayout: () => tableNavLayout(entries.map(toTableEntry), virtualizer.measurementsCache, scrollMargin, bodyRef.current?.clientWidth ?? 0, orderedIds),
        reveal: (rowIndex) => virtualizer.scrollToIndex(rowIndex, { align: 'auto' }),
        open: (key) => {
            // A group opens or closes; anything else is one document.
            const group = rows.find((row) => row.type === 'group' && groupNavKey(row.key) === key);

            if (group) return toggle(group.key);

            const document = documents.find((candidate) => candidate.id === key);

            if (document) openDocument(document);
        },
    });

    // Only the compact (Library) list fades its rows in, and each row once: the keys drawn so far are kept for as long as the list lives.
    const shownKeys = useRef(new Set<string>());
    const isFirstShowing = (key: string) => isCompact && !shownKeys.current.has(key);

    useEffect(() => {
        virtualItems.forEach((item) => {
            const key = entries[item.index]?.key;

            if (key) shownKeys.current.add(key);
        });
    }, [virtualItems, entries]);

    const folderName = (folderId: string | null) => (showFolder ? (folderId ? (folderNames.get(folderId) ?? null) : null) : undefined);

    const renderEntry = (entry: RecentEntry<Document>, style: React.CSSProperties) => {
        if (entry.type === 'member') {
            return (
                <DocumentRow
                    key={entry.key}
                    document={entry.doc}
                    orderedIds={orderedIds}
                    columns={columns}
                    folderName={folderName(entry.doc.folder_id)}
                    style={style}
                    leading="thumbnail"
                    member
                    density={density}
                    appear={isFirstShowing(entry.key)}
                />
            );
        }

        const { row } = entry;

        if (row.type === 'group') {
            return (
                <RecentGroupRow
                    key={entry.key}
                    row={row}
                    expanded={entry.expanded}
                    onToggle={toggle}
                    orderedIds={orderedIds}
                    columns={columns}
                    folderName={folderName(groupFolderId(row))}
                    style={style}
                    density={density}
                    appear={isFirstShowing(entry.key)}
                />
            );
        }

        return (
            <DocumentRow
                key={entry.key}
                document={row.doc}
                orderedIds={orderedIds}
                columns={columns}
                folderName={folderName(row.doc.folder_id)}
                style={style}
                leading="thumbnail"
                density={density}
                appear={isFirstShowing(entry.key)}
            />
        );
    };

    return (
        <TableShell columns={columns} showFolder={showFolder} bodyRef={bodyRef} bodyHeight={virtualizer.getTotalSize()} density={density}>
            {virtualItems.map((virtualRow) => {
                const entry = entries[virtualRow.index];

                return entry ? renderEntry(entry, { top: virtualRow.start - scrollMargin, height: virtualRow.size }) : null;
            })}
        </TableShell>
    );
}
