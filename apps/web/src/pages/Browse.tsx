import { BrowseDashboard } from '@/components/documents/BrowseDashboard';
import { BrowseKindView } from '@/components/documents/BrowseKindView';
import { FolderPage } from '@/components/documents/FolderPage';
import { LibraryDashboard } from '@/components/documents/library/LibraryDashboard';
import { toBrowseKind, type BrowseKind } from '@/lib/browse/browse-kinds';
import { useIsFolderGone } from '@/lib/folders/gone';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';

export interface BrowsePageProps {
    sectionId?: string;
    /**
     * Desktop: the folder page's filter (a library with none is the dashboard). Touch: that kind's own view, and for
     * none or `all` the dashboard.
     */
    kind?: BrowseKind | undefined;
}

/** A folder trashed from somewhere else, or an old link to one, has no page: go to the top of the library. */
function useLeaveGoneFolder(sectionId: string | undefined) {
    const navigate = useNavigate();
    const isGone = useIsFolderGone(sectionId);

    useEffect(() => {
        if (isGone) void navigate({ to: '/browse', replace: true });
    }, [isGone, navigate]);
}

export function BrowsePage({ sectionId, kind }: BrowsePageProps) {
    useLeaveGoneFolder(sectionId);
    const isMobile = useIsMobile();

    if (isMobile) {
        if (kind && kind !== 'all') return <BrowseKindView kind={kind} sectionId={sectionId} />;

        return <BrowseDashboard sectionId={sectionId} />;
    }

    // Keyed by folder: what a page remembers (which tiles were asked about, a switched layout) is one folder's.
    if (sectionId || kind) return <FolderPage key={sectionId ?? 'library'} sectionId={sectionId} kind={toBrowseKind(kind)} />;

    return <LibraryDashboard />;
}
