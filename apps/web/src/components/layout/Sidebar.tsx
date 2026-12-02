import { FolderTree } from '@/components/folderTree/FolderTree';
import { CreateSectionModal } from '@/components/sections';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/lib/api/users';
import { useAuth } from '@/lib/auth';
import { useSections } from '@/lib/sections';
import type { DocumentKind } from '@reverie/shared';
import { Link, useLocation, useParams, useSearch } from '@tanstack/react-router';
import { Bot, Clock, Copy, FileText, Image, Map, Plus, Sparkles, Trash2, Video, X, type LucideIcon } from 'lucide-react';
import type { RefObject } from 'react';
import { useState } from 'react';
import { useOrganize } from './OrganizeContext';
import { SidebarFooter } from './SidebarFooter';
import { SidebarButton, SidebarLink } from './SidebarLink';
import type { TreeDragHandlers } from './treeDrag';

interface SidebarProps {
    /** Closes the drawer; set only while the sidebar is the drawer of a narrow window. */
    onClose?: (() => void) | undefined;
    treeDragHandlersRef: RefObject<TreeDragHandlers | null>;
}

const KIND_ENTRIES: { kind: DocumentKind; label: string; icon: LucideIcon }[] = [
    { kind: 'image', label: 'Photos', icon: Image },
    { kind: 'video', label: 'Videos', icon: Video },
    { kind: 'file', label: 'Files', icon: FileText },
];

function SectionLabel({ children }: { children: string }) {
    return <p className="px-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{children}</p>;
}

/** The Folders label with the button for a new top-level folder; the tree and its filter sit under it. */
function FoldersHeader({ onNewFolder }: { onNewFolder: () => void }) {
    return (
        <div className="flex items-center justify-between">
            <SectionLabel>Folders</SectionLabel>
            <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground dark:hover:bg-sidebar-accent"
                aria-label="New folder"
                title="New folder"
                onClick={onNewFolder}
            >
                <Plus className="size-[18px]" />
            </Button>
        </div>
    );
}

function FolderSkeleton({ onNewFolder }: { onNewFolder: () => void }) {
    return (
        <>
            <div className="space-y-0.5">
                {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="flex items-center gap-2 rounded-md px-2 py-1.5" style={{ paddingLeft: 8 + (i % 2) * 20 }}>
                        <Skeleton className="size-4 shrink-0 rounded" />
                        <Skeleton className="size-4 shrink-0 rounded" />
                        <Skeleton className="h-4 max-w-[120px] flex-1" />
                    </div>
                ))}
            </div>
            <Button
                type="button"
                variant="ghost"
                className="w-full justify-start gap-2 px-2 py-1.5 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground dark:hover:bg-sidebar-accent"
                onClick={onNewFolder}
            >
                <Plus className="size-4" />
                New folder
            </Button>
        </>
    );
}

function LibraryLinks({ onClose }: { onClose: (() => void) | undefined }) {
    const { pathname } = useLocation();
    const { sectionId } = useParams({ strict: false }) as { sectionId?: string };
    const { kind } = useSearch({ strict: false }) as { kind?: DocumentKind };
    const isLibrary = pathname.startsWith('/browse') && !sectionId;

    return (
        <div className="flex flex-col gap-0.5">
            <SectionLabel>Library</SectionLabel>
            <SidebarLink to="/browse" search={{}} icon={Clock} label="Recent" isActive={isLibrary && !kind} onClick={onClose} />
            {KIND_ENTRIES.map((entry) => (
                <SidebarLink
                    key={entry.kind}
                    to="/browse"
                    search={{ kind: entry.kind }}
                    icon={entry.icon}
                    label={entry.label}
                    isActive={isLibrary && kind === entry.kind}
                    onClick={onClose}
                />
            ))}
        </div>
    );
}

function ToolLinks({ isAdmin, onClose }: { isAdmin: boolean; onClose: (() => void) | undefined }) {
    const { pathname } = useLocation();
    const { openOrganize } = useOrganize();
    const isAt = (prefix: string) => pathname.startsWith(prefix);

    return (
        <div className="flex flex-col gap-0.5">
            <SectionLabel>Tools</SectionLabel>
            <SidebarButton
                icon={Sparkles}
                label="Organize"
                kbd="⌘⇧O"
                onClick={() => {
                    onClose?.();
                    openOrganize();
                }}
            />
            <SidebarLink to="/canvas" preload="intent" icon={Map} label="Canvas" isActive={isAt('/canvas')} onClick={onClose} />
            <SidebarLink to="/duplicates" icon={Copy} label="Duplicates" isActive={isAt('/duplicates')} onClick={onClose} />
            {isAdmin && <SidebarLink to="/agent" icon={Bot} label="Assistant" isActive={isAt('/agent')} onClick={onClose} />}
            <SidebarLink to="/trash" icon={Trash2} label="Trash" isActive={isAt('/trash')} onClick={onClose} />
        </div>
    );
}

/** The sidebar's content: logo, Library, Folders, Tools, footer. The frame decides whether it is a panel or the drawer. */
export function Sidebar({ onClose, treeDragHandlersRef }: SidebarProps) {
    const { sectionId } = useParams({ strict: false }) as { sectionId?: string };
    const { pathname } = useLocation();
    const { user: authUser } = useAuth();
    const { data: userFromQuery } = useUser();
    const { data: sections = [], isLoading } = useSections();
    const user = userFromQuery ?? authUser;

    // Where the create dialog puts the new folder; undefined while it is closed, null for the top level.
    const [newFolderParent, setNewFolderParent] = useState<string | null>();

    return (
        <div className="flex h-full min-h-0 flex-col bg-sidebar">
            <div className="flex h-12 shrink-0 items-center justify-between gap-2 px-4">
                <Link to="/browse" search={{}} className="flex min-w-0 items-center gap-2" onClick={onClose}>
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                        <span className="text-sm font-bold">R</span>
                    </div>
                    <span className="text-base font-semibold tracking-tight">Reverie</span>
                </Link>
                {onClose && (
                    <Button type="button" variant="ghost" size="icon-sm" className="shrink-0" onClick={onClose} aria-label="Close menu">
                        <X className="size-5" />
                    </Button>
                )}
            </div>

            <nav className="relative flex min-h-0 flex-1 touch-pan-y flex-col gap-4 overflow-y-auto px-2 pb-3 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                <LibraryLinks onClose={onClose} />

                {/* In a tall window only the folder tree scrolls, so Tools stay in reach however long it is; in a short one the whole list scrolls. */}
                <div className="flex min-h-40 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    <FoldersHeader onNewFolder={() => setNewFolderParent(null)} />
                    {isLoading ? (
                        <FolderSkeleton onNewFolder={() => setNewFolderParent(null)} />
                    ) : (
                        <FolderTree
                            tree={sections}
                            currentId={sectionId}
                            dragHandlersRef={treeDragHandlersRef}
                            onNewFolder={setNewFolderParent}
                            onClose={onClose}
                        />
                    )}
                </div>

                <ToolLinks isAdmin={user?.role === 'admin'} onClose={onClose} />
            </nav>

            <SidebarFooter user={user} pathname={pathname} onClose={onClose} />

            <CreateSectionModal
                open={newFolderParent !== undefined}
                onOpenChange={(open) => !open && setNewFolderParent(undefined)}
                parentId={newFolderParent ?? null}
            />
        </div>
    );
}
