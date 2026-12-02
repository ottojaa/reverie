import { cn } from '@/lib/utils';
import { motion } from 'motion/react';

export function AnimatedCheckCircle({ className }: { className?: string }) {
    return (
        <motion.svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={cn('size-6', className)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
        >
            <motion.circle
                cx="12"
                cy="12"
                r="10"
                pathLength={1}
                strokeDasharray={1}
                initial={{ strokeDashoffset: 1 }}
                animate={{ strokeDashoffset: 0 }}
                transition={{ duration: 0.6, ease: 'easeInOut' }}
            />
            <motion.path
                d="M9 12l2 2 4-4"
                pathLength={1}
                strokeDasharray={1}
                initial={{ strokeDashoffset: 1 }}
                animate={{ strokeDashoffset: 0 }}
                transition={{ duration: 0.8, delay: 0.35, ease: [0.33, 1, 0.53, 1] }}
            />
        </motion.svg>
    );
}
