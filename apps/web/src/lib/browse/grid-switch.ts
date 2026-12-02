import { animate, type Transition } from 'motion/react';

/** Where a picture sat on screen (viewport pixels) before the layout changed. */
export interface CellOrigin {
    x: number;
    y: number;
    width: number;
}

/** The pictures that were on screen when the layout was switched, by document id. */
export type SwitchOrigins = ReadonlyMap<string, CellOrigin>;

/** Marks the box around a card or tile so its place can be read back when the layout is switched. */
export const SWITCH_ID_ATTRIBUTE = 'data-switch-id';

/** Longer than the spring takes to settle: after this the origins are dropped and later mounts (scrolling) do not animate. */
export const SWITCH_DURATION_MS = 800;

const SWITCH_TRANSITION: Transition = { type: 'spring', stiffness: 320, damping: 30 };
const FADE_TRANSITION: Transition = { duration: 0.2, ease: 'easeOut' };

/** Reads where every picture inside `container` that is currently in view sits. */
export function collectSwitchOrigins(container: HTMLElement): SwitchOrigins {
    const view = container.getBoundingClientRect();
    const origins = new Map<string, CellOrigin>();

    const cells = Array.from(container.querySelectorAll<HTMLElement>(`[${SWITCH_ID_ATTRIBUTE}]`));

    for (const cell of cells) {
        const id = cell.getAttribute(SWITCH_ID_ATTRIBUTE);
        const box = cell.getBoundingClientRect();
        const isInView = box.bottom > view.top && box.top < view.bottom;

        if (id && isInView) origins.set(id, { x: box.x, y: box.y, width: box.width });
    }

    return origins;
}

/**
 * Plays a freshly mounted picture into its place: from where it sat before the switch (moved and scaled evenly, so the
 * picture is never stretched), or, if it was not on screen, faded in.
 */
export function playSwitchEntry(cell: HTMLElement, origin: CellOrigin | undefined): void {
    if (!origin) {
        cell.style.opacity = '0';
        animate(cell, { opacity: 1 }, FADE_TRANSITION);

        return;
    }

    const box = cell.getBoundingClientRect();

    if (box.width === 0) return;

    const x = origin.x - box.x;
    const y = origin.y - box.y;
    const scale = origin.width / box.width;

    cell.style.transformOrigin = '0 0';
    cell.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    animate(cell, { x: [x, 0], y: [y, 0], scale: [scale, 1] }, SWITCH_TRANSITION);
}
