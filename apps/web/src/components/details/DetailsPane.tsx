import { Skeleton } from '@/components/ui/skeleton';
import { useSelectedDocuments } from '@/lib/useSelectedDocuments';
import { BatchDetails } from './BatchDetails';
import { DocumentDetails } from './DocumentDetails';
import { FolderDetails } from './FolderDetails';

function DetailsSkeleton() {
    return (
        <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading details">
            <div className="flex items-center gap-3">
                <Skeleton className="size-12 rounded-lg" />
                <Skeleton className="h-4 w-40" />
            </div>
            <Skeleton className="h-16 w-full" />
        </div>
    );
}

function NothingSelected() {
    return (
        <>
            <FolderDetails />
            <p className="p-4 text-center text-sm text-muted-foreground empty:hidden">Select a document to see its details.</p>
        </>
    );
}

/** The right-hand pane: what is open or selected. The one reader of the selection besides the status bar. */
export function DetailsPane() {
    const { ids, source, documents, isLoading } = useSelectedDocuments();

    if (ids.length === 0) return <NothingSelected />;

    if (documents.length === 0)
        return isLoading ? <DetailsSkeleton /> : <p className="p-4 text-sm text-muted-foreground">These documents are no longer available.</p>;

    if (documents.length === 1) return <DocumentDetails document={documents[0]!} source={source} />;

    return <BatchDetails documents={documents} source={source} />;
}
