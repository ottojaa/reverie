import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildExifJpeg, type ExifFixture } from '../testing/exif-fixture';
import { useFixturePlaces } from '../testing/places-fixture';
import { extractExifMetadata } from './exif-extractor';

/** The extractor on real JPEG bytes, with a real (offline) geocoder: no mocks between the file and the result. */

const FULL = {
    make: 'Apple',
    model: 'iPhone 15 Pro',
    lensModel: 'iPhone 15 Pro back camera 6.86mm f/1.78',
    orientation: 6,
    dateTimeOriginal: '2024:05:01 14:03:22',
    subSecTimeOriginal: '123',
    offsetTimeOriginal: '+03:00',
    exposureTime: [1, 120],
    fNumber: [178, 100],
    iso: 80,
    focalLength: [686, 100],
    focalLength35mm: 24,
    flash: 9,
    pixelWidth: 4032,
    pixelHeight: 3024,
    gps: { latitude: 60.1699, longitude: 24.9384 },
} as const;

describe('extractExifMetadata on fixture images', () => {
    let removePlaces: () => void;

    beforeAll(async () => {
        removePlaces = await useFixturePlaces();
    });
    afterAll(() => removePlaces());

    it('reads every field of a fully tagged photo', async () => {
        const exif = await extractExifMetadata(await buildExifJpeg({ ...FULL, exposureTime: [1, 120], fNumber: [178, 100], focalLength: [686, 100] }));

        expect(exif).toMatchObject({
            cameraMake: 'Apple',
            cameraModel: 'iPhone 15 Pro',
            lensModel: 'iPhone 15 Pro back camera 6.86mm f/1.78',
            iso: 80,
            fNumber: 1.78,
            focalLength: 6.86,
            focalLength35mm: 24,
            flashFired: true,
            orientation: 6,
            pixelWidth: 4032,
            pixelHeight: 3024,
            takenAtOffset: '+03:00',
            city: 'Helsinki',
            country: 'Finland',
        });
        expect(exif.exposureTime).toBeCloseTo(1 / 120, 6);
        expect(exif.latitude).toBeCloseTo(60.1699, 3);
        expect(exif.longitude).toBeCloseTo(24.9384, 3);
        // The clock reading, kept as if UTC with its milliseconds: it must not move with the server's time zone.
        expect(exif.takenAt?.toISOString()).toBe('2024-05-01T14:03:22.123Z');
    });

    it('returns an empty result for a JPEG with no EXIF at all', async () => {
        const exif = await extractExifMetadata(await buildExifJpeg());

        expect(Object.values(exif).every((value) => value === null)).toBe(true);
    });

    it('leaves out whatever the camera did not write', async () => {
        const exif = await extractExifMetadata(await buildExifJpeg({ make: 'Canon', iso: 400 }));

        expect(exif).toMatchObject({
            cameraMake: 'Canon',
            iso: 400,
            fNumber: null,
            exposureTime: null,
            focalLength: null,
            flashFired: null,
            orientation: null,
            takenAt: null,
            takenAtOffset: null,
            latitude: null,
        });
    });

    it('decodes the flash bit field: fired, and not fired', async () => {
        expect((await extractExifMetadata(await buildExifJpeg({ flash: 0x19 }))).flashFired).toBe(true);
        expect((await extractExifMetadata(await buildExifJpeg({ flash: 0x10 }))).flashFired).toBe(false);
    });

    it('keeps every orientation as its EXIF number and drops an out-of-range one', async () => {
        for (const orientation of [1, 3, 6, 8]) expect((await extractExifMetadata(await buildExifJpeg({ orientation }))).orientation).toBe(orientation);

        expect((await extractExifMetadata(await buildExifJpeg({ orientation: 9 }))).orientation).toBeNull();
    });

    it('falls back to the digitised time and its own offset when there is no original time', async () => {
        const exif = await extractExifMetadata(
            await buildExifJpeg({ dateTimeDigitized: '2023:12:31 23:59:59', offsetTimeDigitized: '-05:00', offsetTimeOriginal: '+09:00' }),
        );

        expect(exif.takenAt?.toISOString()).toBe('2023-12-31T23:59:59.000Z');
        expect(exif.takenAtOffset).toBe('-05:00');
    });

    it('keeps the time but no offset when the offset tag is missing or malformed', async () => {
        const missing = await extractExifMetadata(await buildExifJpeg({ dateTimeOriginal: '2024:05:01 14:03:22' }));
        const malformed = await extractExifMetadata(await buildExifJpeg({ dateTimeOriginal: '2024:05:01 14:03:22', offsetTimeOriginal: 'CEST' }));

        expect(missing.takenAt?.toISOString()).toBe('2024-05-01T14:03:22.000Z');
        expect(missing.takenAtOffset).toBeNull();
        expect(malformed.takenAtOffset).toBeNull();
    });

    it("reads a file's -00:00 offset as plain UTC", async () => {
        const exif = await extractExifMetadata(await buildExifJpeg({ dateTimeOriginal: '2024:05:01 14:03:22', offsetTimeOriginal: '-00:00' }));

        expect(exif.takenAtOffset).toBe('+00:00');
    });

    it('ignores a placeholder date such as the zero date some cameras write', async () => {
        const exif = await extractExifMetadata(await buildExifJpeg({ dateTimeOriginal: '0000:00:00 00:00:00' }));

        expect(exif.takenAt).toBeNull();
    });

    describe('the GPS time', () => {
        const gps = { latitude: 60.1699, longitude: 24.9384 };
        const stamp = {
            gpsDateStamp: '2026:11:27',
            gpsTimeStamp: [
                [15, 1],
                [23, 1],
                [34, 1],
            ],
        } as const;
        const readGpsAt = async (fixture: ExifFixture) => (await extractExifMetadata(await buildExifJpeg(fixture))).gpsAt;

        it('is read as UTC, whatever zone the camera clock was in', async () => {
            const gpsAt = await readGpsAt({ gps, ...stamp, dateTimeOriginal: '2026:11:27 21:47:26', offsetTimeOriginal: '+02:00' });

            expect(gpsAt?.toISOString()).toBe('2026-11-27T15:23:34.000Z');
        });

        it('drops a fraction of a second', async () => {
            const gpsTimeStamp = [
                [15, 1],
                [23, 1],
                [3475, 100],
            ] as const;

            expect((await readGpsAt({ gps, ...stamp, gpsTimeStamp }))?.toISOString()).toBe('2026-11-27T15:23:34.000Z');
        });

        it('is null when the file has no GPS time, or only half of one', async () => {
            expect(await readGpsAt({ gps })).toBeNull();
            expect(await readGpsAt({ gps, gpsDateStamp: stamp.gpsDateStamp })).toBeNull();
            expect(await readGpsAt({ gps, gpsTimeStamp: stamp.gpsTimeStamp })).toBeNull();
        });

        it('is null when either tag is malformed, and the position is still read', async () => {
            const noSuchDay = await extractExifMetadata(await buildExifJpeg({ gps, ...stamp, gpsDateStamp: '2026:02:30' }));
            const blankDate = await readGpsAt({ gps, ...stamp, gpsDateStamp: '    :  :  ' });
            const zeroDivision = [
                [15, 0],
                [23, 1],
                [34, 1],
            ] as const;
            const noSuchHour = [
                [24, 1],
                [0, 1],
                [0, 1],
            ] as const;

            expect(await readGpsAt({ gps, ...stamp, gpsDateStamp: '2026:11:27 01:02:03' })).toBeNull();
            expect(noSuchDay.gpsAt).toBeNull();
            expect(noSuchDay.latitude).toBeCloseTo(gps.latitude, 3);
            expect(blankDate).toBeNull();
            expect(await readGpsAt({ gps, ...stamp, gpsTimeStamp: zeroDivision })).toBeNull();
            expect(await readGpsAt({ gps, ...stamp, gpsTimeStamp: noSuchHour })).toBeNull();
        });

        it('is left out when the file has no position for it to date', async () => {
            expect(await readGpsAt(stamp)).toBeNull();
        });
    });

    it('reads southern and western coordinates as negative', async () => {
        const exif = await extractExifMetadata(await buildExifJpeg({ gps: { latitude: -33.8688, longitude: -70.6693 } }));

        expect(exif.latitude).toBeCloseTo(-33.8688, 3);
        expect(exif.longitude).toBeCloseTo(-70.6693, 3);
    });
});
