import { describe, expect, it } from 'vitest';
import { countLines, fitName } from './fit-name';

// Every character is 10px wide, so a 100px line holds 10 characters.
const measure = (text: string) => text.length * 10;

describe('countLines', () => {
    it('wraps at spaces and hyphens, and breaks a word wider than a line', () => {
        expect(countLines('short', 100, measure)).toBe(1);
        expect(countLines('one two three', 100, measure)).toBe(2);
        expect(countLines('averyveryverylongword', 100, measure)).toBe(3);
        expect(countLines('aaaa-bbbb-cccc', 100, measure)).toBe(2);
    });
});

describe('fitName', () => {
    it('keeps a name that fits on one or two lines whole', () => {
        expect(fitName('notes.txt', 100, measure)).toBe('notes.txt');
        expect(fitName('summer day.jpg', 100, measure)).toBe('summer day.jpg');
    });

    // At 10 characters a line: "Screenshot" fills the first line, "2…(14).jpg" the second.
    it('cuts in the middle and keeps the end, so the extension and the trailing number show', () => {
        expect(fitName('Screenshot 2025-01-14 at 09.41.22 (14).jpg', 100, measure)).toBe('Screenshot 2…(14).jpg');
    });

    it('keeps the last digits before the extension of a name with no spaces', () => {
        expect(fitName('IMG_20250114_093000_BURST0042.jpg', 100, measure)).toBe('IMG_2025011…0042.jpg');
    });

    it('keeps the end of a name with no extension', () => {
        expect(fitName('a-very-long-name-without-an-extension-v12', 100, measure)).toBe('a-very-lon…on-v12');
    });
});
