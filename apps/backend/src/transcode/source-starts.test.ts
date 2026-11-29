import { describe, expect, it } from 'vitest';
import { probeSourceStarts, toFirstShownTime } from './source-starts';

describe('toFirstShownTime', () => {
    it('skips the packets an edit list hides', () => {
        // The video of an mp4 cut without re-encoding: the pictures before the cut are kept but not shown.
        expect(toFirstShownTime('-2.300000,KD_\n-2.266667,_D_\n0.000000,___\n')).toBe(0);
    });

    it('takes the earliest time, not the first line: B-frames are stored out of display order', () => {
        expect(toFirstShownTime('5.977000,K__,\n6.100000,___\n6.000000,___\n')).toBe(5.977);
    });

    it('is undefined when no packet is shown or timed', () => {
        expect(toFirstShownTime('')).toBeUndefined();
        expect(toFirstShownTime('N/A,K__\n-1.000000,KD_\n')).toBeUndefined();
    });
});

describe('probeSourceStarts', () => {
    it('reports unknown starts, and does not throw, for a file it cannot read', async () => {
        await expect(probeSourceStarts('/nonexistent/video.mp4')).resolves.toEqual({ video: undefined, audio: undefined });
    });
});
