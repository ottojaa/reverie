import { Clock } from 'lucide-react';

export function MicroLabel({ children }: { children: React.ReactNode }) {
    return <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">{children}</p>;
}

interface MetaCellProps {
    label: string;
    value: string;
    title?: string;
    /** A caveat about the value, on a muted line under it. It wraps, so none of it is cut off. */
    note?: string | null;
}

export function MetaCell({ label, value, title, note }: MetaCellProps) {
    return (
        <div className="min-w-0">
            <MicroLabel>{label}</MicroLabel>
            <p className="mt-0.5 truncate text-xs text-foreground/80" title={title ?? value}>
                {value}
            </p>
            {note && (
                <p className="mt-0.5 flex items-start gap-1 text-[11px] leading-4 text-muted-foreground">
                    <Clock className="mt-0.5 size-3 shrink-0" />
                    {note}
                </p>
            )}
        </div>
    );
}
