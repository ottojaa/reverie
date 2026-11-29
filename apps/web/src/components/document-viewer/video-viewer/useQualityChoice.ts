import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useLocalStorage } from 'usehooks-ts';
import {
    AUTO_QUALITY,
    ORIGINAL_QUALITY,
    parseQualityPreference,
    QUALITY_PREFERENCE_STORAGE_KEY,
    toInitialQuality,
    toRememberedPreference,
    type QualityPreference,
} from './hls-playback';
import { captureResume, type Resume } from './video-resume';

/** How long the "switched to Auto" line stays up. */
const NOTICE_MS = 5000;

/**
 * The quality chosen for this video. It starts from what the device remembers (Auto or Original); a pick in the menu
 * remembers it, falling back from an unplayable original does not. Switching between the original and the stream notes
 * where playback was in `resumeRef`, for the next source to carry on from.
 */
export function useQualityChoice(videoRef: RefObject<HTMLVideoElement | null>) {
    const [preference, setPreference] = useLocalStorage<QualityPreference>(QUALITY_PREFERENCE_STORAGE_KEY, 'auto', {
        deserializer: parseQualityPreference,
    });
    const [selected, setSelected] = useState(() => toInitialQuality(preference));
    const [isOriginalUnplayable, setIsOriginalUnplayable] = useState(false);
    const selectedRef = useRef(selected);
    const resumeRef = useRef<Resume | null>(null);

    useEffect(() => {
        if (!isOriginalUnplayable) return;

        const timer = setTimeout(() => setIsOriginalUnplayable(false), NOTICE_MS);

        return () => clearTimeout(timer);
    }, [isOriginalUnplayable]);

    const select = useCallback((quality: number) => {
        selectedRef.current = quality;
        setSelected(quality);
    }, []);

    const pick = useCallback(
        (quality: number) => {
            const video = videoRef.current;
            const isSwitchingSource = (quality === ORIGINAL_QUALITY) !== (selectedRef.current === ORIGINAL_QUALITY);
            const remembered = toRememberedPreference(quality);

            if (video && isSwitchingSource) resumeRef.current = captureResume(video, resumeRef.current);

            if (remembered) setPreference(remembered);

            setIsOriginalUnplayable(false);
            select(quality);
        },
        [select, setPreference, videoRef],
    );

    const dropOriginal = useCallback(
        (resume: Resume) => {
            resumeRef.current = resume;
            setIsOriginalUnplayable(true);
            select(AUTO_QUALITY);
        },
        [select],
    );

    return { selected, selectedRef, resumeRef, isOriginalUnplayable, pick, dropOriginal };
}
