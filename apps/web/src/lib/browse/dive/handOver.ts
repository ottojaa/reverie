import { toVisibleArea } from './freeze.js';

/** A page whose pictures have not come by now is handed over anyway: a picture that fails must not hold the dive. */
export const READY_TIMEOUT_MS = 250;

/** What a page's pictures look like: the placeholders every kind of loading view draws are pulsing blocks. */
const LOADING = '.animate-pulse';

type Area = ReturnType<typeof toVisibleArea>;

function isInside(element: Element, area: Area): boolean {
    const box = element.getBoundingClientRect();

    return box.right > area.left && box.left < area.left + area.width && box.bottom > area.top && box.top < area.top + area.height;
}

function listInside<T extends Element>(page: HTMLElement, selector: string, area: Area): T[] {
    return Array.from(page.querySelectorAll<T>(selector)).filter((element) => isInside(element, area));
}

function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** Resolves once the picture is decoded (or has failed: a broken one is as ready as it will get). */
function decoded(image: HTMLImageElement): Promise<void> {
    return image.decode().catch(() => undefined);
}

export interface PageWait {
    /** How the wait ended: the page is ready, or it ran out of time. Never resolves once cancelled. */
    done: Promise<'ready' | 'timeout'>;
    cancel(): void;
}

/**
 * Waits for the live page to be fit to be shown in place of its preview: nothing in the visible area is still a loading
 * placeholder, and every picture there is decoded. The area is the scroller's, measured by boxes, so a page that is
 * transparent or scaled at the moment counts the same.
 */
export function waitForPage(page: HTMLElement, scroller: HTMLElement): PageWait {
    let isCancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const isReady = async (): Promise<boolean> => {
        const area = toVisibleArea(scroller);

        if (listInside(page, LOADING, area).length > 0) return false;

        const images = listInside<HTMLImageElement>(page, 'img', area);

        await Promise.all(images.map(decoded));

        // Pictures that mounted while these decoded count too.
        return listInside(page, LOADING, area).length === 0 && listInside(page, 'img', area).length === images.length;
    };

    const ready = (async () => {
        while (!isCancelled) {
            if (await isReady()) return 'ready' as const;

            await nextFrame();
        }

        return new Promise<never>(() => undefined);
    })();

    const timeout = new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), READY_TIMEOUT_MS);
    });

    return {
        done: Promise.race([ready, timeout]).then((how) => {
            // Whichever side won, the other stops: a page whose placeholder never clears must not be polled every frame for good.
            isCancelled = true;
            clearTimeout(timer);

            return how;
        }),
        cancel() {
            isCancelled = true;
            clearTimeout(timer);
        },
    };
}
