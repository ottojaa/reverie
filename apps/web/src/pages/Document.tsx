import { StepArrows } from '@/components/document-viewer/StepArrows';
import { InsightPanel } from '@/components/document-viewer/insights/InsightPanel';
import type { ViewerProps } from '@/components/document-viewer/viewer-registry';
import { getViewerLoader } from '@/components/document-viewer/viewer-registry';
import { ViewerToolbar } from '@/components/document-viewer/ViewerToolbar';
import { LockedFolderNotice } from '@/components/folders/LockedFolderNotice';
import { useDocument } from '@/lib/api';
import { buildFileUrl } from '@/lib/commonhelpers';
import { useLockedFolderPrompt } from '@/lib/hooks/useLockedFolderPrompt';
import { useStepKeys } from '@/lib/stepping/useStepKeys';
import { useStepFrom, useStepping } from '@/lib/stepping/useStepping';
import { useDocumentStatus } from '@/lib/useDocumentStatus';
import { useParams } from '@tanstack/react-router';
import { FileWarning } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { Document } from '@reverie/shared';
import { type ComponentType, useCallback, useEffect, useRef, useState } from 'react';

/**
 * Dynamically imports the viewer component based on MIME type.
 * Avoids React.lazy + Suspense to prevent a flash of loading spinner
 * when navigating with cached document data.
 */
function useDynamicViewer(mimeType: string | undefined, filename?: string) {
    const [Viewer, setViewer] = useState<ComponentType<ViewerProps> | null>(null);

    useEffect(() => {
        if (!mimeType) {
            setViewer(null);

            return;
        }

        let cancelled = false;
        const loader = getViewerLoader(mimeType, filename);
        loader().then((mod) => {
            if (!cancelled) {
                setViewer(() => mod.default);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [mimeType, filename]);

    return Viewer;
}

/** How far the next document slides in from the side it was stepped to, and how long a step's cross-fade takes. */
const STEP_SLIDE_PX = 12;
const STEP_FADE_S = 0.15;

const STEP_VARIANTS = {
    enter: ({ direction, reduce }: StepMotion) => ({ opacity: 0, x: reduce ? 0 : direction * STEP_SLIDE_PX }),
    center: { opacity: 1, x: 0 },
    exit: { opacity: 0 },
};

interface StepMotion {
    /** 1 when stepping forward, -1 backward. */
    direction: 1 | -1;
    reduce: boolean;
}

interface DocumentViewProps {
    document: Document;
    canEdit: boolean;
    isEditMode: boolean;
    onToggleEdit: () => void;
}

/**
 * The document itself, in the viewer for its type. Everything it draws comes from its props, so while a step fades it out
 * it keeps showing the document it had, whatever the page has moved on to.
 */
function DocumentView({ document, canEdit, isEditMode, onToggleEdit }: DocumentViewProps) {
    const ViewerComponent = useDynamicViewer(document.mime_type, document.original_filename);
    const fileUrl = buildFileUrl(document.file_url);

    if (ViewerComponent && fileUrl) {
        return (
            <ViewerComponent
                document={document}
                fileUrl={fileUrl}
                isEditMode={canEdit ? isEditMode : undefined}
                onToggleEdit={canEdit ? onToggleEdit : undefined}
            />
        );
    }

    // Viewer chunk still loading — show nothing; entrance animation covers this brief gap
    if (fileUrl) return null;

    return (
        <div className="flex flex-1 items-center justify-center">
            <p className="text-sm text-muted-foreground">No preview available</p>
        </div>
    );
}

export function DocumentPage() {
    const { id } = useParams({ from: '/document/$id' });
    const { data: document, isLoading, error } = useDocument(id);
    const [isInsightsOpen, setIsInsightsOpen] = useState(false);
    // Edit mode belongs to the document it was turned on for: stepping on leaves it behind.
    const [editingId, setEditingId] = useState<string | null>(null);
    const isEditMode = editingId !== null && editingId === document?.id;
    const { isLocked, unlock } = useLockedFolderPrompt(error);
    const stepping = useStepping(id);
    const isStepEntry = useStepFrom() !== undefined;
    const reduceMotion = useReducedMotion() ?? false;
    useStepKeys(stepping, isEditMode || isInsightsOpen);

    // Which way the last step went, for the side the next document slides in from.
    const lastPosition = useRef(0);
    const position = stepping?.position ?? 0;
    const direction = position >= lastPosition.current ? 1 : -1;

    useEffect(() => {
        lastPosition.current = position;
    }, [position]);

    // Subscribe to real-time job status updates via websocket
    useDocumentStatus(document?.id);

    const toggleInsights = useCallback(() => setIsInsightsOpen((v) => !v), []);
    const documentId = document?.id ?? null;
    const toggleEdit = useCallback(() => {
        setEditingId((current) => (current === null && documentId !== null ? documentId : null));
        // The editor takes over the viewer — get the insight panel out of the way
        setIsInsightsOpen(false);
    }, [documentId]);

    const videoExtensions = ['mp4', 'mov', 'avi', 'webm', 'mkv', 'm4v'];
    const ext = document?.original_filename?.split('.').pop()?.toLowerCase() ?? '';
    const canEdit =
        (document?.mime_type?.startsWith('image/') ?? false) || (document?.mime_type?.startsWith('video/') ?? false) || videoExtensions.includes(ext);

    const fileUrl = document ? buildFileUrl(document.file_url) : null;

    // Loading state — only show on first load, not refetch
    if (isLoading) {
        return (
            <div className="relative flex h-full w-full items-center justify-center bg-background">
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="flex flex-col items-center gap-4">
                    <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    <p className="text-sm text-muted-foreground">Loading document...</p>
                </motion.div>
            </div>
        );
    }

    // Its folder is locked: the unlock prompt is already open, this is the fallback after a cancel
    if (isLocked) {
        return (
            <div className="flex h-full w-full items-center justify-center bg-background">
                <LockedFolderNotice onUnlock={unlock} />
            </div>
        );
    }

    // Error state
    if (error || !document) {
        return (
            <div className="flex h-full w-full items-center justify-center bg-background">
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center gap-4 text-center">
                    <div className="rounded-2xl bg-destructive/10 p-5">
                        <FileWarning className="size-10 text-destructive" />
                    </div>
                    <div>
                        <p className="text-sm font-medium text-foreground">Failed to load document</p>
                        <p className="mt-1 text-xs text-muted-foreground">{error instanceof Error ? error.message : 'Document not found'}</p>
                    </div>
                </motion.div>
            </div>
        );
    }

    return (
        <div className="relative flex h-full w-full flex-col overflow-hidden bg-background">
            {/* Toolbar overlay */}
            <ViewerToolbar
                document={document}
                fileUrl={fileUrl}
                isInsightsOpen={isInsightsOpen}
                onToggleInsights={toggleInsights}
                canEdit={canEdit}
                isEditMode={isEditMode}
                onToggleEdit={toggleEdit}
                counter={stepping ? { position: stepping.position, total: stepping.total } : null}
            />

            {/* Viewer area. While stepping, each document is its own keyed child: the one leaving fades out over the one arriving. */}
            <motion.div
                initial={{ scale: 0.995 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="group/step relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pt-14"
            >
                <AnimatePresence mode="popLayout" initial={false} custom={{ direction, reduce: reduceMotion } satisfies StepMotion}>
                    <motion.div
                        key={isStepEntry ? document.id : 'document'}
                        data-step-doc={document.id}
                        custom={{ direction, reduce: reduceMotion } satisfies StepMotion}
                        variants={STEP_VARIANTS}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{ duration: reduceMotion ? 0 : STEP_FADE_S, ease: 'easeOut' }}
                        className="flex min-h-0 min-w-0 flex-1 flex-col"
                    >
                        <DocumentView document={document} canEdit={canEdit} isEditMode={isEditMode} onToggleEdit={toggleEdit} />
                    </motion.div>
                </AnimatePresence>

                {/* Over a picture being cropped or a video being trimmed, one click would step away and drop the edit. */}
                {stepping && !isEditMode && <StepArrows stepping={stepping} documentId={document.id} />}
            </motion.div>

            {/* Insight panel overlay */}
            <InsightPanel document={document} isOpen={isInsightsOpen} onClose={() => setIsInsightsOpen(false)} />
        </div>
    );
}
