import { useReplaceDocumentFile, useUpdateDocument } from '@/lib/api';
import {
    applyTransforms,
    blobToFile,
    computeRotatedDimensions,
    getBasename,
    getCopyFilename,
    getExtension,
    getOutputFormat,
    loadImage,
    percentCropToPixelCrop,
} from '@/lib/image-editor';
import { uploadFile } from '@/lib/upload/uploadApi';
import type { Document } from '@reverie/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState, type RefObject } from 'react';
import type { Crop, PercentCrop } from 'react-image-crop';
import { toast } from 'sonner';
import type { ImageEditorState } from '../ImageEditorPanel';

function validateCrop(percentCrop: PercentCrop | null, displayImageSize: { width: number; height: number } | null, fileUrl: string | null): boolean {
    if (!percentCrop || !fileUrl || !displayImageSize || percentCrop.width <= 0 || percentCrop.height <= 0) {
        toast.error('Please adjust the crop area');

        return false;
    }

    return true;
}

async function buildSaveFile(fileUrl: string, percentCrop: PercentCrop, editorState: ImageEditorState, document: Document, mimeType: string): Promise<File> {
    // Percent crop is resolution-independent; map to full-res rotated output (preview may be downscaled).
    const img = await loadImage(fileUrl);
    const { width: rw, height: rh } = computeRotatedDimensions(img.naturalWidth, img.naturalHeight, editorState.rotation);
    const cropArea = percentCropToPixelCrop(percentCrop, rw, rh);

    const blob = await applyTransforms(fileUrl, cropArea, editorState.rotation, editorState.flipH, editorState.flipV, mimeType, editorState.quality);

    const ext = getExtension(document.original_filename);
    const baseName = editorState.renameValue.trim() || getBasename(document.original_filename);
    const currentFilename = ext ? `${baseName}${ext}` : baseName;
    const filename = editorState.saveAsCopy ? getCopyFilename(currentFilename) : currentFilename;

    return blobToFile(blob, filename, mimeType);
}

function getPercentCrop(crop: Crop | undefined): PercentCrop | null {
    if (!crop) return null;

    if (crop.unit === '%') return crop as PercentCrop;

    return null;
}

export function useImageSave(
    document: Document,
    fileUrl: string,
    completedPercentCropRef: RefObject<PercentCrop | null>,
    crop: Crop | undefined,
    displayImageSize: { width: number; height: number } | null,
    chosenState: ImageEditorState,
    onToggleEdit?: () => void,
) {
    // A photo edited on the phone is never replaced in place: its saved file is the phone's rendition of the original.
    const editorState = document.is_edited && !chosenState.saveAsCopy ? { ...chosenState, saveAsCopy: true } : chosenState;
    const [isSaving, setIsSaving] = useState(false);
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const updateDocument = useUpdateDocument();
    const replaceDocumentFile = useReplaceDocumentFile();

    const handleSave = useCallback(async () => {
        const percentCrop = completedPercentCropRef.current ?? getPercentCrop(crop);

        if (!validateCrop(percentCrop, displayImageSize, fileUrl)) return;

        if (!percentCrop || !displayImageSize) return;

        const { mimeType } = getOutputFormat(document.original_filename);
        const ext = getExtension(document.original_filename);
        const baseName = editorState.renameValue.trim() || getBasename(document.original_filename);
        const currentFilename = ext ? `${baseName}${ext}` : baseName;

        setIsSaving(true);

        try {
            const file = await buildSaveFile(fileUrl, percentCrop, editorState, document, mimeType);

            if (editorState.saveAsCopy) {
                // The copy goes beside the original: into its folder, or to the top level.
                const uploadRes = await uploadFile(file, {
                    ...(document.folder_id && { folderId: document.folder_id }),
                    sessionId: crypto.randomUUID(),
                    conflictStrategy: 'keep_both',
                    copyMetadataFromDocumentId: document.id,
                });

                queryClient.invalidateQueries({ queryKey: ['documents'] });
                queryClient.invalidateQueries({ queryKey: ['sections', 'tree'] });
                toast.success('Saved as copy');
                onToggleEdit?.();
                setIsSaving(false);

                const newDoc = uploadRes.documents[0];

                if (newDoc) navigate({ to: '/document/$id', params: { id: newDoc.id } });
            } else {
                saveInPlace(file, document, currentFilename, updateDocument, replaceDocumentFile, onToggleEdit, setIsSaving);
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to save image');
            setIsSaving(false);
        }
    }, [
        fileUrl,
        document,
        editorState,
        crop,
        displayImageSize,
        onToggleEdit,
        navigate,
        queryClient,
        replaceDocumentFile,
        updateDocument,
        completedPercentCropRef,
    ]);

    return {
        handleSave,
        isSaving,
        replaceDocumentFile,
    };
}

function saveInPlace(
    file: File,
    document: Document,
    currentFilename: string,
    updateDocument: ReturnType<typeof useUpdateDocument>,
    replaceDocumentFile: ReturnType<typeof useReplaceDocumentFile>,
    onToggleEdit?: () => void,
    setIsSaving?: (v: boolean) => void,
): void {
    const done = () => {
        setIsSaving?.(false);
        toast.success('Saved');
        onToggleEdit?.();
    };

    const nameChanged = currentFilename !== document.original_filename;

    if (!nameChanged) {
        replaceDocumentFile.mutate({ documentId: document.id, file }, { onSuccess: done, onError: () => setIsSaving?.(false) });

        return;
    }

    updateDocument.mutate(
        { documentId: document.id, original_filename: currentFilename },
        {
            onSuccess: () => {
                replaceDocumentFile.mutate({ documentId: document.id, file }, { onSuccess: done, onError: () => setIsSaving?.(false) });
            },
            onError: () => setIsSaving?.(false),
        },
    );
}
