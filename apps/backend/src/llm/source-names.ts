/**
 * One name per app or source. Shared by the image call and by the script that unifies the stored names, so both agree on
 * which spellings are the same source: those that differ only in case, spacing, punctuation, accents or a trailing
 * "app" / "application". Nothing else is merged: "Google Photos" and "Google Drive" stay two sources.
 */
import type { Entity } from '@reverie/shared';
import { normalizeTagKey, sanitizeTag } from './tag-sanitizer.js';

const APP_SUFFIX = /[\s([]+(?:app|application)$/i;

/** The entity types a source can be filed as: an app is a product, the issuer of a paper document an organization. */
const SOURCE_ENTITY_TYPES: ReadonlySet<Entity['type']> = new Set(['product', 'organization']);

/** The name cleaned the way a tag is, without a trailing "app". Null when the tag rules reject it. */
export function toSourceName(raw: string): string | null {
    const tag = sanitizeTag(raw);

    if (tag === null || !APP_SUFFIX.test(tag)) return tag;

    return toSourceName(tag.replace(APP_SUFFIX, ''));
}

/** Equal for two spellings of one source. */
export function toSourceKey(name: string): string {
    return normalizeTagKey(toSourceName(name) ?? name).replaceAll(' ', '');
}

export interface NameCount {
    name: string;
    count: number;
}

/** Most used first; a tie goes to the shorter spelling, then to code point order ("Slack" before "slack"). */
function byUse(a: NameCount, b: NameCount): number {
    return b.count - a.count || a.name.length - b.name.length || (a.name < b.name ? -1 : 1);
}

/** Source key -> the spelling to use for it, the most used source first. */
export function toCanonicalNames(used: NameCount[]): Map<string, string> {
    const groups = new Map<string, Map<string, number>>();

    for (const { name: raw, count } of used) {
        const name = toSourceName(raw);

        if (name === null) continue;

        const key = toSourceKey(name);
        const spellings = groups.get(key) ?? new Map<string, number>();

        groups.set(key, spellings.set(name, (spellings.get(name) ?? 0) + count));
    }

    const sources = [...groups].map(([key, spellings]) => {
        const ranked = [...spellings].map(([name, count]) => ({ name, count })).sort(byUse);

        return { key, name: ranked[0]!.name, count: ranked.reduce((sum, spelling) => sum + spelling.count, 0) };
    });

    return new Map(sources.sort(byUse).map((source) => [source.key, source.name]));
}

/** Whether an entity names this source, in any spelling. */
export function isSourceEntity(entity: Entity, name: string): boolean {
    return SOURCE_ENTITY_TYPES.has(entity.type) && toSourceKey(entity.canonical_name) === toSourceKey(name);
}

/** The entities with every spelling of the source renamed to `name`, and those that become the same entity merged. */
export function renameSourceEntities(entities: Entity[], name: string): Entity[] {
    const renamed = entities.map((entity) => (isSourceEntity(entity, name) ? { ...entity, canonical_name: name } : entity));

    return renamed.filter(
        (entity, index) => !isSourceEntity(entity, name) || renamed.findIndex((other) => other.type === entity.type && isSourceEntity(other, name)) === index,
    );
}

/** The app or source goes in as an entity and as the first tag, so it is searchable like any other. */
export function withAppOrSource(name: string | undefined, entities: Entity[], tags: string[]): { entities: Entity[]; tags: string[] } {
    if (!name) return { entities, tags };

    const renamed = renameSourceEntities(entities, name);
    const own: Entity = { type: 'product', raw_text: name, canonical_name: name };
    const key = toSourceKey(name);

    return {
        entities: renamed.some((entity) => isSourceEntity(entity, name)) ? renamed : [...renamed, own],
        tags: [name, ...tags.filter((tag) => toSourceKey(tag) !== key)],
    };
}
