/** Where a `<video>` was, so another source can carry on from there. */
export interface Resume {
    at: number;
    playing: boolean;
}

/** The element's position and play state; `pending` while the source it was meant for has not loaded yet. */
export function captureResume(video: HTMLVideoElement, pending: Resume | null): Resume {
    if (video.readyState === 0 && pending) return pending;

    return { at: video.currentTime, playing: !video.paused && !video.ended };
}

/** Puts a freshly loaded source where the last one was. */
export function applyResume(video: HTMLVideoElement, resume: Resume | null): void {
    if (!resume) return;

    if (resume.at > 0) video.currentTime = resume.at;

    if (resume.playing) void video.play().catch(() => undefined);
}
