import { describe, expect, it, vi } from 'vitest';
import type { Document, OcrResult } from '../db/schema';
import { isTextExtractable } from '../ocr/text-extractor';
import { checkLlmEligibility } from './eligibility';

vi.mock('../config/env', () => ({
    env: { LLM_ENABLED: true, LLM_PROCESS_CODE_FILES: false, LLM_MIN_OCR_CONFIDENCE: 30, LLM_MAX_INPUT_CHARS: 1000 },
}));

const OPENXML = 'application/vnd.openxmlformats-officedocument.';

const OFFICE_FILES = [
    { filename: 'a.doc', mime: 'application/msword' },
    { filename: 'a.docx', mime: OPENXML + 'wordprocessingml.document' },
    { filename: 'a.xls', mime: 'application/vnd.ms-excel' },
    { filename: 'a.xlsm', mime: 'application/vnd.ms-excel.sheet.macroEnabled.12' },
    { filename: 'a.xlsx', mime: OPENXML + 'spreadsheetml.sheet' },
    { filename: 'a.ppt', mime: 'application/vnd.ms-powerpoint' },
    { filename: 'a.pptx', mime: OPENXML + 'presentationml.presentation' },
    { filename: 'a.odt', mime: 'application/vnd.oasis.opendocument.text' },
    { filename: 'a.ods', mime: 'application/vnd.oasis.opendocument.spreadsheet' },
    { filename: 'a.odp', mime: 'application/vnd.oasis.opendocument.presentation' },
    { filename: 'a.rtf', mime: 'application/rtf' },
    { filename: 'a.docx', mime: 'application/octet-stream' },
];

const OTHER_FILES = [
    { filename: 'mail.msg', mime: 'application/vnd.ms-outlook' },
    { filename: 'font.eot', mime: 'application/vnd.ms-fontobject' },
    { filename: 'bundle.zip', mime: 'application/zip' },
];

function check(filename: string, mime: string, text: string, isPrivate = false) {
    const document = { mime_type: mime, original_filename: filename, deleted_at: null, has_meaningful_text: true } as Document;
    const ocr = { raw_text: text, confidence_score: 100 } as OcrResult;

    return checkLlmEligibility(document, ocr, { isPrivate, vision: true });
}

describe('AI step eligibility of Office documents', () => {
    it.each(OFFICE_FILES)('summarises the text of $filename ($mime)', ({ filename, mime }) => {
        expect(isTextExtractable(mime, filename)).toBe(true);
        expect(check(filename, mime, 'Some words')).toMatchObject({ eligible: true, processingType: 'text_summary' });
    });

    it('has nothing to summarise without text', () => {
        expect(check('a.docx', OPENXML + 'wordprocessingml.document', '')).toMatchObject({ eligible: false, reason: 'no_text_content' });
    });

    it('leaves a private one alone', () => {
        expect(check('a.doc', 'application/msword', 'Some words', true)).toMatchObject({ eligible: false, reason: 'private' });
    });

    it.each(OTHER_FILES)('does not take $filename for a document', ({ filename, mime }) => {
        expect(isTextExtractable(mime, filename)).toBe(false);
        expect(check(filename, mime, 'Some words')).toMatchObject({ eligible: false, reason: 'unsupported_file_type' });
    });
});
