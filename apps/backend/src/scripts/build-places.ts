/**
 * Builds the offline place dataset that `places/lookup-place.ts` reads, from GeoNames dumps (https://www.geonames.org,
 * CC BY 4.0).
 *
 *   node --experimental-strip-types build-places.ts <dumps dir> <output file>
 *
 * The dumps directory holds allCountries.txt, admin1CodesASCII.txt, admin2Codes.txt and countryInfo.txt. The Docker
 * image copies this one file and runs it, so it imports nothing but Node built-ins and uses only TypeScript syntax that
 * Node can strip.
 *
 * All the deciding happens here: which municipality each populated place belongs to, and which places may name a
 * district. The output, little-endian (`places/dataset.ts` is the reader):
 *
 *   uint32 header length, then a JSON header {"version", "countries": [name], "others": n, "districts": n}, padded
 *   to 4 bytes; the version is a hash of everything else in the file
 *   others:    int32 lat[n], int32 lon[n], uint32 municipality[n]
 *   districts: int32 lat[n], int32 lon[n], uint32 municipality[n], uint32 name[n]
 *   strings:   uint8 length, then that many UTF-8 bytes, one after another
 *
 * Coordinates are degrees × COORDINATE_SCALE. Each place is in exactly one of the two sets, and each set is sorted by
 * (latitude band, longitude). A municipality is the offset in the string table of "<country index>\t<name>"; a name is
 * the offset of the district's name.
 */
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const COORDINATE_SCALE = 100_000;
const BAND = 5_000; // 0.05° of latitude

/** The admin level that is the municipality. Elsewhere the populated place itself is. */
const MUNICIPALITY_LEVEL: Record<string, number> = {
    AT: 3,
    BE: 4,
    CH: 3,
    DE: 4,
    DK: 2,
    EE: 2,
    ES: 3,
    FI: 3,
    FR: 4,
    IT: 3,
    NL: 2,
    NO: 2,
    PL: 3,
    PT: 2,
    SE: 2,
};

/** Vienna is one municipality and the whole of its state, so its level-3 units are districts of the city. */
const REGION_LEVEL: Record<string, number> = { 'AT.09': 1 };

/** Places that are gone: historical, abandoned, destroyed, former capital. */
const DEFUNCT = new Set(['PPLH', 'PPLQ', 'PPLW', 'PPLCH']);

/** How far a town of this many people reaches, in km. */
const REACH_PER_ROOT_PERSON = 0.007;

/** A section of a populated place that no town reaches still belongs to a town this close. */
const SECTION_TOWN_KM = 20;

interface Row {
    name: string;
    lat: number;
    lon: number;
    featureClass: string;
    code: string;
    country: string;
    admin: string[];
    population: number;
}

interface Town {
    name: string;
    lat: number;
    lon: number;
    region: string;
    reachKm: number;
}

interface Municipality {
    country: string;
    name: string;
}

interface Placement {
    municipality: Municipality;
    /** Set on district candidates only. */
    district?: string;
}

interface Admin {
    /** Municipalities of the admin countries, by unit key. */
    units: Map<string, Municipality>;
    /** Towns of the other countries, by region (country and admin1) and by the grid cells they reach. */
    towns: Map<string, Town[]>;
    townUnits: Map<Town, Municipality>;
}

/** Each populated place of the admin countries as spelled, by "<unit key>\t<name in lower case>". */
type Spellings = Map<string, string>;

function toRow(line: string): Row {
    const f = line.split('\t');

    return {
        // Copied: a slice of the line would keep the whole block it was read in alive for as long as the name is stored.
        name: Buffer.from(f[1]!).toString(),
        lat: Number(f[4]),
        lon: Number(f[5]),
        featureClass: f[6]!,
        code: f[7]!,
        country: f[8]!,
        admin: [f[10]!, f[11]!, f[12]!, f[13]!],
        population: Number(f[14]) || 0,
    };
}

async function readRows(dir: string, onRow: (row: Row) => void): Promise<void> {
    const lines = createInterface({ input: createReadStream(join(dir, 'allCountries.txt')), crlfDelay: Infinity });

    for await (const line of lines) {
        const row = toRow(line);

        if (row.featureClass === 'P' || row.featureClass === 'A') onRow(row);
    }
}

function readTable(dir: string, file: string): string[][] {
    return readFileSync(join(dir, file), 'utf8')
        .split('\n')
        .filter((line) => line && !line.startsWith('#'))
        .map((line) => line.split('\t'));
}

/** Drops the words that say what kind of unit it is: "Stockholms Kommun" → "Stockholms". */
export function toMunicipalityName(country: string, adminName: string): string {
    const name = adminName
        .replace(/ (kommune?|vald|linn)$/i, '')
        .replace(/^(City of|Gemeente|Gmina Miasto|Gmina|gmina Miasto|gmina|Gemeindebezirk) /, '')
        .replace(/,? \([A-Z]{2}\)$/, '')
        .replace(/, (Stadt|Landeshauptstadt|[^,]*stadt)$/i, '');

    // "Palmas de Gran Canaria, Las" is how Spanish names with an article are filed.
    return country === 'ES' ? name.replace(/^(.+), (El|La|Las|Los|L'|Els|Les|A|O|As|Os)$/, '$2 $1') : name;
}

function levelOf(row: Row): number | undefined {
    return REGION_LEVEL[`${row.country}.${row.admin[0]}`] ?? MUNICIPALITY_LEVEL[row.country];
}

/** "FI.01.011.091": the country and the admin codes down to `level`; null when the row lacks one at that level. */
function unitKey(row: Row, level: number): string | null {
    if (!row.admin[level - 1]) return null;

    return [row.country, ...row.admin.slice(0, level)].join('.');
}

/** The level-1 and level-2 units come from the code tables; deeper ones from their own rows in the first pass. */
function loadCodedUnits(dir: string): Map<string, Municipality> {
    const rows = [...readTable(dir, 'admin1CodesASCII.txt'), ...readTable(dir, 'admin2Codes.txt')];
    const units = new Map<string, Municipality>();

    for (const [key, name] of rows) {
        const [country = '', admin1 = ''] = key!.split('.');
        const level = REGION_LEVEL[`${country}.${admin1}`] ?? MUNICIPALITY_LEVEL[country];

        if (level === key!.split('.').length - 1) units.set(key!, { country, name: toMunicipalityName(country, name!) });
    }

    return units;
}

function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
    const lonDelta = ((bLon - aLon + 540) % 360) - 180;
    const x = lonDelta * Math.cos(((aLat + bLat) * Math.PI) / 360);

    return Math.hypot(x, bLat - aLat) * 111.195;
}

/** Files a town under every one-degree cell it can reach, so a lookup reads only its own cell. */
function addTown(towns: Map<string, Town[]>, town: Town): void {
    const km = Math.max(town.reachKm, SECTION_TOWN_KM);
    const latSpan = km / 111;
    const lonSpan = Math.min(180, latSpan / Math.max(Math.cos((town.lat * Math.PI) / 180), 0.01));

    for (let lat = Math.floor(town.lat - latSpan); lat <= Math.floor(town.lat + latSpan); lat += 1) {
        for (let lon = Math.floor(town.lon - lonSpan); lon <= Math.floor(town.lon + lonSpan); lon += 1) {
            const cell = `${town.region}:${lat}:${((lon + 540) % 360) - 180}`;
            const list = towns.get(cell);

            if (list) list.push(town);
            else towns.set(cell, [town]);
        }
    }
}

/**
 * A unit is spelled like the populated place it is named after, when there is one: "Stockholms" (genitive, from
 * "Stockholms Kommun") → "Stockholm".
 */
function applySpellings(units: Map<string, Municipality>, spellings: Spellings): void {
    for (const [key, unit] of units) {
        const lower = unit.name.toLowerCase();
        const spelled = spellings.get(`${key}\t${lower}`) ?? spellings.get(`${key}\t${lower.replace(/s$/, '')}`);

        if (spelled) units.set(key, { ...unit, name: spelled });
    }
}

/** First pass: the admin units and the towns, which the second pass needs before it can place anything. */
async function loadAdmin(dir: string): Promise<Admin> {
    const admin: Admin = { units: loadCodedUnits(dir), towns: new Map(), townUnits: new Map() };
    const spellings: Spellings = new Map();

    await readRows(dir, (row) => {
        const level = levelOf(row);

        if (level !== undefined) {
            const key = unitKey(row, level);

            if (!key) return;

            if (row.featureClass === 'P') spellings.set(`${key}\t${row.name.toLowerCase()}`, row.name);

            if (level > 2 && row.code === `ADM${level}`) {
                admin.units.set(key, { country: row.country, name: toMunicipalityName(row.country, row.name) });
            }

            return;
        }

        if (row.featureClass !== 'P' || row.code === 'PPLX' || DEFUNCT.has(row.code) || row.population <= 0) return;

        const town: Town = {
            name: row.name,
            lat: row.lat,
            lon: row.lon,
            region: `${row.country}.${row.admin[0]}`,
            reachKm: REACH_PER_ROOT_PERSON * Math.sqrt(row.population),
        };

        addTown(admin.towns, town);
        admin.townUnits.set(town, { country: row.country, name: town.name });
    });

    applySpellings(admin.units, spellings);

    return admin;
}

/** The town a place belongs to: of those that reach it, the one it is deepest inside. */
function findTown(towns: Map<string, Town[]>, row: Row): Town | null {
    const nearby = towns.get(`${row.country}.${row.admin[0]}:${Math.floor(row.lat)}:${Math.floor(row.lon)}`) ?? [];
    const measured = nearby.map((town) => ({ town, km: distanceKm(row.lat, row.lon, town.lat, town.lon) }));
    const reaching = measured.filter(({ town, km }) => km <= town.reachKm);

    if (reaching.length) return reaching.reduce((a, b) => (b.km - b.town.reachKm < a.km - a.town.reachKm ? b : a)).town;

    if (row.code !== 'PPLX') return null;

    const close = measured.filter(({ km }) => km <= SECTION_TOWN_KM);

    return close.length ? close.reduce((a, b) => (b.km < a.km ? b : a)).town : null;
}

/** Which municipality a populated place is in, and whether it may name a district there. */
function toPlacement(admin: Admin, row: Row): Placement | null {
    const isSeat = row.code.startsWith('PPLA') || row.code === 'PPLC';
    const level = levelOf(row);

    if (level !== undefined) {
        const municipality = admin.units.get(unitKey(row, level) ?? '');

        if (!municipality) return null;

        const isNamedApart = row.name.toLowerCase() !== municipality.name.toLowerCase();

        return { municipality, district: !isSeat && isNamedApart ? row.name : undefined };
    }

    const town = findTown(admin.towns, row);
    // A town's own row shares its municipality, so that the places around it count as being in the same one.
    const municipality = town ? admin.townUnits.get(town)! : { country: row.country, name: row.name };
    const isNamedApart = row.name.toLowerCase() !== municipality.name.toLowerCase();

    return { municipality, district: !isSeat && isNamedApart ? row.name : undefined };
}

/** Length-prefixed strings in one growing buffer, each stored once. */
class StringTable {
    private bytes = Buffer.alloc(1 << 20);
    private length = 0;
    private readonly offsets = new Map<string, number>();

    offsetOf(value: string): number {
        const known = this.offsets.get(value);

        if (known !== undefined) return known;

        // The length is one byte; a name that is longer in UTF-8 is cut.
        const encoded = Buffer.from(value, 'utf8').subarray(0, 255);

        if (this.length + encoded.length + 1 > this.bytes.length) this.bytes = Buffer.concat([this.bytes, Buffer.alloc(this.bytes.length)]);

        const offset = this.length;
        this.bytes[offset] = encoded.length;
        encoded.copy(this.bytes, offset + 1);
        this.offsets.set(value, offset);
        this.length += encoded.length + 1;

        return offset;
    }

    toBuffer(): Buffer {
        return this.bytes.subarray(0, this.length);
    }
}

/** One point set while it grows: `columns[0]` is the latitude, `columns[1]` the longitude. */
type PointSet = number[][];

/** The set's columns as bytes, with its points sorted by (latitude band, longitude). */
function toColumns(set: PointSet): Buffer[] {
    const [lats, lons] = [Int32Array.from(set[0]!), Int32Array.from(set[1]!)];
    const bandOf = (i: number): number => Math.floor(lats[i]! / BAND);
    const order = Uint32Array.from(lats.keys()).sort((a, b) => bandOf(a) - bandOf(b) || lons[a]! - lons[b]! || lats[a]! - lats[b]!);

    return set.map((column) => Buffer.from(Int32Array.from(order, (i) => column[i]!).buffer));
}

function toFile(countries: string[], others: PointSet, districts: PointSet, strings: StringTable): Buffer {
    const body = Buffer.concat([...toColumns(others), ...toColumns(districts), strings.toBuffer()]);
    const contents = { countries, others: others[0]!.length, districts: districts[0]!.length };
    // New dumps or new rules give a new version, which is what makes the backfill look every photo up again.
    const version = createHash('sha256').update(JSON.stringify(contents)).update(body).digest('hex').slice(0, 16);
    const header = Buffer.from(JSON.stringify({ version, ...contents }));
    // Padded with spaces, which JSON ignores, so the columns that follow start on a 4-byte boundary.
    const padded = Buffer.concat([header, Buffer.alloc((4 - (header.length % 4)) % 4, ' ')]);
    const headerLength = Buffer.from(Uint32Array.of(padded.length).buffer);

    return Buffer.concat([headerLength, padded, body]);
}

export async function buildPlaces(dumpsDir: string): Promise<Buffer> {
    const admin = await loadAdmin(dumpsDir);
    const countryRows = readTable(dumpsDir, 'countryInfo.txt');
    const countryIndex = new Map(countryRows.map((row, index) => [row[0]!, index]));
    const strings = new StringTable();
    const others: PointSet = [[], [], []];
    const districts: PointSet = [[], [], [], []];

    await readRows(dumpsDir, (row) => {
        if (row.featureClass !== 'P' || DEFUNCT.has(row.code)) return;

        const placement = toPlacement(admin, row);

        if (!placement) return;

        const { municipality, district } = placement;
        const values = [
            Math.round(row.lat * COORDINATE_SCALE),
            Math.round(row.lon * COORDINATE_SCALE),
            strings.offsetOf(`${countryIndex.get(municipality.country)}\t${municipality.name}`),
        ];

        if (district !== undefined) values.push(strings.offsetOf(district));

        const set = district === undefined ? others : districts;
        values.forEach((value, column) => set[column]!.push(value));
    });

    const countries = countryRows.map((row) => row[4]!);

    return toFile(countries, others, districts, strings);
}

if (process.argv[1]?.endsWith('build-places.ts')) {
    const [dumpsDir, outFile] = process.argv.slice(2);

    if (!dumpsDir || !outFile) throw new Error('Usage: build-places.ts <dumps dir> <output file>');

    buildPlaces(dumpsDir).then((file) => {
        writeFileSync(outFile, file);
        console.log(`Wrote the place dataset: ${outFile} (${(file.length / 1e6).toFixed(1)} MB)`);
    });
}
