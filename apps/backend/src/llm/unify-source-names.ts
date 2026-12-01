/**
 * Brings the stored image results onto one name per app or source (see source-names.ts), per user: the metadata, the
 * entity and the auto tag of every document, then its search text. User tags are never touched. A second run finds nothing.
 */
import type { Entity } from '@reverie/shared';
import { sql, type Kysely, type SqlBool } from 'kysely';
import type { Database, DocumentTag } from '../db/schema.js';
import { rebuildSearchVector } from '../search/search-indexer.js';
import { toLibrarySpellings } from '../tags/tag-spelling.js';
import { isSourceEntity, renameSourceEntities, toCanonicalNames, toSourceKey, type NameCount } from './source-names.js';
import type { EnhancedMetadata } from './types.js';

interface SourceRow {
    documentId: string;
    userId: string;
    metadata: EnhancedMetadata & { appOrSource: string };
}

interface Change {
    row: SourceRow;
    name: string;
    /** The other spellings of the source the document holds now. */
    replaced: Set<string>;
    /** `name` as the library spells it as a tag, which may differ from it in case. */
    tagName: string;
    /** Auto tags for the source spelled differently from `tagName`. */
    staleTags: DocumentTag[];
    /** A user tag, or an auto tag spelled right, already names the source: the stale ones are only removed. */
    hasSourceTag: boolean;
}

async function fetchSourceRows(db: Kysely<Database>): Promise<SourceRow[]> {
    const rows = await db
        .selectFrom('llm_results as r')
        .innerJoin('documents as d', 'd.id', 'r.document_id')
        .select(['d.id as documentId', 'd.user_id as userId', 'r.metadata'])
        .where('r.processing_type', '=', 'image_understanding')
        .where(sql<SqlBool>`r.metadata->>'appOrSource' IS NOT NULL`)
        .orderBy('d.id')
        .execute();

    return rows as SourceRow[];
}

/** Per user: source key -> the spelling to keep. */
function toNamesByUser(rows: SourceRow[]): Map<string, Map<string, string>> {
    const used = new Map<string, NameCount[]>();

    for (const { userId, metadata } of rows) {
        used.set(userId, [...(used.get(userId) ?? []), { name: metadata.appOrSource, count: 1 }]);
    }

    return new Map([...used].map(([userId, names]) => [userId, toCanonicalNames(names)]));
}

function toEntities(metadata: EnhancedMetadata): Entity[] {
    return metadata.entities ?? [];
}

async function planChange(db: Kysely<Database>, row: SourceRow, name: string): Promise<Change | null> {
    const tags = await db.selectFrom('document_tags').selectAll().where('document_id', '=', row.documentId).orderBy('created_at').execute();
    const sourceTags = tags.filter((tag) => toSourceKey(tag.tag) === toSourceKey(name));
    const [tagName] = await toLibrarySpellings(db, row.userId, [name]);
    const staleTags = sourceTags.filter((tag) => tag.source === 'auto' && tag.tag !== tagName);
    const entityNames = toEntities(row.metadata)
        .filter((entity) => isSourceEntity(entity, name))
        .map((entity) => entity.canonical_name);
    const held = [row.metadata.appOrSource, ...entityNames, ...staleTags.map((tag) => tag.tag)];
    const replaced = new Set(held.filter((spelling) => spelling !== name));

    if (replaced.size === 0) return null;

    return { row, name, replaced, tagName: tagName!, staleTags, hasSourceTag: sourceTags.length > staleTags.length };
}

async function writeTags(trx: Kysely<Database>, { tagName, staleTags, hasSourceTag }: Change): Promise<void> {
    const renamed = hasSourceTag ? undefined : staleTags[0];
    const removed = staleTags.filter((tag) => tag !== renamed).map((tag) => tag.id);

    if (removed.length > 0) await trx.deleteFrom('document_tags').where('id', 'in', removed).execute();

    if (renamed) await trx.updateTable('document_tags').set({ tag: tagName }).where('id', '=', renamed.id).execute();
}

async function writeChange(db: Kysely<Database>, change: Change): Promise<void> {
    const { row, name } = change;
    const metadata = { ...row.metadata, appOrSource: name, entities: renameSourceEntities(toEntities(row.metadata), name) };

    await db.transaction().execute(async (trx) => {
        await trx.updateTable('llm_results').set({ metadata }).where('document_id', '=', row.documentId).execute();
        await writeTags(trx, change);
        await rebuildSearchVector(trx, row.documentId);
    });
}

/** One line per old -> new spelling, with the number of documents it is replaced in. */
function toReport(changes: Change[]): string {
    const counts = new Map<string, number>();

    for (const { name, replaced } of changes) {
        for (const old of replaced) {
            const line = `${JSON.stringify(old)} -> ${JSON.stringify(name)}`;

            counts.set(line, (counts.get(line) ?? 0) + 1);
        }
    }

    return [...counts]
        .sort(([a], [b]) => a.localeCompare(b, 'en'))
        .map(([line, count]) => `${line}  (documents: ${count})\n`)
        .join('');
}

/** Prints the old -> new mapping; writes it only with `apply`. */
export async function unifySourceNames(db: Kysely<Database>, { apply }: { apply: boolean }, print: (text: string) => void): Promise<void> {
    const rows = await fetchSourceRows(db);
    const names = toNamesByUser(rows);
    const changes: Change[] = [];

    for (const row of rows) {
        const name = names.get(row.userId)!.get(toSourceKey(row.metadata.appOrSource));
        const change = name === undefined ? null : await planChange(db, row, name);

        if (change) changes.push(change);
    }

    print(toReport(changes));

    if (!apply) {
        print(`Dry run, nothing written. Documents to change: ${changes.length} of ${rows.length}. Run again with --apply to write.\n`);

        return;
    }

    for (const change of changes) await writeChange(db, change);

    print(`Documents changed: ${changes.length} of ${rows.length}.\n`);
}
