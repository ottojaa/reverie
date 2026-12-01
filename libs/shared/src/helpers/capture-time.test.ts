import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isUtcOnlyCapture, UTC_ONLY_OFFSET } from './capture-time.js';

// The Android port runs the same file (MediaFactsTest.kt)
const FIXTURE = new URL('../fixtures/capture-times.json', import.meta.url);

const { offsets } = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { offsets: { offset: string | null; utcOnly: boolean }[] };

describe('isUtcOnlyCapture', () => {
    it.each(offsets)('is $utcOnly for $offset', ({ offset, utcOnly }) => {
        expect(isUtcOnlyCapture(offset)).toBe(utcOnly);
    });

    it('is false for a response that carries no offset', () => {
        expect(isUtcOnlyCapture(undefined)).toBe(false);
    });

    it('is true for the marker the server writes', () => {
        expect(isUtcOnlyCapture(UTC_ONLY_OFFSET)).toBe(true);
    });
});
