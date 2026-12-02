import { z } from 'zod';
import type { PhotoEditRecipe } from './photo-edit.js';

/**
 * Non-destructive video trim. The server cuts the video and keeps the untouched original; the recipe says which part of
 * the original is shown, so reopening the trimmer restores the handles and "Revert to original" brings the whole video back.
 *
 * The cut is a lossless stream copy: it starts on the keyframe at or before `start_ms` (so the cut video can begin up to
 * a few seconds earlier than asked) and ends where the copied packets end. The recipe is what was asked for, not what the
 * cut file contains.
 * `fixtures/video-edit-recipes.json` holds valid and invalid recipes that this schema and the Android mirror both read.
 */

/** The error code of the 409 that `PATCH /documents/:id/file` answers for a video that has been trimmed. */
export const VIDEO_EDITED_ERROR_CODE = 'video_edited';

/** `result.code` of a trim job that lost a race: the document changed between the request and the swap. */
export const EDIT_CONFLICT_JOB_CODE = 'edit_conflict';

/**
 * Which part of the ORIGINAL video is kept, in milliseconds on the original's own timeline (0 is its first frame),
 * whatever file is shown at the moment.
 */
export const VideoTrimRecipeSchema = z
    .object({
        kind: z.literal('video_trim'),
        version: z.literal(1),
        start_ms: z.number().int().min(0),
        end_ms: z.number().int().min(1),
    })
    .strict()
    .refine((recipe) => recipe.end_ms > recipe.start_ms, { message: 'The trim must end after it starts', path: ['end_ms'] });
export type VideoTrimRecipe = z.infer<typeof VideoTrimRecipeSchema>;

/** What `edit_recipe` can hold: a photo recipe (it has no `kind`) or a video one. */
export type StoredEditRecipe = PhotoEditRecipe | VideoTrimRecipe;

/** The one place that tells the kinds of stored recipe apart: only video recipes carry a `kind`. */
export function isVideoTrimRecipe(recipe: StoredEditRecipe): recipe is VideoTrimRecipe {
    return 'kind' in recipe && recipe.kind === 'video_trim';
}

/**
 * `video_edit` on a document (detail only): what the trimmer needs to reopen a trimmed video. `file_url`, `file_hash`,
 * `hls_url` and `duration_seconds` of the document describe the cut that is shown; the `original_*` fields describe the
 * whole video the first trim started from. Null when the video was not trimmed, and for anything that is not a video.
 */
export const VideoEditSchema = z.object({
    recipe: VideoTrimRecipeSchema,
    /** Signed URL of the untouched original, on the same terms as `file_url`. */
    original_url: z.string(),
    /** Signed master playlist of the original's renditions; null until they are encoded (play `original_url`). */
    original_hls_url: z.string().nullable(),
    original_duration_seconds: z.number().nullable(),
    original_file_hash: z.string(),
    edited_at: z.string().datetime(),
});
export type VideoEdit = z.infer<typeof VideoEditSchema>;

/** `edit_job` on a document (detail only): a trim that is queued or running, followed through `GET /jobs/:id` or the realtime events. */
export const EditJobSchema = z.object({
    job_id: z.string(),
});
export type EditJob = z.infer<typeof EditJobSchema>;

/**
 * The JSON body of `PUT /documents/:id/edit` for a video. `base_file_hash` is the `file_hash` of the document as the
 * trimmer loaded it (the shown file's, never `video_edit.original_file_hash`); a document that has changed since answers
 * 409. `as_copy` leaves the document as it is and makes the trimmed video a new document beside it.
 */
export const VideoEditSaveSchema = z.object({
    recipe: VideoTrimRecipeSchema,
    base_file_hash: z.string().min(1).max(128),
    as_copy: z.boolean().optional(),
});
export type VideoEditSave = z.infer<typeof VideoEditSaveSchema>;

/** 202: the trim is queued; follow it with `job_id`. */
export const VideoEditAcceptedSchema = z.object({
    job_id: z.string(),
});
export type VideoEditAccepted = z.infer<typeof VideoEditAcceptedSchema>;

/** The longest strip `GET /documents/:id/filmstrip` makes, and the one it makes when `count` is left out. */
export const FILMSTRIP_MAX_FRAMES = 24;
export const FILMSTRIP_DEFAULT_FRAMES = 10;
/** Height of a filmstrip frame in pixels; the width follows the video's shape. */
export const FILMSTRIP_FRAME_HEIGHT = 96;

export const FilmstripQuerySchema = z.object({
    count: z.coerce.number().int().min(1).max(FILMSTRIP_MAX_FRAMES).default(FILMSTRIP_DEFAULT_FRAMES),
    /** First 16 characters of the hash of the video the strip is cut from; a stale one answers 404 so clients can cache for a year. */
    v: z
        .string()
        .regex(/^[0-9a-f]{6,64}$/)
        .optional(),
});
export type FilmstripQuery = z.infer<typeof FilmstripQuerySchema>;
