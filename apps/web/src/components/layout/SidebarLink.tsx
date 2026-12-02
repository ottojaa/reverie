import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Link, type LinkProps } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';

export function toSidebarItemClass(isActive: boolean): string {
    return cn(
        'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors',
        isActive
            ? 'bg-sidebar-accent text-sidebar-primary shadow-sm'
            : 'text-sidebar-foreground/90 hover:bg-sidebar-accent/80 hover:text-sidebar-foreground dark:hover:bg-sidebar-accent/80',
    );
}

interface SidebarItemProps {
    icon: LucideIcon;
    label: string;
    isActive?: boolean;
    /** A key hint drawn at the end of the row. */
    kbd?: string;
    onClick?: () => void;
}

function ItemBody({ icon: Icon, label, isActive, kbd }: SidebarItemProps) {
    return (
        <>
            <Icon className={cn('size-4 shrink-0', isActive ? 'text-sidebar-primary' : 'text-muted-foreground')} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-left">{label}</span>
            {kbd && <kbd className="hidden shrink-0 rounded bg-sidebar-border px-1.5 py-0.5 text-[10px] font-normal opacity-60 md:inline-block">{kbd}</kbd>}
        </>
    );
}

type SidebarLinkProps = SidebarItemProps & Pick<LinkProps, 'to' | 'search' | 'preload'>;

/** A navigation entry of the sidebar: one look for every link in it. */
export function SidebarLink({ to, search, preload, onClick, ...item }: SidebarLinkProps) {
    return (
        <Link to={to} search={search} preload={preload} onClick={onClick} className={toSidebarItemClass(item.isActive ?? false)}>
            <ItemBody {...item} />
        </Link>
    );
}

/** An entry that does something instead of going somewhere. */
export function SidebarButton({ onClick, ...item }: SidebarItemProps) {
    return (
        <Button type="button" variant="ghost" onClick={onClick} className={cn(toSidebarItemClass(false), 'h-auto justify-start')}>
            <ItemBody {...item} />
        </Button>
    );
}
