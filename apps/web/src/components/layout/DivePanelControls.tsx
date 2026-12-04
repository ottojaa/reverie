import { cn } from '@/lib/utils';
import type { DiveRig } from '@/lib/browse/dive/rig/useDiveRig';
import type { ChoiceControl, Control, RangeControl } from '@/lib/browse/dive/rig/controls';
import { toValueText } from '@/lib/browse/dive/rig/controls';
import { useEffect, useRef, useState } from 'react';

const FIELD =
    'h-[30px] w-full rounded-md border border-border bg-background px-2 text-[13px] text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none';
const ACTION =
    'h-[30px] rounded-md border border-border bg-background px-3 text-[13px] text-foreground transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none';

/** The preset buttons: the one the settings match is pressed. */
export function PresetButtons({ rig }: { rig: DiveRig }) {
    return (
        <div className="flex gap-0.5 rounded-lg bg-background p-[3px]" role="group" aria-label="Presets">
            {rig.presets.map(({ preset, isOn }) => (
                <button
                    key={preset.label}
                    type="button"
                    aria-pressed={isOn}
                    onClick={() => rig.applyPreset(preset)}
                    className={cn(
                        'h-[30px] flex-1 rounded-md px-2 text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none',
                        isOn ? 'bg-secondary font-medium text-primary' : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {preset.label}
                </button>
            ))}
        </div>
    );
}

function RangeRow({ control, rig }: { control: RangeControl; rig: DiveRig }) {
    const id = `dive-${control.key}`;

    return (
        <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-[3px]">
            <label htmlFor={id} className="text-[13px] text-muted-foreground">
                {control.label}
            </label>
            <output htmlFor={id} className="font-mono text-xs font-medium text-foreground">
                {toValueText(control, rig.settings)}
            </output>
            <input
                id={id}
                type="range"
                className="col-span-2 m-0 h-4 w-full accent-primary"
                min={control.min}
                max={control.max}
                step={control.step}
                value={rig.settings[control.key]}
                onChange={(event) => rig.set(control.key, event.currentTarget.valueAsNumber)}
            />
        </div>
    );
}

function ChoiceRow({ control, rig }: { control: ChoiceControl; rig: DiveRig }) {
    const id = `dive-${control.key}`;

    return (
        <div className="grid gap-[3px]">
            <label htmlFor={id} className="text-[13px] text-muted-foreground">
                {control.label}
            </label>
            <select id={id} className={FIELD} value={String(rig.settings[control.key])} onChange={(event) => rig.choose(control, event.currentTarget.value)}>
                {control.options.map((option) => (
                    <option key={String(option.value)} value={String(option.value)}>
                        {option.label}
                    </option>
                ))}
            </select>
        </div>
    );
}

export function ControlRow({ control, rig }: { control: Control; rig: DiveRig }) {
    return control.kind === 'range' ? <RangeRow control={control} rig={rig} /> : <ChoiceRow control={control} rig={rig} />;
}

/** The settings as one line of JSON, and the two buttons under it. */
export function SettingsFoot({ rig }: { rig: DiveRig }) {
    const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => () => clearTimeout(timer.current), []);

    const copyLine = () => {
        const settle = (next: 'done' | 'failed') => {
            setCopy(next);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopy('idle'), 1600);
        };

        navigator.clipboard.writeText(rig.line).then(
            () => settle('done'),
            () => settle('failed'),
        );
    };

    const copyText = { idle: 'Copy settings', done: 'Copied', failed: 'Select the line to copy' }[copy];

    return (
        <div className="grid gap-2 border-t border-border px-4 pt-2.5 pb-3.5">
            <div className="max-h-[66px] overflow-auto rounded-md bg-background px-[9px] py-[7px] font-mono text-[11px] leading-normal font-medium break-all text-muted-foreground select-text">
                {rig.line}
            </div>
            <div className="flex gap-2">
                <button type="button" className={ACTION} onClick={copyLine}>
                    {copyText}
                </button>
                <button type="button" className={ACTION} onClick={rig.reset}>
                    Back to Preset 1
                </button>
            </div>
        </div>
    );
}
