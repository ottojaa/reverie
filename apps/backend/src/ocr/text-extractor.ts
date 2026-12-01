/**
 * Text extraction for plain-text files (TXT, MD, CSV).
 * PDF goes through PaddleOCR and Office documents through a PDF conversion; this module reads text-based formats only.
 */

import { isOfficeFile } from '../services/thumbnail-strategy';

const MAX_BUFFER_SIZE = 50 * 1024 * 1024; // 50MB

const TEXT_MIME_TYPES = new Set(['text/plain', 'text/markdown', 'text/csv']);

/** Whether the file's text can be read as it is. */
export function isPlainText(mimeType: string): boolean {
    return TEXT_MIME_TYPES.has(mimeType);
}

/**
 * Check if a file supports text extraction (PDF, Office document or plain text).
 */
export function isTextExtractable(mimeType: string, filename: string): boolean {
    if (mimeType === 'application/pdf') return true;

    return isPlainText(mimeType) || isOfficeFile(mimeType, filename);
}

/**
 * Extract text from a buffer (TXT/MD/CSV only).
 * PDF is handled by PaddleOCR.
 */
export async function extractTextFromBuffer(buffer: Buffer, mimeType: string): Promise<{ text: string }> {
    if (!TEXT_MIME_TYPES.has(mimeType)) {
        return { text: '' };
    }

    if (buffer.length > MAX_BUFFER_SIZE) {
        return { text: '' };
    }

    try {
        return { text: buffer.toString('utf-8') };
    } catch {
        return { text: '' };
    }
}

/**
 * Decode the head of a buffer as UTF-8 for a text-preview thumbnail. Unlike
 * extractTextFromBuffer this is MIME-independent — the caller has already decided the
 * file is text (source files often arrive as application/octet-stream) — and only reads
 * the first slice, since a preview never needs more than the first screenful of lines.
 */
export function decodeTextForPreview(buffer: Buffer, maxBytes = 128 * 1024): string {
    return buffer.subarray(0, maxBytes).toString('utf-8');
}
