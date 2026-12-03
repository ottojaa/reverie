import { DocumentTable } from './DocumentTable';
import type { TableDensity } from './TableShell';
import type { Document } from '@reverie/shared';

interface RecentTableProps {
    /** The loaded documents, newest first. */
    documents: Document[];
    /** 'library', or the folder's id: names the list in the offset cache. */
    scope: string;
    showFolder: boolean;
    fetchNextPage?: () => void;
    hasNextPage?: boolean;
    density?: TableDensity;
}

/** Recently added: the newest documents, one file per row, each led by its picture. */
export function RecentTable({ documents, scope, showFolder, fetchNextPage, hasNextPage, density = 'comfortable' }: RecentTableProps) {
    return (
        <DocumentTable
            documents={documents}
            fetchNextPage={fetchNextPage}
            hasNextPage={hasNextPage}
            showFolder={showFolder}
            density={density}
            leading="thumbnail"
            cacheKey={`recent:${scope}`}
        />
    );
}
