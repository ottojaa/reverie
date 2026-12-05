import type { GridLayout } from '@/lib/browse/browse-layout';
import type { CardsRow } from '@/lib/browse/grid-rows';
import { playSwitchEntry, SWITCH_ID_ATTRIBUTE, type SwitchOrigins } from '@/lib/browse/grid-switch';
import type { Zoom } from '@/lib/browse/zoom/useZoom';
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { DocumentCard } from './DocumentCard';
import { DocumentTile } from './DocumentTile';

/** Tiles narrower than this are drawn compact (a small play glyph, a thin selection ring), as the drawing does at 12 and 16 columns. */
const COMPACT_TILE_SIDE = 120;

interface DocumentGridRowProps {
    row: CardsRow;
    layout: GridLayout;
    /** Cells per row in Cards (the last row is padded to this); unused by the tile layouts. */
    columns: number;
    /** Side of a square tile in the Grid layout. */
    tileSide: number;
    /** How the Cards layout draws a card: with its details, its name only, or as a square picture (the tile). */
    look?: 'details' | 'name' | 'picture';
    /** Picks the picture size by the width of the box it fills; without it every picture is the largest. */
    zoom?: Zoom | undefined;
    /** Width of one card in the Cards layout. */
    cellWidth: number;
    getOrderedIds: () => readonly string[];
    pulsingIds: Set<string>;
    onPulseComplete: (id: string) => void;
    /** Set while a layout switch is under way: where each picture was, so the cells mounting now glide in from there. */
    switchOrigins: SwitchOrigins | undefined;
    style: CSSProperties;
}

interface GridCellProps {
    documentId: string;
    switchOrigins: SwitchOrigins | undefined;
    style?: CSSProperties;
    children: ReactNode;
}

/** The box a card or tile sits in. When it mounts during a layout switch it plays in from where that picture was. */
function GridCell({ documentId, switchOrigins, style, children }: GridCellProps) {
    const cellRef = useRef<HTMLDivElement>(null);
    // What was on screen when this cell mounted; later renders of the same cell never replay it.
    const mountOrigins = useRef(switchOrigins);
    const hasPlayed = useRef(false);

    useLayoutEffect(() => {
        const cell = cellRef.current;

        if (!cell || !mountOrigins.current || hasPlayed.current) return;

        hasPlayed.current = true;
        playSwitchEntry(cell, mountOrigins.current.get(documentId));
    }, [documentId]);

    return (
        <div ref={cellRef} {...{ [SWITCH_ID_ATTRIBUTE]: documentId }} className="shrink-0" style={style}>
            {children}
        </div>
    );
}

/** One virtualized row of pictures: equal cards, square tiles, or tiles of fixed widths (Justified). */
export function DocumentGridRow({
    row,
    layout,
    columns,
    tileSide,
    look = 'details',
    zoom,
    cellWidth,
    getOrderedIds,
    pulsingIds,
    onPulseComplete,
    switchOrigins,
    style,
}: DocumentGridRowProps) {
    if (layout !== 'cards' || look === 'picture') {
        return (
            <div className="absolute left-0 right-0 flex" style={style}>
                {row.documents.map((doc, i) => {
                    const width = row.widths?.[i] ?? tileSide;
                    const height = row.height ?? tileSide;

                    return (
                        <GridCell key={doc.id} documentId={doc.id} switchOrigins={switchOrigins} style={{ width, height }}>
                            <DocumentTile
                                document={doc}
                                getOrderedIds={getOrderedIds}
                                width={width}
                                height={height}
                                thumbnailSize={zoom?.thumbnail(width)}
                                isCompact={zoom !== undefined && Math.min(width, height) < COMPACT_TILE_SIDE}
                                shouldPulse={pulsingIds.has(doc.id)}
                                onPulseComplete={onPulseComplete}
                            />
                        </GridCell>
                    );
                })}
            </div>
        );
    }

    return (
        <div className="absolute left-0 right-0 flex" style={style}>
            {row.documents.map((doc) => (
                <GridCell key={doc.id} documentId={doc.id} switchOrigins={switchOrigins} style={{ flex: `1 1 0%`, minWidth: 0 }}>
                    <DocumentCard
                        document={doc}
                        getOrderedIds={getOrderedIds}
                        look={look}
                        thumbnailSize={zoom?.thumbnail(cellWidth)}
                        shouldPulse={pulsingIds.has(doc.id)}
                        onPulseComplete={() => onPulseComplete(doc.id)}
                    />
                </GridCell>
            ))}
            {/* Fill empty slots in the last row to maintain consistent card widths */}
            {row.documents.length < columns &&
                Array.from({ length: columns - row.documents.length }).map((_, i) => <div key={`empty-${i}`} style={{ flex: `1 1 0%`, minWidth: 0 }} />)}
        </div>
    );
}
