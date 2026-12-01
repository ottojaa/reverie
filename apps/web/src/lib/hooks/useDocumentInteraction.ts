import { buildDownloadUrl, buildFileUrl } from '@/lib/commonhelpers';
import { useConfirmedDelete } from '@/lib/hooks/useConfirmedDelete';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useLongPress } from '@/lib/hooks/useLongPress';
import { useSelectionOptional } from '@/lib/selection';
import { useDraggable } from '@dnd-kit/core';
import { toDownloadName, type Document } from '@reverie/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useRef } from 'react';

const DOUBLE_TAP_MS = 400;
const LONG_PRESS_MS = 450;

interface UseDocumentInteractionOptions {
    document: Document;
    orderedIds?: string[] | undefined;
}

/**
 * Encapsulates all interaction logic for a document card:
 * selection, navigation, drag, long-press, context-menu delete.
 */
export function useDocumentInteraction({ document, orderedIds = [] }: UseDocumentInteractionOptions) {
    const selection = useSelectionOptional();
    const deleteWithConfirm = useConfirmedDelete();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const isMobile = useIsMobile();

    const lastTapRef = useRef<{ id: string; time: number } | null>(null);
    const longPressFiredRef = useRef(false);

    const isSelected = selection?.isSelected(document.id) ?? false;
    const selectedIds = selection?.selectedIds ?? new Set<string>();
    const inSelectionMode = selectedIds.size > 0;

    // --- Navigation ---

    const navigateToDocument = useCallback(() => {
        queryClient.setQueryData(['document', document.id], document);
        queryClient.invalidateQueries({ queryKey: ['document', document.id] });
        navigate({ to: '/document/$id', params: { id: document.id } });
    }, [queryClient, document, navigate]);

    /** Returns true if this tap was the second of a double-tap. */
    const isDoubleTap = useCallback(() => {
        const now = Date.now();
        const prev = lastTapRef.current;

        if (prev?.id === document.id && now - prev.time < DOUBLE_TAP_MS) {
            lastTapRef.current = null;

            return true;
        }

        lastTapRef.current = { id: document.id, time: now };

        return false;
    }, [document.id]);

    // --- Long press (mobile) ---

    const handleLongPress = useCallback(() => {
        longPressFiredRef.current = true;
        selection?.toggle(document.id);
    }, [document.id, selection]);

    const longPressHandlers = useLongPress(handleLongPress, {
        threshold: LONG_PRESS_MS,
        enabled: isMobile,
    });

    /** A long press ends without a click, so the next press must not be taken for its release. */
    const forgetLongPress = () => {
        longPressFiredRef.current = false;
    };

    // --- Drag ---

    const documentIds = isSelected ? Array.from(selectedIds) : [document.id];

    const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
        id: `doc-${document.id}`,
        data: { type: 'documents' as const, documentIds },
        disabled: isMobile,
    });

    // --- Click handler ---

    const handleClick = (e: React.MouseEvent) => {
        const handleMobileClick = () => {
            e.preventDefault();
            e.stopPropagation();

            if (longPressFiredRef.current) {
                longPressFiredRef.current = false;

                return;
            }

            if (inSelectionMode) {
                selection?.toggle(document.id);

                return;
            }

            // Single tap navigates; long-press selects
            navigateToDocument();
        };

        const handleDesktopClick = () => {
            e.preventDefault();
            e.stopPropagation();

            if (e.shiftKey && selection) {
                const anchor = selection.anchorId;

                if (anchor != null && orderedIds.length > 0) {
                    selection.selectRange(anchor, document.id, orderedIds);
                } else {
                    selection.selectOnly(document.id);
                }

                return;
            }

            if ((e.metaKey || e.ctrlKey) && selection) {
                selection.toggle(document.id);

                return;
            }

            // Simple click: double-tap detection, then select
            if (isDoubleTap()) {
                e.stopPropagation();
                navigateToDocument();

                return;
            }

            selection?.selectOnly(document.id);

            return;
        };

        if (isMobile) {
            handleMobileClick();
        } else {
            handleDesktopClick();
        }
    };

    const handleDoubleClick = (e: React.MouseEvent) => {
        e.preventDefault();
        navigateToDocument();
    };

    // --- Keyboard ---

    /** Enter opens and Space selects. Neither goes further up, where the drag sensor would start a keyboard drag. */
    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;

        e.stopPropagation();

        // A modified key is left to the browser, whose click then acts like the same modified mouse click.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

        e.preventDefault();

        if (e.repeat) return;

        if (e.key === ' ') {
            selection?.toggle(document.id);

            return;
        }

        navigateToDocument();
    };

    // --- Delete ---

    const handleDelete = () => deleteWithConfirm(documentIds);

    // --- Download ---

    const handleDownload = () => {
        const fileUrl = buildFileUrl(document.file_url);

        if (!fileUrl) return;

        // Download flag on the signed URL → server responds with Content-Disposition: attachment
        const a = window.document.createElement('a');
        a.href = buildDownloadUrl(fileUrl, toDownloadName(document));
        a.rel = 'noopener';
        a.click();
    };

    return {
        // State
        isSelected,
        isDragging,
        isMobile,
        // Handlers
        handleClick,
        handleDoubleClick,
        handleKeyDown,
        handleOpen: navigateToDocument,
        handleDelete,
        handleDownload,
        // Selection-aware target ids: the whole selection when this card is selected, else just this doc
        targetIds: documentIds,
        // Drag props (spread onto DOM element)
        dragRef: setNodeRef,
        dragAttributes: attributes,
        // A press is a long press (select) on touch screens and the start of a drag elsewhere. Both claim
        // `onMouseDown` and `onTouchStart`, so an element can only be given one set.
        gestureHandlers: isMobile ? { ...longPressHandlers, onPointerDown: forgetLongPress } : listeners,
    };
}
