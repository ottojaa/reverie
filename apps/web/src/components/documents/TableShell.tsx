import { cn } from '@/lib/utils';
import type { ReactNode, Ref } from 'react';

const MIN_WIDTH = 640;

/**
 * `comfortable` is the Files view's table and the folder pages' Recently added; `compact` is the Library's, where the
 * rows trade height for how many fit on a desktop screen.
 */
export type TableDensity = 'comfortable' | 'compact';

/** The height of a table row: the rows of the Files view and of a folder's Recently added must stay alike. */
export const ROW_HEIGHT = 52;

const ROW_HEIGHTS: Record<TableDensity, number> = { comfortable: ROW_HEIGHT, compact: 44 };

/** A row's first showing: it fades in. A row drawn again as the list scrolls back must not, so only the first mount carries it. */
export const ROW_APPEAR_CLASS = 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300 motion-safe:fill-mode-backwards';

export function rowHeight(density: TableDensity): number {
    return ROW_HEIGHTS[density];
}

interface TableShellProps {
    columns: string;
    /** Add the Folder column: only the library-wide view needs it, inside a folder every row is in that folder. */
    showFolder: boolean;
    bodyRef: Ref<HTMLDivElement>;
    /** The height of all the rows, so the page scrolls as if every row were drawn. */
    bodyHeight: number;
    children: ReactNode;
    density?: TableDensity;
}

/** The frame the document tables share: the header (Name, Folder, Size, Added) over a body the rows are positioned in. */
export function TableShell({ columns, showFolder, bodyRef, bodyHeight, children, density = 'comfortable' }: TableShellProps) {
    const isCompact = density === 'compact';

    return (
        <div className="overflow-x-auto rounded-xl bg-card">
            <div style={{ minWidth: MIN_WIDTH }}>
                <div
                    className={cn(
                        'grid items-center px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground',
                        isCompact ? 'h-[38px] gap-3' : 'gap-4 py-3.5',
                    )}
                    style={{ gridTemplateColumns: columns }}
                >
                    <span>Name</span>
                    {showFolder && <span>Folder</span>}
                    <span className="text-right">Size</span>
                    <span className="text-foreground">Added ↓</span>
                </div>
                <div ref={bodyRef} className="relative" style={{ height: bodyHeight }}>
                    {children}
                </div>
            </div>
        </div>
    );
}

/** The grid template of a table's rows, header included, so the columns line up. */
export function tableColumns(showFolder: boolean, density: TableDensity = 'comfortable'): string {
    if (density === 'compact') return showFolder ? 'minmax(0, 1fr) 150px 90px 140px' : 'minmax(0, 1fr) 90px 140px';

    return showFolder ? 'minmax(0, 1fr) 160px 96px 160px' : 'minmax(0, 1fr) 96px 160px';
}
