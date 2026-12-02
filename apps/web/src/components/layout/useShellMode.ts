import { useMediaQuery } from '@/lib/hooks/useMediaQuery';

/**
 * How the frame is laid out at this window width:
 * - wide (1024px and up): sidebar | content | details, all three resizable panels;
 * - mid (768 to 1023px): sidebar | content panels, details pane as an overlay;
 * - narrow (under 768px): the content alone, sidebar as a drawer, details pane as an overlay.
 */
export type ShellMode = 'wide' | 'mid' | 'narrow';

export function useShellMode(): ShellMode {
    const isWide = useMediaQuery('(min-width: 1024px)');
    const isMid = useMediaQuery('(min-width: 768px)');

    if (isWide) return 'wide';

    return isMid ? 'mid' : 'narrow';
}
