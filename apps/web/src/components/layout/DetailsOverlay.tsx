import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';

interface DetailsOverlayProps {
    isOpen: boolean;
    onClose: () => void;
    children: ReactNode;
}

/** The details pane in a window too small for a third panel (under 1024px): slides in over the page from the right. */
export function DetailsOverlay({ isOpen, onClose, children }: DetailsOverlayProps) {
    return (
        <>
            <AnimatePresence>
                {isOpen && (
                    <motion.button
                        type="button"
                        aria-label="Close details"
                        className="fixed inset-0 z-40 bg-black/40"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        onClick={onClose}
                    />
                )}
            </AnimatePresence>
            <aside
                aria-hidden={!isOpen}
                inert={!isOpen}
                className={cn(
                    'fixed inset-y-0 right-0 z-50 w-[min(24rem,100vw)] overflow-y-auto border-l bg-background shadow-xl',
                    'transform transition-transform duration-200 ease-out',
                    !isOpen && 'translate-x-full',
                )}
            >
                {children}
            </aside>
        </>
    );
}
