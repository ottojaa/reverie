/**
 * The arithmetic of a pinch that zooms the folder page with the fingers, apart from any DOM. A zoom `z` is the natural
 * log of how large the page is drawn against the stop it was at rest on when the pinch began: 0 is that stop, and stop
 * `k` is at rest at `levels[k]`, the log of its column pitch against the resting stop's. Stops are indexed as
 * `ZOOM_COLUMNS` is, densest (most columns) first, so `levels` rises with the index.
 */

/** How far the page zooms (in log size) per px of pinch, before "how far one pinch goes" multiplies it. */
export const ZOOM_PER_PX = 0.01;
/** How far past the largest stop the page stretches (log size) before it holds: a rubber band. */
export const STRETCH = 0.12;
/** A Cmd + scroll px is worth this much of a pinch px: a scroll wheel sends far larger deltas. */
const SCROLL_TO_PINCH = 0.008 / 0.025;
const LINE_PX = 16;
/** Once a dissolve has gone one way it takes this share of the step more to send it back, so a pinch hovering on the threshold does not flick. */
const HYSTERESIS = 0.12;

export interface PinchWheel {
    deltaY: number;
    deltaMode: number;
    ctrlKey: boolean;
    metaKey: boolean;
}

export function clamp(value: number, low: number, high: number): number {
    return Math.min(high, Math.max(low, value));
}

/** Smoothstep: how a dissolve's progress shows as opacity. */
export function toEased(t: number): number {
    return t * t * (3 - 2 * t);
}

/** The settle's curve: cubic ease-out. */
export function toSettleEased(t: number): number {
    return 1 - (1 - t) ** 3;
}

/** A pinch (Ctrl + wheel) or Cmd + scroll event as px of pinch; null for any other wheel event. Positive is towards more columns. */
export function toPinchPx(event: PinchWheel): number | null {
    if (!event.ctrlKey && !event.metaKey) return null;

    const px = event.deltaMode === 0 ? event.deltaY : event.deltaY * LINE_PX;

    return event.metaKey && !event.ctrlKey ? px * SCROLL_TO_PINCH : px;
}

/**
 * The stops a pinch passes through, as indices into `levels`: from the resting stop `at` outwards, each at least
 * `spacing` times as large as the last (1 is every stop); the two ends always.
 */
export function pinchStops(levels: readonly number[], at: number, spacing: number): number[] {
    const min = Math.log(spacing) - 1e-9;
    const last = levels.length - 1;
    const list = [at];

    for (let k = at - 1, from = at; k >= 0; k--) {
        if ((levels[from] ?? 0) - (levels[k] ?? 0) < min && k !== 0) continue;

        list.unshift(k);
        from = k;
    }

    for (let k = at + 1, from = at; k <= last; k++) {
        if ((levels[k] ?? 0) - (levels[from] ?? 0) < min && k !== last) continue;

        list.push(k);
        from = k;
    }

    return list;
}

/** Which segment of `stopLevels` (rising) `value` falls in, and how far along it (0 to 1). */
function toSegment(stopLevels: readonly number[], value: number): { i: number; t: number } {
    let i = 0;

    while (i < stopLevels.length - 2 && value > (stopLevels[i + 1] ?? 0)) i++;

    const low = stopLevels[i] ?? 0;
    const high = stopLevels[i + 1] ?? low;

    return { i, t: high === low ? 0 : (value - low) / (high - low) };
}

/**
 * From how far the fingers have gone (`raw`, log size) to how far the page has zoomed. Between two pinch stops the page
 * moves a little slower near each stop and faster between them (`pull`, 0 for none), so a pinch spends less time half
 * way. Past the largest stop it stretches a little; zooming out stops at the densest stop, because shrinking further
 * would leave empty edges.
 */
export function toZoom(raw: number, stopLevels: readonly number[], pull: number): number {
    const low = stopLevels[0] ?? 0;
    const high = stopLevels[stopLevels.length - 1] ?? 0;

    if (raw <= low) return low;

    if (raw >= high) return high + STRETCH * (1 - Math.exp(-(raw - high) / STRETCH));

    const { i, t } = toSegment(stopLevels, raw);
    const from = stopLevels[i] ?? 0;
    const to = stopLevels[i + 1] ?? from;

    return from + (to - from) * (t - (pull / (2 * Math.PI)) * Math.sin(2 * Math.PI * t));
}

/** `toZoom` backwards: the fingers' position for a page zoom. It only ever rises, so halving finds it. */
export function toRaw(zoom: number, stopLevels: readonly number[], pull: number): number {
    let low = (stopLevels[0] ?? 0) - 1;
    let high = (stopLevels[stopLevels.length - 1] ?? 0) + 1;

    for (let n = 0; n < 40; n++) {
        const middle = (low + high) / 2;

        if (toZoom(middle, stopLevels, pull) < zoom) low = middle;
        else high = middle;
    }

    return (low + high) / 2;
}

/** The fingers' position after `delta` more, kept between the densest stop and a little past the rubber band. */
export function addRaw(raw: number, delta: number, stopLevels: readonly number[]): number {
    const low = stopLevels[0] ?? 0;
    const high = stopLevels[stopLevels.length - 1] ?? 0;

    return clamp(raw + delta, low, high + STRETCH * 3);
}

/** Of `stops` (indices into `levels`), the one whose size is nearest zoom `z`. */
export function nearestStop(z: number, stops: readonly number[], levels: readonly number[]): number {
    let best = stops[0] ?? 0;

    for (const k of stops) {
        if (Math.abs(z - (levels[k] ?? 0)) < Math.abs(z - (levels[best] ?? 0))) best = k;
    }

    return best;
}

/** Whether the shown layout should give way to `want` at zoom `z`: past half way, by a little more than half way once it has gone. */
export function shouldSwap(z: number, shownLevel: number, wantLevel: number): boolean {
    if (wantLevel === shownLevel) return false;

    const gap = Math.abs(wantLevel - shownLevel);

    return Math.abs(z - shownLevel) - Math.abs(z - wantLevel) >= HYSTERESIS * gap;
}

/** A stop's row spacing on screen at scale `s` against its own rest: the picture and the gap zoom, the text lines under it keep their size. */
export function spacingAt(rowPitch: number, textHeight: number, s: number): number {
    return (rowPitch - textHeight) * s + textHeight;
}

/**
 * The row spacing on screen at zoom `z`, shared by every layout drawn: between two pinch stops it goes from the one's
 * spacing to the other's, so their rows meet row for row in a dissolve; at a stop it is that stop's own, so the
 * layout at rest is exact. `spacingOf(k, z)` is stop k's own spacing at z.
 */
export function rowSpacing(z: number, stops: readonly number[], levels: readonly number[], spacingOf: (k: number, z: number) => number): number {
    const first = stops[0] ?? 0;
    const last = stops[stops.length - 1] ?? first;
    const stopLevels = stops.map((k) => levels[k] ?? 0);

    if (z <= (stopLevels[0] ?? 0)) return spacingOf(first, z);

    if (z >= (stopLevels[stopLevels.length - 1] ?? 0)) return spacingOf(last, z);

    const { i, t } = toSegment(stopLevels, z);

    return spacingOf(stops[i] ?? first, z) * (1 - t) + spacingOf(stops[i + 1] ?? last, z) * t;
}

/** One drawn layout's shape at rest, in its own px. */
export interface LayerShape {
    /** Row pitch at rest: card height plus gap. */
    rowPitch: number;
    /** Card height. */
    height: number;
    /** Where the text lines start: the picture's bottom edge from the card's top. */
    picture: number;
    /** Room the name needs under the picture, and the detail line below it; 0 where there is none. */
    nameRoom: number;
    metaRoom: number;
}

/** What a layer sets on a frame: its rows' step (`k`) and offset (`c`), its cards' stretch, the text's counter-scale and fades. */
export interface LayerFrame {
    k: number;
    c: number;
    ky: number;
    inv: number;
    nameOpacity: number;
    metaOpacity: number;
}

/**
 * A layer drawn at scale `s` whose rows must sit `spacing` px apart on screen, its fingers' row being `fingerRow`: each
 * row moves by `k` (layer px) per row from that row, cards stretch to fill the row (the gaps stay as they are), and the
 * text lines keep their size on screen and fade as their room under the picture runs out.
 */
export function toLayerFrame(shape: LayerShape, s: number, spacing: number, fingerRow: number): LayerFrame {
    const k = spacing / s - shape.rowPitch;
    const stretched = Math.max(shape.picture, shape.height + k);
    const room = (stretched - shape.picture) * s;

    return {
        k,
        c: -fingerRow * k,
        ky: stretched / shape.height,
        inv: 1 / s,
        nameOpacity: shape.nameRoom ? clamp(room / shape.nameRoom, 0, 1) : 1,
        metaOpacity: shape.metaRoom ? clamp((room - shape.nameRoom) / shape.metaRoom, 0, 1) : 1,
    };
}

/**
 * The text half of a dissolve, for the layers showing, top first, the top one `eased` of the way in: only one shows its
 * names at a time, the one under over the first half, the top one over the second.
 */
export function toTextOpacities(count: number, eased: number): number[] {
    return Array.from({ length: count }, (_, i) => {
        if (eased >= 1) return 1;

        if (i === 0) return clamp(2 * eased - 1, 0, 1);

        if (i === 1) return clamp(1 - 2 * eased, 0, 1);

        return 0;
    });
}
