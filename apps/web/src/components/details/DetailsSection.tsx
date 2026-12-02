import { MicroLabel } from '@/components/document-viewer/insights/MetaCell';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

interface DetailsSectionProps {
    /** A small caps label above the content; omit for a section that speaks for itself. */
    label?: string;
    /** A rule above the section, to set a block of facts apart from the AI content over it. */
    isRuled?: boolean;
    className?: string;
    children: ReactNode;
}

/** One block of the details pane: the shared spacing and label every section uses. */
export function DetailsSection({ label, isRuled = false, className, children }: DetailsSectionProps) {
    return (
        <section className={cn('space-y-1.5', isRuled && 'border-t border-border/40 pt-3', className)}>
            {label && <MicroLabel>{label}</MicroLabel>}
            {children}
        </section>
    );
}
