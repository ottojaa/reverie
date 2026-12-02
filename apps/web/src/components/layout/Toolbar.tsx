import { SearchCommandPalette } from '@/components/search/SearchCommandPalette';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { useLocation, useRouter } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Menu, Moon, PanelRight, Search, Sun, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Breadcrumbs } from './Breadcrumbs';
import { ToolbarSlot } from './ToolbarSlot';

// Ghost's default hover is full-strength accent (indigo): far too loud for toolbar chrome
const quietHover = 'hover:bg-secondary hover:text-foreground dark:hover:bg-secondary';

interface ToolbarProps {
    /** Set only in a narrow window, where the sidebar is a drawer this opens. */
    onMenuClick: (() => void) | undefined;
    onUpload: () => void;
    isDetailsOpen: boolean;
    onToggleDetails: () => void;
    setSlotElement: (element: HTMLElement | null) => void;
}

function useSearchPalette() {
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                setIsOpen((prev) => !prev);
            }
        };

        document.addEventListener('keydown', handler);

        return () => document.removeEventListener('keydown', handler);
    }, []);

    return { isOpen, setIsOpen };
}

function SearchTrigger({ onOpen }: { onOpen: () => void }) {
    return (
        <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpen}
            className="min-w-0 justify-start gap-2 px-2.5 text-muted-foreground sm:w-56"
            aria-label="Search documents"
        >
            <Search className="size-4 shrink-0" />
            <span className="hidden truncate sm:inline">Search documents…</span>
            <kbd className="ml-auto hidden shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground md:inline-block">
                ⌘K
            </kbd>
        </Button>
    );
}

/** The bar over the content: history, breadcrumbs, search, the page's own controls, upload, theme, details. */
export function Toolbar({ onMenuClick, onUpload, isDetailsOpen, onToggleDetails, setSlotElement }: ToolbarProps) {
    const router = useRouter();
    const { pathname } = useLocation();
    const { isDark, setIsDark } = useTheme();
    const palette = useSearchPalette();
    const isSearchPage = pathname === '/search';

    return (
        <>
            <header data-keep-selection className="flex h-11 shrink-0 items-center gap-2 border-b bg-background px-3">
                {onMenuClick && (
                    <Button variant="ghost" size="icon-sm" className={quietHover} onClick={onMenuClick} aria-label="Open menu">
                        <Menu className="size-5" />
                    </Button>
                )}
                <div className="flex shrink-0 items-center">
                    <Button variant="ghost" size="icon-sm" className={quietHover} onClick={() => router.history.back()} aria-label="Back">
                        <ChevronLeft className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon-sm" className={quietHover} onClick={() => router.history.forward()} aria-label="Forward">
                        <ChevronRight className="size-4" />
                    </Button>
                </div>
                <div className="min-w-0 flex-1">
                    <Breadcrumbs />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                    {!isSearchPage && <SearchTrigger onOpen={() => palette.setIsOpen(true)} />}
                    <ToolbarSlot setElement={setSlotElement} />
                    <Button size="sm" onClick={onUpload} className="gap-1.5" aria-label="Upload">
                        <Upload className="size-4" />
                        <span className="hidden sm:inline">Upload</span>
                    </Button>
                    <Button variant="ghost" size="icon-sm" className={quietHover} onClick={() => setIsDark((d) => !d)} aria-label="Toggle theme">
                        {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        className={cn(quietHover, isDetailsOpen && 'bg-secondary text-foreground')}
                        onClick={onToggleDetails}
                        aria-label="Toggle details"
                        aria-pressed={isDetailsOpen}
                        title="Details (⌘I)"
                    >
                        <PanelRight className="size-4" />
                    </Button>
                </div>
            </header>
            <SearchCommandPalette open={palette.isOpen} onOpenChange={palette.setIsOpen} />
        </>
    );
}
