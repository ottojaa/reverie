import { toEasing } from '../easing.js';
import type { DiveSettings } from '../defaults.js';
import type { DiveScene, DiveStyle, DiveWay } from './style.js';

export interface Call {
    element: string;
    keyframes: Array<Record<string, unknown>>;
    options: Record<string, unknown>;
    id: string;
}

/** Builds `style` on stand-in elements and reports what each was told to animate, with the pivots and styles it asked for. */
export function buildStyle(style: DiveStyle, settings: DiveSettings, way: DiveWay = 'in', tile: DiveScene['tile'] = null) {
    const calls: Call[] = [];
    const toElement = (name: string) => ({
        animate(keyframes: Array<Record<string, unknown>>, options: Record<string, unknown>) {
            const animation = { id: '' };

            calls.push({
                element: name,
                keyframes,
                options,
                get id() {
                    return animation.id;
                },
            });

            return animation;
        },
    });
    const parent = toElement('parent');
    const child = toElement('child');
    const pivots: Array<{ element: unknown; point: unknown }> = [];
    const styles: Array<{ element: unknown; values: unknown }> = [];
    const scene = {
        way,
        leaving: way === 'in' ? parent : child,
        arriving: way === 'in' ? child : parent,
        parent,
        child,
        tile,
        view: { left: 0, top: 0, width: 1000, height: 600 },
        easing: toEasing(settings),
        pivot: (element: unknown, point: unknown) => pivots.push({ element, point }),
        add: () => undefined,
        style: (element: unknown, values: unknown) => styles.push({ element, values }),
    } as unknown as DiveScene;

    const built = style.build(scene, settings);

    return { calls, pivots, styles, built };
}
