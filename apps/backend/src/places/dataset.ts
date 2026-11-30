import { openSync, readSync } from 'node:fs';

/**
 * The reader of the file `scripts/build-places.ts` writes (see there for the layout). The points are held in memory;
 * names are read from the file when asked for.
 */

/** One set of points as parallel columns, sorted by (latitude band, longitude). */
export interface PointSet {
    lat: Int32Array;
    lon: Int32Array;
    /** Reads as "<country index>\t<name>"; equal for places of the same municipality. */
    municipality: Int32Array;
}

export interface NamedPointSet extends PointSet {
    name: Int32Array;
}

export interface PlaceDataset {
    version: string;
    countries: string[];
    /** The places that can't name a district. */
    others: PointSet;
    districts: NamedPointSet;
    readText(offset: number): string;
}

interface Header {
    version: string;
    countries: string[];
    others: number;
    districts: number;
}

function readDataset(path: string): PlaceDataset {
    const fd = openSync(path, 'r');
    let position = 0;

    function read<T extends NodeJS.ArrayBufferView>(target: T): T {
        if (readSync(fd, target, 0, target.byteLength, position) !== target.byteLength) throw new Error('Place dataset is cut short: ' + path);

        position += target.byteLength;

        return target;
    }

    const headerLength = read(new Uint32Array(1))[0]!;
    const header = JSON.parse(read(Buffer.alloc(headerLength)).toString('utf8')) as Header;
    const column = (count: number): Int32Array => read(new Int32Array(count));
    const points = (count: number): PointSet => ({ lat: column(count), lon: column(count), municipality: column(count) });
    const others = points(header.others);
    const districts = { ...points(header.districts), name: column(header.districts) };
    const stringsStart = position;

    function readText(offset: number): string {
        const length = Buffer.alloc(1);
        readSync(fd, length, 0, 1, stringsStart + offset);
        const text = Buffer.alloc(length[0]!);
        readSync(fd, text, 0, text.length, stringsStart + offset + 1);

        return text.toString('utf8');
    }

    return { version: header.version, countries: header.countries, others, districts, readText };
}

let loaded: { dataset: PlaceDataset | null } | null = null;

function openDataset(path: string | undefined): PlaceDataset | null {
    if (!path) {
        console.warn('[Places] PLACES_DATA_PATH is not set: photos get no place name');

        return null;
    }

    try {
        return readDataset(path);
    } catch (error) {
        console.warn('[Places] Could not load the place dataset: photos get no place name:', error instanceof Error ? error.message : String(error));

        return null;
    }
}

/** The dataset at PLACES_DATA_PATH, read once per process; null when there is none. */
export function loadPlaceDataset(): PlaceDataset | null {
    loaded ??= { dataset: openDataset(process.env.PLACES_DATA_PATH) };

    return loaded.dataset;
}
