import type { DiveStyle } from './style.js';
import { swap } from './swap.js';
import { through } from './through.js';
import { zoom } from './zoom.js';

/** Every dive style, by the name the `style` setting gives it. */
export const STYLES: Record<string, DiveStyle> = { zoom, swap, through };
