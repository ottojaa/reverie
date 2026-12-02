import { formatCaptureTime } from '@/components/document-viewer/insights/media-facts';
import { MetaCell } from '@/components/document-viewer/insights/MetaCell';
import { getFileTypeConfig } from '@/components/ui/FileTypeIcon';
import { formatDateTime, formatFileSize } from '@/lib/commonhelpers';
import { formatPositionNote, type Document } from '@reverie/shared';
import { DetailsSection } from '../DetailsSection';
import type { DocumentSectionProps } from '../registry';

function toLocationText(photo: Document['photo_metadata']): string | null {
    if (!photo) return null;

    // `place` is absent from a server that predates it.
    const place = photo.place || [photo.city, photo.country].filter(Boolean).join(', ');

    if (place) return place;

    if (photo.latitude != null && photo.longitude != null) return `${photo.latitude.toFixed(3)}°, ${photo.longitude.toFixed(3)}°`;

    return null;
}

/** File facts as a scannable label/value grid (the filename is the pane's heading, so it is not repeated here). */
export function FileFactsSection({ document }: DocumentSectionProps) {
    const fileConfig = getFileTypeConfig(document.mime_type);
    const photo = document.photo_metadata;
    const locationText = toLocationText(photo);
    const positionNote = formatPositionNote(photo?.taken_at, photo?.position_age_seconds);

    return (
        <DetailsSection isRuled className="grid grid-cols-2 gap-x-6 gap-y-2.5 space-y-0">
            <MetaCell label="Size" value={`${fileConfig.label} · ${formatFileSize(document.size_bytes)}`} title={document.mime_type} />
            {/* A probed video shows its size as "Resolution" in the media facts, so the poster frame's size is not repeated */}
            {document.width != null && document.height != null && !document.video_metadata && (
                <MetaCell label="Dimensions" value={`${document.width} × ${document.height} px`} />
            )}
            {document.extracted_date && <MetaCell label="Document date" value={document.extracted_date} />}
            {photo?.taken_at && <MetaCell label="Taken" value={formatCaptureTime(photo.taken_at, photo.taken_at_offset)} />}
            {locationText && <MetaCell label="Location" value={locationText} note={positionNote} />}
            <MetaCell label="Uploaded" value={formatDateTime(document.created_at)} />
            <MetaCell label="Modified" value={formatDateTime(document.updated_at)} />
        </DetailsSection>
    );
}
