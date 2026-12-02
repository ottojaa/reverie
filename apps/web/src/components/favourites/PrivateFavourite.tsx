import { useVault } from '@/lib/vault';
import type { Favourite } from '@reverie/shared';
import { useNavigate } from '@tanstack/react-router';
import { Lock, LockOpen } from 'lucide-react';

/** Opens a private favourite: a closed lock asks to be opened first, and the page follows only once it is. */
function useOpenPrivate(favourite: Favourite): () => void {
    const navigate = useNavigate();
    const { requestUnlock } = useVault();

    return () => {
        void (async () => {
            if (favourite.locked && !(favourite.lock_id && (await requestUnlock(favourite.lock_id)))) return;

            if (favourite.type === 'folder') return navigate({ to: '/browse/$sectionId', params: { sectionId: favourite.id } });

            return navigate({ to: '/document/$id', params: { id: favourite.id } });
        })();
    };
}

function toHint(favourite: Favourite): string {
    return favourite.locked ? 'Unlock to see' : 'Open';
}

/**
 * A private favourite stands in for what the endpoint withholds: the server sends no name, picture or place for it, open lock
 * or not, so this shows a padlock and nothing else.
 */
export function PrivateFolderPill({ favourite }: { favourite: Favourite }) {
    const open = useOpenPrivate(favourite);
    const Icon = favourite.locked ? Lock : LockOpen;

    return (
        <button
            type="button"
            onClick={open}
            className="flex h-14 w-full items-center gap-3 rounded-xl bg-card px-3.5 text-left text-sm outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-primary"
        >
            <Icon className="size-4 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium">Private</span>
            <span className="shrink-0 text-xs text-muted-foreground">{toHint(favourite)}</span>
        </button>
    );
}

/** The card-shaped form of the same stand-in, for a private document. */
export function PrivateDocumentCard({ favourite }: { favourite: Favourite }) {
    const open = useOpenPrivate(favourite);
    const Icon = favourite.locked ? Lock : LockOpen;

    return (
        <button
            type="button"
            onClick={open}
            className="block w-full overflow-hidden rounded-md border border-border/50 bg-card text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-primary dark:border-border"
        >
            <div className="flex aspect-4/3 items-center justify-center bg-muted">
                <Icon className="size-7 text-accent" strokeWidth={1.5} aria-hidden />
            </div>
            <div className="p-3">
                <p className="truncate text-sm font-medium">Private</p>
                <p className="mt-1 text-xs text-muted-foreground">{toHint(favourite)}</p>
            </div>
        </button>
    );
}
