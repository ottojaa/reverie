import { describe, expect, it } from 'vitest';
import {
    AUTO_QUALITY,
    isExpiredUrl,
    isTokenRefusal,
    ORIGINAL_QUALITY,
    parseQualityPreference,
    toButtonLabel,
    toInitialQuality,
    toQualityLabel,
    toQualityLevels,
    toRememberedPreference,
    toSetKey,
} from './hls-playback';

const KEY = 'a'.repeat(64);

describe('toQualityLabel', () => {
    it('names a landscape rung by its height', () => {
        expect(toQualityLabel({ width: 1920, height: 1080 })).toBe('1080p');
    });

    it('names a portrait rung by its width, the shorter side', () => {
        expect(toQualityLabel({ width: 720, height: 1280 })).toBe('720p');
    });

    it('falls back to the bitrate when the playlist gives no size', () => {
        expect(toQualityLabel({ bitrate: 2_500_000 })).toBe('2500 kbps');
    });
});

describe('toQualityLevels', () => {
    it('lists the best rung first and keeps each rung’s own index', () => {
        const levels = toQualityLevels([{ height: 480 }, { height: 720 }, { height: 1080 }]);

        expect(levels.map((l) => [l.index, l.label])).toEqual([
            [2, '1080p'],
            [1, '720p'],
            [0, '480p'],
        ]);
    });
});

describe('toSetKey', () => {
    it('is the same for two signings of one set', () => {
        expect(toSetKey(`/files/hls/100/abc/${KEY}/master.m3u8`)).toBe(KEY);
        expect(toSetKey(`https://api.example.dev/files/hls/200/xyz/${KEY}/master.m3u8`)).toBe(KEY);
    });

    it('is null for no URL or one that is not a rendition set', () => {
        expect(toSetKey(null)).toBeNull();
        expect(toSetKey('/files/2024/clip.mp4?e=1&s=2')).toBeNull();
    });
});

describe('isTokenRefusal', () => {
    it('is true for an expired or rejected token only', () => {
        expect([403, 410, 404, 500, undefined].map(isTokenRefusal)).toEqual([true, true, false, false, false]);
    });
});

describe('the remembered preference', () => {
    it('reads back Original, and Auto for anything else', () => {
        expect(['"original"', '"auto"', '"1080p"', '2', 'original', ''].map(parseQualityPreference)).toEqual([
            'original',
            'auto',
            'auto',
            'auto',
            'auto',
            'auto',
        ]);
    });

    it('starts a video on the remembered choice', () => {
        expect(toInitialQuality('auto')).toBe(AUTO_QUALITY);
        expect(toInitialQuality('original')).toBe(ORIGINAL_QUALITY);
    });

    it('is set by picking Auto or Original, not a rung', () => {
        expect([AUTO_QUALITY, ORIGINAL_QUALITY, 0, 2].map(toRememberedPreference)).toEqual(['auto', 'original', null, null]);
    });
});

describe('toButtonLabel', () => {
    const levels = toQualityLevels([{ height: 480 }, { height: 1080 }]);

    it('names the pick, and the rung Auto is playing', () => {
        expect(toButtonLabel(levels, ORIGINAL_QUALITY, '1080p')).toBe('Original');
        expect(toButtonLabel(levels, 0, '1080p')).toBe('480p');
        expect(toButtonLabel(levels, AUTO_QUALITY, '1080p')).toBe('Auto · 1080p');
        expect(toButtonLabel(levels, AUTO_QUALITY, null)).toBe('Auto');
    });
});

describe('isExpiredUrl', () => {
    it('compares the URL’s own expiry, in seconds, with the clock', () => {
        expect(isExpiredUrl('/files/users/a.mp4?e=100&s=abc', 99_999)).toBe(false);
        expect(isExpiredUrl('/files/users/a.mp4?e=100&s=abc', 100_000)).toBe(true);
    });

    it('is false for a URL that carries no expiry', () => {
        expect(isExpiredUrl('blob:http://localhost/1', Number.MAX_SAFE_INTEGER)).toBe(false);
    });
});
