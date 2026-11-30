import type { PointSet } from './dataset';

/** The units of the dataset's coordinates and latitude bands; `scripts/build-places.ts` sorts by the same. */
const COORDINATE_SCALE = 100_000;
const BAND = 5_000;
const KM_PER_DEGREE = 111.195;

export interface Hit {
    index: number;
    km: number;
}

function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
    const lonDelta = ((bLon - aLon + 540) % 360) - 180;
    const x = lonDelta * Math.cos(((aLat + bLat) * Math.PI) / 360);

    return Math.hypot(x, bLat - aLat) * KM_PER_DEGREE;
}

/** The longitude ranges of a box, in two pieces when it crosses the antimeridian. */
function toLonRanges(lon: number, span: number): [number, number][] {
    if (span >= 180) return [[-180, 180]];

    if (lon - span < -180)
        return [
            [-180, lon + span],
            [lon - span + 360, 180],
        ];

    if (lon + span > 180)
        return [
            [lon - span, 180],
            [-180, lon + span - 360],
        ];

    return [[lon - span, lon + span]];
}

/** The first point at or after (band, lon) in the set's order. */
function lowerBound(set: PointSet, band: number, lon: number): number {
    let low = 0;
    let high = set.lat.length;

    while (low < high) {
        const middle = (low + high) >> 1;
        const middleBand = Math.floor(set.lat[middle]! / BAND);

        if (middleBand < band || (middleBand === band && set.lon[middle]! < lon)) low = middle + 1;
        else high = middle;
    }

    return low;
}

/** The nearest point within `radiusKm` that `accepts` allows, or null. */
export function findNearest(set: PointSet, lat: number, lon: number, radiusKm: number, accepts?: (index: number) => boolean): Hit | null {
    const latSpan = radiusKm / KM_PER_DEGREE;
    // A degree of longitude is shortest at the box's edge nearest a pole.
    const edge = Math.min(Math.abs(lat) + latSpan, 90);
    const lonSpan = latSpan / Math.max(Math.cos((edge * Math.PI) / 180), 1e-6);
    const toBand = (degrees: number): number => Math.floor((degrees * COORDINATE_SCALE) / BAND);
    let best: Hit | null = null;

    for (let band = toBand(lat - latSpan); band <= toBand(lat + latSpan); band += 1) {
        for (const [from, to] of toLonRanges(lon, lonSpan)) {
            const end = Math.ceil(to * COORDINATE_SCALE);

            for (let i = lowerBound(set, band, Math.floor(from * COORDINATE_SCALE)); i < set.lat.length; i += 1) {
                if (Math.floor(set.lat[i]! / BAND) !== band || set.lon[i]! > end) break;

                if (accepts && !accepts(i)) continue;

                const km = distanceKm(lat, lon, set.lat[i]! / COORDINATE_SCALE, set.lon[i]! / COORDINATE_SCALE);

                if (km <= radiusKm && (!best || km < best.km)) best = { index: i, km };
            }
        }
    }

    return best;
}
