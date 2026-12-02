import { parseLlmMetadata } from '@/components/document-viewer/insights/insight-state';
import { Chip } from '@/components/ui/chip';
import { DetailsSection } from '../DetailsSection';
import type { DocumentSectionProps } from '../registry';
import { useSearchBy } from '../useSearchBy';

/** What the document is about. */
export function TopicsSection({ document }: DocumentSectionProps) {
    const searchBy = useSearchBy();
    const topics = parseLlmMetadata(document.llm_metadata)?.topics ?? [];

    if (topics.length === 0) return null;

    return (
        <DetailsSection label="Topics">
            <div className="flex flex-wrap gap-1">
                {topics.map((topic) => (
                    <Chip key={topic} variant="secondary" title="Search this topic" onClick={() => searchBy('tag', topic)}>
                        {topic}
                    </Chip>
                ))}
            </div>
        </DetailsSection>
    );
}
