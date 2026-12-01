/**
 * The file name a download of a document is saved under.
 *
 * An edited photo can be shown in another format than the one it came in (a HEIC original, a JPEG rendition) while
 * `original_filename` keeps the name it was uploaded under, so its download takes the extension of the format that
 * is actually served. Anything else downloads under `original_filename` as it is. The Android client builds its own
 * download name and follows the same rule.
 */

const EXTENSIONS_BY_MIME: Record<string, string[]> = {
    'image/jpeg': ['jpg', 'jpeg', 'jpe'],
    'image/png': ['png'],
    'image/webp': ['webp'],
    'image/heic': ['heic'],
    'image/heif': ['heif', 'heic'],
    'image/avif': ['avif'],
    'image/gif': ['gif'],
    'image/tiff': ['tif', 'tiff'],
    'image/bmp': ['bmp'],
};

export function toDownloadName(document: { original_filename: string; mime_type: string; is_edited?: boolean }): string {
    const extensions = EXTENSIONS_BY_MIME[document.mime_type];
    const name = document.original_filename;

    if (!document.is_edited || !extensions) return name;

    const dot = name.lastIndexOf('.');
    const current = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';

    if (extensions.includes(current)) return name;

    return (dot > 0 ? name.slice(0, dot) : name) + '.' + extensions[0];
}
