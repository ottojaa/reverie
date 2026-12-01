import exifr from 'exifr';
import { lookupPlace } from '../places/lookup-place';
import { toPlaceColumns } from '../places/place-columns';
import type { PhotoMetadataValues } from '../media/photo-metadata.repository';
import { EXPOSURE_AND_TIME_TAGS, readCaptureTime, readExposureFacts, readGpsTime } from './exif-tags';
import type { ExifMetadata } from './types';

export type { ExifMetadata };

/** An EXIF string field, trimmed; null when absent or blank (some devices write padding or empty tags). */
function toExifText(value: unknown): string | null {
    if (typeof value !== 'string') return null;

    // eslint-disable-next-line no-control-regex
    const text = value.replace(/[\u0000-\u001f]/g, '').trim();

    return text === '' ? null : text.slice(0, 200);
}

function emptyExifMetadata(): ExifMetadata {
    return {
        latitude: null,
        longitude: null,
        district: null,
        city: null,
        country: null,
        placeVersion: null,
        gpsAt: null,
        takenAt: null,
        takenAtOffset: null,
        cameraMake: null,
        cameraModel: null,
        lensModel: null,
        iso: null,
        fNumber: null,
        exposureTime: null,
        focalLength: null,
        focalLength35mm: null,
        flashFired: null,
        orientation: null,
        pixelWidth: null,
        pixelHeight: null,
    };
}

export async function extractExifMetadata(buffer: Buffer): Promise<ExifMetadata> {
    const result = emptyExifMetadata();

    try {
        // Nothing is translated or revived: orientation, flash and the sizes stay numbers, and the date stays the
        // string the camera wrote, so its clock reading does not pass through the server's time zone.
        const exif = await exifr.parse(buffer, {
            pick: ['GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef', 'Make', 'Model', 'LensModel', ...EXPOSURE_AND_TIME_TAGS],
            translateValues: false,
            reviveValues: false,
        });

        if (!exif) return result;

        // Number.isFinite (not typeof): exifr yields NaN for malformed GPS rationals,
        // and typeof NaN === 'number' would let it into the database
        if (Number.isFinite(exif.latitude) && Number.isFinite(exif.longitude)) {
            result.latitude = exif.latitude;
            result.longitude = exif.longitude;
            const { place_version, ...place } = await lookupPlace(exif.latitude, exif.longitude);
            Object.assign(result, place, { placeVersion: place_version });
            // Only a position has a time worth keeping: it says how fresh the coordinates are.
            result.gpsAt = readGpsTime(exif);
        }

        result.cameraMake = toExifText(exif.Make);
        result.cameraModel = toExifText(exif.Model);
        result.lensModel = toExifText(exif.LensModel);

        const time = readCaptureTime(exif);

        result.takenAt = time.takenAt;
        result.takenAtOffset = time.takenAtOffset;
        Object.assign(result, readExposureFacts(exif));
    } catch {
        // EXIF parsing failures are non-fatal
    }

    return result;
}

/** The `photo_metadata` columns to write for an image's EXIF: only the fields it has, or null when it has none at all. */
export function toPhotoMetadataValues(exif: ExifMetadata | null | undefined): PhotoMetadataValues | null {
    if (!exif) return null;

    const values = {
        ...(exif.latitude != null && { latitude: exif.latitude }),
        ...(exif.longitude != null && { longitude: exif.longitude }),
        ...toPlaceColumns({ district: exif.district, city: exif.city, country: exif.country, place_version: exif.placeVersion }),
        ...(exif.gpsAt != null && { gps_at: exif.gpsAt }),
        ...(exif.takenAt != null && { taken_at: exif.takenAt }),
        ...(exif.takenAtOffset != null && { taken_at_offset: exif.takenAtOffset }),
        ...(exif.cameraMake != null && { camera_make: exif.cameraMake }),
        ...(exif.cameraModel != null && { camera_model: exif.cameraModel }),
        ...(exif.lensModel != null && { lens_model: exif.lensModel }),
        ...(exif.iso != null && { iso: exif.iso }),
        ...(exif.fNumber != null && { f_number: exif.fNumber }),
        ...(exif.exposureTime != null && { exposure_time: exif.exposureTime }),
        ...(exif.focalLength != null && { focal_length: exif.focalLength }),
        ...(exif.focalLength35mm != null && { focal_length_35mm: exif.focalLength35mm }),
        ...(exif.flashFired != null && { flash_fired: exif.flashFired }),
        ...(exif.orientation != null && { orientation: exif.orientation }),
        ...(exif.pixelWidth != null && { pixel_width: exif.pixelWidth }),
        ...(exif.pixelHeight != null && { pixel_height: exif.pixelHeight }),
    };

    return Object.keys(values).length === 0 ? null : values;
}
