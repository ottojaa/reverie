import { useSections } from '@/lib/sections';
import type { DocumentKind } from '@reverie/shared';
import { Link, useLocation, useParams, useSearch } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { toToolbarTrail, type Crumb } from './toolbarTrail';

function CrumbLabel({ crumb, onClose }: { crumb: Crumb; onClose?: (() => void) | undefined }) {
    const linkClass = 'truncate rounded px-1 text-muted-foreground transition-colors hover:text-foreground';

    if (crumb.target === 'none') return <span className="truncate px-1 font-medium text-foreground">{crumb.label}</span>;

    if (crumb.target === 'folder') {
        return (
            <Link to="/browse/$sectionId" params={{ sectionId: crumb.id }} search={{}} className={linkClass} onClick={onClose}>
                {crumb.label}
            </Link>
        );
    }

    return (
        <Link to="/browse" search={{}} className={linkClass} onClick={onClose}>
            {crumb.label}
        </Link>
    );
}

/** Where you are: Library › folders on browse pages, the page's name elsewhere. */
export function Breadcrumbs() {
    const { pathname } = useLocation();
    const { sectionId } = useParams({ strict: false }) as { sectionId?: string };
    const { kind } = useSearch({ strict: false }) as { kind?: DocumentKind };
    const { data: tree = [] } = useSections();
    const trail = toToolbarTrail({ pathname, sectionId, kind, tree });

    return (
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center text-sm">
            {trail.map((crumb, index) => (
                <Fragment key={`${index}-${crumb.label}`}>
                    {index > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />}
                    <CrumbLabel crumb={crumb} />
                </Fragment>
            ))}
        </nav>
    );
}
