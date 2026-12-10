import { requestApi } from './client';

export type ServerNotification = {
  id: number;
  type: 'MED_REMINDER' | 'SOS' | 'WARNING';
  message: string;
  is_read: boolean;
  created_at: string;
};

export const NOTIFICATION_PAGE_SIZE = 20;

export function getNotifications(accessToken: string, signal: AbortSignal, page = 0) {
  return requestApi<ServerNotification[]>(`/notifications?page=${page}&size=${NOTIFICATION_PAGE_SIZE}`, {
    accessToken,
    signal,
    privateRequest: true,
  });
}

export async function getNotificationPage(
  accessToken: string,
  signal: AbortSignal,
  page: number,
  type: ServerNotification['type'] | null,
) {
  if (type === null) {
    const items = await getNotifications(accessToken, signal, page);
    return { items, hasNext: items.length === NOTIFICATION_PAGE_SIZE };
  }

  const start = page * NOTIFICATION_PAGE_SIZE;
  const end = start + NOTIFICATION_PAGE_SIZE;
  const matches: ServerNotification[] = [];
  for (let sourcePage = 0; matches.length <= end; sourcePage += 1) {
    const items = await getNotifications(accessToken, signal, sourcePage);
    matches.push(...items.filter(item => item.type === type));
    if (items.length < NOTIFICATION_PAGE_SIZE) break;
  }

  return { items: matches.slice(start, end), hasNext: matches.length > end };
}

export function sendSosRequest(accessToken: string, signal: AbortSignal) {
  return requestApi<null>('/sos', { body: {}, accessToken, signal, privateRequest: true });
}
