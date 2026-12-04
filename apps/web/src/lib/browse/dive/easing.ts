import type { DiveSettings } from './settings.js';

const NAMED: Record<'standard' | 'emphasized' | 'out' | 'inout' | 'linear', string> = {
    standard: 'cubic-bezier(.3,0,.1,1)',
    emphasized: 'cubic-bezier(.2,0,0,1)',
    out: 'cubic-bezier(.16,1,.3,1)',
    inout: 'cubic-bezier(.65,0,.35,1)',
    linear: 'linear',
};

const SPRING_POINTS = 48;

/** A spring's path from 0 to 1 as a `linear()` easing; `bounce` is how far below critical damping it sits, in percent. */
export function toSpringEasing(bounce: number): string {
    const zeta = Math.min(0.999, 1 - bounce / 100);
    const omega = zeta >= 0.999 ? 9.2 : 6.9 / zeta;
    const damped = omega * Math.sqrt(Math.max(0, 1 - zeta * zeta));
    const points = Array.from({ length: SPRING_POINTS + 1 }, (_, i) => {
        const time = i / SPRING_POINTS;

        if (zeta >= 0.999) return 1 - Math.exp(-omega * time) * (1 + omega * time);

        return 1 - Math.exp(-zeta * omega * time) * (Math.cos(damped * time) + ((zeta * omega) / damped) * Math.sin(damped * time));
    });

    points[SPRING_POINTS] = 1;

    return `linear(${points.map((point) => +point.toFixed(4)).join(',')})`;
}

/** The easing setting as a CSS timing function. A spring needs `linear()`; without it the standard curve plays. */
export function toEasing(settings: DiveSettings): string {
    if (settings.easing === 'custom') return `cubic-bezier(${settings.x1},${settings.y1},${settings.x2},${settings.y2})`;

    if (settings.easing === 'spring') {
        const hasLinear = typeof CSS !== 'undefined' && CSS.supports('animation-timing-function', 'linear(0, 1)');

        return hasLinear ? toSpringEasing(settings.bounce) : NAMED.standard;
    }

    return NAMED[settings.easing];
}
