import { sql, type Kysely } from 'kysely';
import type { Database } from '../db/schema';

/**
 * Two tags are the same tag when they differ only in case, and a user's library keeps one spelling of each. The
 * database compares tags with lower() on both sides; `toTagKey` is the same rule for tags held in memory. Accents and
 * punctuation still tell tags apart.
 */
export function toTagKey(tag: string): string {
    return tag.toLowerCase();
}

/** Whether `column` holds one of `tags`, in any case. */
export function isAnyTag(column: string, tags: string[]) {
    return sql<boolean>`lower(${sql.ref(column)}) IN (SELECT lower(wanted) FROM unnest(${tags}::text[]) AS wanted)`;
}

/** Whether two columns hold the same tag. */
export function isSameTag(column: string, other: string) {
    return sql<boolean>`lower(${sql.ref(column)}) = lower(${sql.ref(other)})`;
}

/**
 * `tags` as the user's whole library spells them: one the library already holds, in any case, comes back in its spelling
 * there, and a new one stays as written. Of several that differ only in case, the first is kept.
 */
export async function toLibrarySpellings(conn: Kysely<Database>, userId: string, tags: string[]): Promise<string[]> {
    const wanted = new Map<string, string>();

    for (const tag of tags) {
        if (!wanted.has(toTagKey(tag))) wanted.set(toTagKey(tag), tag);
    }

    if (wanted.size === 0) return [];

    // Should the library hold two spellings (two first uses written at the same time), the most used one wins.
    const held = await conn
        .selectFrom('document_tags as dt')
        .innerJoin('documents as d', 'd.id', 'dt.document_id')
        .select('dt.tag')
        .where('d.user_id', '=', userId)
        .where(isAnyTag('dt.tag', [...wanted.values()]))
        .groupBy('dt.tag')
        .orderBy(sql`count(*)`, 'desc')
        .orderBy(sql`min(dt.created_at)`)
        .execute();
    const spellings = new Map<string, string>();

    for (const { tag } of held) {
        if (!spellings.has(toTagKey(tag))) spellings.set(toTagKey(tag), tag);
    }

    return [...wanted].map(([key, tag]) => spellings.get(key) ?? tag);
}
