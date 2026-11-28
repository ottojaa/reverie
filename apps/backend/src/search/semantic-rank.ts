import type { ParsedQuery } from '@reverie/shared';
import { env } from '../config/env';
import { toVectorLiteral, type ModelRef } from '../embeddings/embedding.repository';
import { createMlClient, MlUnavailableError, type MlClient, type MlModelInfo } from '../embeddings/ml.client';
import { buildPrefixTsQuery, type SearchQueryBase } from './filter-application';
import { createHubCentroids, toHubCorrected, toJudgedSimilarity, type HubJudgement, type HubRule } from './semantic-hubs';
import { nearestImage, nearestText, toBestPerDocument, type QueryVector } from './semantic-nearest';
import {
    fetchImageNoise,
    fetchTextNoise,
    IMAGE_MIN_NOISE_SAMPLE,
    NOISE_SAMPLE_SIZE,
    toCutoff,
    type Cutoff,
    type CutoffRule,
    type NoiseStats,
} from './semantic-noise';

/**
 * Search by meaning: embeds the query, asks pgvector for the nearest documents on two streams (text
 * by the text model, images by the image model's text tower) and fuses them with full-text ranking.
 * A hit counts only when it stands out from what the same query scores across the library
 * (semantic-noise.ts), so each query and model gets its own cutoff. An image that scores high against any text
 * has to clear it by that much more (semantic-hubs.ts).
 *
 * Every vector query starts from the same filtered documents query as full text (user, private
 * folders, trash and every `type:`/`date:`/`folder:` filter), so a vector hit can never show what a
 * full-text hit could not. When reverie-ml is off, down or slow the matches come back inactive and
 * callers carry on with full text alone; nothing here throws for an ML problem.
 */

export interface SemanticConfig {
    /** What a document must reach to count as a meaning match, per model: an absolute floor and a margin above the query's noise. */
    text: CutoffRule;
    image: CutoffRule;
    /** The correction for images close to every text, and how long a search waits for the data it needs. */
    hubs: HubRule & { waitMs: number };
    /** Most documents kept per stream. */
    topK: number;
    /** After an ML failure, how long to skip ML entirely so searches don't each wait out the timeout. */
    breakerMs: number;
}

export interface SemanticMatches {
    active: boolean;
    /** Document ids the text stream found, most similar first. */
    text: string[];
    /** Document ids the image stream found, most similar first. */
    image: string[];
    /** Every id either stream found. */
    ids: string[];
    /** How many full-text rows a fusion needs: past this rank full text can no longer outscore the weakest meaning match. */
    fullTextDepth: number;
}

export interface SemanticScope {
    userId: string;
    privateFolderIds: string[];
    /** The documents query the vector streams start from; defaults to all documents. The agent's search passes a guarded one. */
    semanticBase?: SearchQueryBase;
}

export interface ScoredHit {
    id: string;
    /** Best cosine similarity of any of the document's vectors to the query. */
    similarity: number;
    /** Images only, once the hub bank is there: the image's usual similarity to text and what that costs this hit. */
    hub?: HubJudgement;
}

/** One stream's candidates for a query and where its noise ends: the hits whose judged similarity reaches `cutoff` are its matches. */
export interface StreamProbe {
    noise: NoiseStats | null;
    cutoff: Cutoff;
    /** Nearest documents the stream looked at, kept or not, in order of judged similarity (`toJudgedSimilarity`). */
    hits: ScoredHit[];
}

export interface SemanticProbe {
    text: StreamProbe;
    image: StreamProbe;
}

export interface SemanticSearch {
    load(parsed: ParsedQuery, scope: SemanticScope): Promise<SemanticMatches>;
    /**
     * What `load` saw before cutting, for tuning the cutoffs. Null when meaning search can't answer this query now.
     * `hubWaitMs` replaces how long to wait for the hub bank.
     */
    probe(parsed: ParsedQuery, scope: SemanticScope, hubWaitMs?: number): Promise<SemanticProbe | null>;
}

/** Text chunks fetched per wanted document: a long document has many chunks that can fill the top of the list. */
const CHUNK_OVERFETCH = 5;
const RRF_K = 60;
/** Full text counts double: an exact word match must stay ahead of documents that only sit near the query. */
const FULL_TEXT_WEIGHT = 2;
const VECTOR_WEIGHT = 1;

const toModelRef = (model: MlModelInfo): ModelRef => ({ model: model.name, version: model.revision });
const toFullTextDepth = (topK: number) => 2 * topK + RRF_K;

function toInactive(topK: number): SemanticMatches {
    return { active: false, text: [], image: [], ids: [], fullTextDepth: toFullTextDepth(topK) };
}

function isEligible(parsed: ParsedQuery): boolean {
    if (!parsed.fullText || !buildPrefixTsQuery(parsed.fullText)) return false;

    return parsed.searchScope !== 'filename' && parsed.searchScope !== 'content' && parsed.searchScope !== 'summary';
}

const toMatchIds = (stream: StreamProbe, topK: number): string[] =>
    stream.hits
        .filter((hit) => toJudgedSimilarity(hit) >= stream.cutoff.similarity)
        .slice(0, topK)
        .map((hit) => hit.id);

/** `bankMl` fetches the hub bank: a client patient enough for it, so the search client's timeout can stay short. */
export function createSemanticSearch(ml: MlClient | null, config: SemanticConfig, now: () => number = Date.now, bankMl: MlClient | null = ml): SemanticSearch {
    let unavailableUntil = 0;
    const centroids = createHubCentroids(bankMl, config.breakerMs, now);

    /** The query as a vector for each model, or null when ML can't answer now. */
    async function embedQuery(text: string): Promise<{ text: QueryVector; image: QueryVector } | null> {
        if (!ml || now() < unavailableUntil) return null;

        try {
            const [textResult, imageResult] = await Promise.all([ml.embedTexts([text], 'query'), ml.embedImageTexts([text])]);
            const textVector = textResult.embeddings[0];
            const imageVector = imageResult.embeddings[0];

            if (!textVector || !imageVector) return null;

            return {
                text: { ref: toModelRef(textResult.model), literal: toVectorLiteral(textVector) },
                image: { ref: toModelRef(imageResult.model), literal: toVectorLiteral(imageVector) },
            };
        } catch (error) {
            // A refused query (too long, say) says nothing about the service; only an unreachable or erroring one trips the breaker.
            if (error instanceof MlUnavailableError) unavailableUntil = now() + config.breakerMs;

            return null;
        }
    }

    async function probeImages(parsed: ParsedQuery, scope: SemanticScope, query: QueryVector, hubWaitMs: number): Promise<StreamProbe> {
        const centroid = await centroids.load(query.ref, hubWaitMs);
        const [rows, noise] = await Promise.all([
            nearestImage(parsed, scope, query, centroid, config.topK),
            fetchImageNoise(query.ref, query.literal, { userId: scope.userId }, NOISE_SAMPLE_SIZE, centroid),
        ]);
        const usual = new Map(rows.map((row) => [row.id, row.usual]));
        const hits = toHubCorrected(config.hubs, toBestPerDocument(rows), usual, noise?.usualMedian);

        return { noise, cutoff: toCutoff(config.image, noise, IMAGE_MIN_NOISE_SAMPLE), hits };
    }

    async function probeText(parsed: ParsedQuery, scope: SemanticScope, query: QueryVector): Promise<StreamProbe> {
        const [rows, noise] = await Promise.all([
            nearestText(parsed, scope, query, config.topK * CHUNK_OVERFETCH),
            fetchTextNoise(query.ref, query.literal, { userId: scope.userId }),
        ]);

        return { noise, cutoff: toCutoff(config.text, noise), hits: toBestPerDocument(rows) };
    }

    /** Both streams for a query, or null when the query isn't eligible or ML can't answer now. */
    async function probe(parsed: ParsedQuery, scope: SemanticScope, hubWaitMs = config.hubs.waitMs): Promise<SemanticProbe | null> {
        if (!isEligible(parsed)) return null;

        // The hub bank is only asked for once this has answered, so it never competes with a first query embed.
        const vectors = await embedQuery(parsed.fullText!);

        if (!vectors) return null;

        const [text, image] = await Promise.all([probeText(parsed, scope, vectors.text), probeImages(parsed, scope, vectors.image, hubWaitMs)]);

        return { text, image };
    }

    return {
        probe,
        async load(parsed, scope) {
            const found = await probe(parsed, scope);

            if (!found) return toInactive(config.topK);

            const text = toMatchIds(found.text, config.topK);
            const image = toMatchIds(found.image, config.topK);

            return { active: true, text, image, ids: [...new Set([...text, ...image])], fullTextDepth: toFullTextDepth(config.topK) };
        },
    };
}

export interface FusionInput {
    /** Full-text matches, best first. */
    fullText: readonly string[];
    text: readonly string[];
    image: readonly string[];
}

export interface RankedList {
    /** Best first. */
    ids: readonly string[];
    weight: number;
}

/**
 * Weighted reciprocal-rank fusion of any number of ranked lists. Scores are integers so ties are exact; a tie goes to
 * a document the words match, then to the better rank in the first list.
 */
export function fuseWeighted(lists: readonly RankedList[], wordMatches: ReadonlySet<string>): string[] {
    const scores = new Map<string, number>();
    const firstRank = new Map(lists[0]?.ids.map((id, index) => [id, index]));

    for (const { ids, weight } of lists) {
        ids.forEach((id, index) => scores.set(id, (scores.get(id) ?? 0) + weight * Math.round(1e9 / (RRF_K + index + 1))));
    }

    return [...scores.keys()].sort(
        (a, b) =>
            scores.get(b)! - scores.get(a)! ||
            Number(wordMatches.has(b)) - Number(wordMatches.has(a)) ||
            (firstRank.get(a) ?? Infinity) - (firstRank.get(b) ?? Infinity) ||
            a.localeCompare(b),
    );
}

/**
 * One search's full text and its two meaning streams, fused. Full text counts double, so a document only the meaning
 * found (at most 2/61 from its two streams) can at best tie the top word match, and loses the tie. What can happen is
 * that a weaker word match that both meaning streams rank highly (2/62 + 2/61) passes the top word match.
 * `wordMatches` holds every document the words match, including ones too deep in `fullText` to be listed.
 */
export function fuseRankings(input: FusionInput, wordMatches: ReadonlySet<string>): string[] {
    const lists = [
        { ids: input.fullText, weight: FULL_TEXT_WEIGHT },
        { ids: input.text, weight: VECTOR_WEIGHT },
        { ids: input.image, weight: VECTOR_WEIGHT },
    ];

    return fuseWeighted(lists, wordMatches);
}

let instance: SemanticSearch | undefined;

/** The shared instance, built from the environment on first use. Without ML_URL it never matches anything. */
export function getSemanticSearch(): SemanticSearch {
    instance ??= createEnvSearch();

    return instance;
}

function createEnvSearch(): SemanticSearch {
    const toClient = (timeoutMs: number) => (env.ML_URL ? createMlClient(env.ML_URL, timeoutMs) : null);
    const config: SemanticConfig = {
        text: { minSimilarity: env.SEMANTIC_TEXT_MIN_SIMILARITY, marginZ: env.SEMANTIC_TEXT_MARGIN_Z },
        image: { minSimilarity: env.SEMANTIC_IMAGE_MIN_SIMILARITY, marginZ: env.SEMANTIC_IMAGE_MARGIN_Z },
        hubs: { minExcess: env.SEMANTIC_IMAGE_HUB_EXCESS, strength: env.SEMANTIC_IMAGE_HUB_STRENGTH, waitMs: env.SEMANTIC_TIMEOUT_MS },
        topK: env.SEMANTIC_TOP_K,
        breakerMs: 10_000,
    };

    return createSemanticSearch(toClient(env.SEMANTIC_TIMEOUT_MS), config, Date.now, toClient(env.ML_TIMEOUT_MS));
}

/** Swap the shared instance (tests). Pass undefined to go back to the environment's. */
export function setSemanticSearch(next: SemanticSearch | undefined): void {
    instance = next;
}
