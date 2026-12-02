import type { DocumentKind } from '@reverie/shared';
import { useLocalStorage } from 'usehooks-ts';
import {
    BROWSE_LAYOUT_STORAGE_KEY,
    DEFAULT_BROWSE_LAYOUT,
    FILES_LAYOUT_STORAGE_KEY,
    isBrowseLayout,
    parseBrowseLayout,
    parseFilesLayout,
    type BrowseLayout,
    type KindLayout,
} from './browse-layout';

/**
 * A kind view's layout, remembered on this device, Names until picked. Photos and Videos share one choice; Files have
 * their own, which can also be the table.
 */
export function useBrowseLayout(kind: DocumentKind): [KindLayout, (layout: KindLayout) => void] {
    const [pictureLayout, setPictureLayout] = useLocalStorage<BrowseLayout>(BROWSE_LAYOUT_STORAGE_KEY, DEFAULT_BROWSE_LAYOUT, {
        deserializer: parseBrowseLayout,
    });
    const [filesLayout, setFilesLayout] = useLocalStorage<KindLayout>(FILES_LAYOUT_STORAGE_KEY, DEFAULT_BROWSE_LAYOUT, { deserializer: parseFilesLayout });

    if (kind === 'file') return [filesLayout, setFilesLayout];

    return [pictureLayout, (layout) => setPictureLayout(isBrowseLayout(layout) ? layout : DEFAULT_BROWSE_LAYOUT)];
}
