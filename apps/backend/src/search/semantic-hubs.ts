import { sql, type RawBuilder } from 'kysely';
import { toVectorLiteral, type ModelRef } from '../embeddings/embedding.repository';
import { MlUnavailableError, type MlClient } from '../embeddings/ml.client';
import { TEXT_DETECTION_THRESHOLDS } from '../ocr/types';

/**
 * Images that sit close to every text.
 *
 * Some images (blank, blurred or tiny ones most of all) score high against whatever is asked, so they stand out
 * from each query's noise and turn up in every search. An image hit is therefore also judged against what is usual
 * for that image: its mean cosine to a fixed bank of unrelated texts. For unit vectors that mean is the inner
 * product with the bank's centroid, so the database works it out during the search and nothing is stored per image.
 * An image whose usual similarity sits well above the library's median is a hub, and its hits lose that excess.
 *
 * Pictures of text are never hubs. A receipt or a screenshot can sit as far above the median as a blank image does
 * (the model reads, and the bank is text), and that closeness is what a search for it is after. An image is one when
 * OCR read some text in it, so it is judged as a possible hub until OCR has run.
 */

export interface HubRule {
    /** How far above the library's median usual similarity an image must sit before anything comes off its hits. */
    minExcess: number;
    /** How many times that excess comes off such a hit; 0 turns the correction off. */
    strength: number;
}

export interface HubJudgement {
    /** The image's mean cosine to the bank. */
    usual: number;
    /** Whether OCR read enough text in the image to exempt it. */
    hasText: boolean;
    /** What comes off the hit's similarity before it meets the cutoff. */
    penalty: number;
}

/** What a hit's image is judged by. */
export interface HubSubject {
    /** Null while there is no centroid to compare with. */
    usual: number | null;
    hasText: boolean;
}

const CAPTIONS = [
    ['a dog', 'koira'],
    ['a cat sleeping', 'nukkuva kissa'],
    ['portrait of a person', 'henkilökuva'],
    ['a group of friends', 'ystäväporukka'],
    ['a beach by the sea', 'hiekkaranta meren rannalla'],
    ['snowy forest', 'luminen metsä'],
    ['flowers in a garden', 'kukkia puutarhassa'],
    ['a city street at night', 'kaupungin katu yöllä'],
    ['an old church', 'vanha kirkko'],
    ['a living room with a sofa', 'olohuone ja sohva'],
    ['a plate of food', 'ruoka-annos lautasella'],
    ['birthday cake', 'syntymäpäiväkakku'],
    ['a red car', 'punainen auto'],
    ['an airplane', 'lentokone'],
    ['a boat on the water', 'vene vedessä'],
    ['playing football', 'jalkapallon pelaaminen'],
    ['a laptop on a desk', 'kannettava tietokone pöydällä'],
    ['a mobile phone app', 'puhelimen sovellus'],
    ['a printed document', 'tulostettu asiakirja'],
    ['an invoice', 'lasku'],
    ['a map', 'kartta'],
    ['a drawing', 'piirustus'],
    ['a company logo', 'yrityksen logo'],
    ['clothes and shoes', 'vaatteet ja kengät'],
];

/** Single words, names and made-up tokens: a short query sits differently against images than a caption does. */
const WORDS = [
    'fennica',
    'kalevi',
    'qrtz',
    'bluepeak',
    'sanna',
    'ab12',
    'sauna',
    'huomenta',
    'snorf',
    'nimbus',
    'projekti',
    'maria',
    '42',
    'kesä',
    'update',
    'velora',
];

/** 64 texts, the most reverie-ml takes in one request. Changing them moves every usual similarity. */
export const HUB_BANK: readonly string[] = [...CAPTIONS.flat(), ...WORDS];

/** An image's mean cosine to the bank, as SQL over its embedding; NULL while there is no centroid. */
export function toUsualSimilarity(embedding: string, centroid: string | null): RawBuilder<number | null> {
    if (centroid === null) return sql<null>`NULL::float8`;

    return sql<number>`-(${sql.ref(embedding)} <#> ${centroid}::vector)`;
}

/** Whether OCR read enough text in an image to exempt it, as SQL over that text; false while there is none. */
export function toHasText(text: string): RawBuilder<boolean> {
    // Stops at the last character it needs: counting them all is slow over a library of long pages.
    const enough = `^\\s*(\\S\\s*){${TEXT_DETECTION_THRESHOLDS.minTextLength}}`;

    return sql<boolean>`coalesce(${sql.ref(text)} ~ ${enough}, false)`;
}

export function toHubPenalty(rule: HubRule, usual: number, libraryUsual: number): number {
    const excess = usual - libraryUsual;

    return excess > rule.minExcess ? rule.strength * excess : 0;
}

function toJudgement(rule: HubRule, { usual, hasText }: HubSubject & { usual: number }, libraryUsual: number): HubJudgement {
    return { usual, hasText, penalty: hasText ? 0 : toHubPenalty(rule, usual, libraryUsual) };
}

/**
 * The image hits with what each loses for being a hub, ordered by what is left of their similarity. `subjects` holds
 * what each hit's image is judged by, by document id. Without `libraryUsual` (no centroid yet) the hits come back as
 * they were.
 */
export function toHubCorrected<H extends { id: string; similarity: number }>(
    rule: HubRule,
    hits: H[],
    subjects: ReadonlyMap<string, HubSubject>,
    libraryUsual: number | undefined,
): (H & { hub?: HubJudgement })[] {
    if (libraryUsual === undefined) return hits;

    const judged = hits.map((hit) => {
        const { usual, hasText } = subjects.get(hit.id) ?? { usual: null, hasText: false };

        return usual === null ? hit : { ...hit, hub: toJudgement(rule, { usual, hasText }, libraryUsual) };
    });

    return judged.sort((a, b) => toJudgedSimilarity(b) - toJudgedSimilarity(a) || a.id.localeCompare(b.id));
}

/** The similarity a hit meets the cutoff with. */
export function toJudgedSimilarity(hit: { similarity: number; hub?: HubJudgement }): number {
    return hit.similarity - (hit.hub?.penalty ?? 0);
}

export interface HubCentroids {
    /**
     * The bank's centroid for an image model as a vector literal. Null when it isn't there within `waitMs`
     * (the request carries on for later searches) or reverie-ml can't give it now.
     */
    load(ref: ModelRef, waitMs: number): Promise<string | null>;
}

async function fetchCentroid(ml: MlClient, ref: ModelRef): Promise<string> {
    const { model, embeddings } = await ml.embedImageTexts([...HUB_BANK]);

    // The service may have moved to another model since the query was embedded: that centroid would not compare.
    if (model.name !== ref.model || model.revision !== ref.version) {
        throw new MlUnavailableError('reverie-ml serves another image model than the query was embedded with: ' + model.name);
    }

    const sum = embeddings.reduce((total, vector) => total.map((value, i) => value + vector[i]!));

    return toVectorLiteral(sum.map((value) => value / embeddings.length));
}

function withDeadline(pending: Promise<string | null>, ms: number): Promise<string | null> {
    return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), ms);

        void pending.then((value) => {
            clearTimeout(timer);
            resolve(value);
        });
    });
}

/**
 * Asks reverie-ml for the bank once per image model and keeps the centroid for the life of the process. `ml` needs a
 * timeout long enough for the whole bank on a CPU (a few seconds). A failure is not remembered, but the bank is left
 * alone for `retryMs` after it.
 */
export function createHubCentroids(ml: MlClient | null, retryMs: number, now: () => number): HubCentroids {
    const memo = new Map<string, Promise<string | null>>();
    let pausedUntil = 0;

    function request(client: MlClient, key: string, ref: ModelRef): Promise<string | null> {
        const pending = fetchCentroid(client, ref).catch(() => {
            memo.delete(key);
            pausedUntil = now() + retryMs;

            return null;
        });

        memo.set(key, pending);

        return pending;
    }

    return {
        async load(ref, waitMs) {
            const key = ref.model + '|' + ref.version;
            const cached = memo.get(key);

            if (cached) return withDeadline(cached, waitMs);

            if (!ml || now() < pausedUntil) return null;

            return withDeadline(request(ml, key, ref), waitMs);
        },
    };
}
