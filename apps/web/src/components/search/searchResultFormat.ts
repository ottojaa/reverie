import { formatFilterChip } from '@reverie/shared';
import { FileText, Image, Receipt } from 'lucide-react';

const categoryIcons: Record<string, typeof FileText> = {
    photo: Image,
    screenshot: Image,
    graphic: Image,
    receipt: Receipt,
    invoice: Receipt,
};

export function getCategoryIcon(category: string | null, mimeType: string) {
    if (category && categoryIcons[category]) return categoryIcons[category];

    if (mimeType.startsWith('image/')) return Image;

    return FileText;
}

export function getKindLabel(category: string | null, format: string): string {
    if (category) return formatFilterChip('category', category);

    return format.toUpperCase();
}

export function getImmediateFolder(folderPath: string | null): string | null {
    if (!folderPath) return null;

    return folderPath.split('/').filter(Boolean).at(-1) ?? null;
}

/** Backend falls back to the filename as snippet — that's metadata, not content. */
export function isFilenameEcho(snippet: string, filename: string): boolean {
    return (
        snippet
            .replace(/<\/?mark>/g, '')
            .trim()
            .toLowerCase() === filename.trim().toLowerCase()
    );
}
