import { getFileTypeConfig } from '@/components/ui/FileTypeIcon';
import { dashboardCards, type KindCard } from '@/lib/browse/dashboard-cards';
import { kindTitle } from '@/lib/browse/browse-kinds';
import { fileTypeLabel } from '@/lib/browse/file-type-label';
import { formatFileSize } from '@/lib/commonhelpers';
import { cn } from '@/lib/utils';
import type { Document, DocumentSummaryResponse } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { DocumentThumbnail } from '../DocumentCard/DocumentThumbnail';

/** What a card's mosaic shows: three cells. */
const MOSAIC_CELLS = 3;

/** Narrower cells while three cards share a page under 900px, so the count and size beside the mosaic keep room. */
const CELL_WIDTH = 'w-7 @min-[900px]:w-10';

/** One column below the page's own 640px, then a column per card (a kind with nothing in it has no card). */
const COLUMNS: Record<number, string> = {
    1: '@min-[640px]:grid-cols-1',
    2: '@min-[640px]:grid-cols-2',
    3: '@min-[640px]:grid-cols-3',
};

interface LibraryKindCardsProps {
    /** The library's totals; undefined while they load (the row is held with blank cards so the page does not jump). */
    summary: DocumentSummaryResponse | undefined;
    photos: Document[];
    videos: Document[];
}

/** The Library's three kind cards in one row, each a small mosaic, the kind's name and totals, and a way into its view. */
export function LibraryKindCards({ summary, photos, videos }: LibraryKindCardsProps) {
    const cards = summary ? dashboardCards(summary) : [];

    return (
        <div className={cn('grid grid-cols-1 gap-4', COLUMNS[cards.length] ?? '@min-[640px]:grid-cols-3')}>
            {summary ? (
                cards.map((card) => <KindCardLink key={card.kind} card={card} documents={card.kind === 'image' ? photos : videos} />)
            ) : (
                <CardPlaceholders />
            )}
        </div>
    );
}

function CardPlaceholders() {
    return Array.from({ length: 3 }, (_, index) => <div key={index} className="h-22 animate-pulse rounded-xl bg-card" aria-hidden />);
}

function KindCardLink({ card, documents }: { card: KindCard; documents: Document[] }) {
    const title = kindTitle(card.kind);

    return (
        <Link
            to="."
            search={{ kind: card.kind }}
            state={{ fromBrowseDashboard: true }}
            preload={false}
            aria-label={`${title}, ${card.count} ${card.count === 1 ? 'item' : 'items'}`}
            className={cn(
                'group flex h-22 items-center gap-3.5 rounded-xl bg-card p-3 outline-none',
                'motion-safe:transition-[transform,box-shadow] motion-safe:duration-150 motion-safe:hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/10',
                'focus-visible:ring-2 focus-visible:ring-primary',
            )}
        >
            <div className="flex h-16 shrink-0 gap-[3px] overflow-hidden rounded-[5px]" aria-hidden>
                {card.kind === 'file' ? <TypeBadges types={card.topTypes} /> : <Thumbnails documents={documents} />}
            </div>
            <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold leading-5">{title}</div>
                <div className="truncate text-[13px] text-muted-foreground">
                    {card.count} · {formatFileSize(card.bytes)}
                </div>
            </div>
            <ChevronRight
                className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-150 group-hover:translate-x-0.5"
                aria-hidden
            />
        </Link>
    );
}

/** The newest few of a kind, as thumbnails; a cell with no picture yet is left a blank tile so the mosaic keeps its shape. */
function Thumbnails({ documents }: { documents: Document[] }) {
    return Array.from({ length: MOSAIC_CELLS }, (_, index) => {
        const document = documents[index];

        return (
            <div key={document?.id ?? `blank-${index}`} className={cn('h-full overflow-hidden bg-muted/60', CELL_WIDTH)}>
                {document && <DocumentThumbnail document={document} variant="tile" size="sm" showDuration={false} />}
            </div>
        );
    });
}

/** The Files card's cells: the library's most common file types, each on the tint of that type's badge. */
function TypeBadges({ types }: { types: KindCard['topTypes'] }) {
    return Array.from({ length: MOSAIC_CELLS }, (_, index) => {
        const ext = types[index]?.ext;

        if (!ext) return <div key={`blank-${index}`} className={cn('h-full bg-muted/60', CELL_WIDTH)} />;

        const config = getFileTypeConfig('', `x.${ext}`);

        return (
            <div
                key={ext}
                className={cn('flex h-full items-center justify-center font-mono text-[9px] font-semibold uppercase', CELL_WIDTH, config.bgColor, config.color)}
            >
                {fileTypeLabel('', `file.${ext}`)}
            </div>
        );
    });
}
