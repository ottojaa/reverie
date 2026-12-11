import { RotateCcw } from 'lucide-react';
import { PINCH_DEFAULTS, PINCH_RANGES, usePinchSettings, type PinchSettings, type PinchStopsChoice } from '../../lib/browse/zoom/pinch/pinch-settings';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Slider } from '../ui/slider';

type NumberKey = Exclude<keyof PinchSettings, 'stops'>;

interface Knob {
    key: NumberKey;
    label: string;
    hint: string;
    toText(value: number): string;
}

const toMs = (value: number) => `${Math.round(value)} ms`;

const KNOBS: Knob[] = [
    { key: 'reach', label: 'Reach', hint: 'How far one pinch zooms.', toText: (value) => `${value.toFixed(1)}×` },
    { key: 'pull', label: 'Pull', hint: 'How much the zoom slows near each stop.', toText: (value) => value.toFixed(2) },
    { key: 'settleMs', label: 'Settle', hint: 'How long it takes to settle on a stop.', toText: toMs },
    { key: 'idleMs', label: 'Settle starts after', hint: 'How long the fingers rest first.', toText: toMs },
    { key: 'dissolveMs', label: 'Dissolve', hint: 'How long the next layout takes to fade in.', toText: toMs },
];

const STOP_CHOICES: Array<{ value: PinchStopsChoice; label: string }> = [
    { value: 'fewer', label: 'Fewer, further apart' },
    { value: 'every', label: 'Every size' },
];

function KnobRow({ knob, value, onChange }: { knob: Knob; value: number; onChange: (value: number) => void }) {
    const { min, max, step } = PINCH_RANGES[knob.key];
    const id = `folder-zoom-${knob.key}`;

    return (
        <div className="grid grid-cols-[1fr_auto] content-start items-center gap-x-3 gap-y-2">
            <label id={id} className="text-sm font-medium">
                {knob.label}
                <span className="ml-2 font-normal text-muted-foreground">{knob.hint}</span>
            </label>
            <output aria-labelledby={id} className="font-mono text-xs font-medium tabular-nums">
                {knob.toText(value)}
            </output>
            <Slider
                className="col-span-2"
                aria-label={knob.label}
                min={min}
                max={max}
                step={step}
                value={[value]}
                onValueChange={([next]) => next !== undefined && onChange(next)}
            />
        </div>
    );
}

/** How a pinch (or Cmd + scroll) over a folder's files feels. Kept on this device; the slider and keys are not affected. */
export function FolderZoomCard() {
    const { settings, change, reset } = usePinchSettings();
    const isDefault = (Object.keys(PINCH_DEFAULTS) as Array<keyof PinchSettings>).every((key) => settings[key] === PINCH_DEFAULTS[key]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Folder zoom</CardTitle>
                <CardDescription>How a pinch on the trackpad, or Cmd + scroll, zooms a folder's files in Cards. Kept on this device.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
                    {KNOBS.map((knob) => (
                        <KnobRow key={knob.key} knob={knob} value={settings[knob.key]} onChange={(value) => change({ [knob.key]: value })} />
                    ))}
                    <div className="grid content-start gap-2">
                        <label id="folder-zoom-stops" className="text-sm font-medium">
                            Pinch stops
                            <span className="ml-2 font-normal text-muted-foreground">Which sizes a pinch can rest on.</span>
                        </label>
                        <Select value={settings.stops} onValueChange={(value) => change({ stops: value as PinchStopsChoice })}>
                            <SelectTrigger aria-labelledby="folder-zoom-stops" className="w-56">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {STOP_CHOICES.map((choice) => (
                                    <SelectItem key={choice.value} value={choice.value}>
                                        {choice.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={reset} disabled={isDefault}>
                    <RotateCcw className="size-4" />
                    Restore defaults
                </Button>
            </CardContent>
        </Card>
    );
}
