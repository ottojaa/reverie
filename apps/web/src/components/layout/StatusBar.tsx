import { UploadStatus } from '@/components/upload/UploadStatus';
import { Button } from '@/components/ui/button';
import { formatFileSize } from '@/lib/commonhelpers';
import { useSelection } from '@/lib/selection';
import { useSelectedDocuments } from '@/lib/useSelectedDocuments';
import { useViewCount } from '@/lib/viewCount';
import { X } from 'lucide-react';

/** "3 of 120 selected · 4.2 MB": the count out of what the page lists, when the page says; the size of what has loaded. Nothing when nothing is selected. */
function SelectionSummary() {
    const { ids, documents, source } = useSelectedDocuments();
    const { clear } = useSelection();
    const viewCount = useViewCount();

    if (ids.length === 0) return <span />;

    const totalBytes = documents.reduce((sum, document) => sum + document.size_bytes, 0);

    // On the viewer route the open document is what the pane shows; there is no selection to count or clear.
    if (source === 'viewer') {
        return <span className="truncate text-foreground">Viewing{documents.length > 0 && ` · ${formatFileSize(totalBytes)}`}</span>;
    }

    const count = ids.length.toLocaleString();

    return (
        <span className="flex min-w-0 items-center gap-1">
            <span className="truncate text-foreground">
                {viewCount === null ? count : `${count} of ${viewCount.toLocaleString()}`} selected
                {documents.length > 0 && ` · ${formatFileSize(totalBytes)}`}
            </span>
            <Button
                variant="ghost"
                size="icon-sm"
                className="size-5 text-muted-foreground"
                aria-label="Clear selection"
                title="Clear selection"
                onClick={clear}
            >
                <X className="size-3" />
            </Button>
        </span>
    );
}

/** The strip at the foot of the window: the selection on the left, the upload queue on the right. A click in it keeps the selection. */
export function StatusBar() {
    return (
        <footer data-keep-selection className="flex h-8 shrink-0 items-center justify-between gap-3 bg-sidebar px-3 text-xs">
            <SelectionSummary />
            <UploadStatus />
        </footer>
    );
}
