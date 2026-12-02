import { MetaCell } from '@/components/document-viewer/insights/MetaCell';
import { toOwnKindCount } from '@/lib/folders/tree';
import type { DocumentKind } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { DetailsSection } from '../DetailsSection';
import type { FolderSectionProps } from '../registry';

const COUNTS: { kind: DocumentKind; label: string }[] = [
    { kind: 'image', label: 'Photos' },
    { kind: 'video', label: 'Videos' },
    { kind: 'file', label: 'Files' },
];

/**
 * How many photos, videos and files the folder holds, counting what is inside its subfolders. Each count opens that
 * kind's view of the folder, which lists only the folder's own files: a count whose files all sit in subfolders has
 * nothing to open there, so it is plain text, as is a count of 0.
 */
export function FolderCountsSection({ folder }: FolderSectionProps) {
    if (folder.locked) return null;

    return (
        <DetailsSection isRuled>
            {/* The grid reaches 8px into the section's padding so each hover box has room around its text, and none touches the next label. */}
            <div className="-mx-2 grid grid-cols-3 gap-x-1">
                {COUNTS.map(({ kind, label }) => {
                    const count = folder.kind_counts[kind];
                    const cell = <MetaCell label={label} value={count.toLocaleString()} />;

                    if (toOwnKindCount(folder, kind) === 0)
                        return (
                            <div key={kind} className="px-2 py-1">
                                {cell}
                            </div>
                        );

                    return (
                        <Link
                            key={kind}
                            to="/browse/$sectionId"
                            params={{ sectionId: folder.id }}
                            search={{ kind }}
                            aria-label={`${label}: ${count.toLocaleString()}, open`}
                            className="min-w-0 rounded-md px-2 py-1 transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
                        >
                            {cell}
                        </Link>
                    );
                })}
            </div>
        </DetailsSection>
    );
}
