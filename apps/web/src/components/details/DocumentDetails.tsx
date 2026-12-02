import type { Document } from '@reverie/shared';
import { DocumentHeader } from './DocumentHeader';
import { DOCUMENT_ACTIONS, DOCUMENT_SECTIONS } from './registry';

/** One document: header, the actions, then every section of the registry in order. */
export function DocumentDetails({ document, source }: { document: Document; source: 'viewer' | 'selection' }) {
    return (
        <div className="space-y-4 p-4">
            <DocumentHeader document={document} />
            <div className="flex flex-wrap gap-2">
                {DOCUMENT_ACTIONS.map((Action, index) => (
                    <Action key={index} documents={[document]} source={source} />
                ))}
            </div>
            {DOCUMENT_SECTIONS.map((Section, index) => (
                <Section key={index} document={document} />
            ))}
        </div>
    );
}
