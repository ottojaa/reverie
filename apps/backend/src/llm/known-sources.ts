import { sql, type Kysely, type SqlBool } from 'kysely';
import type { Database } from '../db/schema.js';
import { excludePrivateDocuments, excludeTrashed, loadLockMap } from '../services/privacy.js';
import { toCanonicalNames } from './source-names.js';

/**
 * The app and source names a user's library already uses (source key -> spelling, most used first), for the image call to
 * reuse. They are sent to the model, so only documents that may be sent there count: none in the trash or in a private
 * folder. The document being described is left out, so a run over it again is not steered by its own earlier answer.
 */
export async function fetchKnownSources(db: Kysely<Database>, userId: string, excludedDocumentId: string): Promise<Map<string, string>> {
    const privateFolderIds = [...(await loadLockMap(userId, db)).keys()];
    const name = sql<string>`r.metadata->>'appOrSource'`;
    const query = db
        .selectFrom('llm_results as r')
        .innerJoin('documents as d', 'd.id', 'r.document_id')
        .select([name.as('name'), (eb) => eb.fn.countAll<string>().as('count')])
        .where('d.user_id', '=', userId)
        .where('d.id', '<>', excludedDocumentId)
        .where(sql<SqlBool>`${name} IS NOT NULL`)
        .groupBy(name);
    const rows = await excludePrivateDocuments(excludeTrashed(query, 'd.'), privateFolderIds).execute();

    return toCanonicalNames(rows.map((row) => ({ name: row.name, count: Number(row.count) })));
}
