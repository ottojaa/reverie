import { formatFileSize } from '@/lib/commonhelpers';
import { cn } from '@/lib/utils';
import type { User } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { Settings, SlidersHorizontal, Users, type LucideIcon } from 'lucide-react';

type FooterLinkTarget = '/settings' | '/admin/users' | '/admin/settings';

interface FooterLink {
    to: FooterLinkTarget;
    label: string;
    Icon: LucideIcon;
}

const MEMBER_LINKS: FooterLink[] = [{ to: '/settings', label: 'Settings', Icon: Settings }];

const ADMIN_LINKS: FooterLink[] = [
    { to: '/admin/users', label: 'Users', Icon: Users },
    { to: '/admin/settings', label: 'Server settings', Icon: SlidersHorizontal },
];

interface SidebarFooterProps {
    user: Pick<User, 'role' | 'display_name' | 'storage_used_bytes' | 'storage_quota_bytes'> | null | undefined;
    pathname: string;
    onClose?: (() => void) | undefined;
}

function StorageMeter({ user, onClose }: { user: NonNullable<SidebarFooterProps['user']>; onClose: (() => void) | undefined }) {
    const storagePct = user.storage_quota_bytes > 0 ? (user.storage_used_bytes / user.storage_quota_bytes) * 100 : 0;

    return (
        <Link to="/settings" className="block rounded-md px-2 py-1.5 transition-colors hover:bg-sidebar-accent" onClick={onClose}>
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div className="h-full rounded-full bg-success transition-all duration-500 ease-out" style={{ width: `${Math.min(storagePct, 100)}%` }} />
            </div>
            <div className="mt-1.5 truncate text-xs text-muted-foreground">
                {formatFileSize(user.storage_used_bytes)} of {formatFileSize(user.storage_quota_bytes)} used
            </div>
        </Link>
    );
}

/** The signed-in user, their storage, and direct links to Settings and (for admins) Users and Server settings. */
export function SidebarFooter({ user, pathname, onClose }: SidebarFooterProps) {
    const links = user?.role === 'admin' ? [...MEMBER_LINKS, ...ADMIN_LINKS] : MEMBER_LINKS;

    return (
        <div className="shrink-0 border-t border-sidebar-border p-2">
            {user && (
                <div className="flex items-center gap-2 px-2 pb-1.5 pt-0.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                        {user.display_name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 truncate text-sm font-medium">{user.display_name}</span>
                </div>
            )}
            {user && <StorageMeter user={user} onClose={onClose} />}
            <div className="mt-1 flex flex-col">
                {links.map(({ to, label, Icon }) => (
                    <Link
                        key={to}
                        to={to}
                        className={cn(
                            'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors',
                            pathname === to
                                ? 'bg-sidebar-accent text-sidebar-primary'
                                : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground',
                        )}
                        onClick={onClose}
                    >
                        <Icon className="size-4" />
                        {label}
                    </Link>
                ))}
            </div>
        </div>
    );
}
