import { downloadDocuments } from '@/lib/downloads';
import { Download } from 'lucide-react';
import { ActionRow } from '../ActionRow';
import type { DocumentActionProps } from '../registry';

export function DownloadAction({ documents }: DocumentActionProps) {
    return <ActionRow icon={Download} label="Download" onClick={() => downloadDocuments(documents)} />;
}
