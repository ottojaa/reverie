import type { BrowseKind } from '@/lib/browse/browse-kinds';
import type { ClipGeometry } from './freeze';

/** What a preview shows: a folder page (or the library under a filter), or the dashboard, as it is at `scrollTop`. */
export type PreviewTarget = { kind: 'folder'; sectionId: string | null; filter: BrowseKind; scrollTop: number } | { kind: 'dashboard'; scrollTop: number };

/** What draws a preview, which the React tree registers: the plain dive controller only ever calls these three. */
export interface PreviewHost {
    /** Renders the target at once, over the visible area as `geometry` says; returns the element holding its content. */
    show(target: PreviewTarget, geometry: ClipGeometry): HTMLElement | null;
    /**
     * Swaps the drawn preview for a still copy of what it shows, in the same place, and takes its tree down at once: the
     * navigation that follows then has no second copy of the page to keep up to date. Returns the copy's content element.
     */
    freeze(): HTMLElement | null;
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

/** The drawn preview is replaced by a still copy of it (see `PreviewHost.freeze`); null when none is drawn. */
export function freezePreview(): HTMLElement | null {
    return host?.freeze() ?? null;
}
