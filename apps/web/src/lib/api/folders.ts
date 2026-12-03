import {
    FolderPreviewsResponseSchema,
    FolderSchema,
    FolderTreeResponseSchema,
    type CreateFolderRequest,
    type Folder,
    type FolderPreviewsResponse,
    type FolderWithChildren,
    type UpdateFolderRequest,
} from '@reverie/shared';
import { apiClient } from './client';

export const foldersApi = {
    async getTree(): Promise<FolderWithChildren[]> {
        const { data } = await apiClient.get('/folders/tree');

        return FolderTreeResponseSchema.parse(data);
    },

    /** The newest pictures of each folder (and of everything in it), for the ids asked about: one request for the lot. */
    async getPreviews(ids: string[]): Promise<FolderPreviewsResponse['previews']> {
        const { data } = await apiClient.get('/folders/previews', { params: { ids: ids.join(',') } });

        return FolderPreviewsResponseSchema.parse(data).previews;
    },

    async reorder(updates: Array<{ id: string; sort_order: number }>): Promise<void> {
        await apiClient.put('/folders/reorder', { updates });
    },

    async create(data: CreateFolderRequest): Promise<Folder> {
        const { data: folder } = await apiClient.post('/folders', data);

        return FolderSchema.parse(folder);
    },

    async get(id: string): Promise<Folder> {
        const { data } = await apiClient.get(`/folders/${id}`);

        return FolderSchema.parse(data);
    },

    async patch(id: string, data: UpdateFolderRequest): Promise<Folder> {
        const { data: folder } = await apiClient.patch(`/folders/${id}`, data);

        return FolderSchema.parse(folder);
    },

    async delete(id: string): Promise<void> {
        await apiClient.delete(`/folders/${id}`);
    },
};
