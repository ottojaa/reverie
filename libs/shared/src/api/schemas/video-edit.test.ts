import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PhotoEditRecipeSchema } from './photo-edit.js';
import {
    FILMSTRIP_DEFAULT_FRAMES,
    FilmstripQuerySchema,
    isVideoTrimRecipe,
    VideoEditSaveSchema,
    VideoTrimRecipeSchema,
    type StoredEditRecipe,
} from './video-edit.js';

// The Android mirror (VideoTrimRecipe in apps/android) reads the same file.
const FIXTURE = new URL('../../fixtures/video-edit-recipes.json', import.meta.url);

interface Fixture {
    valid: { name: string; recipe: unknown }[];
    invalid: { name: string; recipe: unknown }[];
    rejectedByThePhotoSchema: { name: string; recipe: unknown }[];
}

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture;
const photoFixture = JSON.parse(readFileSync(new URL('../../fixtures/photo-edit-recipes.json', import.meta.url), 'utf8')) as {
    valid: { name: string; recipe: unknown; parsed: unknown }[];
};

describe('video trim recipe, shared with Android', () => {
    it.each(fixture.valid)('accepts $name, unchanged', ({ recipe }) => {
        expect(VideoTrimRecipeSchema.parse(recipe)).toEqual(recipe);
    });

    it.each(fixture.invalid)('rejects $name', ({ recipe }) => {
        expect(VideoTrimRecipeSchema.safeParse(recipe).success).toBe(false);
    });

    it.each(fixture.rejectedByThePhotoSchema)('is not a photo recipe: $name', ({ recipe }) => {
        expect(PhotoEditRecipeSchema.safeParse(recipe).success).toBe(false);
    });

    it.each(photoFixture.valid)('rejects the stored photo recipe $name', ({ parsed }) => {
        expect(VideoTrimRecipeSchema.safeParse(parsed).success).toBe(false);
    });

    it('is told apart from a photo recipe by its kind', () => {
        const video = VideoTrimRecipeSchema.parse(fixture.valid[0]?.recipe);
        const photo: StoredEditRecipe = PhotoEditRecipeSchema.parse({ version: 1 });

        expect(isVideoTrimRecipe(video)).toBe(true);
        expect(isVideoTrimRecipe(photo)).toBe(false);
    });
});

describe('the save request body', () => {
    const recipe = { kind: 'video_trim', version: 1, start_ms: 0, end_ms: 1000 };

    it('takes the recipe and the hash of the shown file, and an optional copy flag', () => {
        expect(VideoEditSaveSchema.parse({ recipe, base_file_hash: 'ab12' })).toEqual({ recipe, base_file_hash: 'ab12' });
        expect(VideoEditSaveSchema.parse({ recipe, base_file_hash: 'ab12', as_copy: true }).as_copy).toBe(true);
    });

    it('needs a hash and a video recipe', () => {
        expect(VideoEditSaveSchema.safeParse({ recipe, base_file_hash: '' }).success).toBe(false);
        expect(VideoEditSaveSchema.safeParse({ recipe: { version: 1 }, base_file_hash: 'ab12' }).success).toBe(false);
    });
});

describe('the filmstrip query', () => {
    it('defaults the frame count and bounds it', () => {
        expect(FilmstripQuerySchema.parse({}).count).toBe(FILMSTRIP_DEFAULT_FRAMES);
        expect(FilmstripQuerySchema.parse({ count: '6' }).count).toBe(6);
        expect(FilmstripQuerySchema.safeParse({ count: '0' }).success).toBe(false);
        expect(FilmstripQuerySchema.safeParse({ count: '500' }).success).toBe(false);
    });
});
