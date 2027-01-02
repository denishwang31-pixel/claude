/* ============================================================
   react-native 에서 필요한 것만 꺼내 주는 곳 (2027-01-02)

   ⚠️ react-native 를 동적 import(await import 로 모듈 통째)하지 않는다.
      동적 import 는 react-native 모듈 **전체**를 복사하면서 지연 getter 를 전부 건드린다.
      그중 PushNotificationIOS 는 iOS 에서 네이티브 모듈이 없어 `new NativeEventEmitter(null)` 로
      Invariant Violation 을 던지고, expo-updates 가 그걸 치명적 오류로 받아 앱을 종료한다.
      TestFlight 빌드 2 에서 카카오·네이버 로그인을 누르면 앱이 꺼진 원인이다
      (iOS 시뮬레이터 검사 .github/workflows/tennis-ios-check.yml 로 재현·확인).
      안드로이드는 NativeEventEmitter 가 null 검사를 iOS 에서만 해서 멀쩡했다.

   여기서는 이름을 골라 정적으로 가져온다 — 고른 getter 만 불린다.
   node 로 도는 검사가 읽는 파일(crashReport.js 등)은 이 파일을 버튼·실행 시점에 동적으로 부른다.
   ============================================================ */
import { Platform, Linking } from 'react-native';

export { Platform, Linking };
