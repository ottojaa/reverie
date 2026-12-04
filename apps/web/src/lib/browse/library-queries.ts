/** What the library dashboard asks for, defined once for the page and for the dive's preview of it. */

/** One file a row, so a first page this size fills a desktop screen without a second request. */
export const RECENT_PAGE_SIZE = 50;

const COVERS = 3;
const LATEST_MEDIA = 9;

export const RECENT_DOCUMENTS = { folderId: null, limit: RECENT_PAGE_SIZE } as const;
export const PHOTO_COVERS = { kind: 'image', limit: COVERS, preview: true } as const;
export const VIDEO_COVERS = { kind: 'video', limit: COVERS, preview: true } as const;
export const LATEST_MEDIA_DOCUMENTS = { media: true, limit: LATEST_MEDIA } as const;
