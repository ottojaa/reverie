import { formatCategory, isFallbackLlmMetadata, parseLlmMetadata } from '@/components/document-viewer/insights/insight-state';
import { MicroLabel } from '@/components/document-viewer/insights/MetaCell';
import { Chip } from '@/components/ui/chip';
import { Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import { DetailsSection } from '../DetailsSection';
import type { DocumentSectionProps } from '../registry';
import { useSearchBy } from '../useSearchBy';

/** The AI summary, headed by the AI title with the category chip beside it; the category alone when there is no summary. */
export function SummarySection({ document }: DocumentSectionProps) {
    const searchBy = useSearchBy();
    const metadata = useMemo(() => parseLlmMetadata(document.llm_metadata), [document.llm_metadata]);
    // Fallback records carry a truncated OCR preview as their "summary": never present that as AI output
    const aiSummary = isFallbackLlmMetadata(document.llm_metadata) ? null : document.llm_summary;
    const category = document.document_category;
    const categoryChip = category && (
        <Chip className="shrink-0" title="Search this category" onClick={() => searchBy('category', category)}>
            {formatCategory(category)}
        </Chip>
    );

    if (!aiSummary) return categoryChip ? <DetailsSection>{categoryChip}</DetailsSection> : null;

    return (
        <DetailsSection>
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-1.5">
                    <Sparkles className="size-3 shrink-0 text-primary" />
                    {metadata?.title ? (
                        <p className="truncate text-sm font-medium text-foreground" title={metadata.title}>
                            {metadata.title}
                        </p>
                    ) : (
                        <MicroLabel>AI summary</MicroLabel>
                    )}
                </div>
                {categoryChip}
            </div>
            {metadata?.appOrSource && (
                // The app or source the image comes from. It is also a tag, so the chip searches by tag.
                <div className="flex min-w-0 items-center gap-1.5">
                    <MicroLabel>From</MicroLabel>
                    <Chip className="min-w-0 max-w-full truncate" title="Search this app or source" onClick={() => searchBy('tag', metadata.appOrSource!)}>
                        <span className="truncate">{metadata.appOrSource}</span>
                    </Chip>
                </div>
            )}
            <p className="text-sm leading-relaxed text-foreground/90">{aiSummary}</p>
        </DetailsSection>
    );
}
