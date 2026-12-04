import { followTime, RUN_BACK_RATE, swapKeyframes, swapOptions, toRoles, type DiveRole, type DiveWay } from './swap.js';
import { findScroller, freezePage, visibleCentre, type Ghost } from './freeze.js';

/** A frozen page whose successor never came (the navigation was refused or is slow) is put away after this long. */
const ARMED_GUARD_MS = 500;

/**
 * One dive at a time, whichever way it started. A page here is the content under the page header: the header is never
 * copied or animated, it is simply the new page's. The old page is a frozen copy in a box (`ghost`); the new page is the
 * live one. `armed`: the copy is up and the navigation is under way. `playing`: the new page has mounted and both
 * animate. A push (`held`) moves only the live page until it commits; then it is frozen where it is and the dive goes
 * on from the time the fingers reached.
 */
interface Session {
    way: DiveWay;
    ghost: Ghost;
    /** Where in the animation to start (a gesture's commit joins at the time it reached). */
    startAt: number;
    state: 'armed' | 'playing';
    from: HTMLElement;
    /** The live page a gesture froze: hidden until the router takes it away. */
    hidden: HTMLElement | undefined;
    animations: Animation[];
    guard: ReturnType<typeof setTimeout> | undefined;
    frame: number;
}

interface Held {
    way: DiveWay;
    page: HTMLElement;
    animations: Animation[];
}

let page: HTMLElement | null = null;
let session: Session | null = null;
let held: Held | null = null;
let runningBack: Held | null = null;
let isOwnNavigation = false;
let ownGuard: ReturnType<typeof setTimeout> | undefined;

export function isReducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The page's content element (everything under its header), as the browse frame registers it (a React 19 ref callback: the cleanup it returns
 * runs when the page goes away, and `null` is only passed by a React that does not run cleanups).
 */
export function registerPage(element: HTMLElement | null): (() => void) | undefined {
    if (!element) return undefined;

    page = element;

    if (session?.state === 'armed' && element !== session.from) play(session, element);

    return () => {
        if (page === element) page = null;

        if (held?.page === element) held = null;
    };
}

/** Whether a dive can be shown now: a page to dive from, a scroller, and motion allowed. */
export function canDive(): boolean {
    return page !== null && findScroller() !== null && !isReducedMotion();
}

/** A copy is up and the next page has not come yet: another click now is a double click. */
export function isArmed(): boolean {
    return session?.state === 'armed';
}

/** Tells the router listener that the navigation about to start is the dive's own. */
export function markOwnNavigation(): void {
    isOwnNavigation = true;
    clearTimeout(ownGuard);
    ownGuard = setTimeout(() => (isOwnNavigation = false), ARMED_GUARD_MS);
}

function animate(target: HTMLElement, role: DiveRole, way: DiveWay): Animation[] {
    const { transform, opacity } = swapKeyframes(role);
    const options = swapOptions(way);

    return [target.animate(transform, options), target.animate(opacity, options)];
}

function setOrigin(target: HTMLElement): void {
    const scroller = findScroller();

    if (!scroller) return;

    const { x, y } = visibleCentre(target, scroller);

    target.style.transformOrigin = `${x}px ${y}px`;
}

function arm(way: DiveWay, from: HTMLElement, startAt: number, hidden?: HTMLElement): void {
    const scroller = findScroller();

    if (!scroller) return;

    const ghost = freezePage(from, scroller);
    // The copy takes its place at the frame the old page was at, and waits there until the new page has mounted: the
    // router renders in a transition, so frames are painted in between, and they must not show the old page afresh.
    const leaving = animate(ghost.box, toRoles(way).leaving, way);

    for (const animation of leaving) {
        animation.pause();
        animation.currentTime = startAt;
    }

    const next: Session = { way, ghost, startAt, state: 'armed', from, hidden, animations: leaving, guard: undefined, frame: 0 };

    next.guard = setTimeout(endDive, ARMED_GUARD_MS);
    session = next;
}

/** What the new page being on screen changes: what it grows around, and the header the old content must stay under. */
function settle(current: Session, arriving: HTMLElement): void {
    setOrigin(arriving);
    current.ghost.reclip(arriving);
}

/** The new page has mounted: start both animations in the same commit, before it is painted. */
function play(current: Session, arriving: HTMLElement): void {
    const scroller = findScroller();
    const { arriving: role } = toRoles(current.way);
    const waiting = current.animations;

    clearTimeout(current.guard);
    current.state = 'playing';

    // The new page opens at its top (the router's own pass comes after this frame); going up, the router restores the
    // parent's offset after the page has mounted, so the origin is looked up again once it has.
    if (current.way === 'in' && scroller) scroller.scrollTop = 0;

    settle(current, arriving);
    current.frame = requestAnimationFrame(() => settle(current, arriving));
    current.animations = [...animate(arriving, role, current.way), ...waiting];

    for (const animation of current.animations) animation.currentTime = current.startAt;
    for (const animation of waiting) animation.play();

    void Promise.all(current.animations.map((animation) => animation.finished)).then(
        () => session === current && endDive(),
        () => undefined,
    );
}

/** Puts everything of a dive away: animations, the copy, a hidden page, the origin. At most one live page, no overlay. */
export function endDive(): void {
    const current = session;

    session = null;
    finishRunBack();

    if (!current) return;

    clearTimeout(current.guard);
    cancelAnimationFrame(current.frame);

    for (const animation of current.animations) animation.cancel();

    current.ghost.remove();

    if (current.hidden) current.hidden.style.visibility = '';

    if (page) page.style.transformOrigin = '';
}

/** A click opens the folder with a dive: freeze the page, then `go` starts the navigation. False when it cannot. */
export function startDive(way: DiveWay, go: () => void): boolean {
    if (!page || !canDive()) return false;

    endDive();
    arm(way, page, 0);
    markOwnNavigation();
    go();

    return true;
}

/** A push begins: the live page's own animation, held at its first frame for the fingers to move. */
export function holdDive(way: DiveWay): boolean {
    if (held || session || !page || !canDive()) return false;

    finishRunBack();
    setOrigin(page);

    const animations = animate(page, toRoles(way).leaving, way);

    for (const animation of animations) animation.pause();

    held = { way, page, animations };

    return true;
}

/** Moves a held dive to `progress` (0 to 1 of the push; the dive follows through its first 35%). */
export function seekDive(progress: number): void {
    if (!held) return;

    const time = followTime(progress);

    for (const animation of held.animations) animation.currentTime = time;
}

function finishRunBack(): void {
    const current = runningBack;

    runningBack = null;

    if (!current) return;

    for (const animation of current.animations) animation.cancel();

    current.page.style.transformOrigin = '';
}

/** Let go early: the live page runs back to where it was (1.5 times as fast) and nothing else ever existed. */
export function releaseDive(): void {
    const current = held;

    held = null;

    if (!current) return;

    const moving = current.animations.filter((animation) => Number(animation.currentTime) > 0);

    runningBack = current;

    if (moving.length === 0) return finishRunBack();

    for (const animation of moving) {
        animation.playbackRate = -RUN_BACK_RATE;
        animation.play();
    }

    const done = () => runningBack === current && finishRunBack();

    void Promise.all(moving.map((animation) => animation.finished)).then(done, () => undefined);
}

/**
 * Pushed through: the live page is frozen where it is, the navigation starts, and the new page joins at the time the
 * fingers reached. Without a held dive (or with reduced motion) it is just the navigation.
 */
export function commitDive(go: () => void): void {
    const current = held;

    held = null;

    if (!current || !canDive()) {
        current?.animations.forEach((animation) => animation.cancel());
        go();

        return;
    }

    const startAt = Number(current.animations[0]?.currentTime ?? 0);

    arm(current.way, current.page, startAt, current.page);
    current.page.style.visibility = 'hidden';

    for (const animation of current.animations) animation.cancel();

    markOwnNavigation();
    go();
}

/**
 * The router is about to load a location. Our own navigations were armed before they started; anything else that
 * comes while a dive is up ends it at once, and a move back to the page a folder was opened from plays the dive
 * backwards (the mouse's back button, a swipe).
 */
export function noteNavigation(isBackToDive: boolean): void {
    if (isOwnNavigation) {
        isOwnNavigation = false;

        return;
    }

    if (held) releaseDive();

    endDive();

    if (!isBackToDive || !page || !canDive()) return;

    arm('up', page, 0);
}
