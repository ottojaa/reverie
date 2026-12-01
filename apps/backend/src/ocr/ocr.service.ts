import type { ProcessingLane } from '@reverie/shared';
import { env } from '../config/env';
import { db } from '../db/kysely';
import type { Document } from '../db/schema';
import { assertFitsInMemory, getStorageService } from '../services/storage.service';
import { classifyNonTextImage, detectScreenshot } from './category-classifier';
import { extractExifMetadata } from './exif-extractor';
import { getImageMetadata, getImageSize, isProcessableImage, preprocessImage, validateImageForOcr } from './image-preprocessor';
import { handleNonImageFile } from './non-image-file';
import { saveOcrResult } from './ocr-store';
import { recognizeText as recognizeWithPaddleOcr } from './paddleocr.client';
import { recognizeText as recognizeWithTesseract, terminateWorker } from './tesseract.client';
import { detectTextPresence, shouldFlagForReview, shouldSkipLlmProcessing } from './text-detector';
import { logOcrTimings } from './timings';
import type { DocumentCategory, OcrOutput, OcrProcessingResult } from './types';

/**
 * OCR Service
 *
 * Main orchestration for OCR processing:
 * 1. Load and validate image
 * 2. Preprocess for optimal OCR
 * 3. Run text extraction (PaddleOCR or Tesseract)
 * 4. Detect if meaningful text exists
 * 5. Classify non-text images (text classification deferred to LLM)
 * 6. Store results with engine provenance
 */

export interface ProcessDocumentOptions {
    /** Skip preprocessing (for already optimized images) */
    skipPreprocessing?: boolean | undefined;
    /** Force reprocessing even if already complete */
    forceReprocess?: boolean | undefined;
    /** Optional preloaded document from worker */
    document?: Document | undefined;
    /** The lane whose queue runs this OCR; it picks PaddleOCR's settings. Defaults to normal. */
    lane?: ProcessingLane | undefined;
}

/**
 * Run OCR on an image buffer using the configured engine
 */
async function runOcr(imageBuffer: Buffer, lane: ProcessingLane | undefined): Promise<OcrOutput> {
    if (env.OCR_ENGINE === 'paddleocr') {
        return recognizeWithPaddleOcr(imageBuffer, lane);
    }

    return recognizeWithTesseract(imageBuffer);
}

/**
 * Process a document for OCR
 */
export async function processDocument(documentId: string, options: ProcessDocumentOptions = {}): Promise<OcrProcessingResult> {
    const totalStart = Date.now();
    const timings: Record<string, number> = {};
    const storageService = getStorageService();

    const fetchStart = Date.now();
    // 1. Fetch document from DB
    const document = options.document ?? (await db.selectFrom('documents').selectAll().where('id', '=', documentId).executeTakeFirst());
    timings.fetchDocumentMs = Date.now() - fetchStart;

    if (!document) {
        throw new Error(`Document ${documentId} not found`);
    }

    // Check if already processed (unless forcing reprocess)
    if (document.ocr_status === 'complete' && !options.forceReprocess) {
        const existing = await db.selectFrom('ocr_results').selectAll().where('document_id', '=', documentId).executeTakeFirst();

        if (existing) {
            return {
                rawText: existing.raw_text,
                confidenceScore: existing.confidence_score ?? 0,
                textDensity: existing.text_density ?? 0,
                hasMeaningfulText: existing.has_meaningful_text ?? true,
                category: (document.document_category as DocumentCategory) ?? 'other',
                needsReview: false,
                ocrEngine: existing.ocr_engine ?? 'unknown',
            };
        }
    }

    // 2. Check if file type is processable
    if (!isProcessableImage(document.mime_type)) {
        return handleNonImageFile(documentId, document, options.lane);
    }

    // 3. Load image from storage
    assertFitsInMemory(document.size_bytes, 'run OCR on');

    const readFileStart = Date.now();
    const imageBuffer = await storageService.getFile(document.file_path);
    timings.readFileMs = Date.now() - readFileStart;

    // Decode image metadata once and reuse across validation/sizing/preprocessing
    const metadataStart = Date.now();
    const imageMetadata = await getImageMetadata(imageBuffer);
    timings.imageMetadataMs = Date.now() - metadataStart;

    // 4. Validate image
    const validation = await validateImageForOcr(imageBuffer, imageMetadata);

    if (!validation.valid) {
        throw new Error(validation.error);
    }

    // 5. Get image dimensions
    const imageSize = await getImageSize(imageBuffer, imageMetadata);

    // 6. Preprocess image for OCR + extract EXIF metadata in parallel
    const preprocessStart = Date.now();
    const [processedImage, exifMetadata] = await Promise.all([
        options.skipPreprocessing ? Promise.resolve(imageBuffer) : preprocessImage(imageBuffer, {}, imageMetadata),
        // An edited photo's shown file is the editor's rendering, which carries none of the camera's facts: they stay the
        // original's (the media read takes them from the original file). Decided here from the row, never by a caller.
        document.original_file_path === null ? extractExifMetadata(imageBuffer) : Promise.resolve(undefined),
    ]);
    timings.preprocessMs = Date.now() - preprocessStart;

    // 7. Run OCR
    const ocrStart = Date.now();
    const ocrOutput = await runOcr(processedImage, options.lane);
    timings.ocrEngineMs = Date.now() - ocrStart;

    // 8. Detect if meaningful text exists
    const textDetection = detectTextPresence(ocrOutput, imageSize);

    // 9. Categorize. Screenshot detection runs first for every image regardless of text
    // (screenshots are full of UI text, so they'd otherwise skip the only screenshot-capable
    // classifier and get overwritten by the LLM, whose type enum has no visual categories).
    let category: DocumentCategory;

    if (detectScreenshot({ filename: document.original_filename, mimeType: document.mime_type, imageSize })) {
        category = 'screenshot';
    } else if (textDetection.hasMeaningfulText) {
        // LLM will classify later; set placeholder
        category = 'other';
    } else {
        category = classifyNonTextImage(imageSize, document.original_filename);
    }

    // 10. Determine if needs review
    const needsReview = shouldFlagForReview(textDetection.confidenceScore, textDetection.hasMeaningfulText);

    // 11. Build result
    const result: OcrProcessingResult = {
        rawText: ocrOutput.text,
        confidenceScore: textDetection.confidenceScore,
        textDensity: textDetection.textDensity,
        hasMeaningfulText: textDetection.hasMeaningfulText,
        category,
        needsReview,
        ocrEngine: ocrOutput.engine,
        exifMetadata,
    };

    // 12. Save to database
    const dbWriteStart = Date.now();
    await saveOcrResult(documentId, result);
    timings.dbWriteMs = Date.now() - dbWriteStart;
    timings.totalMs = Date.now() - totalStart;

    logOcrTimings(documentId, timings);

    return result;
}

/**
 * Check if a document should have LLM processing after OCR
 */
export function shouldQueueLlmJob(result: OcrProcessingResult): boolean {
    return !shouldSkipLlmProcessing(result.confidenceScore, result.hasMeaningfulText);
}

/**
 * Cleanup: Terminate Tesseract worker
 * Should be called on application shutdown
 */
export async function shutdownOcrService(): Promise<void> {
    await terminateWorker();
}

// Re-export types for convenience
export type { DocumentCategory, OcrProcessingResult };
