/* 휴대폰 위치 — 처방전에서 "내 위치 근처" 가게를 찾을 때만 쓴다.
   · 앞에서만(앱을 보고 있을 때만) 묻는다. 백그라운드 위치는 쓰지 않는다(app.json 에서 막아 둠).
   · 얻은 좌표는 저장하지 않는다. 부른 쪽(App.js)이 메모리에만 들고 있다가 버린다.
   · 권한을 거절하면 지역 목록으로 돌아간다. 다시 묻지 않는다(설정에서 켜도록 안내). */
import * as Location from 'expo-location';
import { IS_TOSS } from './target.js';
import { tossAskLocation, tossCoords } from './toss';
// 토스 미니앱판은 토스 앱의 위치 기능(앱인토스 SDK)을 쓴다. 받은 좌표를 다루는 방식은 똑같다.

export async function askPermission() {
  if (IS_TOSS) return tossAskLocation();
  try {
    const r = await Location.requestForegroundPermissionsAsync();
    return r.status === 'granted';
  } catch (e) { return false; }
}

const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));

export async function currentCoords() {
  if (IS_TOSS) return tossCoords();
  try {
    const p = await Location.getForegroundPermissionsAsync();
    if (p.status !== 'granted') return { error: 'denied' };
    // 일부 환경(웹 등)은 이 확인을 지원하지 않는다 → 모르면 켜져 있다고 보고 진행한다.
    if (!(await Location.hasServicesEnabledAsync().catch(() => true))) return { error: 'off' };
    // 5분 안의 마지막 위치가 있으면 그것으로 충분하다(점심 가게 찾기에는 100m 정도면 된다).
    let pos = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000, requiredAccuracy: 300 }).catch(() => null);
    if (!pos) pos = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), timeout(10000)]);
    return { coords: { lat: pos.coords.latitude, lng: pos.coords.longitude } };
  } catch (e) {
    return { error: 'fail' };
  }
}
