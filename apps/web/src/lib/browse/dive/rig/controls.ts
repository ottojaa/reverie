import type { DiveSettings } from '../defaults.js';
import { STYLES } from '../styles/index.js';

/** The settings that are numbers: a range control each. */
export type NumberKey = { [K in keyof DiveSettings]: DiveSettings[K] extends number ? K : never }[keyof DiveSettings];

/** The settings that are one of a list. */
export type ChoiceKey = 'style' | 'opening' | 'pics' | 'easing' | 'origin' | 'follow' | 'tint' | 'rate';

interface Shared {
    label: string;
    /** Shown only while this holds; a control that is left out has no effect on the dive that plays. */
    when?: (settings: DiveSettings) => boolean;
}

export interface RangeControl extends Shared {
    kind: 'range';
    key: NumberKey;
    min: number;
    max: number;
    step: number;
    /** After the value, as the tuner shows it (` ms`, `%`). */
    unit: string;
}

export interface ChoiceOption {
    value: string | number;
    label: string;
}

export interface ChoiceControl extends Shared {
    kind: 'choice';
    key: ChoiceKey;
    options: ChoiceOption[];
}

export type Control = RangeControl | ChoiceControl;

/** The tuner's names for the styles the rig can offer; a style is listed only when the registry has it. */
const STYLE_LABELS: Record<string, string> = {
    grow: 'Tile grows into the page',
    zoom: 'Whole page zooms and fades',
    swap: 'Old page grows out, new page grows in',
    through: 'Fade through, scaled from the folder',
    open: 'Folder opens where it is',
};

const isSwap = (s: DiveSettings) => s.style === 'swap';
const isZoom = (s: DiveSettings) => s.style === 'zoom';
const isThrough = (s: DiveSettings) => s.style === 'through';
const isGrow = (s: DiveSettings) => s.style === 'grow';
const isOpen = (s: DiveSettings) => s.style === 'open';

function range(key: NumberKey, label: string, [min, max, step]: [number, number, number], unit: string, when?: Shared['when']): RangeControl {
    return { kind: 'range', key, label, min, max, step, unit, ...(when ? { when } : {}) };
}

function choice(key: ChoiceKey, label: string, options: Array<[string | number, string]>, when?: Shared['when']): ChoiceControl {
    return { kind: 'choice', key, label, options: options.map(([value, text]) => ({ value, label: text })), ...(when ? { when } : {}) };
}

/** The styles the style control offers: the registered ones that have a name here. */
export function listStyleOptions(): Array<[string, string]> {
    return Object.keys(STYLES).flatMap((name) => (STYLE_LABELS[name] ? [[name, STYLE_LABELS[name]] as [string, string]] : []));
}

/**
 * The tuner's controls (design/folder-dive.html), with its labels, ranges, steps, units and rules for when one applies,
 * for the styles built so far. Order is the order they are shown in and the order of the copied line.
 */
export function listControls(): Control[] {
    return [
        choice('style', 'Style', listStyleOptions()),
        choice(
            'opening',
            'The new page',
            [
                ['grow', 'Opens up from the folder'],
                ['fade', 'Fades in where it is'],
            ],
            isOpen,
        ),
        choice(
            'pics',
            'The four pictures on the folder',
            [
                ['travel', 'Travel to their places in the new page'],
                ['fade', 'Fade out'],
            ],
            isOpen,
        ),
        range('duration', 'Duration', [50, 1500, 10], ' ms', (s) => !isThrough(s)),
        range('returnPct', 'Way back up takes', [20, 200, 5], '% of that', (s) => !isThrough(s)),
        range('outMs', 'Old content is gone in', [20, 1000, 10], ' ms', isThrough),
        range('inDelay', 'New content starts after', [0, 1000, 10], ' ms', isThrough),
        range('inMs', 'New content takes', [40, 1500, 10], ' ms', isThrough),
        range('amount', 'Size change', [0, 100, 0.5], '%', isThrough),
        choice('easing', 'Easing', [
            ['standard', 'Standard'],
            ['emphasized', 'Fast start, long settle'],
            ['out', 'Ease out, very soft landing'],
            ['inout', 'Ease in and out'],
            ['linear', 'Linear'],
            ['spring', 'Spring'],
            ['custom', 'Custom curve'],
        ]),
        range('bounce', 'Spring bounce', [0, 80, 1], '%', (s) => s.easing === 'spring'),
        range('x1', 'Curve x1', [0, 1, 0.01], '', (s) => s.easing === 'custom'),
        range('y1', 'Curve y1', [-1, 2, 0.01], '', (s) => s.easing === 'custom'),
        range('x2', 'Curve x2', [0, 1, 0.01], '', (s) => s.easing === 'custom'),
        range('y2', 'Curve y2', [-1, 2, 0.01], '', (s) => s.easing === 'custom'),
        range('ghostOut', 'Tile pictures are gone by', [0, 100, 5], '% of the move', (s) => isGrow(s) || (isOpen(s) && s.pics === 'fade')),
        range('inFrom', 'New page starts to appear at', [0, 100, 5], '%', (s) => isGrow(s) || isSwap(s) || isOpen(s)),
        range('inTo', 'New page is fully there by', [0, 100, 5], '%', (s) => isGrow(s) || isSwap(s) || isOpen(s)),
        range('newScale', 'New page starts at size', [0, 100, 1], '%', (s) => isZoom(s) || isSwap(s) || isOpen(s)),
        range('newBy', 'New page is fully there by', [0, 100, 5], '%', isZoom),
        range('oldOpacity', 'Old page fades to', [0, 100, 5], '% visible', (s) => !isThrough(s)),
        range('oldBy', 'Old page has faded by', [0, 100, 5], '%', (s) => !isThrough(s)),
        range('oldScale', 'Old page grows to', [100, 200, 1], '%', (s) => !isThrough(s)),
        choice(
            'origin',
            'Pages grow and shrink around',
            [
                ['folder', 'The folder'],
                ['centre', 'The middle of the page'],
            ],
            (s) => !isGrow(s) && !isOpen(s),
        ),
        choice(
            'tint',
            'The opening while it grows',
            [
                ['no', 'Same colour as the page'],
                ['yes', 'A shade lighter, darkening as it grows'],
            ],
            (s) => isGrow(s) || (isOpen(s) && s.opening === 'grow'),
        ),
        choice('follow', 'While you push (Cmd + scroll, or pinch)', [
            ['yes', 'The dive follows the push, then finishes'],
            ['no', 'The folder swells, the dive plays after'],
        ]),
        range('followTo', 'A full push covers', [5, 100, 5], '% of the move', (s) => s.follow === 'yes'),
        choice('rate', 'Playback speed', [
            [1, 'Real speed'],
            [0.5, 'Half speed'],
            [0.25, 'Quarter speed'],
            [0.1, 'One tenth'],
        ]),
    ];
}

/** The controls that apply to a dive with these settings. */
export function listShownControls(settings: DiveSettings): Control[] {
    return listControls().filter((control) => !control.when || control.when(settings));
}

/** What a control shows beside its label. */
export function toValueText(control: RangeControl, settings: DiveSettings): string {
    return `${settings[control.key]}${control.unit}`;
}

/** The line the panel shows and copies: the shown controls' settings, in their order, as one line of JSON. */
export function toSettingsLine(settings: DiveSettings): string {
    return JSON.stringify(Object.fromEntries(listShownControls(settings).map((control) => [control.key, settings[control.key]])));
}
