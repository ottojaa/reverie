import type { Document, FolderWithChildren } from '@reverie/shared';
import type { ComponentType } from 'react';
import { DownloadAction } from './actions/DownloadAction';
import { SimilarImagesAction } from './actions/SimilarImagesAction';
import { TeachLabelAction } from './actions/TeachLabelAction';
import { TrashAction } from './actions/TrashAction';
import { FolderCountsSection } from './sections/FolderCountsSection';
import { FolderSummarySection } from './sections/FolderSummarySection';
import { FileFactsSection } from './sections/FileFactsSection';
import { MediaFactsSection } from './sections/MediaFactsSection';
import { MentionsSection } from './sections/MentionsSection';
import { ProcessingSection } from './sections/ProcessingSection';
import { SummarySection } from './sections/SummarySection';
import { TaughtLabelsSection } from './sections/TaughtLabelsSection';
import { TopicsSection } from './sections/TopicsSection';

export interface DocumentSectionProps {
    document: Document;
}

export interface DocumentActionProps {
    /** The one open document, or the selection. */
    documents: Document[];
    /** Where they come from: the viewer route (one document) or the selection. */
    source: 'viewer' | 'selection';
}

export interface FolderSectionProps {
    folder: FolderWithChildren;
}

/**
 * What the pane shows, in order. Each entry is a component of its own file that draws nothing when it has nothing to
 * say, so a new fact or action is one file and one line here.
 */
export const DOCUMENT_SECTIONS: ComponentType<DocumentSectionProps>[] = [
    SummarySection,
    MentionsSection,
    TopicsSection,
    TaughtLabelsSection,
    FileFactsSection,
    MediaFactsSection,
    ProcessingSection,
];

/** The actions on one document. */
export const DOCUMENT_ACTIONS: ComponentType<DocumentActionProps>[] = [DownloadAction, TeachLabelAction, SimilarImagesAction, TrashAction];

/** The actions on several documents: the same components, which each decide what several means. */
export const BATCH_ACTIONS: ComponentType<DocumentActionProps>[] = [DownloadAction, TeachLabelAction, TrashAction];

/** What the pane shows for the folder you are in when nothing is selected. */
export const FOLDER_SECTIONS: ComponentType<FolderSectionProps>[] = [FolderSummarySection, FolderCountsSection];
