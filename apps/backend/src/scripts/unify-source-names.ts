#!/usr/bin/env node
/**
 * One-off: brings the stored app/source names of image results onto one spelling per source ("Google Photos app" and
 * "Google Photos" become one), in the metadata, the entity, the auto tag and the search text. Only case, spacing,
 * punctuation, accents and a trailing "app" are unified; differently worded names stay apart. Idempotent.
 *
 *   (no flag)   dry run: print old -> new, change nothing
 *   --apply     write the changes
 *
 * Usage (in the prod container, cwd = apps/backend/dist):
 *   docker exec reverie-backend sh -c 'cd apps/backend/dist && node apps/backend/src/scripts/unify-source-names.js'
 */
import { unifySourceNames } from '../llm/unify-source-names.js';

async function main(): Promise<void> {
    // Import lazily so env.ts (which validates and can exit) loads only when the script runs.
    const { db } = await import('../db/kysely.js');

    try {
        await unifySourceNames(db, { apply: process.argv.includes('--apply') }, (text) => process.stdout.write(text));
    } finally {
        await db.destroy();
    }
}

main().catch((error: unknown) => {
    console.error('Unifying source names failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
});
