import type { DiveSettings } from '../defaults.js';
import { run, toFadeIn, toFadeOut, toFill, toOpenInset, toOptions, toParentFrames, toTopInset, type AnimationTiming } from './anchored.js';
import { centreOf, type DiveScene, type DiveStyle } from './style.js';
import { swap } from './swap.js';

/** The smallest the new page is drawn: a tile that is almost no width at all still gives a page one can scale. */
const MIN_SCALE = 0.02;

/**
 * The tile's picture box is the new page, small: the page is scaled to the picture's width and cut off below the
 * picture's height, and grows to its full size while the cut opens. The tile's pictures ride on it and fade away, and the
 * page's content fades in over the fill meanwhile. The old page grows and fades behind. Going up is the same, backwards.
 */
function build(scene: DiveScene, s: DiveSettings): ReturnType<DiveStyle['build']> {
    const { tile, carrier, carrierBox, area, pictures } = scene;

    if (!tile) return swap.build(scene, s);

    const options = toOptions(scene, s);
    const fill = toFill(s);
    const scale = Math.max(MIN_SCALE, tile.picture.width / carrierBox.width);
    const x = tile.picture.left - carrierBox.left;
    const y = tile.picture.top - carrierBox.top;

    scene.pivot(scene.parent, centreOf(tile.picture));
    scene.style(carrier, { transformOrigin: '0 0' });

    if (getComputedStyle(carrier).position === 'static') scene.style(carrier, { position: 'relative' });

    const animations = [
        run(
            'grow',
            'carrier',
            carrier,
            [
                {
                    transform: `translate(${x}px, ${y}px) scale(${scale})`,
                    clipPath: toTopInset(carrierBox, tile.picture.height / scale, 10 / scale),
                    backgroundColor: fill.from,
                },
                { transform: 'translate(0px, 0px) scale(1)', clipPath: toOpenInset(carrierBox, area), backgroundColor: fill.to },
            ],
            options,
        ),
        run('grow', 'content', scene.content, toFadeIn(s), options),
        run('grow', 'parent', scene.parent, toParentFrames(s), options),
    ];

    if (pictures) animations.push(ride(scene, s, scale, options));

    return { animations, lead: animations[0]! };
}

/** The copy of the tile's pictures, spread over the page's width so the page's scale brings it back to the tile's size. */
function ride(scene: DiveScene, s: DiveSettings, scale: number, options: AnimationTiming): Animation {
    const { tile, pictures, carrier, carrierBox } = scene;
    const still = pictures!.still;

    scene.add(still, carrier);
    scene.style(still, {
        position: 'absolute',
        margin: '0',
        left: '0px',
        top: '0px',
        width: `${carrierBox.width}px`,
        height: `${tile!.picture.height / scale}px`,
        gap: `${tile!.gap / scale}px`,
        borderRadius: '0px',
        boxShadow: 'none',
    });

    return run('grow', 'pictures', still, toFadeOut(s), options);
}

export const grow: DiveStyle = { front: 'child', seekBy: 'move', anchored: true, build };
