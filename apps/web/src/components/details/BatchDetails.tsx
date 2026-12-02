import { RowThumb } from '@/components/documents/RowThumb';
import { formatFileSize } from '@/lib/commonhelpers';
import type { Document } from '@reverie/shared';
import { ActionList } from './ActionRow';
import { BATCH_ACTIONS } from './registry';

const PREVIEW_COUNT = 4;

/** Several documents: how many and how big, a few of their pictures, and the actions that apply to all of them. */
export function BatchDetails({ documents, source }: { documents: Document[]; source: 'viewer' | 'selection' }) {
    const totalBytes = documents.reduce((sum, document) => sum + document.size_bytes, 0);

    return (
        <div className="space-y-4 p-4">
            <header className="space-y-2">
                <div className="flex -space-x-2">
                    {documents.slice(0, PREVIEW_COUNT).map((document) => (
                        <div key={document.id} className="size-12 shrink-0 rounded-lg ring-2 ring-background">
                            <RowThumb document={document} label={false} />
                        </div>
                    ))}
                </div>
                <div>
                    <h2 className="text-sm font-medium text-foreground">{documents.length.toLocaleString()} documents selected</h2>
                    <p className="text-xs text-muted-foreground">{formatFileSize(totalBytes)} in total</p>
                </div>
            </header>
            <ActionList>
                {BATCH_ACTIONS.map((Action, index) => (
                    <Action key={index} documents={documents} source={source} />
                ))}
            </ActionList>
        </div>
    );
}
