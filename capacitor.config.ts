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
  },
  ios: {
    contentInset: "always",
  },
};

export default config;
