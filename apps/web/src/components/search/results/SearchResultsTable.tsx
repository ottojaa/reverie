import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { formatDate, formatFileSize, getThumbnailUrl } from '@/lib/commonhelpers';
import type { DocumentSearchResult } from '@reverie/shared';
import { Folder } from 'lucide-react';
import { memo } from 'react';
import { getCategoryIcon, getImmediateFolder, getKindLabel, isFilenameEcho } from '../searchResultFormat';

const MAX_ROW_TAGS = 2;

/** The columns of the search table, header included, so they line up: Name, Why it matched, Folder, Date. */
export const SEARCH_TABLE_COLUMNS = 'minmax(0, 3fr) minmax(0, 4fr) minmax(0, 2fr) 72px';

const markStyle = '[&_mark]:rounded-sm [&_mark]:bg-primary/20 [&_mark]:px-0.5 [&_mark]:text-primary';

export function SearchTableHeader() {
    return (
        <div
            className="grid items-center gap-3 px-3 pb-1 pt-2 text-[11px] font-medium text-muted-foreground"
            style={{ gridTemplateColumns: SEARCH_TABLE_COLUMNS }}
        >
            <span>Name</span>
            <span>Why it matched</span>
            <span>Folder</span>
            <span className="text-right">Date</span>
        </div>
    );
}

/** What matched: the snippet with its highlights, "Similar meaning" when no word is in the document, and the tags. */
function WhyItMatched({ result }: { result: DocumentSearchResult }) {
    const taught = new Set(result.taught_tags);
    // Taught labels first: they are the owner's own, so they shouldn't be crowded out of the two slots
    const tags = [...result.taught_tags, ...result.tags.filter((tag) => !taught.has(tag))].slice(0, MAX_ROW_TAGS);
    // The backend falls back to the filename as snippet: that is metadata, and earns a line only when it carries a highlight.
    const showSnippet = !!result.snippet && (!isFilenameEcho(result.snippet, result.filename) || result.snippet.includes('<mark>'));

    return (
        <div className="flex min-w-0 items-center gap-1.5">
            {result.match === 'meaning' && (
                <Chip variant="secondary" className="shrink-0" title="None of your words are in this document; it is close in meaning">
                    Similar meaning
                </Chip>
            )}
            {showSnippet && result.snippet && (
                <span className={`min-w-0 truncate text-xs text-muted-foreground ${markStyle}`} dangerouslySetInnerHTML={{ __html: result.snippet }} />
            )}
            {tags.map((tag) => (
                <Chip
                    key={tag}
                    variant={taught.has(tag) ? 'taught' : 'secondary'}
                    className="shrink-0"
                    title={taught.has(tag) ? 'Added by a taught label' : undefined}
                >
                    {tag}
                </Chip>
            ))}
        </div>
    );
}

function NameCell({ result }: { result: DocumentSearchResult }) {
    const Icon = getCategoryIcon(result.category, result.mime_type);
    const thumbnailUrl = getThumbnailUrl(result, 'sm');

    return (
        <div className="flex min-w-0 items-center gap-2.5">
            {thumbnailUrl ? (
                <img src={thumbnailUrl} alt="" className="size-8 shrink-0 rounded bg-muted object-cover" />
            ) : (
                <div className="flex size-8 shrink-0 items-center justify-center rounded bg-muted">
                    <Icon className="size-4 text-muted-foreground" />
                </div>
            )}
            <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{result.display_name}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                    {getKindLabel(result.category, result.format)} · {formatFileSize(result.size_bytes)}
                </p>
            </div>
        </div>
    );
}

interface SearchTableRowProps {
    result: DocumentSearchResult;
    onClick: () => void;
    onFolderClick: (folderId: string) => void;
}

/** One document in the search table. */
export const SearchTableRow = memo(function SearchTableRow({ result, onClick, onFolderClick }: SearchTableRowProps) {
    const folder = getImmediateFolder(result.folder_path);
    const folderId = result.folder_id;
    const date = result.extracted_date ?? result.uploaded_at;

    return (
        <Button
            type="button"
            variant="ghost"
            onClick={onClick}
            style={{ gridTemplateColumns: SEARCH_TABLE_COLUMNS }}
            className="grid h-auto w-full items-center justify-start gap-3 rounded-lg px-3 py-1.5 text-left font-normal hover:bg-secondary/60 dark:hover:bg-secondary/60"
        >
            <NameCell result={result} />
            <WhyItMatched result={result} />
            <span
                title={result.folder_path ?? undefined}
                onClick={
                    folderId
                        ? (e) => {
                              e.stopPropagation();
                              onFolderClick(folderId);
                          }
                        : undefined
                }
                className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
                {folder && <Folder className="size-3 shrink-0" />}
                <span className="truncate">{folder}</span>
            </span>
            <span className="text-right text-xs tabular-nums text-muted-foreground">{formatDate(date)}</span>
        </Button>
    );
});
