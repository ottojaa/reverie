import { Button } from '@/components/ui/button';
import { ProcessingIndicator } from '@/components/ui/ProcessingIndicator';
import { SectionIcon } from '@/components/ui/SectionIcon';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useSectionEdit } from '@/lib/SectionEditContext';
import { useProcessingDocuments } from '@/lib/api';
import type { FolderWithChildren } from '@reverie/shared';
import { Pencil } from 'lucide-react';
import type { ReactNode, Ref } from 'react';

interface BrowseHeaderProps {
    /** The open folder, or null for the whole library. */
    section: FolderWithChildren | null;
    /** Replaces the folder's name as the title (a kind view is titled by its kind). */
    title?: string;
    /** The folder was refused as locked. One inside a locked folder has no `section` to name it. */
    isLocked?: boolean;
    subtitle: string | null;
    /** Leads the title (the kind view's back arrow). */
    back?: ReactNode;
    /** Keeps the right-hand side on the title's row, however long the description: the description wraps instead. */
    keepControlsBeside?: boolean;
    /** Sits right after the title's name (the folder page's edit button). */
    titleAction?: ReactNode;
    /** The title block (name, description, count line), for a gesture over it to act on. */
    titleRef?: Ref<HTMLDivElement>;
    /** The right-hand side: the folder's actions, or the layout switch. */
    children?: ReactNode;
}

/** Title and subtitle on the left, whatever the view offers on the right. */
export function BrowseHeader({ section, title, isLocked, subtitle, back, keepControlsBeside, titleAction, titleRef, children }: BrowseHeaderProps) {
    return (
        <div className="mb-1 flex flex-wrap items-end justify-between gap-4">
            <div className={cn('flex min-w-0 items-center gap-3', keepControlsBeside && 'flex-1 basis-80')}>
                {back}
                <div ref={titleRef} className="min-w-0">
                    <div className="flex items-center gap-2">
                        <h1 className="flex min-w-0 items-center gap-2 text-[28px] font-semibold leading-[34px] tracking-tight">
                            {!title && section?.emoji && <SectionIcon value={section.emoji} className="size-7" />}
                            {title ?? section?.name ?? (isLocked ? 'Locked folder' : 'My Files')}
                        </h1>
                        {titleAction}
                    </div>
                    {!title && section?.description && <p className="mt-1 text-sm text-muted-foreground">{section.description}</p>}
                    <p className="mt-0.5 min-h-5 text-sm text-primary">{subtitle}</p>
                </div>
            </div>
            {children && <div className={cn('flex items-center gap-3', keepControlsBeside ? 'shrink-0' : 'flex-wrap')}>{children}</div>}
        </div>
    );
}

/** The touch layout's folder buttons: its processing spinner and a labelled edit button. */
export function FolderActions({ section, folderId, isLoading }: { section: FolderWithChildren | null; folderId: string; isLoading: boolean }) {
    const { openEdit } = useSectionEdit();

    return (
        <>
            <FolderProcessingBadge folderId={folderId} visible={!isLoading} />
            {section && (
                <Button variant="outline" size="sm" className="shrink-0" onClick={() => openEdit(section)}>
                    <Pencil className="mr-2 size-4" />
                    Edit folder
                </Button>
            )}
        </>
    );
}

/** The desktop page's edit button: a small pencil after the folder's name, so nothing on the right-hand side depends on it. */
export function EditFolderButton({ section }: { section: FolderWithChildren }) {
    const { openEdit } = useSectionEdit();

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label="Edit folder"
                    className="size-[30px] text-muted-foreground"
                    onClick={() => openEdit(section)}
                >
                    <Pencil className="size-4" />
                </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={4}>
                Edit folder
            </TooltipContent>
        </Tooltip>
    );
}

/**
 * The folder's processing spinner. It asks the server for the folder's still-processing documents of every
 * kind; a finished job refreshes the lists and the spinner goes with it.
 */
export function FolderProcessingBadge({ folderId, visible }: { folderId: string; visible: boolean }) {
    const { data } = useProcessingDocuments(folderId);

    return <ProcessingIndicator documents={data?.items ?? []} variant="badge" visible={visible} />;
}
