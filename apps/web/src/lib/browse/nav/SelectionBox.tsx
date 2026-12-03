import type { Ref } from 'react';

/**
 * The drag box. The hook moves and sizes it directly (it follows the pointer every frame, which React state would make
 * stutter) and only flips `data-active`, which fades it in and out.
 */
export function SelectionBox({ boxRef }: { boxRef: Ref<HTMLDivElement> }) {
    return (
        <div
            ref={boxRef}
            data-active="false"
            aria-hidden
            className="pointer-events-none absolute top-0 left-0 z-10 rounded-[3px] border border-primary/70 bg-primary/12 opacity-0 transition-opacity duration-150 data-[active=true]:opacity-100 motion-reduce:transition-none"
        />
    );
}
