import { ZOOM_COLUMNS } from '../zoom-steps';
import { toLevels, toStopLayouts } from './pinch-geometry';
import { addRaw, nearestStop, pinchStops, toZoom, ZOOM_PER_PX } from './pinch-math';
import type { PinchPage } from './pinch-scene';
import { readPinchSettings, spacingOf } from './pinch-settings';

interface Stepping {
    page: PinchPage;
    fingers: { x: number; y: number };
    levels: number[];
    stops: number[];
    stopLevels: number[];
    pull: number;
    raw: number;
}

/**
 * A pinch with reduced motion: nothing is drawn or animated. Its travel is summed and, once the fingers rest, the page
 * takes one step to the pinch stop nearest to where it reached, as the slider steps.
 */
export function createStepper(getPage: () => PinchPage | null): { isOn(): boolean; wheel(event: WheelEvent, px: number): void; reset(): void } {
    let stepping: Stepping | null = null;
    let restTimer: number | undefined;

    function rest(): void {
        restTimer = undefined;

        if (stepping) restStepping(stepping);
    }

    /** Reduced motion: the pinch's travel summed, then one step to the pinch stop nearest to where it reached. */
    function restStepping(s: Stepping): void {
        stepping = null;

        const k = nearestStop(toZoom(s.raw, s.stopLevels, s.pull), s.stops, s.levels);
        const columns = ZOOM_COLUMNS[k];

        if (columns !== undefined && columns !== s.page.columns) s.page.step(columns, s.fingers);
    }

    function startStepping(page: PinchPage, fingers: { x: number; y: number }): Stepping | null {
        const rest = ZOOM_COLUMNS.indexOf(page.columns);

        if (rest < 0) return null;

        const settings = readPinchSettings();
        const levels = toLevels(toStopLayouts(page.grid.clientWidth, 1), rest);
        const stops = pinchStops(levels, rest, spacingOf(settings.stops));

        return { page, fingers, levels, stops, stopLevels: stops.map((k) => levels[k] ?? 0), pull: settings.pull, raw: 0 };
    }

    function wheelStepping(event: WheelEvent, px: number): void {
        if (!stepping) {
            const page = getPage();

            stepping = page ? startStepping(page, { x: event.clientX, y: event.clientY }) : null;
        }

        if (!stepping) return;

        const settings = readPinchSettings();

        stepping.raw = addRaw(stepping.raw, -px * ZOOM_PER_PX * settings.reach, stepping.stopLevels);
        window.clearTimeout(restTimer);
        restTimer = window.setTimeout(rest, settings.idleMs);
    }

    return {
        isOn: () => stepping !== null,
        wheel: wheelStepping,
        reset() {
            window.clearTimeout(restTimer);
            restTimer = undefined;
            stepping = null;
        },
    };
}
