import type { ProcessingLane } from '@reverie/shared';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { env } from '../config/env';
import type { Document } from '../db/schema';
import { convertOfficeToPdf } from '../services/office-convert';
import { getStorageService, MAX_IN_MEMORY_FILE_BYTES } from '../services/storage.service';
import { saveOcrResult } from './ocr-store';
import { recognizeFromFilePath } from './paddleocr.client';
import { extractPdfTextLayer } from './pdf-text-layer';
import { extractTextFromBuffer, isPlainText, isTextExtractable } from './text-extractor';
import type { OcrProcessingResult } from './types';

/** The result with the text a file itself holds, which needs no recognition and so no doubt about it. */
function toExtractedResult(base: OcrProcessingResult, text: string, ocrEngine: 'text_extract' | 'office_text'): OcrProcessingResult {
    return { ...base, rawText: text, confidenceScore: 100, hasMeaningfulText: text.trim().length > 0, ocrEngine };
}

/** PDF: PaddleOCR only (skip when tesseract) */
async function readPdfText(pdf: Buffer, base: OcrProcessingResult, lane: ProcessingLane | undefined): Promise<OcrProcessingResult> {
    if (env.OCR_ENGINE !== 'paddleocr') return base;

    const tempDir = await mkdtemp(join(tmpdir(), 'reverie-pdf-'));
    const tempPath = join(tempDir, `input-${Date.now()}.pdf`);

    try {
        await writeFile(tempPath, pdf);
        const ocrOutput = await recognizeFromFilePath(tempPath, lane);

        return {
            ...base,
            rawText: ocrOutput.text,
            confidenceScore: ocrOutput.confidence,
            hasMeaningfulText: ocrOutput.text.trim().length > 0,
            ocrEngine: ocrOutput.engine ?? 'paddleocr',
        };
    } finally {
        await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
}

/**
 * An Office document is converted to PDF, and the text is read from that PDF's text layer here rather than by the OCR
 * runner: the runner recognises any page with little text from its picture, which would be most slides and small sheets,
 * although their exact text is right there. Only a document with no text at all (say, slides that are pictures) goes to
 * the runner, like a scanned PDF.
 */
async function readOfficeText(file: Buffer, filename: string, base: OcrProcessingResult, lane: ProcessingLane | undefined): Promise<OcrProcessingResult> {
    const pdf = await convertOfficeToPdf(file, filename);
    const text = await extractPdfTextLayer(pdf);

    if (!text) return readPdfText(pdf, base, lane);

    return toExtractedResult(base, text, 'office_text');
}

async function readFileText(document: Document, base: OcrProcessingResult, lane: ProcessingLane | undefined): Promise<OcrProcessingResult> {
    const file = await getStorageService().getFile(document.file_path);

    if (document.mime_type === 'application/pdf') return readPdfText(file, base, lane);

    if (!isPlainText(document.mime_type)) return readOfficeText(file, document.original_filename, base, lane);

    const { text } = await extractTextFromBuffer(file, document.mime_type);

    return toExtractedResult(base, text, 'text_extract');
}

/**
 * Handle non-image files: PDF (via PaddleOCR), Office documents (via a PDF conversion) or TXT/MD/CSV (direct extraction)
 */
export async function handleNonImageFile(documentId: string, document: Document, lane: ProcessingLane | undefined): Promise<OcrProcessingResult> {
    const base: OcrProcessingResult = {
        rawText: '',
        confidenceScore: 0,
        textDensity: 0,
        hasMeaningfulText: false,
        category: document.mime_type.startsWith('video/') ? 'video' : 'other',
        needsReview: false,
        ocrEngine: 'none',
    };
    // Text extraction needs the whole file in memory; skip files too big for that
    const isReadable = isTextExtractable(document.mime_type, document.original_filename) && Number(document.size_bytes) <= MAX_IN_MEMORY_FILE_BYTES;
    const result = isReadable ? await readFileText(document, base, lane) : base;

    await saveOcrResult(documentId, result);

    return result;
}
