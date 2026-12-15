/* 앱인토스 SDK 연결 (@apps-in-toss/web-framework 3.x, WebView 미니앱).
   토스 앱 안에서만 동작한다. 브라우저에는 브리지가 없어 호출이 실패하므로 부르는 쪽이 IS_TOSS 일 때만 부른다.
   권한은 apps-in-toss.config.ts 의 permissions 에 선언한 것만 쓸 수 있다(geolocation, clipboard write). */
import { Accuracy, Clipboard, Device, Screen, Share, graniteEvent } from '@apps-in-toss/web-framework';

export const tossSdk = true;

/* 위치 권한: 아직 안 물었거나 거절했으면 토스의 권한 창을 띄운다. */
export async function tossAskLocation() {
  try {
    const st = await Device.getLocation.getPermission();
    if (st === 'allowed') return true;
    return (await Device.getLocation.openPermissionDialog()) === 'allowed';
  } catch (e) { return false; }
}

export async function tossCoords() {
  try {
    if ((await Device.getLocation.getPermission()) !== 'allowed') return { error: 'denied' };
    const loc = await Device.getLocation({ accuracy: Accuracy.Balanced });
    return { coords: { lat: loc.coords.latitude, lng: loc.coords.longitude } };
  } catch (e) {
    return { error: e && e.name === 'PermissionError' ? 'denied' : 'fail' };
  }
}

// 브리지가 없거나(브라우저) 토스 앱 버전이 낮으면 동기적으로 던질 수 있어서 async 로 감싼다 → 부른 쪽의 .catch 로 간다.
export const tossOpen = async (url) => Device.openURL(url);
export const tossShare = async (message) => Share.sendMessage({ message });
export const tossCopy = async (text) => Clipboard.setText(text);

const HAPTIC = { success: 'success', heavy: 'basicMedium', select: 'tickWeak', light: 'tap' };
export function tossHaptic(kind) {
  try { Promise.resolve(Device.triggerHaptic({ type: HAPTIC[kind] || 'tap' })).catch(() => {}); } catch (e) { /* 진동 없음 */ }
}

/* 토스 내비게이션 바의 뒤로가기. handler 가 false 를 돌려주면(홈 화면) 미니앱을 닫는다. */
export function tossOnBack(handler) {
  try {
    return graniteEvent.addEventListener('backEvent', { onEvent: () => { if (!handler()) Promise.resolve().then(() => Screen.close()).catch(() => {}); } });
  } catch (e) { return () => {}; }
}
export const tossClose = async () => Screen.close();
