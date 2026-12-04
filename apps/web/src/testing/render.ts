import type { QueryClient } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';
import { getCurrentTest } from 'vitest/suite';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom lacks these, and Radix and cmdk call them.
class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
}

globalThis.ResizeObserver ??= ResizeObserverStub;

Element.prototype.scrollIntoView ??= () => {};

Element.prototype.hasPointerCapture ??= () => false;

/** Mounts a component into the page for a test. Dialogs and popovers render into `document.body`, so query there. */
export function mount(element: ReactNode) {
    const container = document.createElement('div');

    document.body.append(container);

    const root = createRoot(container);
    const render = (next: ReactNode) => act(() => root.render(next));

    render(element);

    return {
        render,
        unmount() {
            act(() => root.unmount());
            container.remove();
        },
    };
}

/**
 * Lets pending promises, one turn of zero-delay timers and the renders they cause finish. It takes no time on purpose:
 * a wait of N milliseconds is a guess about how fast the machine is. To wait for something to happen, use `waitFor`.
 */
export function settle() {
    // Under fake timers a real zero-delay timer never fires, so the clock is moved by nothing instead.
    if (vi.isFakeTimers()) {
        return act(async () => {
            await vi.advanceTimersByTimeAsync(0);
        });
    }

    return act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

/**
 * Waits until `check` stops throwing and gives back what it returned, so a test can wait for what it expects to see
 * (the dialog drawn, the request sent) rather than for a time. It fails only if that never happens: its deadline is
 * the test's own timeout, less a margin so the failure shows the last thing `check` threw rather than a bare timeout.
 * Fake timers are advanced while it waits. To prove something did NOT happen, first wait for what shows the work
 * finished, then assert the absence: a negative checked on the first try would pass before anything had run.
 */
export async function waitFor<T>(check: () => T | Promise<T>): Promise<T> {
    const flags = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const wasActEnvironment = flags.IS_REACT_ACT_ENVIRONMENT;
    const timeout = Math.max(1000, (getCurrentTest()?.timeout ?? 5000) - 500);

    // Outside act, React renders on its own scheduler while this polls; act would hold the renders back until it ended.
    flags.IS_REACT_ACT_ENVIRONMENT = false;

    try {
        return await vi.waitFor(check, { timeout, interval: 1 });
    } finally {
        flags.IS_REACT_ACT_ENVIRONMENT = wasActEnvironment;
        await settle();
    }
}

/**
 * Waits until the query client has nothing fetching and no mutation running, then lets the renders they caused finish.
 * The anchor for "the data has arrived" when a test goes on to assert an absence, or has no single thing to wait for.
 * Call it after the action that starts the work (the mount is one): with nothing started yet it returns at once.
 */
export async function waitForIdle(client: QueryClient) {
    await waitFor(() => {
        if (client.isFetching() + client.isMutating() > 0) throw new Error('Queries are still running');
    });
}

/** A pointer press and click, which opens Radix menus, selects and popovers alike. */
export async function press(element: Element | null | undefined) {
    if (!element) throw new Error('Nothing to press');

    await act(async () => {
        element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
        (element as HTMLElement).click();
    });
    await settle();
}

export async function keyDown(element: Element | null | undefined, key: string) {
    if (!element) throw new Error('Nothing to type into');

    await act(async () => {
        element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
    await settle();
}

export async function typeInto(input: HTMLInputElement, value: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

/** The first element matching the selector whose text includes `text`. */
export function findByText(selector: string, text: string): HTMLElement | undefined {
    return Array.from(document.body.querySelectorAll<HTMLElement>(selector)).find((element) => element.textContent?.includes(text));
}
