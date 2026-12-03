import { BROWSE_LAYOUTS, type BrowseLayout } from '@/lib/browse/browse-layout';
import { cn } from '@/lib/utils';
import { Grid3x3, LayoutGrid, List, Rows3, type LucideIcon } from 'lucide-react';

const ICONS: Record<BrowseLayout, LucideIcon> = {
    cards: LayoutGrid,
    grid: Grid3x3,
    justified: Rows3,
    list: List,
};

const LABELS = Object.fromEntries(BROWSE_LAYOUTS.map(({ layout, label }) => [layout, label])) as Record<BrowseLayout, string>;

interface BrowseLayoutSwitchProps {
    layout: BrowseLayout;
    /** The layouts to offer, in this order. */
    layouts: readonly BrowseLayout[];
    onChange: (layout: BrowseLayout) => void;
}

/** How documents are drawn (Cards, Grid, Justified, List): a small icon switch of the layouts the page offers. */
export function BrowseLayoutSwitch({ layout, layouts, onChange }: BrowseLayoutSwitchProps) {
    return (
        <div role="group" aria-label="Layout" className="inline-flex h-10 items-center gap-0.5 rounded-[10px] bg-muted p-[3px]">
            {layouts.map((value) => {
                const label = LABELS[value];
                const Icon = ICONS[value];
                const isActive = value === layout;

                return (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={isActive}
                        aria-label={label}
                        title={label}
                        onClick={() => onChange(value)}
                        className={cn(
                            'flex h-full w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
                            isActive && 'bg-primary/20 text-primary hover:text-primary',
                        )}
                    >
                        <Icon className="size-4" />
                    </button>
                );
            })}
        </div>
    );
}
