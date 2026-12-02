import { oneAtATime } from '../utils/one-at-a-time';

/**
 * Runs `task` once no other change to the document's shown file is running: a photo save, a trim request, a revert, the
 * trim worker's swap and a file replace all take this one turn per document, so none of them reads a row another is
 * about to change. Holds within this process only (the workers run in the API process).
 */
export function withEditLock<T>(documentId: string, task: () => Promise<T>): Promise<T> {
    return oneAtATime('edit:' + documentId, task);
}
