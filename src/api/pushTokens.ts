import { requestApi } from './client';

export function registerAndroidPushToken(accessToken: string, token: string) {
  return requestApi<null>('/push-tokens', {
    method: 'POST', accessToken, body: { token, platform: 'ANDROID' }, privateRequest: true,
  });
}

export function unregisterPushToken(accessToken: string, token: string) {
  return requestApi<null>('/push-tokens', {
    method: 'DELETE', accessToken, body: { token }, privateRequest: true,
  });
}
