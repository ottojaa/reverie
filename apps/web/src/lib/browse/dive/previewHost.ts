import type { BrowseKind } from '@/lib/browse/browse-kinds';
import type { ClipGeometry } from './freeze';

/** What a preview shows: a folder page (or the library under a filter), or the dashboard, as it is at `scrollTop`. */
export type PreviewTarget = { kind: 'folder'; sectionId: string | null; filter: BrowseKind; scrollTop: number } | { kind: 'dashboard'; scrollTop: number };

/** What draws a preview, which the React tree registers: the plain dive controller only ever calls these two. */
export interface PreviewHost {
    /** Renders the target at once, over the visible area as `geometry` says; returns the element holding its content. */
    show(target: PreviewTarget, geometry: ClipGeometry): HTMLElement | null;
    /** Takes the preview away: out of sight at once, out of the tree soon after. */
    hide(): void;
}

let host: PreviewHost | null = null;

export function registerPreviewHost(next: PreviewHost): () => void {
    host = next;

    return () => {
        if (host === next) host = null;
    };
}

export function showPreview(target: PreviewTarget, geometry: ClipGeometry): HTMLElement | null {
    return host?.show(target, geometry) ?? null;
}

export function hidePreview(): void {
    host?.hide();
}
