import { createCatchUp, type CatchUp } from './catchUp.js';
import type { DiveSettings } from './defaults.js';
import { findScroller, freezePage } from './freeze.js';
import { waitForPage } from './handOver.js';
import { holdLive, holdWithPreview, toPlaceholder, type HoldTarget, type Session } from './hold.js';
import { stageDive, type DiveWay } from './play.js';
import { freezePreview, hidePreview } from './previewHost.js';
import { currentSettings } from './settings.js';

export type { HoldTarget } from './hold.js';

/** A frozen page whose successor never came (the navigation was refused or is slow) is put away after this long. */
const ARMED_GUARD_MS = 500;

let page: HTMLElement | null = null;
let session: Session | null = null;
let runningBack: Session | null = null;
/** A late-starting push closing its gap to the fingers. */
let catching: CatchUp | null = null;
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

    if (session?.phase === 'armed' && element !== session.from) land(session, element);

    return () => {
        if (page === element) page = null;

        if (session?.phase === 'held' && session.from === element) endDive();
    };
}

/** Whether a dive can be shown now: a page to dive from, a scroller, and motion allowed. */
export function canDive(): boolean {
    return page !== null && findScroller() !== null && !isReducedMotion();
}

/** A copy is up and the next page has not come yet: another click now is a double click. */
export function isArmed(): boolean {
    return session?.phase === 'armed';
}

/** Tells the router listener that the navigation about to start is the dive's own. */
export function markOwnNavigation(): void {
    isOwnNavigation = true;
    clearTimeout(ownGuard);
    ownGuard = setTimeout(() => (isOwnNavigation = false), ARMED_GUARD_MS);
}

/** The new page has mounted: the dive moves onto it, in the commit it mounted in, before anything is painted. */
function land(current: Session, arriving: HTMLElement): void {
    const scroller = findScroller();

    clearTimeout(current.guard);
    current.phase = 'playing';

    // The new page opens at its top; going up under a preview, the parent is where it was left (the router's own pass
    // puts it back later, to the same place).
    if (scroller && current.way === 'in') scroller.scrollTop = 0;

    if (scroller && current.way === 'up' && current.scrollTop !== undefined) scroller.scrollTop = current.scrollTop;

    if (!current.hasPreview || !scroller) return takeOver(current, arriving);

    waitForReady(current, arriving, scroller);
}

/**
 * The live page takes over from the preview once its pictures are there: until then it is transparent and takes no pointer
 * (the copy over it takes none either, so a click would land on tiles nobody can see), and the dive goes on on the still
 * copy. If the dive has finished by then, the copy stays at its last frame, which already looks like the page.
 */
function waitForReady(current: Session, arriving: HTMLElement, scroller: HTMLElement): void {
    const before = { opacity: arriving.style.opacity, pointerEvents: arriving.style.pointerEvents };
    const wait = waitForPage(arriving, scroller);

    const putBack = () => {
        current.cancelHandOver = undefined;
        arriving.style.opacity = before.opacity;
        arriving.style.pointerEvents = before.pointerEvents;

        if (arriving.getAttribute('style') === '') arriving.removeAttribute('style');
    };

    arriving.style.opacity = '0';
    arriving.style.pointerEvents = 'none';

    current.cancelHandOver = () => {
        wait.cancel();
        putBack();
    };

    void wait.done.then((how) => {
        if (session !== current || !current.cancelHandOver) return;

        performance.mark(`dive:hand-over:${how}`);
        putBack();
        takeOver(current, arriving);
    });
}

/** Moves the dive onto the live page and puts the preview away. */
function takeOver(current: Session, arriving: HTMLElement): void {
    current.ghost?.reclip(arriving);
    current.staged.restage(arriving);

    if (current.hasPreview) hidePreview();

    // The router moves the scroll position after the page has mounted, and the old content stays under the new header.
    current.frame = requestAnimationFrame(() => current.ghost?.reclip(arriving));
    void current.staged.play().then(() => session === current && current.phase === 'playing' && endDive());
}

/** Puts one dive's parts away: its animations, the copy, a preview, a hidden page, the guards. */
function teardown(current: Session): void {
    clearTimeout(current.guard);
    cancelAnimationFrame(current.frame);
    current.cancelHandOver?.();
    current.unblock?.();
    current.staged.end();
    current.ghost?.remove();

    if (current.hasPreview) hidePreview();

    if (current.hidden) clearStyle(current.hidden.element, current.hidden.property);

    if (page) clearStyle(page, 'transformOrigin');
}

/** Clears one inline property; setting it to nothing leaves an empty `style` attribute behind, which goes too. */
function clearStyle(element: HTMLElement, property: 'opacity' | 'visibility' | 'transformOrigin'): void {
    element.style[property] = '';

    if (element.getAttribute('style') === '') element.removeAttribute('style');
}

/** Puts everything of a dive away. At most one live page, no overlay. */
export function endDive(): void {
    const current = session;

    session = null;
    stopCatchingUp();
    finishRunBack();

    if (current) teardown(current);
}

function finishRunBack(): void {
    const current = runningBack;

    runningBack = null;

    if (current) teardown(current);
}

/** The copy of the old page, with the dive staged on it and a stand-in for the new page, waiting for the navigation. */
function arm(way: DiveWay, from: HTMLElement, folderId: string | undefined, progress: number, settings: DiveSettings): void {
    const scroller = findScroller();

    if (!scroller) return;

    const ghost = freezePage(from, scroller);
    // The copy takes its place at the frame the old page was at, and waits there until the new page has mounted: the
    // router renders in a transition, so frames are painted in between, and they must not show the old page afresh.
    const staged = stageDive({ way, leaving: ghost.box, arriving: toPlaceholder(), folderId }, settings);

    staged.seek(progress);

    const next: Session = {
        way,
        folderId,
        settings,
        from,
        ghost,
        staged,
        phase: 'armed',
        progress,
        hidden: undefined,
        hasPreview: false,
        scrollTop: undefined,
        unblock: undefined,
        guard: undefined,
        frame: 0,
    };

    next.guard = setTimeout(endDive, ARMED_GUARD_MS);
    session = next;
}

/** A click opens the folder with a dive: freeze the page, then `go` starts the navigation. False when it cannot. */
export function startDive(way: DiveWay, go: () => void, folderId: string | undefined, settings: DiveSettings): boolean {
    if (!page || !canDive()) return false;

    endDive();
    arm(way, page, folderId, 0, settings);
    markOwnNavigation();
    go();

    return true;
}

/** A push begins. With `target.preview` the new page is under it from the first frame. */
export function holdDive(way: DiveWay, target: HoldTarget): boolean {
    if (session || !page || !canDive()) return false;

    finishRunBack();

    session = (target.preview && holdWithPreview(way, page, target, target.preview)) || holdLive(way, page, target);

    return true;
}

/**
 * Moves a held dive to `progress` (0 to 1 of the push). `late`: the dive has only just begun, behind the fingers, so
 * it catches up over a few frames instead of jumping.
 */
export function seekDive(progress: number, late = false): void {
    const current = session;

    if (current?.phase !== 'held') return;

    if (late && !catching) {
        catching = createCatchUp(
            (shown) => {
                current.progress = shown;
                current.staged.seek(shown);
            },
            () => (catching = null),
        );
    }

    if (catching) return catching.to(progress);

    current.progress = progress;
    current.staged.seek(progress);
}

function stopCatchingUp(): void {
    catching?.cancel();
    catching = null;
}

/** Let go early: everything runs back to where it was (1.5 times as fast), and nothing was navigated. */
export function releaseDive(): void {
    const current = session;

    if (current?.phase !== 'held') return;

    stopCatchingUp();
    session = null;
    runningBack = current;
    current.unblock?.();
    current.unblock = undefined;

    void current.staged.runBack().then(() => runningBack === current && finishRunBack());
}

/**
 * Pushed through: the dive goes on at once from where the fingers are and the navigation starts; the new page takes
 * over when it has mounted. Without a held dive (or with reduced motion) it is just the navigation.
 */
export function commitDive(go: () => void): void {
    const current = session;

    if (current?.phase !== 'held') return go();

    if (!canDive()) {
        endDive();

        return go();
    }

    stopCatchingUp();
    current.phase = 'armed';
    current.unblock?.();
    current.unblock = undefined;

    if (current.hasPreview) goOnOnStillPreview(current);
    else freezeLivePage(current);

    current.guard = setTimeout(endDive, ARMED_GUARD_MS);
    markOwnNavigation();
    go();
}

/**
 * The dive goes on from where it was, on a still copy of the preview: the preview's own tree would re-render several times
 * while the navigation mounts the real page, in the same turns, and nothing about it changes any more.
 */
function goOnOnStillPreview(current: Session): void {
    const still = freezePreview();

    if (still) current.staged.restage(still);

    void current.staged.play();
}

/** The live page that was moving is replaced by a still copy of it, and the dive goes on from where it was. */
function freezeLivePage(current: Session): void {
    const scroller = findScroller();

    // The still copy goes on from what was on screen, which is behind the fingers when the dive was still closing a gap to them.
    current.progress = current.staged.at();
    current.staged.end();

    if (!scroller) return;

    current.ghost = freezePage(current.from, scroller);
    current.from.style.visibility = 'hidden';
    current.hidden = { element: current.from, property: 'visibility' };
    current.staged = stageDive({ way: current.way, leaving: current.ghost.box, arriving: toPlaceholder(), folderId: current.folderId }, current.settings);
    current.staged.seek(current.progress);
}

/**
 * The router is about to load a location. Our own navigations were armed before they started; anything else that
 * comes while a dive is up ends it at once, and a move back to the page a folder was opened from plays the dive
 * backwards (the mouse's back button, a swipe). `folderId` is the folder being left.
 */
export function noteNavigation(isBackToDive: boolean, folderId?: string): void {
    if (isOwnNavigation) {
        isOwnNavigation = false;

        return;
    }

    releaseDive();
    endDive();

    if (!isBackToDive || !page || !canDive()) return;

    arm('up', page, folderId, 0, currentSettings());
}
