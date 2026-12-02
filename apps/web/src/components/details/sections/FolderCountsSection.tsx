import { MicroLabel } from '@/components/document-viewer/insights/MetaCell';
import { toOwnKindCount } from '@/lib/folders/tree';
import { cn } from '@/lib/utils';
import type { DocumentKind } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { DetailsSection } from '../DetailsSection';
import type { FolderSectionProps } from '../registry';

const COUNTS: { kind: DocumentKind; label: string }[] = [
    { kind: 'image', label: 'Photos' },
    { kind: 'video', label: 'Videos' },
    { kind: 'file', label: 'Files' },
];

interface CountCellProps {
    label: string;
    /** What the number says, and what a link opens: the folder's own files of this kind. */
    own: number;
    /** Files of this kind further down, in subfolders. */
    below: number;
    isLink: boolean;
}

function CountCell({ label, own, below, isLink }: CountCellProps) {
    return (
        <div className="min-w-0">
            <MicroLabel>{label}</MicroLabel>
            <p className={cn('mt-0.5 flex items-center gap-0.5 text-xs', isLink ? 'font-medium text-primary' : 'text-foreground/80')}>
                {own.toLocaleString()}
                {isLink && <ChevronRight className="size-3" aria-hidden />}
            </p>
            {below > 0 && <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{below.toLocaleString()} in subfolders</p>}
        </div>
    );
}

/**
 * How many photos, videos and files the folder itself holds, with a muted line for those further down in its subfolders.
 * A count with files of its own is a link to that kind's view of the folder, which lists exactly those files: teal with a
 * chevron at rest. With none of its own there is nothing to open, so it is plain text, as is a count of 0.
 */
export function FolderCountsSection({ folder }: FolderSectionProps) {
    if (folder.locked) return null;

    return (
        <DetailsSection isRuled>
            {/* The grid reaches 8px into the section's padding so each hover box has room around its text, and none touches the next label. */}
            <div className="-mx-2 grid grid-cols-3 gap-x-1">
                {COUNTS.map(({ kind, label }) => {
                    const own = toOwnKindCount(folder, kind);
                    const below = folder.kind_counts[kind] - own;

                    if (own === 0)
                        return (
                            <div key={kind} className="px-2 py-1">
                                <CountCell label={label} own={own} below={below} isLink={false} />
                            </div>
                        );

                    return (
                        <Link
                            key={kind}
                            to="/browse/$sectionId"
                            params={{ sectionId: folder.id }}
                            search={{ kind }}
                            aria-label={`${label}: ${own.toLocaleString()}${below > 0 ? `, ${below.toLocaleString()} in subfolders` : ''}, open`}
                            className="min-w-0 rounded-md px-2 py-1 transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                        >
                            <CountCell label={label} own={own} below={below} isLink />
                        </Link>
                    );
                })}
            </div>
        </DetailsSection>
    );
}
