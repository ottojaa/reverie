import { describe, expect, it, vi } from 'vitest';

// The service only needs the storage module to exist: the arguments are built without touching it.
vi.mock('./storage.service', () => ({ getStorageService: vi.fn() }));

import { toFfmpegArgs } from './filmstrip.service';

describe('toFfmpegArgs', () => {
    it('opens every frame as its own input, each decoded on one thread', () => {
        const args = toFfmpegArgs('/videos/a.mp4', 3, 30);
        const firstOutputOption = args.indexOf('-filter_complex');
        const inputs = args.slice(0, firstOutputOption);

        expect(inputs.filter((arg) => arg === '-i')).toHaveLength(3);
        expect(inputs.filter((arg) => arg === '-threads')).toHaveLength(3);

        // `-threads` is an input option only if it comes before the `-i` it belongs to.
        for (let i = inputs.indexOf('-i'); i !== -1; i = inputs.indexOf('-i', i + 1)) {
            expect(inputs.slice(i - 4, i)).toEqual(['-threads', '1', '-ss', inputs[i - 1]]);
        }
    });

    it('takes each frame in the middle of its slice of the video', () => {
        const args = toFfmpegArgs('/videos/a.mp4', 2, 10);

        expect(args.filter((_arg, i) => args[i - 1] === '-ss')).toEqual(['2.500', '7.500']);
    });
});
