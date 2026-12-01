import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHOTO_EDIT_FILTER_IDS, PhotoEditRecipeSchema, PhotoEditSaveFieldsSchema } from './photo-edit.js';

// The Android mirror (PhotoEditRecipe in apps/android) reads the same file.
const FIXTURE = new URL('../../fixtures/photo-edit-recipes.json', import.meta.url);

interface Fixture {
    valid: { name: string; recipe: unknown; parsed: unknown }[];
    invalid: { name: string; recipe: unknown }[];
}

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture;

describe('photo edit recipe, shared with Android', () => {
    it.each(fixture.valid)('accepts $name, with every default filled in', ({ recipe, parsed }) => {
        expect(PhotoEditRecipeSchema.parse(recipe)).toEqual(parsed);
    });

    it.each(fixture.invalid)('rejects $name', ({ recipe }) => {
        expect(PhotoEditRecipeSchema.safeParse(recipe).success).toBe(false);
    });

    it('has a valid recipe for each filter', () => {
        const used = fixture.valid.flatMap(({ parsed }) => {
            const filter = (parsed as { filter: { id: string } | null }).filter;

            return filter ? [filter.id] : [];
        });

        expect(PHOTO_EDIT_FILTER_IDS.filter((id) => !used.includes(id))).toEqual([]);
    });
});

describe('the save request fields', () => {
    it('take the recipe and the hash of the shown file', () => {
        const fields = PhotoEditSaveFieldsSchema.parse({ recipe: { version: 1 }, base_file_hash: 'ab12' });

        expect(fields.recipe.crop).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    });

    it('need a hash', () => {
        expect(PhotoEditSaveFieldsSchema.safeParse({ recipe: { version: 1 }, base_file_hash: '' }).success).toBe(false);
    });
});
