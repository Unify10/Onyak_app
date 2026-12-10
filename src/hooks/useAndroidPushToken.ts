import { useCallback, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import type { DevicePushToken } from 'expo-notifications';
import { registerAndroidPushToken, unregisterPushToken } from '../api/pushTokens';
import type { AuthContextValue } from '../providers/AuthContext';

const storageKey = 'onyak.android-push-token';
const supportsPush = () => Platform.OS === 'android' && !isRunningInExpoGo();

export function useAndroidPushToken() {
  const pending = useRef(Promise.resolve());

  // 계정 전환 시 이전 계정의 해제가 새 계정의 등록보다 먼저 끝나도록 합니다.
  const enqueue = useCallback((action: () => Promise<void>) => {
    const request = pending.current.then(action);
    pending.current = request.catch(() => {});
    return request;
  }, []);

  const unregister = useCallback((accessToken: string) => enqueue(async () => {
    if (!supportsPush()) return;
    const token = await SecureStore.getItemAsync(storageKey);
    if (token) {
      await unregisterPushToken(accessToken, token);
      await SecureStore.deleteItemAsync(storageKey);
    }
  }), [enqueue]);

  const subscribe = useCallback((withSession: AuthContextValue['withSession'], isCurrent: () => boolean) => {
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (!supportsPush() || !projectId) return;
    let active = true;
    let revision = 0;
    let removeListeners: (() => void) | undefined;
    const current = () => active && isCurrent();

    async function start() {
      const notifications = await import('expo-notifications');
      if (!current()) return;
      await notifications.setNotificationChannelAsync('default', {
        name: '온약 알림', importance: notifications.AndroidImportance.HIGH,
      });
      if (!current()) return;
      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
        }),
      });

      async function sync(ask: boolean, devicePushToken?: DevicePushToken) {
        const attempt = ++revision;
        const latest = () => current() && attempt === revision;
        let permission = await notifications.getPermissionsAsync();
        if (ask && latest() && !permission.granted && permission.canAskAgain) {
          permission = await notifications.requestPermissionsAsync();
        }
        if (!latest()) return;
        const token = permission.granted
          ? (await notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data
          : null;
        await enqueue(async () => {
          if (!latest()) return;
          const previous = await SecureStore.getItemAsync(storageKey);
          const signal = new AbortController().signal;
          if (!latest()) return;
          if (previous && previous !== token) {
            await withSession(access => unregisterPushToken(access, previous), signal);
            await SecureStore.deleteItemAsync(storageKey);
          }
          if (token && latest()) {
            // 응답 유실이나 앱 재시작 후에도 로그아웃할 때 같은 토큰을 해제합니다.
            await SecureStore.setItemAsync(storageKey, token);
            if (latest()) await withSession(access => registerAndroidPushToken(access, token), signal);
          }
        });
      }

      const refresh = (ask: boolean, token?: DevicePushToken) => {
        void sync(ask, token).catch(() => {
          if (__DEV__ && current()) console.warn('푸시 토큰을 동기화하지 못했어요. 앱으로 돌아오면 다시 시도해요.');
        });
      };
      const tokens = notifications.addPushTokenListener(token => refresh(false, token));
      const app = AppState.addEventListener('change', state => {
        if (state === 'active') refresh(false);
      });
      removeListeners = () => { tokens.remove(); app.remove(); };
      refresh(true);
    }

    void start().catch(() => {
      if (__DEV__ && current()) console.warn('Android 알림을 초기화하지 못했어요.');
    });
    return () => { active = false; removeListeners?.(); };
  }, [enqueue]);

  return { subscribe, unregister };
}
