import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { useRemoveLabelMatch } from '@/lib/api/taught-labels';
import { Tag, X } from 'lucide-react';
import { DetailsSection } from '../DetailsSection';
import type { DocumentSectionProps } from '../registry';
import { useSearchBy } from '../useSearchBy';

/** Labels taught by example: dashed chips; × takes one off and keeps the label from coming back. */
export function TaughtLabelsSection({ document }: DocumentSectionProps) {
    const searchBy = useSearchBy();
    const removeMatch = useRemoveLabelMatch();
    const taughtTags = (document.tags ?? []).filter((tag) => tag.source === 'taught');

    if (taughtTags.length === 0) return null;

    return (
        <DetailsSection label="Taught labels">
            <div className="flex flex-wrap gap-1.5">
                {taughtTags.map((tag) => (
                    <span key={tag.name} className="inline-flex items-center gap-0.5">
                        <Chip variant="taught" title="Search this label" onClick={() => searchBy('tag', tag.name)}>
                            <Tag className="size-3 shrink-0" />
                            <span className="max-w-48 truncate">{tag.name}</span>
                        </Chip>
                        {tag.label_id && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="size-5 text-muted-foreground"
                                disabled={removeMatch.isPending}
                                aria-label={`Remove the label ${tag.name} from this document`}
                                title="Remove this label from this document (it won't come back)"
                                onClick={() => removeMatch.mutate({ id: tag.label_id!, documentId: document.id })}
                            >
                                <X className="size-3" />
                            </Button>
                        )}
                    </span>
                ))}
            </div>
        </DetailsSection>
    );
}
