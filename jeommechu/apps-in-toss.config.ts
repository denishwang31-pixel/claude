// 앱인토스(토스 미니앱) 설정 — `npm run build:toss` 가 읽는다. (TOSS.md)
// appName: 앱인토스 콘솔에 등록한 앱 이름과 같아야 한다. 콘솔에서 다른 이름으로 만들면 여기를 바꾼다.
// permissions: 실제로 쓰는 것만. 위치(내 위치 근처 가게) · 클립보드 쓰기(문구·주소 복사).
import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  appName: 'jeommechu',
  permissions: [
    { name: 'geolocation', access: 'access' },
    { name: 'clipboard', access: 'write' },
  ],
  navigationBar: {
    withBackButton: true,
    withHomeButton: false, // 앱 안의 ⌂ 버튼을 쓴다. 뒤로가기는 토스 바만(앱 안 ‹ 버튼은 토스판에서 숨김)
  },
  webBundleDir: 'dist-toss',
});
