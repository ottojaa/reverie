import { useEffect } from 'react';

function isTyping(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;

    return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

interface ShellShortcuts {
    toggleDetails: () => void;
    upload: () => void;
}

/** ⌘/Ctrl+I toggles the details pane (not while typing); ⌘/Ctrl+U opens the upload picker. */
export function useShellShortcuts({ toggleDetails, upload }: ShellShortcuts): void {
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;

            const key = e.key.toLowerCase();

            if (key === 'u') {
                e.preventDefault();
                upload();
            }

            if (key === 'i' && !isTyping(e.target)) {
                e.preventDefault();
                toggleDetails();
            }
        };

        document.addEventListener('keydown', handler);

        return () => document.removeEventListener('keydown', handler);
    }, [toggleDetails, upload]);
}
