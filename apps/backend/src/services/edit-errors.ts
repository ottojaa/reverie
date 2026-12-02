import { AppError, ConflictError, PHOTO_EDITED_ERROR_CODE, VIDEO_EDITED_ERROR_CODE } from '@reverie/shared';
import { getFileCategory } from './storage.service';

/** Whether a document's edit is a video's (a trim) rather than a photo's, by its mime type. */
export function isVideoMime(mimeType: string): boolean {
    return getFileCategory(mimeType) === 'video';
}

/** 409 for overwriting the shown file of an edited document: the edit has to change it, or be reverted first. */
export function toEditedError(mimeType: string): AppError {
    if (isVideoMime(mimeType)) return new AppError(409, VIDEO_EDITED_ERROR_CODE, 'This video was trimmed; save changes through its edit, or revert it first');

    return new AppError(409, PHOTO_EDITED_ERROR_CODE, 'This photo was edited; save changes through its edit, or revert it first');
}

/** 409 for an edit made against a file that is no longer the shown one. */
export function toStaleBaseError(mimeType: string): ConflictError {
    return new ConflictError(isVideoMime(mimeType) ? 'The video changed after the trimmer opened it' : 'The photo changed after the editor opened it');
}
