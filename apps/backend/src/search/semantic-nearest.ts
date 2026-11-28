import type { ParsedQuery } from '@reverie/shared';
import { sql, type CompiledQuery } from 'kysely';
import { db } from '../db/kysely';
import type { ModelRef } from '../embeddings/embedding.repository';
import { applySearchFilters, documentJoins, type SearchQueryBase } from './filter-application';
import { toHasText, toUsualSimilarity, type HubSubject } from './semantic-hubs';
import type { ScoredHit, SemanticScope } from './semantic-rank';

/** The nearest-neighbour queries behind meaning search. */

export interface QueryVector {
    ref: ModelRef;
    literal: string;
}

interface NearestRow {
    id: string;
    distance: number;
}

type NearestImageRow = NearestRow & HubSubject;

/** Best similarity per document, most similar first. */
export function toBestPerDocument(rows: NearestRow[]): ScoredHit[] {
    const best = new Map<string, number>();

    for (const row of rows) {
        const similarity = 1 - row.distance;

        if (similarity > (best.get(row.id) ?? -Infinity)) best.set(row.id, similarity);
    }

    return [...best].map(([id, similarity]) => ({ id, similarity })).sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id));
}

/**
 * Runs a vector query in a transaction with iterative index scans on. A filtered HNSW query otherwise
 * stops after ef_search candidates and the filters can leave it with none. `relaxed_order` may return
 * rows slightly out of order, which is why callers sort again. The query is compiled first so that it
 * runs on the transaction's connection: `SET LOCAL` applies to that connection only.
 */
export async function executeNearest<O>(query: { compile(): CompiledQuery<O> }): Promise<O[]> {
    const compiled = query.compile();

    return db.transaction().execute(async (trx) => {
        await sql`SET LOCAL hnsw.iterative_scan = relaxed_order`.execute(trx);

        return (await trx.executeQuery(compiled)).rows;
    });
}

function filteredBase(parsed: ParsedQuery, scope: SemanticScope): SearchQueryBase {
    return applySearchFilters(scope.semanticBase ?? documentJoins(), parsed, scope.userId, scope.privateFolderIds, new Set(['fullText']));
}

export function nearestText(parsed: ParsedQuery, scope: SemanticScope, query: QueryVector, rows: number): Promise<NearestRow[]> {
    const distance = sql<number>`e.embedding <=> ${query.literal}::vector`;

    return executeNearest(
        filteredBase(parsed, scope)
            .innerJoin('document_text_embeddings as e', 'e.document_id', 'd.id')
            .where('e.model', '=', query.ref.model)
            .where('e.model_version', '=', query.ref.version)
            .select(['d.id', distance.as('distance')])
            .orderBy('distance')
            .limit(rows),
    );
}

export function nearestImage(parsed: ParsedQuery, scope: SemanticScope, query: QueryVector, centroid: string | null, rows: number): Promise<NearestImageRow[]> {
    const distance = sql<number>`e.embedding <=> ${query.literal}::vector`;

    return executeNearest(
        filteredBase(parsed, scope)
            .innerJoin('document_image_embeddings as e', 'e.document_id', 'd.id')
            .where('e.model', '=', query.ref.model)
            .where('e.model_version', '=', query.ref.version)
            .select(['d.id', distance.as('distance'), toUsualSimilarity('e.embedding', centroid).as('usual'), toHasText('ocr.raw_text').as('hasText')])
            .orderBy('distance')
            .limit(rows),
    );
}
