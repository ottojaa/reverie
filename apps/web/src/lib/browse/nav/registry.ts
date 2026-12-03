import { shiftLayout, locate, type NavLayout } from './geometry.js';
import type { NavSpec } from './NavContext.js';

/** The lists on a page, as the page's one layout in the scroll container's content coordinates. */
export interface NavSnapshot {
    layout: NavLayout;
    /** Scrolls the row holding `key` into view. */
    reveal: (key: string) => void;
    /** Opens the item `key`; false when no list has it. */
    open: (key: string) => boolean;
}

export interface NavRegistry {
    register: (id: string, spec: NavSpec) => () => void;
    snapshot: (scroller: HTMLElement) => NavSnapshot;
}

export function createNavRegistry(): NavRegistry {
    const specs = new Map<string, NavSpec>();

    return {
        register(id, spec) {
            specs.set(id, spec);

            return () => {
                if (specs.get(id) === spec) specs.delete(id);
            };
        },
        snapshot(scroller) {
            const bounds = scroller.getBoundingClientRect();
            const lists = Array.from(specs.values())
                .flatMap((spec) => {
                    const element = spec.getElement();

                    if (!element) return [];

                    const rect = element.getBoundingClientRect();
                    const dx = rect.left - bounds.left - scroller.clientLeft + scroller.scrollLeft;
                    const dy = rect.top - bounds.top - scroller.clientTop + scroller.scrollTop;

                    return [{ spec, top: dy, layout: shiftLayout(spec.getLayout(), dx, dy) }];
                })
                .sort((a, b) => a.top - b.top);

            return {
                layout: { rows: lists.flatMap((list) => list.layout.rows), order: lists.flatMap((list) => list.layout.order) },
                reveal(key) {
                    for (const list of lists) {
                        const at = locate(list.layout, key);

                        if (at) return list.spec.reveal(at.row);
                    }
                },
                open(key) {
                    const list = lists.find((candidate) => locate(candidate.layout, key));

                    list?.spec.open(key);

                    return list !== undefined;
                },
            };
        },
    };
}
