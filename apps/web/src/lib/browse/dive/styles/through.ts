import type { DiveSettings } from '../defaults.js';
import { centreOf, type DiveScene, type DiveStyle } from './style.js';

/**
 * The content under the title changes size by a few percent around the folder: the old content is gone quickly, the new
 * arrives a little later and takes longer, so the two barely share the screen. Going up is not the dive played
 * backwards: the timings stay (quick out, slower in) and the sizes flip, so the folder shrinks away and its parent
 * settles down from slightly large.
 */
function build(scene: DiveScene, s: DiveSettings): { animations: Animation[]; lead: Animation } {
    const isUp = scene.way === 'up';
    const delta = s.amount / 100;
    const outTo = `scale(${isUp ? 1 - delta : 1 + delta})`;
    const inFrom = `scale(${isUp ? 1 + delta : 1 - delta})`;
    const point = s.origin === 'folder' && scene.tile ? centreOf(scene.tile.box) : centreOf(scene.view);

    // Both pages are scaled past their own edges for a moment; neither may grow a scrollbar for it.
    for (const page of [scene.leaving, scene.arriving]) {
        scene.pivot(page, point);
        scene.style(page, { overflow: 'clip' });
    }

    const out = scene.leaving.animate(
        [
            { opacity: 1, transform: 'scale(1)' },
            { opacity: 0, transform: outTo },
        ],
        { duration: s.outMs, easing: 'cubic-bezier(.4,0,1,1)', fill: 'both' },
    );
    const into = scene.arriving.animate(
        [
            { opacity: 0, transform: inFrom },
            { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: s.inMs, delay: s.inDelay, easing: scene.easing, fill: 'both' },
    );

    out.id = 'dive:through:out';
    into.id = 'dive:through:in';

    // The lead's clock is the dive's: `into` is the one that ends last, so it is still running when `out` has finished.
    return { animations: [out, into], lead: into };
}

export const through: DiveStyle = { front: 'child', build };
