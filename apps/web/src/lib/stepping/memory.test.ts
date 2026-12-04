import { beforeEach, describe, expect, it } from 'vitest';
import { noteEscape, noteShown, noteStepped, takeShown } from './memory.js';

beforeEach(() => {
    // Whatever an earlier test left behind is taken away.
    takeShown('e1', 'list');
    takeShown('e2', 'list');
});

describe('step memory', () => {
    it('hands what was shown to the list at the same history entry, once', () => {
        noteShown('e1', 'list', 'doc-3');

        expect(takeShown('e1', 'list')).toEqual({ entry: 'e1', list: 'list', id: 'doc-3', moved: false, viaEsc: false });
        expect(takeShown('e1', 'list')).toBeNull();
    });

    it('keeps the steps already taken when the next document is shown', () => {
        noteShown('e1', 'list', 'doc-3');
        noteStepped();
        noteShown('e1', 'list', 'doc-4');

        expect(takeShown('e1', 'list')).toMatchObject({ id: 'doc-4', moved: true });
    });

    it('starts again at not moved for another visit of the document page', () => {
        noteShown('e1', 'list', 'doc-3');
        noteStepped();
        noteShown('e2', 'list', 'doc-9');

        expect(takeShown('e2', 'list')).toMatchObject({ id: 'doc-9', moved: false });
    });

    it('marks an Esc return', () => {
        noteShown('e1', 'list', 'doc-3');
        noteEscape();

        expect(takeShown('e1', 'list')).toMatchObject({ viaEsc: true, moved: false });
    });

    it('gives nothing to another history entry or another list on the same page', () => {
        noteShown('e1', 'list', 'doc-3');

        expect(takeShown('e2', 'list')).toBeNull();
        expect(takeShown('e1', 'other-list')).toBeNull();
        // The list it was meant for still gets it.
        expect(takeShown('e1', 'list')).toMatchObject({ id: 'doc-3' });
    });

    it('ignores a step or an Esc when nothing was shown', () => {
        noteStepped();
        noteEscape();

        expect(takeShown('e1', 'list')).toBeNull();
    });
});
