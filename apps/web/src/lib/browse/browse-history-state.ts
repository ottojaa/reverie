import type { StepFrom } from '../stepping/sources';
import type { BrowseKind } from './browse-kinds';

declare module '@tanstack/history' {
    // eslint-disable-next-line no-unused-vars -- declaration merging: the name must match the library's interface
    interface HistoryState {
        /** Set on the navigation from a dashboard card to its kind view: back then returns to the dashboard as it was. */
        fromBrowseDashboard?: boolean;
        /** Set on the entry of a folder opened from its parent's page: the filter it was opened with and where the parent was scrolled to. Up walks the history back. */
        diveFrom?: { kind: BrowseKind; parentScroll?: number | undefined };
        /** Set on the entry of a document opened from a list: which list, which history entry holds it and the document shown. Stepping reads it. */
        stepFrom?: StepFrom;
    }
}

export {};
