import type { KindLayout } from '@/lib/browse/browse-layout';
import { cn } from '@/lib/utils';
import { Grid3x3, LayoutDashboard, LayoutGrid, Rows3, Table2, type LucideIcon } from 'lucide-react';

const ICONS: Record<KindLayout, LucideIcon> = {
    named: Grid3x3,
    cards: LayoutGrid,
    grid: LayoutDashboard,
    justified: Rows3,
    table: Table2,
};

interface BrowseLayoutSwitchProps {
    layout: KindLayout;
    /** What this kind offers: Photos and Videos the four tile layouts, Files the table as well. */
    options: ReadonlyArray<{ layout: KindLayout; label: string }>;
    onChange: (layout: KindLayout) => void;
}

/** Names / Cards / Grid / Justified (and Table, for Files): how a kind view draws its documents. A small icon switch in the toolbar. */
export function BrowseLayoutSwitch({ layout, options, onChange }: BrowseLayoutSwitchProps) {
    return (
        <div role="group" aria-label="Layout" className="inline-flex h-7 items-center gap-0.5 rounded-lg bg-muted p-0.5">
            {options.map(({ layout: value, label }) => {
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
                            'flex h-full w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
                            isActive && 'bg-primary/20 text-primary hover:text-primary',
                        )}
                    >
                        <Icon className="size-3.5" />
                    </button>
                );
            })}
        </div>
    );
}
