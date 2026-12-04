import { placeClip, type ClipGeometry } from '@/lib/browse/dive/freeze';
import { PreviewProvider } from '@/lib/browse/dive/preview-context';
import { registerPreviewHost, type PreviewTarget } from '@/lib/browse/dive/previewHost';
import { ScrollContainerProvider } from '@/lib/ScrollContainerContext';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { DashboardPreview } from '@/components/documents/library/DashboardPreview';
import { FolderPreview } from '@/components/documents/FolderPreview';

/** Below the dive's copy of the old page (10), above the page. */
const PREVIEW_Z_INDEX = '9';

interface Shown {
    target: PreviewTarget;
    clip: HTMLElement;
    box: HTMLElement;
    boxRef: RefObject<HTMLElement | null>;
}

function createBoxes(geometry: ClipGeometry): { clip: HTMLElement; box: HTMLElement } {
    const clip = document.createElement('div');
    const box = document.createElement('div');

    Object.assign(clip.style, { position: 'fixed', overflow: 'hidden', pointerEvents: 'none', zIndex: PREVIEW_Z_INDEX });
    Object.assign(box.style, { position: 'absolute', left: '0', overflow: 'hidden' });
    clip.setAttribute('inert', '');
    clip.setAttribute('aria-hidden', 'true');
    clip.dataset.divePreview = '';
    placeClip(clip, box, geometry);
    clip.append(box);

    return { clip, box };
}

/** The element in `copy` (a deep clone of `original`) that sits where `element` sits in `original`; null when `element` is not inside it. */
function toCorresponding(original: HTMLElement, copy: HTMLElement, element: HTMLElement): HTMLElement | null {
    const path: number[] = [];

    for (let node: HTMLElement = element; node !== original; ) {
        const parent = node.parentElement;

        if (!parent) return null;

        path.unshift(Array.prototype.indexOf.call(parent.children, node));
        node = parent;
    }

    let found: Element | undefined = copy;

    for (const index of path) found = found?.children[index];

    return found instanceof HTMLElement ? found : null;
}

/**
 * Draws the page a push leads to, ahead of the navigation, for the dive controller (which only knows `showPreview` and
 * `hidePreview`). The page is rendered into an inert box laid over the visible area under the old page's header, with
 * that box as its scroll container, so nothing in it reads the live one. The box exists only while the preview does.
 */
export function DivePreview() {
    const [shown, setShown] = useState<Shown | null>(null);
    const current = useRef<Shown | null>(null);
    // The content element of the preview being drawn: set while its tree commits, read by `show` right after.
    const content = useRef<HTMLElement | null>(null);

    useEffect(
        () =>
            registerPreviewHost({
                show(target, geometry) {
                    current.current?.clip.remove();

                    const { clip, box } = createBoxes(geometry);
                    const next: Shown = { target, clip, box, boxRef: { current: box } };

                    document.body.append(clip);
                    current.current = next;
                    content.current = null;
                    // Drawn now, in this call: the dive's first frame needs the content element.
                    flushSync(() => setShown(next));

                    if (content.current) return content.current;

                    current.current = null;
                    clip.remove();
                    setShown(null);

                    return null;
                },
                freeze() {
                    const drawn = current.current;
                    const element = content.current;

                    if (!drawn || !element) return null;

                    // The copy is the same boxes with the same inline styles, so it looks as the tree did; it is cut loose from React.
                    const clip = drawn.clip.cloneNode(true) as HTMLElement;
                    const still = toCorresponding(drawn.clip, clip, element);

                    if (!still) return null;

                    // A clone starts scrolled to the top, and a box out of the document reads zero: the box is what scrolls, so its place is read first.
                    const scrolled = drawn.box.scrollTop;
                    const box = clip.firstElementChild;

                    document.body.append(clip);
                    drawn.clip.remove();

                    if (box instanceof HTMLElement) box.scrollTop = scrolled;

                    current.current = { ...drawn, clip };
                    content.current = still;
                    // Unmounted now, in this call, not at the next scheduled render: that render is what the navigation would otherwise share its turn with.
                    flushSync(() => setShown(null));

                    return still;
                },
                hide() {
                    // Out of the document at once (this can run inside a commit); the tree unmounts right after.
                    current.current?.clip.remove();
                    current.current = null;
                    setShown(null);
                },
            }),
        [],
    );

    if (!shown) return null;

    const setContent = (element: HTMLElement | null) => {
        if (element) content.current = element;
    };

    return createPortal(
        <ScrollContainerProvider value={shown.boxRef}>
            <PreviewProvider value={{ scrollTop: shown.target.scrollTop, setContent }}>
                {shown.target.kind === 'folder' ? (
                    <FolderPreview sectionId={shown.target.sectionId ?? undefined} kind={shown.target.filter} />
                ) : (
                    <DashboardPreview />
                )}
            </PreviewProvider>
        </ScrollContainerProvider>,
        // A new box is a new portal, so a new preview is a new tree, never the last one's elements shown again.
        shown.box,
    );
}
