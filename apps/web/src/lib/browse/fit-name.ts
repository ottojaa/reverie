import { useEffect, useState } from 'react';

/** Width in px of one line of text. */
export type MeasureText = (text: string) => number;

const ELLIPSIS = '…';

/** How many lines of `text` fit in `width`: words wrap at spaces and hyphens, a word wider than a line breaks anywhere. */
export function countLines(text: string, width: number, measure: MeasureText): number {
    let lines = 1;
    let lineWidth = 0;

    for (const word of text.match(/[^\s-]*-?\s*/g) ?? []) {
        if (word === '') continue;

        const wordWidth = measure(word.trimEnd());

        if (lineWidth > 0 && lineWidth + wordWidth > width) {
            lines += 1;
            lineWidth = 0;
        }

        if (wordWidth > width) {
            // Broken anywhere: the word fills whole lines, and the rest starts the next one.
            const extra = Math.ceil(wordWidth / width) - 1;

            lines += extra;
            lineWidth = wordWidth - extra * width;
            continue;
        }

        lineWidth += measure(word);
    }

    return lines;
}

/** The end that must stay readable: the extension and what precedes it (a number, say), or the last few characters. */
function endOf(name: string): string {
    const dot = name.lastIndexOf('.');
    const hasExtension = dot > 0 && name.length - dot <= 6;

    return hasExtension ? name.slice(Math.max(0, dot - 4)) : name.slice(-6);
}

/**
 * The text a tile writes under its picture: the whole name when it fits in `lines` lines, otherwise its beginning and its
 * end with an ellipsis between, so the extension and any trailing number still show ("Screenshot 2025-0…14.jpg").
 */
export function fitName(name: string, width: number, measure: MeasureText, lines = 2): string {
    if (countLines(name, width, measure) <= lines) return name;

    const end = endOf(name);
    const room = name.length - end.length;

    const fits = (keep: number) => countLines(name.slice(0, keep).trimEnd() + ELLIPSIS + end, width, measure) <= lines;

    // The more of the beginning is kept, the more lines it takes, so the longest beginning that fits is found by halving.
    let low = 0;
    let high = room - 1;

    while (low < high) {
        const middle = Math.ceil((low + high) / 2);

        if (fits(middle)) low = middle;
        else high = middle - 1;
    }

    if (low > 0) return name.slice(0, low).trimEnd() + ELLIPSIS + end;

    return ELLIPSIS + end;
}

const CAPTION_FONT = '12px Geist, ui-sans-serif, system-ui, sans-serif';

let context: CanvasRenderingContext2D | null | undefined;

/** Measures with a canvas in the tile's font; without one (a test) every character counts 6.5px. */
export function measureCaption(text: string): number {
    if (context === undefined) {
        context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');

        if (context) context.font = CAPTION_FONT;
    }

    return context ? context.measureText(text).width : text.length * 6.5;
}

// A canvas measures in a fallback font until the web font has loaded: names are fitted again once it has.
const hasFontApi = typeof document !== 'undefined' && !!document.fonts;
let isFontLoaded = !hasFontApi;
const fontLoading = hasFontApi ? document.fonts.load(CAPTION_FONT).catch(() => undefined) : Promise.resolve();

/** False until the caption font is loaded; the names fitted before that were measured in the wrong font. */
export function useCaptionFontLoaded(): boolean {
    const [isLoaded, setIsLoaded] = useState(isFontLoaded);

    useEffect(() => {
        if (isLoaded) return;

        let isCurrent = true;

        void fontLoading.then(() => {
            isFontLoaded = true;

            if (isCurrent) setIsLoaded(true);
        });

        return () => {
            isCurrent = false;
        };
    }, [isLoaded]);

    return isLoaded;
}
