/**
 * Pure geometry for keyboard focus and the drag box. A view describes where its items sit as rows of items, in the scroll
 * container's content coordinates; nothing here reads the DOM, so it works for rows that are not mounted.
 */

/** One thing the keyboard can stand on: a document, or a folded group that stands for all its members. */
export interface NavItem {
    key: string;
    /** The document ids this item stands for, in order (a group has several). */
    ids: string[];
    left: number;
    width: number;
}

export interface NavRow {
    top: number;
    height: number;
    items: NavItem[];
}

export interface NavLayout {
    rows: NavRow[];
    /** Every document id in the order a Shift range runs through them (a folded group's members once, however the list shows them). */
    order: string[];
}

export type NavMove = 'left' | 'right' | 'up' | 'down' | 'home' | 'end' | 'pageUp' | 'pageDown';

export interface NavPosition {
    row: number;
    col: number;
}

export interface MoveResult {
    key: string;
    /** The horizontal position vertical moves aim for; kept through short rows. */
    x: number;
    /** True when a vertical move wanted to leave the last row (the caller may load more). */
    hitEnd: boolean;
}

export interface Rect {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

const centreOf = (item: NavItem) => item.left + item.width / 2;

export function locate(layout: NavLayout, key: string): NavPosition | null {
    for (let row = 0; row < layout.rows.length; row++) {
        const col = layout.rows[row]!.items.findIndex((item) => item.key === key);

        if (col !== -1) return { row, col };
    }

    return null;
}

export function itemAt(layout: NavLayout, position: NavPosition): NavItem | null {
    return layout.rows[position.row]?.items[position.col] ?? null;
}

/** Every item in reading order. */
export function flatItems(layout: NavLayout): NavItem[] {
    return layout.rows.flatMap((row) => row.items);
}

/** In `row`, the item whose span holds `x`, else the one whose centre is nearest. */
function pickInRow(row: NavRow, x: number): NavItem | null {
    const inside = row.items.find((item) => x >= item.left && x < item.left + item.width);

    if (inside) return inside;

    let best: NavItem | null = null;

    for (const item of row.items) {
        if (!best || Math.abs(centreOf(item) - x) < Math.abs(centreOf(best) - x)) best = item;
    }

    return best;
}

function nonEmptyRowFrom(layout: NavLayout, start: number, step: 1 | -1): number | null {
    for (let row = start; row >= 0 && row < layout.rows.length; row += step) {
        if (layout.rows[row]!.items.length > 0) return row;
    }

    return null;
}

/**
 * Where `move` takes the keyboard from `fromKey`. `x` is the position vertical moves aim for (pass the last result's `x`
 * back in, so a short row does not make the column drift). Returns null when there is nowhere to go.
 */
export function moveFocus(layout: NavLayout, fromKey: string, move: NavMove, pageRows: number, x?: number): MoveResult | null {
    const from = locate(layout, fromKey);

    if (!from) return null;

    const row = layout.rows[from.row]!;
    const current = row.items[from.col]!;
    const aim = x ?? centreOf(current);

    if (move === 'left' || move === 'right') {
        const target = row.items[from.col + (move === 'right' ? 1 : -1)];

        return target ? { key: target.key, x: centreOf(target), hitEnd: false } : null;
    }

    if (move === 'home' || move === 'end') {
        const rowIndex = nonEmptyRowFrom(layout, move === 'home' ? 0 : layout.rows.length - 1, move === 'home' ? 1 : -1);
        const items = rowIndex === null ? [] : layout.rows[rowIndex]!.items;
        const target = move === 'home' ? items[0] : items[items.length - 1];

        return target ? { key: target.key, x: centreOf(target), hitEnd: false } : null;
    }

    const step = move === 'up' || move === 'pageUp' ? -1 : 1;
    const distance = move === 'up' || move === 'down' ? 1 : Math.max(1, pageRows);
    const wanted = from.row + step * distance;
    const clamped = Math.min(layout.rows.length - 1, Math.max(0, wanted));
    const rowIndex = nonEmptyRowFrom(layout, clamped, step === 1 ? -1 : 1) ?? nonEmptyRowFrom(layout, clamped, step === 1 ? 1 : -1);
    const target = rowIndex === null || rowIndex === from.row ? null : pickInRow(layout.rows[rowIndex]!, aim);

    if (!target) return { key: fromKey, x: aim, hitEnd: step === 1 && from.row === layout.rows.length - 1 };

    return { key: target.key, x: aim, hitEnd: step === 1 && wanted >= layout.rows.length };
}

/** The document ids of every item the rectangle touches, in reading order. */
export function hitItems(layout: NavLayout, rect: Rect): string[] {
    const hits: string[] = [];

    for (const row of layout.rows) {
        if (row.top >= rect.bottom) break;

        if (row.top + row.height <= rect.top) continue;

        for (const item of row.items) {
            if (item.left >= rect.right || item.left + item.width <= rect.left) continue;

            hits.push(...item.ids);
        }
    }

    return hits;
}

export interface Start {
    key: string;
    /** True when the user's own context (anchor, selection, the item the ring was last on) chose it; false when it is only the first item in view. */
    fromContext: boolean;
}

/**
 * Where the keyboard starts when no ring is showing: the anchor, else the first selected item, else the item the ring was
 * last on, else the first item in view.
 */
export function startKey(layout: NavLayout, anchorId: string | null, selected: ReadonlySet<string>, remembered: string | null, viewTop: number): Start | null {
    const items = flatItems(layout);
    const byAnchor = anchorId ? items.find((item) => item.ids.includes(anchorId)) : undefined;

    if (byAnchor) return { key: byAnchor.key, fromContext: true };

    const bySelection = selected.size > 0 ? items.find((item) => item.ids.some((id) => selected.has(id))) : undefined;

    if (bySelection) return { key: bySelection.key, fromContext: true };

    const byMemory = remembered ? items.find((item) => item.key === remembered) : undefined;

    if (byMemory) return { key: byMemory.key, fromContext: true };

    const inView = layout.rows.find((row) => row.items.length > 0 && row.top + row.height > viewTop);
    const first = (inView ?? layout.rows.find((row) => row.items.length > 0))?.items[0];

    return first ? { key: first.key, fromContext: false } : null;
}

/** `layout` moved by (dx, dy): a view measures its rows from its own element, the controller needs them from the page frame. */
export function shiftLayout(layout: NavLayout, dx: number, dy: number): NavLayout {
    return {
        order: layout.order,
        rows: layout.rows.map((row) => ({ ...row, top: row.top + dy, items: row.items.map((item) => ({ ...item, left: item.left + dx })) })),
    };
}

/** When the ring's item has gone (a delete, a layout switch), the key now at its old flat position, clamped; null for an empty list. */
export function keyAfterRemoval(layout: NavLayout, previousIndex: number): string | null {
    const items = flatItems(layout);

    return items[Math.min(previousIndex, items.length - 1)]?.key ?? null;
}

export function flatIndexOf(layout: NavLayout, key: string): number {
    return flatItems(layout).findIndex((item) => item.key === key);
}
