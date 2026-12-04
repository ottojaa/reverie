import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPlaces } from '../scripts/build-places';

/** A few dozen real GeoNames rows, in the dumps' own formats. */
const DUMPS_DIR = join(__dirname, 'fixtures/geonames');

/**
 * Builds the place dataset from the committed rows and points PLACES_DATA_PATH at it. Call it before the first lookup:
 * the dataset is read once per process. Returns what removes it.
 */
export async function useFixturePlaces(): Promise<() => void> {
    const dir = mkdtempSync(join(tmpdir(), 'reverie-places-test-'));
    const path = join(dir, 'places.bin');

    const previous = process.env['PLACES_DATA_PATH'];

    writeFileSync(path, await buildPlaces(DUMPS_DIR));
    process.env['PLACES_DATA_PATH'] = path;

    return () => {
        if (previous === undefined) delete process.env['PLACES_DATA_PATH'];
        else process.env['PLACES_DATA_PATH'] = previous;

        rmSync(dir, { recursive: true, force: true });
    };
}
