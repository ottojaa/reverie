import { describe, expect, it } from 'vitest';
import { buildImagePrompt, MAX_KNOWN_SOURCES } from './image-prompt.js';

describe('image prompt', () => {
    it('lists only the first names when the library has more than the cap', () => {
        const names = Array.from({ length: MAX_KNOWN_SOURCES + 10 }, (_, index) => `Source ${index + 1}`);
        const { user } = buildImagePrompt({ filename: 'a.png', kind: 'screenshot', ocrResult: null, knownSources: names });
        const listed = user.match(/"Source \d+"/g);

        expect(listed).toEqual(names.slice(0, MAX_KNOWN_SOURCES).map((name) => `"${name}"`));
    });
});
