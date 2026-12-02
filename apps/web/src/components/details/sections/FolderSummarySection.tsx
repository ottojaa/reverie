import { SectionIcon } from '@/components/ui/SectionIcon';
import { DetailsSection } from '../DetailsSection';
import type { FolderSectionProps } from '../registry';

/** The folder you are in: its icon, name, where it sits, and its description. */
export function FolderSummarySection({ folder }: FolderSectionProps) {
    return (
        <DetailsSection>
            <div className="flex min-w-0 items-center gap-2">
                <SectionIcon value={folder.emoji} className="size-5 text-muted-foreground" />
                <h2 className="min-w-0 truncate text-sm font-medium text-foreground" title={folder.name}>
                    {folder.name}
                </h2>
            </div>
            <p className="truncate text-xs text-muted-foreground" title={folder.path}>
                {folder.path}
            </p>
            {folder.description && <p className="text-sm leading-relaxed text-foreground/90">{folder.description}</p>}
        </DetailsSection>
    );
}
