import type { ViewerProps } from '../viewer-registry';
import { VideoEditMode } from './VideoEditMode';
import { VideoViewMode } from './VideoViewMode';

export default function VideoViewer(props: ViewerProps) {
    if (props.isEditMode) return <VideoEditMode {...props} />;

    // Keyed by document, so a quality pinned for one video does not carry to the next.
    return <VideoViewMode key={props.document.id} {...props} />;
}
