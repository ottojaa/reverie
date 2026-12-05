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

const AREA = { left: 200, top: 100, width: 1000, height: 700 };

/** The tile's picture box in the tests of the styles anchored to it. */
export const TILE = { box: { left: 300, top: 200, width: 160, height: 220 }, picture: { left: 300, top: 200, width: 160, height: 120 }, gap: 2 };

/**
 * Builds an anchored `style` on elements the DOM made (it looks at the carrier's computed style), reporting what each was told
 * to animate: the carrier, its content, the parent, and any flying copy or still copy. `flights` pictures fly to cards;
 * `pictures` false is a tile with none.
 */
export function buildAnchored(
    style: DiveStyle,
    settings: DiveSettings,
    options: { way?: DiveWay; tile?: DiveScene['tile']; flights?: number; pictures?: boolean } = {},
) {
    const { way = 'in', tile = TILE, flights = 0, pictures = true } = options;
    const calls: Call[] = [];
    const added: HTMLElement[] = [];
    const styles: Array<{ element: unknown; values: Partial<CSSStyleDeclaration> }> = [];

    const toElement = (name: string) => {
        const element = document.createElement('div');

        Object.assign(element, {
            animate(keyframes: Array<Record<string, unknown>>, animateOptions: Record<string, unknown>) {
                const animation = { id: '' };

                calls.push({
                    element: name,
                    keyframes,
                    options: animateOptions,
                    get id() {
                        return animation.id;
                    },
                });

                return animation;
            },
        });

        return element;
    };

    const parent = toElement('parent');
    const child = toElement('child');
    const carrier = toElement('carrier');
    const content = toElement('content');
    const flying = Array.from({ length: flights }, (_, index) => ({
        clone: toElement(`fly-${index}`),
        origin: toElement('origin'),
        target: toElement('target'),
        from: { left: 300 + index * 40, top: 200, width: 40, height: 60 },
        to: { left: 250 + index * 220, top: 250, width: 200, height: 150 },
        radius: '8px',
    }));
    const scene = {
        way,
        leaving: way === 'in' ? parent : child,
        arriving: way === 'in' ? child : parent,
        parent,
        child,
        tile,
        view: { left: 200, top: 0, width: 1000, height: 800 },
        area: AREA,
        carrier,
        carrierBox: { left: 200, top: 100, width: 1000, height: 3000 },
        content,
        pictures: pictures ? { stage: toElement('stage'), still: toElement('still') } : null,
        flights: flying,
        easing: toEasing(settings),
        pivot: () => undefined,
        add: (element: HTMLElement) => added.push(element),
        style: (element: unknown, values: Partial<CSSStyleDeclaration>) => styles.push({ element, values }),
    } as unknown as DiveScene;

    const built = style.build(scene, settings);

    return { calls, added, styles, built, scene };
}
