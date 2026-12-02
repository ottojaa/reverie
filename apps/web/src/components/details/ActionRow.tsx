import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

interface ActionRowProps {
    icon: LucideIcon;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    /** The key that does the same, on the right; only for an action a key already runs. */
    shortcut?: string;
    /** Red text on a plain row instead of the filled one (Trash). */
    isDestructive?: boolean;
}

/** One action of the details pane: a full-width row with the icon and name on the left and the key, if it has one, on the right. */
export function ActionRow({ icon: Icon, label, onClick, disabled, shortcut, isDestructive = false }: ActionRowProps) {
    return (
        <Button
            type="button"
            variant={isDestructive ? 'ghost' : 'secondary'}
            size="sm"
            className={cn(
                'w-full justify-start gap-2.5 px-2.5 font-normal',
                isDestructive && 'text-destructive hover:text-destructive dark:hover:bg-destructive/10',
            )}
            disabled={disabled}
            onClick={onClick}
        >
            <Icon className="size-3.5" />
            <span>{label}</span>
            {shortcut && <kbd className="ml-auto rounded bg-background/60 px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">{shortcut}</kbd>}
        </Button>
    );
}

/** The column the actions stand in, one per row. */
export function ActionList({ children }: { children: React.ReactNode }) {
    return <div className="flex flex-col gap-1">{children}</div>;
}
