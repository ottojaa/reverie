import { usePreview } from '@/lib/browse/dive/preview-context';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useLayoutEffect, type ReactNode } from 'react';

interface PreviewFrameProps {
    /** The page's header, drawn only to take its height: it is never seen, the live page's own header is. */
    header: ReactNode;
    children: ReactNode;
}

/**
 * What `BrowseFrame` is for a live page, as a preview of one needs it: the same padding, the header above the content and
 * the content in its own element, so the content sits exactly where the live page will put it. No keyboard, selection,
 * upload button or banner: it is a picture of the page, not the page.
 */
export function PreviewFrame({ header, children }: PreviewFrameProps) {
    const preview = usePreview();
    const scrollerRef = useScrollContainer();

    useLayoutEffect(() => {
        if (scrollerRef.current && preview) scrollerRef.current.scrollTop = preview.scrollTop;
    }, [preview, scrollerRef]);

    return (
        <div className="relative flex min-h-full flex-col">
            <div className="flex-1 p-6">
                <div style={{ visibility: 'hidden' }}>{header}</div>
                <div ref={preview?.setContent}>
                    <div data-page-content>{children}</div>
                </div>
            </div>
        </div>
    );
}
