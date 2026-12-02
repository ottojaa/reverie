import { parseLlmMetadata } from '@/components/document-viewer/insights/insight-state';
import { Chip } from '@/components/ui/chip';
import { DetailsSection } from '../DetailsSection';
import type { DocumentSectionProps } from '../registry';
import { useSearchBy } from '../useSearchBy';

/** Specific names the document contains. Kept apart from topics: they are a different kind of fact. */
export function MentionsSection({ document }: DocumentSectionProps) {
    const searchBy = useSearchBy();
    const entities = parseLlmMetadata(document.llm_metadata)?.entities.map((entity) => entity.canonical_name) ?? [];

    if (entities.length === 0) return null;

    return (
        <DetailsSection label="Mentions">
            <div className="flex flex-wrap gap-1">
                {entities.map((name) => (
                    <Chip key={name} title="Search this mention" onClick={() => searchBy('entity', name)}>
                        {name}
                    </Chip>
                ))}
            </div>
        </DetailsSection>
    );
}
