import { api, cleanParams } from './api';
import type { NotificationPage } from '@/types/api';

export const notificationService = {
  list: async (f?: { page?: number; pageSize?: number; unreadOnly?: boolean }) =>
    (await api.get<NotificationPage>('/notifications', { params: cleanParams({ ...f, unreadOnly: f?.unreadOnly ? 'true' : undefined }) })).data,
  markRead: async (id: string) => {
    await api.patch(`/notifications/${id}/read`);
  },
  markAllRead: async () => {
    await api.patch('/notifications/read-all');
  },
};
