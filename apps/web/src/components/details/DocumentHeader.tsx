import { toInsightPhase } from '@/components/document-viewer/insights/insight-state';
import { RowThumb } from '@/components/documents/RowThumb';
import { getFileTypeConfig } from '@/components/ui/FileTypeIcon';
import type { Document } from '@reverie/shared';
import { CircleAlert, Sparkles } from 'lucide-react';

function ShimmerText({ children }: { children: string }) {
    return (
        <span
            className="animate-shimmer bg-linear-to-r from-muted-foreground via-foreground to-muted-foreground bg-clip-text text-transparent"
            style={{ backgroundSize: '200% 100%' }}
        >
            {children}
        </span>
    );
}

/** What the pipeline is doing with the document: narration while it works, the failure, or the file-type label. */
function PhaseLine({ document }: { document: Document }) {
    const phase = toInsightPhase(document);
    const typeLabel = getFileTypeConfig(document.mime_type).label;

    if (phase.kind === 'reading' || phase.kind === 'writing') {
        return (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Sparkles className="size-3 shrink-0 text-primary/70" />
                <ShimmerText>{phase.kind === 'reading' ? 'Reading document…' : 'Writing summary…'}</ShimmerText>
            </span>
        );
    }

    if (phase.kind === 'failed') {
        return (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CircleAlert className="size-3 shrink-0 text-destructive/80" />
                <span>Couldn&apos;t generate insights</span>
            </span>
        );
    }

    return <span className="text-xs text-muted-foreground">{typeLabel}</span>;
}

/** The top of the pane for one document: its picture, filename and what is happening to it. */
export function DocumentHeader({ document }: { document: Document }) {
    return (
        <header className="flex items-center gap-3">
            <div className="size-12 shrink-0">
                <RowThumb document={document} />
            </div>
            <div className="min-w-0">
                <h2 className="truncate text-sm font-medium text-foreground" title={document.original_filename}>
                    {document.original_filename}
                </h2>
                <PhaseLine document={document} />
            </div>
        </header>
    );
}
