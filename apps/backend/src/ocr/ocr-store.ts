import { db } from '../db/kysely';
import type { OcrProcessingResult } from './types';

/**
 * Save OCR result to database
 */
export async function saveOcrResult(documentId: string, result: OcrProcessingResult): Promise<void> {
    // Upsert OCR result
    const existing = await db.selectFrom('ocr_results').select('id').where('document_id', '=', documentId).executeTakeFirst();

    if (existing) {
        await db
            .updateTable('ocr_results')
            .set({
                raw_text: result.rawText,
                confidence_score: result.confidenceScore,
                metadata: null, // Metadata now comes from LLM phase
                ocr_engine: result.ocrEngine,
            })
            .where('document_id', '=', documentId)
            .execute();
    } else {
        await db
            .insertInto('ocr_results')
            .values({
                document_id: documentId,
                raw_text: result.rawText,
                confidence_score: result.confidenceScore,
                metadata: null,
                ocr_engine: result.ocrEngine,
            })
            .execute();
    }

    // Update document
    await db
        .updateTable('documents')
        .set({
            ocr_status: 'complete',
            document_category: result.category,
        })
        .where('id', '=', documentId)
        .execute();
}
