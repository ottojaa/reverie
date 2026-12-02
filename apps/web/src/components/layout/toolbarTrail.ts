import { kindTitle } from '@/lib/browse/browse-kinds';
import { findFolderChain } from '@/lib/folders/tree';
import type { DocumentKind, FolderWithChildren } from '@reverie/shared';

/** One step of the toolbar's breadcrumbs: where it goes, or nowhere for the page you are on. */
export type Crumb = { label: string } & ({ target: 'none' } | { target: 'library'; kind?: DocumentKind } | { target: 'folder'; id: string });

const PAGE_TITLES: [prefix: string, title: string][] = [
    ['/search', 'Search'],
    ['/trash', 'Trash'],
    ['/duplicates', 'Duplicates'],
    ['/agent', 'Assistant'],
    ['/settings', 'Settings'],
    ['/admin/users', 'Users'],
    ['/admin/settings', 'Server settings'],
    ['/document/', 'Document'],
];

interface TrailInput {
    pathname: string;
    sectionId: string | undefined;
    kind: DocumentKind | undefined;
    tree: FolderWithChildren[];
}

function toBrowseTrail({ sectionId, kind, tree }: Omit<TrailInput, 'pathname'>): Crumb[] {
    const chain = sectionId ? findFolderChain(tree, sectionId) : [];
    const folders: Crumb[] = chain.map((folder) => ({ label: folder.name, target: 'folder', id: folder.id }));
    const kindCrumb: Crumb[] = kind ? [{ label: kindTitle(kind), target: 'none' }] : [];
    const crumbs: Crumb[] = [{ label: 'Library', target: 'library' }, ...folders, ...kindCrumb];

    // The last crumb is the page you are on, so it goes nowhere.
    return crumbs.map((crumb, index) => (index === crumbs.length - 1 ? ({ label: crumb.label, target: 'none' } as const) : crumb));
}

/** The breadcrumbs of the page at this location: Library › folders for browsing, the page's name for everything else. */
export function toToolbarTrail(input: TrailInput): Crumb[] {
    if (input.pathname.startsWith('/browse')) return toBrowseTrail(input);

    const title = PAGE_TITLES.find(([prefix]) => input.pathname.startsWith(prefix))?.[1];

    return title ? [{ label: title, target: 'none' }] : [];
}
