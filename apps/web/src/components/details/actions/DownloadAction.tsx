import { Button } from '@/components/ui/button';
import { downloadDocuments } from '@/lib/downloads';
import { Download } from 'lucide-react';
import type { DocumentActionProps } from '../registry';

export function DownloadAction({ documents }: DocumentActionProps) {
    return (
        <Button type="button" variant="outline" size="sm" onClick={() => downloadDocuments(documents)}>
            <Download className="size-4" />
            Download
        </Button>
    );
}
