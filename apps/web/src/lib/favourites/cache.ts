import type { Favourite, FavouriteType } from '@reverie/shared';

export interface FavouriteTarget {
    type: FavouriteType;
    id: string;
}

export function toFavouriteKey(type: FavouriteType, id: string): string {
    return type + ':' + id;
}

export function toKeySet(items: readonly Favourite[]): ReadonlySet<string> {
    return new Set(items.map((item) => toFavouriteKey(item.type, item.id)));
}

/**
 * A local, optimistic star: it knows only its id until the settle-time refetch brings the real item. A private item is
 * anonymous on purpose (null payload too), which is why `private` has to be part of the test.
 */
export function isStub(item: Favourite): boolean {
    return !item.private && item.folder === null && item.document === null;
}

function toStub(target: FavouriteTarget, now: Date): Favourite {
    return { ...target, starred_at: now.toISOString(), private: false, locked: false, lock_id: null, location: null, folder: null, document: null };
}

/** Only the targets whose state would change: a mixed selection never re-stars what is starred. */
export function pickChanges(items: readonly Favourite[], targets: readonly FavouriteTarget[], isFavourite: boolean): FavouriteTarget[] {
    const keys = toKeySet(items);
    const seen = new Set<string>();

    return targets.filter((target) => {
        const key = toFavouriteKey(target.type, target.id);

        if (seen.has(key)) return false;

        seen.add(key);

        return keys.has(key) !== isFavourite;
    });
}

/** The list after starring or un-starring `targets`; new stars go first, like the endpoint's newest-first order. */
export function applyFavouriteChange(items: readonly Favourite[], targets: readonly FavouriteTarget[], isFavourite: boolean, now = new Date()): Favourite[] {
    const changed = new Set(targets.map((target) => toFavouriteKey(target.type, target.id)));

    if (!isFavourite) return items.filter((item) => !changed.has(toFavouriteKey(item.type, item.id)));

    const existing = toKeySet(items);
    const added = targets.filter((target) => !existing.has(toFavouriteKey(target.type, target.id))).map((target) => toStub(target, now));

    return [...added, ...items];
}

/** Runs `task` over `values`, at most `limit` at a time. Never rejects: each outcome is reported as it settles. */
export async function runLimited<T>(values: readonly T[], limit: number, task: (value: T) => Promise<void>): Promise<PromiseSettledResult<void>[]> {
    const results: PromiseSettledResult<void>[] = new Array(values.length);
    // One iterator shared by the workers, so each value is taken exactly once.
    const queue = values.entries();

    async function worker() {
        for (const [index, value] of queue) {
            results[index] = await task(value).then(
                () => ({ status: 'fulfilled', value: undefined }) as const,
                (reason: unknown) => ({ status: 'rejected', reason }) as const,
            );
        }
    }

    await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker));

    return results;
}
