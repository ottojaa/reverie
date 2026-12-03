import { kindTitle, type BrowseKind } from '@/lib/browse/browse-kinds';
import { cn } from '@/lib/utils';
import type { DocumentSummaryResponse } from '@reverie/shared';

const FILTERS: readonly BrowseKind[] = ['all', 'image', 'video', 'file'];

interface KindFilterProps {
    kind: BrowseKind;
    /** The folder's per-kind totals; none while they load, and the counts wait for them. */
    summary: DocumentSummaryResponse | undefined;
    onChange: (kind: BrowseKind) => void;
}

function toCount(summary: DocumentSummaryResponse, kind: BrowseKind): number {
    if (kind === 'all') return summary.image.count + summary.video.count + summary.file.count;

    return summary[kind].count;
}

/** All / Photos / Videos / Files, each with how many the folder holds: what the folder page's files are narrowed to. */
export function KindFilter({ kind, summary, onChange }: KindFilterProps) {
    return (
        <div role="group" aria-label="Show" className="inline-flex h-10 items-center gap-0.5 rounded-[10px] bg-muted p-[3px]">
            {FILTERS.map((value) => {
                const isActive = value === kind;

                return (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => onChange(value)}
                        className={cn(
                            'flex h-full min-w-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
                            isActive && 'bg-primary/20 text-primary hover:text-primary',
                        )}
                    >
                        {kindTitle(value)}
                        {summary && <span className="text-xs font-normal tabular-nums opacity-70">{toCount(summary, value)}</span>}
                    </button>
                );
            })}
        </div>
    );
}
