import { describe, expect, it, vi } from 'vitest';

// The sections and actions pull in the API layer; only the lists matter here.
vi.mock('@/lib/api/taught-labels', () => ({ useRemoveLabelMatch: () => ({}) }));
vi.mock('@/lib/api/users', () => ({ useUser: () => ({}) }));
vi.mock('@/lib/api/documents', () => ({ useDeleteDocuments: () => ({}) }));

const { BATCH_ACTIONS, DOCUMENT_ACTIONS, DOCUMENT_SECTIONS, FOLDER_SECTIONS } = await import('./registry');

const names = (list: { name: string }[]) => list.map((entry) => entry.name);

describe('details registry', () => {
    it('lists the document sections in reading order', () => {
        expect(names(DOCUMENT_SECTIONS)).toEqual([
            'SummarySection',
            'MentionsSection',
            'TopicsSection',
            'TaughtLabelsSection',
            'FileFactsSection',
            'MediaFactsSection',
            'ProcessingSection',
        ]);
    });

    it('offers a batch only the actions that apply to several documents', () => {
        expect(names(BATCH_ACTIONS)).toEqual(['DownloadAction', 'TeachLabelAction', 'TrashAction']);
        expect(names(DOCUMENT_ACTIONS)).toContain('SimilarImagesAction');
    });

    it('has folder sections', () => {
        expect(names(FOLDER_SECTIONS)).toEqual(['FolderSummarySection', 'FolderCountsSection']);
    });
});
