import { hasOverlayOpen, isTypingTarget, ownsArrowKeys } from '@/lib/browse/nav/guards';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { noteEscape } from './memory.js';
import type { Stepping } from './useStepping.js';

/**
 * ←/→ step to the previous/next document and Esc goes back to the list. Each leaves the key alone when something else
 * has it: text being typed, a dialog or menu, a player or PDF with the keyboard, and `blocked` (edit mode, the info dropdown,
 * which closes on Esc itself).
 */
export function useStepKeys(stepping: Stepping | null, blocked: boolean) {
    const router = useRouter();
    const latest = useRef({ stepping, blocked });
    latest.current = { stepping, blocked };

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const { stepping: current, blocked: isBlocked } = latest.current;
            const isArrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight';

            if (!current || isBlocked || e.defaultPrevented || e.isComposing) return;

            if (!isArrow && e.key !== 'Escape') return;

            if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;

            if (isTypingTarget(e.target) || hasOverlayOpen(document)) return;

            if (e.key === 'Escape') {
                // A video leaving full screen uses this Esc itself.
                if (document.fullscreenElement) return;

                e.preventDefault();
                noteEscape();
                router.history.back();

                return;
            }

            if (ownsArrowKeys(e.target)) return;

            e.preventDefault();
            current.step(e.key === 'ArrowRight' ? 1 : -1);
        };

        document.addEventListener('keydown', onKeyDown);

        return () => document.removeEventListener('keydown', onKeyDown);
    }, [router]);
}
