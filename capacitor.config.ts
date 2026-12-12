import type { CapacitorConfig } from "@capacitor/cli";

// Capacitor 설정. `npx cap add/sync` 가 이 파일을 읽는다.
//
// ⚠️ appId(번들 ID)는 스토어 등록 후 변경할 수 없다. 저장소 소유 GitHub 네임스페이스
//    (io.github.<계정>) 기반으로 정했다. 바꾸려면 스토어 등록 '전'에
//    docs/앱-빌드-설치.md 의 "appId 변경" 절차를 따른다.
const config: CapacitorConfig = {
  appId: "io.github.denishwang31pixel.budget",
  appName: "우리집 가계부",
  webDir: "dist/public", // vite.config.ts 의 build.outDir 와 일치
  server: {
    // 안드로이드 앱 출처를 https://localhost 로 — secure 쿠키/혼합콘텐츠 문제 완화
    androidScheme: "https",
  },
  plugins: {
    // 앱 웹뷰에서 서버(다른 도메인)로 보내는 요청은 '서드파티 쿠키'로 취급돼 Android WebView·
    // iOS WKWebView 가 로그인 세션 쿠키를 막는다. fetch 를 네이티브 HTTP 로 보내고 쿠키를
    // 네이티브 저장소에서 관리하면 세션이 정상 유지된다(CORS 제약도 사라짐).
    CapacitorHttp: { enabled: true },
    CapacitorCookies: { enabled: true },
    LocalNotifications: {
      iconColor: "#0F8A5F",
    },
    // Android 15+(targetSdk 35 이상)는 edge-to-edge 가 강제된다. index.html 의 viewport 에
    // viewport-fit=cover 가 없으므로 Capacitor 가 웹뷰를 시스템 바 안쪽으로 배치한다
    // (상태바·내비게이션 바에 화면이 가려지지 않음). 나중에 전체 화면 디자인을 하려면
    // viewport-fit=cover + CSS 의 --safe-area-inset-* 변수로 여백을 직접 처리한다.
    SystemBars: {
      insetsHandling: "css",
      initialViewportFitValueHint: "auto",
    },
  },
  ios: {
    contentInset: "always",
  },
};

export default config;
