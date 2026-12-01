import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatPositionAge, formatPositionNote, toPositionAgeSeconds } from './position-age.js';

// The Android port runs the same file (PositionNoteTest.kt)
const FIXTURE = new URL('../fixtures/position-notes.json', import.meta.url);

interface Case {
    name: string;
    takenAt: string | null;
    ageSeconds: number | null;
    note: string | null;
}

const { cases } = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { cases: Case[] };

describe('toPositionAgeSeconds', () => {
    // 21:47:26 on a +02:00 clock, stored as if UTC; the fix is 15:23:34 UTC.
    const takenAt = new Date('2026-11-27T21:47:26Z');
    const gpsAt = new Date('2026-11-27T15:23:34Z');

    it('is the capture instant minus the fix, in the zone the capture clock was in', () => {
        expect(toPositionAgeSeconds(takenAt, '+02:00', gpsAt)).toBe(15832);
        expect(toPositionAgeSeconds(takenAt, '-05:30', gpsAt)).toBe(15832 + 7.5 * 3600);
    });

    it('takes a UTC-only capture time as the instant itself', () => {
        expect(toPositionAgeSeconds(new Date('2026-11-27T19:47:26Z'), '-00:00', gpsAt)).toBe(15832);
    });

    it('is negative when the fix came after the photo', () => {
        expect(toPositionAgeSeconds(takenAt, '+02:00', new Date('2026-11-27T20:47:26Z'))).toBe(-3600);
    });

    it('rounds down to whole seconds', () => {
        const withMillis = new Date('2026-11-27T21:47:26.700Z');

        expect(toPositionAgeSeconds(withMillis, '+02:00', gpsAt)).toBe(15832);
        expect(toPositionAgeSeconds(withMillis, '+02:00', new Date('2026-11-27T20:47:26Z'))).toBe(-3600);
    });

    it.each([
        ['no offset', takenAt, null, gpsAt],
        ['a malformed offset', takenAt, '2 hours', gpsAt],
        ['no capture time', null, '+02:00', gpsAt],
        ['no GPS time', takenAt, '+02:00', null],
    ])('is unknown with %s', (_case, taken, offset, gps) => {
        expect(toPositionAgeSeconds(taken, offset, gps)).toBeNull();
    });
});

describe('formatPositionNote', () => {
    it.each(cases)('$name', ({ takenAt, ageSeconds, note }) => {
        expect(formatPositionNote(takenAt, ageSeconds)).toBe(note);
    });

    it('says nothing for a capture time it cannot read', () => {
        expect(formatPositionNote('not a date', 15832)).toBeNull();
    });
});

describe('formatPositionAge', () => {
    it('is the short form of the note', () => {
        expect(formatPositionAge(15832)).toBe('4 h before');
        expect(formatPositionAge(-172800)).toBe('2 days after');
        expect(formatPositionAge(600)).toBeNull();
        expect(formatPositionAge(undefined)).toBeNull();
    });
});
