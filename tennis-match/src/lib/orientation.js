/* ============================================================
   화면 회전 — 앱은 세로로 고정하고, 원포인트 재생 화면에서만 가로를 허용한다

   2026-12-16 이전 앱은 app.json orientation "portrait" 로 **앱 전체**를 세로에
   못 박아 두어서, 영상 전체화면도 가로로 돌지 않았다. 이제 app.json 은 "default"
   (네이티브는 회전 허용)로 두고, JS 가 시작하자마자 세로로 잠근다.
   재생 화면이 열려 있는 동안만 잠금을 푼다(PlayerModal).

   ⚠️ expo-screen-orientation 은 네이티브 모듈이다. 이 모듈이 없는 예전 빌드에
      OTA 로 이 코드가 가도 죽지 않게 require 를 try 로 감싼다 — 그 빌드에서는
      아무 일도 안 한다(예전처럼 세로 고정). 회전은 **새 빌드부터** 된다.
   ============================================================ */
let SO = null;
try {
  // eslint-disable-next-line global-require
  SO = require('expo-screen-orientation');
  if (!SO || typeof SO.lockAsync !== 'function') SO = null;
} catch (e) {
  SO = null;
}

/** 이 빌드에서 회전을 다룰 수 있나(새 빌드 = true, 예전 빌드 = false) */
export const canRotate = () => !!SO;

/** 세로로 잠근다 — 앱 시작 때와 재생 화면을 닫을 때 */
export async function lockPortrait() {
  if (!SO) return;
  try { await SO.lockAsync(SO.OrientationLock.PORTRAIT_UP); } catch (e) { /* 무시 */ }
}

/** 잠금을 푼다 — 재생 화면이 열려 있는 동안(휴대폰을 돌리면 가로) */
export async function allowRotation() {
  if (!SO) return;
  try { await SO.unlockAsync(); } catch (e) { /* 무시 */ }
}
