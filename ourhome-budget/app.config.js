/* ============================================================
   앱 설정 — app.json 을 읽어 빌드 시점 값만 얹는다 (Court 와 같은 방식)

   app.json 은 환경변수를 못 읽는다. 아래 값은 저장소에 두면 안 되거나(소셜 키),
   아직 정해지지 않은(새 Firebase·EAS 프로젝트) 값이라 빌드할 때 밖에서 넣는다.
     · 소셜 로그인 키  — GitHub Secrets → budget-build.yml → 여기
     · EAS 프로젝트 ID — `eas init` 후 EAS_PROJECT_ID 로 넣는다 (OTA 업데이트 주소도 여기서 정해짐)

   키가 없으면 빈 문자열 → 로그인 화면에 그 버튼이 안 그려진다(src/lib/social.js).
   ⚠️ 이 값들은 빌드 때 앱 안에 박힌다. 바꾸면 OTA 가 아니라 새 빌드가 필요하다.
   ============================================================ */
const env = (name) => String(process.env[name] || '').trim();

module.exports = ({ config }) => {
  const projectId = env('EAS_PROJECT_ID');
  return {
    ...config,
    ...(env('EAS_OWNER') ? { owner: env('EAS_OWNER') } : {}),
    ...(projectId ? { updates: { url: `https://u.expo.dev/${projectId}` } } : {}),
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { projectId } } : {}),
      /* 이름은 src/lib/social.js 의 SOCIAL_CONFIG 키와 정확히 같아야 한다 */
      /* ⚠️ 네이버 Client Secret 은 여기 넣지 않는다 — 서버 함수(socialAuth)만 functions/.env 로 받는다 */
      social: {
        kakaoRestKey: env('KAKAO_REST_KEY'),
        kakaoNativeKey: env('KAKAO_NATIVE_KEY'),
        naverClientId: env('NAVER_CLIENT_ID'),
        googleWebClientId: env('GOOGLE_WEB_CLIENT_ID'),
        googleAndroidClientId: env('GOOGLE_ANDROID_CLIENT_ID'),
        /* iOS 는 OS 기본 창으로 애플 로그인 — 키가 필요 없어 'native' 로 표시(안드로이드엔 버튼 안 그림) */
        appleServiceId: env('APPLE_SERVICE_ID') || (config.ios?.usesAppleSignIn ? 'native' : ''),
      },
    },
  };
};
