/* 어느 판으로 빌드했나 — 같은 코드로 세 가지를 만든다.
     app   플레이 스토어 · 앱스토어 앱 (Expo 네이티브)
     toss  앱인토스 미니앱 (토스 앱 안의 WebView). `npm run build:toss` 가 EXPO_PUBLIC_TARGET=toss 로 웹 빌드한다.
     web   개발용 웹 (브라우저에서 확인할 때만. 배포하지 않는다)
   서버에 보내는 기록의 출처(src)도 여기서 정한다 → 스토어 앱과 토스 미니앱 기록이 한 서버에 모이고, 나눠서도 볼 수 있다. */
import { Platform } from 'react-native';

export const TARGET = process.env.EXPO_PUBLIC_TARGET === 'toss' ? 'toss' : Platform.OS === 'web' ? 'web' : 'app';
export const IS_TOSS = TARGET === 'toss';
/* 트렌드 기록의 출처 표시. 개발용 웹은 기록을 보내지 않는다(통계 오염 방지). */
export const SOURCE = TARGET === 'toss' ? 'toss' : TARGET === 'app' ? 'store' : null;
