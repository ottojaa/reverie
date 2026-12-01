import { UTC_ONLY_OFFSET } from '@reverie/shared';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../db/schema';
import { lookupPlace } from '../places/lookup-place';
import { toPlaceColumns } from '../places/place-columns';
import { fillMissingPhotoColumns, type PhotoMetadataValues } from './photo-metadata.repository';
import type { VideoProbe } from './video-probe';

/** The place and date a video's tags give, as the photo_metadata columns photos use; null when the video has neither. */
async function toCaptureValues(capture: VideoProbe['capture']): Promise<PhotoMetadataValues | null> {
    const place = capture.latitude !== null && capture.longitude !== null ? await lookupPlace(capture.latitude, capture.longitude) : null;
    const values: PhotoMetadataValues = {
        ...(capture.latitude !== null && { latitude: capture.latitude }),
        ...(capture.longitude !== null && { longitude: capture.longitude }),
        ...(place && toPlaceColumns(place)),
        ...(capture.takenAt !== null && { taken_at: capture.takenAt }),
        ...(capture.takenAtOffset !== null && { taken_at_offset: capture.takenAtOffset }),
    };

    return Object.keys(values).length === 0 ? null : values;
}

/**
 * Stores a video's ffprobe facts and marks the video read. The facts are a reading of the stored file, so a second probe
 * replaces the first; the place and date go to photo_metadata the way a photo's do, filling only empty columns.
 */
export async function saveVideoProbe(db: Kysely<Database>, documentId: string, probe: VideoProbe): Promise<void> {
    const { video } = probe;
    const facts = {
        container: video.container,
        video_codec: video.videoCodec,
        video_profile: video.videoProfile,
        pixel_format: video.pixelFormat,
        audio_codec: video.audioCodec,
        bitrate: video.bitrate,
        width: video.width,
        height: video.height,
        frame_rate: video.frameRate,
        rotation: video.rotation,
        color_transfer: video.colorTransfer,
        color_primaries: video.colorPrimaries,
        color_space: video.colorSpace,
        is_hdr: video.isHdr,
        creation_time: video.creationTime,
        processed_at: new Date(),
    };
    const capture = await toCaptureValues(probe.capture);

    await db
        .insertInto('video_metadata')
        .values({ document_id: documentId, ...facts })
        .onConflict((oc) => oc.column('document_id').doUpdateSet(facts))
        .execute();
    await fillMissingPhotoColumns(db, documentId, capture);
    await markMediaRead(db, documentId);
}

/**
 * Marks a video's file as read. Reading a file is not a change to the document, so `updated_at` stays (migration 033).
 *
 * A video's time is always read together with its offset, so a stored time that still has none lost it to migration 036
 * and the file no longer says what it was (a trim drops the date, or the file is gone). Every such time had '+00:00',
 * so it is the UTC instant, and is marked as only that.
 */
export function markMediaRead(db: Kysely<Database>, documentId: string): Promise<void> {
    return db.transaction().execute(async (trx) => {
        await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(trx);
        await trx
            .updateTable('photo_metadata')
            .set({ taken_at_offset: UTC_ONLY_OFFSET })
            .where('document_id', '=', documentId)
            .where('taken_at', 'is not', null)
            .where('taken_at_offset', 'is', null)
            .execute();
        await trx
            .updateTable('documents')
            .set({ media_read_at: sql<Date>`now()` })
            .where('id', '=', documentId)
            .execute();
    });
}
