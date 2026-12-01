import { z } from 'zod';

/**
 * Non-destructive photo edits. The editor keeps the untouched original and the list of changes (the recipe);
 * reopening the editor restores every slider and the full crop from the recipe, and "Revert to original" brings the
 * original back as the shown file.
 *
 * The recipe is the same on every client: the Android editor writes it, and reads it back, as this JSON. Fields that
 * say "nothing" have a default, so a client that leaves defaults out of the JSON still sends a valid recipe.
 * `fixtures/photo-edit-recipes.json` holds valid and invalid recipes that this schema and the Android mirror both read.
 */

/** The error code of the 409 that `PATCH /documents/:id/file` answers for a photo that has been edited. */
export const PHOTO_EDITED_ERROR_CODE = 'photo_edited';

export const PHOTO_EDIT_FILTER_IDS = ['vivid', 'warm', 'cool', 'dusk', 'fade', 'film', 'mono', 'noir'] as const;

export const PhotoEditFilterIdSchema = z.enum(PHOTO_EDIT_FILTER_IDS);
export type PhotoEditFilterId = z.infer<typeof PhotoEditFilterIdSchema>;

const FractionSchema = z.number().min(0).max(1);
/** Float rounding: a crop that ends at 1.0000001 is still inside the frame. */
const CROP_EDGE_TOLERANCE = 1e-6;

/**
 * The part of the frame that is kept, as fractions (0..1) of the frame after straightening, turning and flipping,
 * measured from its top left corner. The full frame is `{ x: 0, y: 0, width: 1, height: 1 }`.
 *
 * The frame is the bounding box of the upright photo (EXIF orientation applied) rotated by `straighten_deg` about its
 * centre, so tilting never cuts anything off; that box is then turned by `quarter_turns`, then mirrored (`flip_h`
 * before `flip_v`). Where the crop reaches past the rotated photo into the box's empty corners, a renderer paints
 * them black (JPEG) or transparent (PNG).
 */
export const PhotoEditCropSchema = z
    .object({
        x: FractionSchema,
        y: FractionSchema,
        width: FractionSchema.gt(0),
        height: FractionSchema.gt(0),
    })
    .strict()
    .refine((crop) => crop.x + crop.width <= 1 + CROP_EDGE_TOLERANCE && crop.y + crop.height <= 1 + CROP_EDGE_TOLERANCE, {
        message: 'The crop must lie inside the frame',
    });
export type PhotoEditCrop = z.infer<typeof PhotoEditCropSchema>;

const SliderSchema = z.number().min(-100).max(100).default(0);

/** The light and colour sliders, each -100..100; 0 changes nothing. */
export const PhotoEditAdjustSchema = z
    .object({
        exposure: SliderSchema,
        brightness: SliderSchema,
        contrast: SliderSchema,
        highlights: SliderSchema,
        shadows: SliderSchema,
        whites: SliderSchema,
        blacks: SliderSchema,
        saturation: SliderSchema,
        warmth: SliderSchema,
        tint: SliderSchema,
        vignette: SliderSchema,
    })
    .strict();
export type PhotoEditAdjust = z.infer<typeof PhotoEditAdjustSchema>;

export const PhotoEditFilterSchema = z
    .object({
        id: PhotoEditFilterIdSchema,
        /** How much of the filter is applied: 0 none, 1 all of it. */
        strength: z.number().min(0).max(1),
    })
    .strict();
export type PhotoEditFilter = z.infer<typeof PhotoEditFilterSchema>;

export const PhotoEditRecipeSchema = z
    .object({
        version: z.literal(1),
        crop: PhotoEditCropSchema.default({ x: 0, y: 0, width: 1, height: 1 }),
        /** Tilt in degrees, -45..45, positive clockwise as displayed; applied before the quarter turns and the crop. */
        straighten_deg: z.number().min(-45).max(45).default(0),
        /** Clockwise quarter turns, 0..3. */
        quarter_turns: z.number().int().min(0).max(3).default(0),
        flip_h: z.boolean().default(false),
        flip_v: z.boolean().default(false),
        adjust: PhotoEditAdjustSchema.default({}),
        filter: PhotoEditFilterSchema.nullable().default(null),
        /**
         * A mark, not a behaviour: it says the sliders in `adjust` were picked by the editor's one-tap enhance. A
         * renderer reads only `adjust`; a client clears the mark when the user moves a slider afterwards.
         */
        auto_enhance: z.boolean().default(false),
    })
    .strict();
export type PhotoEditRecipe = z.infer<typeof PhotoEditRecipeSchema>;

/**
 * `edit` on a document (detail only): what the editor needs to reopen an edited photo. `file_url`, `file_hash`,
 * `mime_type`, `width`, `height` and `size_bytes` of the document describe the rendition that is shown; the
 * `original_*` fields describe the file the first edit started from.
 */
export const PhotoEditSchema = z.object({
    recipe: PhotoEditRecipeSchema,
    /** Signed URL of the untouched original, on the same terms as `file_url`. */
    original_url: z.string(),
    original_mime_type: z.string(),
    original_width: z.number().nullable(),
    original_height: z.number().nullable(),
    original_file_hash: z.string(),
    edited_at: z.string().datetime(),
});
export type PhotoEdit = z.infer<typeof PhotoEditSchema>;

/**
 * The text fields of `PUT /documents/:id/edit` (multipart, beside the `file` part holding the full-size rendering).
 * `recipe` is the recipe as JSON. `base_file_hash` is the `file_hash` of the document as the editor loaded it, that
 * is the shown file's hash, never `edit.original_file_hash`; a document that has changed since answers 409.
 */
export const PhotoEditSaveFieldsSchema = z.object({
    recipe: PhotoEditRecipeSchema,
    base_file_hash: z.string().min(1).max(128),
});
export type PhotoEditSaveFields = z.infer<typeof PhotoEditSaveFieldsSchema>;
