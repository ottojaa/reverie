import type { DiveSettings } from '../defaults.js';
import { run, toFadeIn, toFadeOut, toFill, toInset, toOpenInset, toOptions, toParentFrames, toStageBox, type AnimationTiming, type Frame } from './anchored.js';
import { centreOf, type DiveScene, type DiveStyle, type Flight } from './style.js';
import { swap } from './swap.js';

/** How far past the opening's own box the fill reaches: the opening is cut out of this, so it can grow past the page's padding. */
const SPREAD = '200vmax';

/** The opening grows from the tile's picture box to the area, the new page's own box being what it is cut out of. */
function toOpening(scene: DiveScene, s: DiveSettings): Frame[] {
    const { tile, carrierBox, area } = scene;
    const fill = toFill(s);

    return [
        { clipPath: toInset(carrierBox, tile!.picture, 10), backgroundColor: fill.from, boxShadow: `0 0 0 ${SPREAD} ${fill.from}` },
        { clipPath: toOpenInset(carrierBox, area), backgroundColor: fill.to, boxShadow: `0 0 0 ${SPREAD} ${fill.to}` },
    ];
}

/** One of the tile's pictures flies to the card that shows the same document, and both stand hidden while it does. */
function fly(scene: DiveScene, flight: Flight, index: number, options: AnimationTiming): Animation {
    const stage = scene.pictures!.stage;

    scene.add(flight.clone, stage);
    scene.style(flight.clone, { ...toStageBox(flight.from, scene.area), borderRadius: '0px' });
    scene.style(flight.origin, { visibility: 'hidden' });
    scene.style(flight.target, { visibility: 'hidden' });

    const place = (box: Flight['from'], radius: string): Frame => ({
        left: `${box.left - scene.area.left}px`,
        top: `${box.top - scene.area.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        borderRadius: radius,
    });

    return run('open', `fly-${index}`, flight.clone, [place(flight.from, '0px'), place(flight.to, flight.radius)], options);
}

/** The copy of the tile's pictures, where they were, fading away. */
function hold(scene: DiveScene, s: DiveSettings, options: AnimationTiming): Animation {
    const still = scene.pictures!.still;

    scene.add(still, scene.pictures!.stage);
    scene.style(still, { ...toStageBox(scene.tile!.picture, scene.area), borderRadius: '0px', boxShadow: 'none' });

    return run('open', 'still', still, toFadeOut(s), options);
}

/**
 * The new page is never scaled: it is where it ends up, and either an opening grows from the tile's picture box to the
 * page (cut out of the page itself, so its header is never half of one page), or the page fades in. Its content grows
 * a little around the tile meanwhile. The tile's pictures fly to the same pictures on the new page, or, when they
 * cannot all, stay where they are and fade. The old page grows and fades behind. Going up is the same, backwards.
 */
function build(scene: DiveScene, s: DiveSettings): ReturnType<DiveStyle['build']> {
    const { tile, carrier, pictures } = scene;

    if (!tile) return swap.build(scene, s);

    const options = toOptions(scene, s);
    const centre = centreOf(tile.picture);

    scene.pivot(scene.parent, centre);
    scene.pivot(scene.content, centre);

    const opening = s.opening === 'grow' ? [run('open', 'opening', carrier, toOpening(scene, s), options)] : [];
    const animations = [
        ...opening,
        run('open', 'carrier', carrier, toFadeIn(s), options),
        run('open', 'content', scene.content, [{ transform: `scale(${s.newScale / 100})` }, { transform: 'scale(1)' }], options),
        run('open', 'parent', scene.parent, toParentFrames(s), options),
    ];

    if (!pictures) return { animations, lead: animations[0]! };

    scene.add(pictures.stage);

    if (scene.flights.length === 0) animations.push(hold(scene, s, options));

    scene.flights.forEach((flight, index) => animations.push(fly(scene, flight, index, options)));

    return { animations, lead: animations[0]! };
}

/** The pictures fly only when the setting says so and the dive could find a card for every one of them. */
function flies(s: DiveSettings): boolean {
    return s.pics === 'travel';
}

export const open: DiveStyle = { front: 'child', seekBy: 'move', anchored: true, flies, build };
