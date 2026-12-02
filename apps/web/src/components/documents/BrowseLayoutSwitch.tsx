import { BROWSE_LAYOUTS, type BrowseLayout } from '@/lib/browse/browse-layout';
import { cn } from '@/lib/utils';
import { Grid3x3, LayoutDashboard, LayoutGrid, Rows3, type LucideIcon } from 'lucide-react';

const ICONS: Record<BrowseLayout, LucideIcon> = {
    named: Grid3x3,
    cards: LayoutGrid,
    grid: LayoutDashboard,
    justified: Rows3,
};

interface BrowseLayoutSwitchProps {
    layout: BrowseLayout;
    onChange: (layout: BrowseLayout) => void;
}

/** Names / Cards / Grid / Justified: how Photos and Videos draw their pictures. A small icon switch next to the tabs. */
export function BrowseLayoutSwitch({ layout, onChange }: BrowseLayoutSwitchProps) {
    return (
        <div role="group" aria-label="Layout" className="inline-flex h-7 items-center gap-0.5 rounded-lg bg-muted p-0.5">
            {BROWSE_LAYOUTS.map(({ layout: value, label }) => {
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
