import { useSelection } from '@/lib/selection';
import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

/** A selection belongs to the page it was made on: going to another page, or a folder, starts clean. */
export function useClearSelectionOnNavigate(): void {
    const { pathname } = useLocation();
    const { clear } = useSelection();

    useEffect(() => {
        clear();
    }, [pathname, clear]);
}
