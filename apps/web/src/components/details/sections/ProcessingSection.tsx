import { OcrResultDialog } from '@/components/document-viewer/OcrResultDialog';
import { ProcessingFooter } from '@/components/document-viewer/insights/ProcessingFooter';
import { useUser } from '@/lib/api/users';
import { useState } from 'react';
import { DetailsSection } from '../DetailsSection';
import type { DocumentSectionProps } from '../registry';

/** Processing status and actions: admin tooling only (extracted text, re-runs, pipeline status). */
export function ProcessingSection({ document }: DocumentSectionProps) {
    const [isOcrOpen, setIsOcrOpen] = useState(false);
    const { data: user } = useUser();

    if (user?.role !== 'admin') return null;

    return (
        <DetailsSection isRuled>
            <ProcessingFooter document={document} onViewExtractedText={() => setIsOcrOpen(true)} />
            <OcrResultDialog documentId={document.id} ocrStatus={document.ocr_status ?? 'skipped'} open={isOcrOpen} onOpenChange={setIsOcrOpen} />
        </DetailsSection>
    );
}
