import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { useFixturePlaces } from '../testing/places-fixture';
import { lookupPlace } from './lookup-place';

describe('lookupPlace', () => {
    let remove: () => void;

    beforeAll(async () => {
        remove = await useFixturePlaces();
    });
    afterAll(() => remove());

    it.each([
        ['Oulunkylä centre', 60.2295, 24.9655, 'Oulunkylä', 'Helsinki', 'Finland'],
        ['Kallio centre', 60.1843, 24.9503, 'Kallio', 'Helsinki', 'Finland'],
        ['Kaarela', 60.2517, 24.8811, 'Kaarela', 'Helsinki', 'Finland'],
        ['Tikkurila', 60.2935, 25.0376, 'Tikkurila', 'Vantaa', 'Finland'],
        ['Kreuzberg', 52.4997, 13.4034, 'Kreuzberg', 'Berlin', 'Germany'],
        ['Södermalm', 59.3128, 18.0758, 'Södermalm', 'Stockholm', 'Sweden'],
        ['the East Village, Manhattan', 40.7281, -73.9874, 'East Village', 'New York City', 'United States'],
        ['Cambridge, next to Boston', 42.3721, -71.106, 'Mid-Cambridge', 'Cambridge', 'United States'],
    ])('names %s by its district and municipality', async (_, lat, lon, district, city, country) => {
        expect(await lookupPlace(lat, lon)).toEqual({ district, city, country, place_version: expect.any(String) });
    });

    it.each([
        ['a rural point, kilometres from the nearest village', 61.5, 25.5, 'Sysmä', 'Finland'],
        ['Helsinki with no neighbourhood within 1.2 km', 60.2, 24.9, 'Helsinki', 'Finland'],
        ['the far side of the antimeridian', -16.7976, -179.999, 'Loloi Settlement', 'Fiji'],
    ])('names only the municipality for %s', async (_, lat, lon, city, country) => {
        expect(await lookupPlace(lat, lon)).toMatchObject({ district: null, city, country });
    });

    it('never takes a neighbourhood from another municipality', async () => {
        // 700 m from Cambridge's centre points, 2.8 km from Boston's.
        expect(await lookupPlace(42.3751, -71.097)).toMatchObject({ city: 'Cambridge' });
        expect((await lookupPlace(42.3751, -71.097)).district).not.toBe('Boston');
    });

    it('answers "nowhere" from the dataset when nothing is within reach', async () => {
        expect(await lookupPlace(35, -40)).toEqual({ district: null, city: null, country: null, place_version: expect.any(String) });
    });
});

describe('lookupPlace without a dataset', () => {
    // Undone here, not at the end of the test body: a failed assertion must not leave the stub or the spy for the next test.
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it.each([
        ['an unset path', undefined],
        ['a missing file', '/nonexistent/places.bin'],
    ])('returns nulls for %s, and says so once', async (_, path) => {
        vi.resetModules();
        vi.stubEnv('PLACES_DATA_PATH', path);

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const fresh = await import('./lookup-place.js');

        for (const lat of [60.2295, 60.1843]) {
            expect(await fresh.lookupPlace(lat, 24.9655)).toEqual({ district: null, city: null, country: null, place_version: null });
        }

        expect(warn).toHaveBeenCalledTimes(1);
    });
});
