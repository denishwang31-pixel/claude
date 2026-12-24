/* ============================================================
   다른 앱에서 Court 로 「공유」받기 (안드로이드, 2026-12-24)

   expo-share-intent 가 안드로이드 공유 대상(text/*)을 등록한다(app.json 플러그인, iOS 는 끔).
   ⚠️ 네이티브 모듈이라 **새 빌드부터** 된다. 예전 빌드에 OTA 로 이 코드가 가도 죽지 않는다 —
      패키지가 모듈을 '있으면 쓰고 없으면 null'로 불러오고, 여기서도 require 를 try 로 감싼다.
   ============================================================ */
import { Platform } from 'react-native';

let SI = null;
try {
  // eslint-disable-next-line global-require
  SI = Platform.OS === 'android' ? require('expo-share-intent') : null;
} catch (e) {
  SI = null;
}

const NONE = { hasShareIntent: false, shareIntent: null, resetShareIntent: () => {} };

/** 공유받은 글 — { hasShareIntent, shareIntent: { text, webUrl }, resetShareIntent } */
export function useIncomingShare() {
  /* SI 는 앱이 도는 동안 바뀌지 않으므로 훅 순서가 흔들리지 않는다 */
  if (!SI || typeof SI.useShareIntent !== 'function') return NONE;
  return SI.useShareIntent({ resetOnBackground: true });
}

export const shareSupported = () => !!SI;
