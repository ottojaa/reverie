import { ZOOM_COLUMNS } from '../zoom-steps';
import { textHeightOf, toLevels, toStopLayouts, type StopLayout } from './pinch-geometry';
import { drawnTopOf, moveHeading, restoreHeading, toHeading, type Heading } from './pinch-heading';
import { drawLayer, paintLayer, placeLayer, setTextOpacity, type Layer, type PinchScene } from './pinch-layers';
import {
    addRaw,
    clamp,
    nearestStop,
    pinchStops,
    rowSpacing,
    shouldSwap,
    spacingAt,
    toEased,
    toPinchPx,
    toRaw,
    toSettleEased,
    toTextOpacities,
    toZoom,
    ZOOM_PER_PX,
} from './pinch-math';
import { hoveredId, toScene, type PinchPage } from './pinch-scene';
import { readPinchSettings, spacingOf, type PinchSettings } from './pinch-settings';
import { createStepper } from './pinch-stepping';

export type { PinchPage } from './pinch-scene';

function isReducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Frames the drawn layout stays over the real grid once that shows the new layout: the virtualiser gets its rows in and
 * the browser paints them under the drawn copy, so the copy going reveals a painted grid, never a blank frame.
 */
const LANDED_FRAMES = 3;
/** The most frames to wait for the real grid to land before the drawn layout goes anyway. */
const LANDING_TIMEOUT_FRAMES = 60;

interface Settling {
    from: number;
    to: number;
    t0: { x: number; y: number };
    t1: { x: number; y: number };
    started: number;
}

interface Zooming {
    page: PinchPage;
    scene: PinchScene;
    settings: PinchSettings;
    overlay: HTMLDivElement;
    heading: Heading;
    layouts: StopLayout[];
    levels: number[];
    /** The stop at rest when the pinch began, and the stops it passes through (indices into ZOOM_COLUMNS). */
    rest: number;
    stops: number[];
    stopLevels: number[];
    raw: number;
    z: number;
    t: { x: number; y: number };
    layers: Map<number, Layer>;
    shown: number;
    frame: number;
    last: number;
    settling: Settling | null;
    /** Set once the real grid has been asked to take over: frames since it shows the new layout. */
    landing: { columns: number; scroll: number; frames: number; ready: number } | null;
}

export interface PinchEngine {
    /** Feeds a wheel event over the files; true when it was the pinch's (the caller cancels its default). */
    wheel(event: WheelEvent): boolean;
    /** Puts everything back as it was at rest (unmount, a resize). */
    reset(): void;
    /** A pinch is under way (drawn layouts on screen). */
    isActive(): boolean;
}

/**
 * A pinch (or Cmd + scroll) that zooms the folder page with the fingers. While they move the page only zooms about them:
 * each layout is drawn once for the pinch and then only scaled, so nothing slides and nothing is laid out. Each layout is
 * placed so its cards sit exactly on the cards of the one it replaces; half way to its size it dissolves in over that one
 * (or, zooming out, the one on top dissolves away from it). The denser layout always lies underneath, so the edges are
 * never empty. When the fingers rest the zoom settles on the nearest stop, with at most half a card of sideways settle to
 * put the layout on its real columns, and the real grid takes its place without a visible change.
 */
export function createPinchEngine(getPage: () => PinchPage | null): PinchEngine {
    let zoom: Zooming | null = null;
    const stepper = createStepper(getPage);
    let restTimer: number | undefined;

    const levelOf = (k: number) => zoom?.levels[k] ?? 0;

    function layer(k: number, from: number): Layer {
        const z = zoom as Zooming;
        const existing = z.layers.get(k);

        if (existing) return existing;

        const fromLayer = z.layers.get(from) as Layer;
        const layout = z.layouts[k] as StopLayout;
        const place = placeLayer(z.scene, layout, fromLayer, Math.exp(levelOf(k) - levelOf(from)));

        return drawLayer(z.scene, z.overlay, z.layers, k, layout, place, null);
    }

    function start(page: PinchPage, fingers: { x: number; y: number }): Zooming | null {
        const rest = ZOOM_COLUMNS.indexOf(page.columns);

        if (rest < 0 || page.documents.length === 0) return null;

        const settings = readPinchSettings();
        const layouts = toStopLayouts(page.grid.clientWidth, window.devicePixelRatio || 1);
        const restLayout = layouts[rest] as StopLayout;
        const scene = toScene(page, restLayout, fingers);
        const levels = toLevels(layouts, rest);
        const stops = pinchStops(levels, rest, spacingOf(settings.stops));
        const overlay = document.createElement('div');

        overlay.className = 'pz-overlay';
        // The document under the fingers: the one card every layout keeps in place (what a check of the pinch follows).
        overlay.dataset.item = page.documents[scene.item]?.id ?? '';
        Object.assign(overlay.style, {
            left: `${scene.frame.left}px`,
            top: `${scene.frame.top}px`,
            width: `${scene.frame.width}px`,
            height: `${scene.frame.height}px`,
        });
        document.body.appendChild(overlay);

        const next: Zooming = {
            page,
            scene,
            settings,
            overlay,
            heading: toHeading(page.grid, page.scroller),
            layouts,
            levels,
            rest,
            stops,
            stopLevels: stops.map((k) => levels[k] ?? 0),
            raw: 0,
            z: 0,
            t: { x: 0, y: 0 },
            layers: new Map(),
            shown: rest,
            frame: 0,
            last: performance.now(),
            settling: null,
            landing: null,
        };
        const base = drawLayer(scene, overlay, next.layers, rest, restLayout, { scroll: page.scroller.scrollTop, shift: { x: 0, y: 0 } }, hoveredId(page.grid));

        base.op = 1;
        base.el.style.opacity = '1';
        page.grid.style.visibility = 'hidden';
        next.frame = requestAnimationFrame(tick);

        return next;
    }

    /** The denser pinch stop below `k`: the layout that lies underneath it for the edges. */
    function denser(k: number): number | undefined {
        const z = zoom as Zooming;
        const index = z.stops.indexOf(k);

        return index > 0 ? z.stops[index - 1] : undefined;
    }

    function spacingOfStop(k: number, z: number): number {
        const layout = (zoom as Zooming).layouts[k] as StopLayout;

        return spacingAt(layout.rowPitch, textHeightOf(layout), Math.exp(z - levelOf(k)));
    }

    function tick(now: number): void {
        const z = zoom;

        if (!z) return;

        if (z.landing) {
            land(z);

            return;
        }

        const step = (now - z.last) / z.settings.dissolveMs;

        z.last = now;

        if (z.settling && settle(z, now)) return;

        swap(z);

        const shown = z.layers.get(z.shown) as Layer;
        const underK = denser(z.shown);
        const under = underK === undefined ? null : layer(underK, z.shown);

        shown.op = Math.min(1, shown.op + step);

        // The denser layout underneath is covered while the one on top is opaque: it can be there at once.
        if (under) under.op = shown.op >= 1 ? 1 : Math.min(1, under.op + step);

        const isSettled = shown.op >= 1 && (!under || under.op >= 1);
        const spacing = rowSpacing(z.z, z.stops, z.levels, spacingOfStop);

        for (const each of z.layers.values()) {
            if (each.k > z.shown) each.op = Math.max(0, each.op - step);
            else if (each !== shown && each !== under && isSettled) each.op = 0;
        }

        swapText(z);

        for (const each of z.layers.values()) {
            const opacity = String(toEased(each.op));

            if (each.el.style.opacity !== opacity) each.el.style.opacity = opacity;

            if (each.op <= 0) continue;

            paintLayer(each, Math.exp(z.z - levelOf(each.k)), spacing, z.t);
        }

        carryHeading(z);
        z.frame = requestAnimationFrame(tick);
    }

    /** The page above the files stays on the drawn files' top edge; the real grid's top follows the real scroll. */
    function carryHeading(z: Zooming): void {
        const drawnTop = drawnTopOf(z.layers.values());

        if (drawnTop !== null) moveHeading(z.heading, drawnTop, z.scene.gridTop - z.page.scroller.scrollTop);
    }

    /** Past half way to another pinch stop (with hysteresis), its layout becomes the one shown and starts to dissolve in. */
    function swap(z: Zooming): void {
        const want = nearestStop(z.z, z.stops, z.levels);

        if (!shouldSwap(z.z, levelOf(z.shown), levelOf(want))) return;

        layer(want, z.shown);
        z.shown = want;
    }

    /** The text half of a dissolve: of the top layout part way in and the one under it, only one shows its names at a time. */
    function swapText(z: Zooming): void {
        const on = [...z.layers.values()].filter((each) => each.op > 0).sort((a, b) => b.k - a.k);
        const values = toTextOpacities(on.length, on[0] ? toEased(on[0].op) : 1);

        on.forEach((each, i) => setTextOpacity(each, values[i] ?? 0));
    }

    /** One frame of the settle; true once it has handed over (the frame needs nothing more). */
    function settle(z: Zooming, now: number): boolean {
        const s = z.settling as Settling;
        const t = clamp((now - s.started) / z.settings.settleMs, 0, 1);
        const eased = toSettleEased(t);

        z.z = s.from + (s.to - s.from) * eased;
        z.t = { x: s.t0.x + (s.t1.x - s.t0.x) * eased, y: s.t0.y + (s.t1.y - s.t0.y) * eased };

        const shown = z.layers.get(z.shown) as Layer;

        // At rest on the shown stop, its dissolve done: the real grid can take it.
        if (t < 1 || z.shown !== nearestStop(s.to, z.stops, z.levels) || shown.op < 1) return false;

        commit(z, shown);

        return true;
    }

    /** At rest on the shown stop: the real grid takes that layout and scroll; the drawn one stays until it shows them. */
    function commit(z: Zooming, shown: Layer): void {
        const columns = shown.layout.columns;

        if (shown.k !== z.rest) {
            z.page.land(columns, shown.scroll);
        } else if (Math.abs(shown.scroll - z.page.scroller.scrollTop) >= 0.5) {
            z.page.scroller.scrollTop = shown.scroll;
        } else {
            finish();

            return;
        }

        z.landing = { columns, scroll: shown.scroll, frames: 0, ready: 0 };
        z.frame = requestAnimationFrame(tick);
    }

    function land(z: Zooming): void {
        const landing = z.landing as NonNullable<Zooming['landing']>;
        const grid = z.page.grid;
        const isShown = grid.isConnected && grid.dataset.zoomColumns === String(landing.columns) && Math.abs(z.page.scroller.scrollTop - landing.scroll) < 1;

        landing.frames++;
        // The real scroll changes under the heading as the grid lands: it moves back to its place in the same frame.
        carryHeading(z);

        if (isShown) {
            landing.ready++;
            // Shown under the drawn copy, which is opaque and looks the same, so it is painted before the copy goes.
            grid.style.visibility = '';
        }

        if (landing.ready > LANDED_FRAMES || landing.frames > LANDING_TIMEOUT_FRAMES) {
            finish();

            return;
        }

        z.frame = requestAnimationFrame(tick);
    }

    /** The drawn layouts go and the real grid shows. */
    function finish(): void {
        const z = zoom;

        if (!z) return;

        cancelAnimationFrame(z.frame);
        z.overlay.remove();
        restoreHeading(z.heading);
        z.page.grid.style.visibility = '';
        // A grid swapped out while landing (the page re-rendered it) is the one the page shows now.
        const current = getPage()?.grid;

        if (current && current !== z.page.grid) current.style.visibility = '';

        zoom = null;
    }

    function rest(): void {
        restTimer = undefined;

        const z = zoom;

        if (!z || z.landing) return;

        const k = nearestStop(z.z, z.stops, z.levels);
        const target = layer(k, z.shown);

        z.settling = { from: z.z, to: levelOf(k), t0: { ...z.t }, t1: { x: -target.shift.x, y: -target.shift.y }, started: performance.now() };
    }

    function wheel(event: WheelEvent): boolean {
        const px = toPinchPx(event);

        // Any other wheel event while drawn layouts stand in for the grid would scroll the real grid under them.
        if (px === null) return zoom !== null;

        if (zoom?.landing) return true;

        if (stepper.isOn() || (!zoom && isReducedMotion())) {
            stepper.wheel(event, px);

            return true;
        }

        if (!zoom) {
            const page = getPage();

            zoom = page ? start(page, { x: event.clientX, y: event.clientY }) : null;
        }

        if (!zoom) return true;

        const z = zoom;

        if (z.settling) {
            z.raw = toRaw(z.z, z.stopLevels, z.settings.pull);
            z.settling = null;
        }

        z.raw = addRaw(z.raw, -px * ZOOM_PER_PX * z.settings.reach, z.stopLevels);
        z.z = toZoom(z.raw, z.stopLevels, z.settings.pull);
        window.clearTimeout(restTimer);
        restTimer = window.setTimeout(rest, z.settings.idleMs);

        return true;
    }

    function reset(): void {
        window.clearTimeout(restTimer);
        restTimer = undefined;
        stepper.reset();
        finish();
    }

    return { wheel, reset, isActive: () => zoom !== null };
}
