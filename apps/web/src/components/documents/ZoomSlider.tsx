import { Slider } from '@/components/ui/slider';
import type { Zoom } from '@/lib/browse/zoom/useZoom';
import { Minus, Plus } from 'lucide-react';

const BUTTON =
    'grid size-7 place-items-center rounded-[7px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40';

/** How many cards fit a row: a small slider with a minus and a plus, right is bigger. A pinch or Cmd + scroll zooms between these steps and rests on some of them. */
export function ZoomSlider({ zoom }: { zoom: Zoom }) {
    const { level, levels, columns } = zoom;

    return (
        <div
            role="group"
            aria-label="Zoom"
            title={`Zoom: ${columns} ${columns === 1 ? 'column' : 'columns'}`}
            className="inline-flex h-10 items-center gap-0.5 rounded-[10px] bg-muted px-1"
        >
            <button type="button" className={BUTTON} aria-label="Zoom out: more columns" disabled={level <= 0} onClick={() => zoom.go('out')}>
                <Minus className="size-4" />
            </button>
            <Slider
                aria-label="Zoom"
                className="w-[92px] **:data-[slot=slider-track]:bg-foreground/15 **:data-[slot=slider-range]:transition-[width] **:data-[slot=slider-range]:duration-150 **:data-[slot=slider-thumb]:transition-[left,box-shadow] **:data-[slot=slider-thumb]:duration-150 motion-reduce:**:data-[slot=slider-range]:transition-none motion-reduce:**:data-[slot=slider-thumb]:transition-none"
                min={0}
                max={levels - 1}
                step={1}
                value={[level]}
                onValueChange={([next]) => next !== undefined && zoom.go(next)}
            />
            <button type="button" className={BUTTON} aria-label="Zoom in: fewer columns" disabled={level >= levels - 1} onClick={() => zoom.go('in')}>
                <Plus className="size-4" />
            </button>
        </div>
    );
}
