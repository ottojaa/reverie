import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';

interface SidebarDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    children: ReactNode;
}

/** The sidebar of a narrow window (under 768px): slides in over the page, with a backdrop that closes it. */
export function SidebarDrawer({ isOpen, onClose, children }: SidebarDrawerProps) {
    const isMobile = useIsMobile();

    return (
        <>
            <AnimatePresence>
                {isOpen && (
                    <motion.button
                        type="button"
                        aria-label="Close menu"
                        className="fixed inset-0 z-40 bg-black/50"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        onClick={onClose}
                    />
                )}
            </AnimatePresence>
            <aside
                className={cn(
                    'fixed inset-y-0 left-0 z-50 flex min-h-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar',
                    'transform transition-transform duration-200 ease-out',
                    isMobile ? 'w-80' : 'w-64',
                    !isOpen && '-translate-x-full',
                )}
            >
                {children}
            </aside>
        </>
    );
}
