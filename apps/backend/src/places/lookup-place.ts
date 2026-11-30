import { loadPlaceDataset, type PlaceDataset } from './dataset';
import { findNearest } from './search';

export interface PlaceLookup {
    district: string | null;
    /** The municipality. */
    city: string | null;
    country: string | null;
    /** The dataset that answered; null when there is none, and then the nulls say nothing about the coordinate. */
    place_version: string | null;
}

/** How far to look for the populated place that tells the municipality, smallest first: most answers are close. */
const MUNICIPALITY_RADII_KM = [2, 10, 50];
const DISTRICT_RADIUS_KM = 1.2;
const UNKNOWN = { district: null, city: null, country: null };

/** The municipality of the populated place nearest the coordinate; null when there is none within reach. */
function findMunicipality({ others, districts }: PlaceDataset, lat: number, lon: number): number | null {
    for (const radius of MUNICIPALITY_RADII_KM) {
        const found = [others, districts].flatMap((set) => {
            const hit = findNearest(set, lat, lon, radius);

            return hit ? [{ km: hit.km, municipality: set.municipality[hit.index]! }] : [];
        });

        if (found.length) return found.reduce((a, b) => (b.km < a.km ? b : a)).municipality;
    }

    return null;
}

/**
 * Where a coordinate is, from the offline dataset: the municipality, and a district of it only when one is close.
 * Nothing leaves the server.
 */
export async function lookupPlace(lat: number, lon: number): Promise<PlaceLookup> {
    const dataset = loadPlaceDataset();

    if (!dataset) return { ...UNKNOWN, place_version: null };

    const municipality = findMunicipality(dataset, lat, lon);

    if (municipality === null) return { ...UNKNOWN, place_version: dataset.version };

    const { districts } = dataset;
    const district = findNearest(districts, lat, lon, DISTRICT_RADIUS_KM, (i) => districts.municipality[i] === municipality);
    const [country, city] = dataset.readText(municipality).split('\t');

    return {
        district: district ? dataset.readText(districts.name[district.index]!) : null,
        city: city ?? null,
        country: dataset.countries[Number(country)] ?? null,
        place_version: dataset.version,
    };
}
