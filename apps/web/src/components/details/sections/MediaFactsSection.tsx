import { toPhotoFacts, toVideoFacts } from '@/components/document-viewer/insights/media-facts';
import { MetaCell } from '@/components/document-viewer/insights/MetaCell';
import { DetailsSection } from '../DetailsSection';
import type { DocumentSectionProps } from '../registry';

/** Camera and exposure for a photo, codec and frame rate for a video: only what the file carried. */
export function MediaFactsSection({ document }: DocumentSectionProps) {
    const facts = [...toPhotoFacts(document.photo_metadata), ...toVideoFacts(document.video_metadata, document.duration_seconds)];

    if (facts.length === 0) return null;

    return (
        <DetailsSection isRuled className="grid grid-cols-2 gap-x-6 gap-y-2.5 space-y-0">
            {facts.map((fact) => (
                <MetaCell key={fact.label} label={fact.label} value={fact.value} />
            ))}
        </DetailsSection>
    );
}
