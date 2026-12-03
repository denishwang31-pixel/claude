export const ENV = {
  port: Number(process.env.PORT ?? 3001),
  nodeEnv: process.env.NODE_ENV ?? "development",
  sessionSecret: process.env.SESSION_SECRET ?? "dev-secret-change-in-prod",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  kakaoClientId: process.env.KAKAO_CLIENT_ID ?? "",
  kakaoRedirectUri: process.env.KAKAO_REDIRECT_URI ?? "http://localhost:3001/auth/kakao/callback",
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI ?? "http://localhost:3001/auth/google/callback",
  naverClientId: process.env.NAVER_CLIENT_ID ?? "",
  naverClientSecret: process.env.NAVER_CLIENT_SECRET ?? "",
  naverRedirectUri: process.env.NAVER_REDIRECT_URI ?? "http://localhost:3001/auth/naver/callback",
  // Apple "Sign in with Apple" — Services ID / Team ID / Key ID / .p8 개인키
  appleClientId: process.env.APPLE_CLIENT_ID ?? "",
  appleTeamId: process.env.APPLE_TEAM_ID ?? "",
  appleKeyId: process.env.APPLE_KEY_ID ?? "",
  applePrivateKey: process.env.APPLE_PRIVATE_KEY ?? "",
  appleRedirectUri: process.env.APPLE_REDIRECT_URI ?? "http://localhost:3001/auth/apple/callback",
  // 로그인 성공 후 이동할 곳(웹 로그인용)
  authSuccessRedirect: process.env.AUTH_SUCCESS_REDIRECT ?? "/",
  // 네이티브 앱 딥링크 스킴 — 앱에서 시작한 소셜 로그인은 끝나면 `<scheme>://auth?code=…`로
  // 앱에 돌아온다. android/ios 프로젝트의 URL 스킴 설정과 반드시 같아야 한다.
  appUrlScheme: process.env.APP_URL_SCHEME ?? "ourhomebudget",
  devAutoLogin: process.env.DEV_AUTO_LOGIN === "true",
  isProd: process.env.NODE_ENV === "production",
  // 앱/웹에서 이 서버로 붙는 것을 허용할 출처 목록(쉼표 구분).
  // 예: CLIENT_ORIGINS="https://myapp.com,https://budget.example.com"
  // 앱(Capacitor)의 capacitor://localhost 등은 아래 index.ts에서 기본 허용한다.
  clientOrigins: (process.env.CLIENT_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
};

// 프로덕션에서 기본 세션 시크릿을 그대로 쓰면 세션 위조가 가능하다 — 기동을 막는다.
if (ENV.isProd && ENV.sessionSecret === "dev-secret-change-in-prod") {
  throw new Error(
    "[env] 프로덕션에서는 SESSION_SECRET 환경변수를 반드시 설정해야 합니다 (긴 랜덤 문자열)."
  );
}
