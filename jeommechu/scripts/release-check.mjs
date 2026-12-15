/* 스토어 출시 전 점검 — npm run release:check
   출시용(production) 빌드 workflow 가 빌드 직전에 돌린다. 빨간 줄(✗)이 하나라도 있으면 빌드하지 않는다.
   30분짜리 빌드를 굽고 나서 "처리방침 이메일이 비어 있다"로 심사에서 돌아오는 것보다 여기서 1초에 멈추는 게 싸다. */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { missingLegal, PRIVACY_URL, CONTACT_EMAIL } from '../src/legal.js';
import { FEATURES } from '../src/features.js';
import { firebaseConfig } from '../src/firebaseConfig.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo;
const eas = JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8'));
let bad = 0;
const ok = (m) => console.log('  ✓ ' + m);
const no = (m) => { bad++; console.log('  ✗ ' + m); };
const warn = (m) => console.log('  ! ' + m);

// PNG 머리(IHDR)에서 크기와 색 형식을 읽는다. colorType 6 = RGBA(32비트)
const png = (rel) => {
  const f = join(root, rel);
  if (!existsSync(f)) return null;
  const b = readFileSync(f);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), rgba: b[25] === 6 };
};

console.log('\n[개인정보 처리방침]');
const miss = missingLegal({ gps: FEATURES.gps });
miss.length ? no('빈칸: ' + miss.join(', ') + ' → src/legal.js') : ok('보호책임자·이메일·웹 주소 채워짐');
if (CONTACT_EMAIL && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(CONTACT_EMAIL)) no('CONTACT_EMAIL 이 이메일 모양이 아님');
if (PRIVACY_URL && !/^https:\/\//.test(PRIVACY_URL)) no('PRIVACY_URL 은 https:// 로 시작해야 함');
const pages = ['legal/privacy.html', 'legal/location.html'];
const before = pages.map((f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : ''));
execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(root, 'scripts/build-legal.mjs')], { stdio: 'ignore' });
pages.every((f, i) => before[i] === readFileSync(join(root, f), 'utf8')) ? ok('처리방침·위치 약관 웹 페이지가 앱 안 글과 같음')
  : no('legal/*.html 이 옛날 글이었음 — 방금 다시 만들었으니 커밋할 것(GitHub Pages 가 따라 바뀐다)');

console.log('\n[안드로이드 빌드 설정]');
app.android?.package === 'com.donghyun.jeommechu' ? ok('패키지 ' + app.android.package) : warn('패키지 이름이 바뀌었음: ' + app.android?.package + ' (플레이에 한 번 올리면 못 바꾼다)');
/^\d+\.\d+\.\d+$/.test(app.version) ? ok('버전 ' + app.version) : no('version 이 1.2.3 꼴이 아님: ' + app.version);
Number.isInteger(app.android?.versionCode) && app.android.versionCode > 0 ? ok('versionCode ' + app.android.versionCode + ' (빌드 때 자동으로 +1)') : no('android.versionCode 가 양의 정수가 아님');
const bp = (app.plugins || []).find((p) => Array.isArray(p) && p[0] === 'expo-build-properties');
const sdk = bp?.[1]?.android || {};
sdk.targetSdkVersion >= 36 ? ok('targetSdk ' + sdk.targetSdkVersion + ' (Play 새 앱·업데이트 요건 36)') : no('targetSdkVersion 이 36 미만이거나 없음 → app.json expo-build-properties');
eas.build?.production?.android?.buildType === 'app-bundle' ? ok('production = AAB') : no('eas.json production 의 android.buildType 이 app-bundle 이 아님 (플레이는 AAB 만 받는다)');
eas.build?.production?.autoIncrement ? ok('production versionCode 자동 증가') : warn('production autoIncrement 꺼짐 — 같은 번호면 플레이가 업로드를 거부');
app.updates?.url ? ok('OTA 주소 ' + app.updates.url) : warn('OTA 주소(updates.url) 없음 — 빌드 workflow 가 첫 실행 때 채운다. 손으로 빌드하면 OTA 가 꺼진 앱이 나온다');

console.log('\n[아이콘·스토어 그림]');
const checks = [
  ['assets/icon.png', 1024, 1024, false, '앱 아이콘'],
  ['assets/adaptive-icon.png', 1024, 1024, true, '안드로이드 적응형 아이콘'],
  ['store/play-icon-512.png', 512, 512, true, 'Play 앱 아이콘(32비트 PNG)'],
  ['store/feature-graphic-1024x500.png', 1024, 500, false, 'Play 그래픽 이미지'],
];
for (const [rel, w, h, needAlpha, label] of checks) {
  const p = png(rel);
  if (!p) { no(`${label} 없음: ${rel} → node scripts/make-assets.mjs`); continue; }
  if (p.w !== w || p.h !== h) { no(`${label} 크기 ${p.w}×${p.h} (필요 ${w}×${h})`); continue; }
  if (needAlpha && !p.rgba) { no(`${label} 가 32비트(RGBA)가 아님 — make-assets.mjs 의 안내대로 RGBA 로 바꿀 것`); continue; }
  ok(`${label} ${w}×${h}`);
}

console.log('\n[출시 범위 · 서버]');
const needCloud = FEATURES.nearby || FEATURES.trends || FEATURES.team;
if (needCloud && !firebaseConfig) no('근처 가게·트렌드를 켰는데 src/firebaseConfig.js 가 비어 있음 → 그 기능이 빠진 채로 나간다 (RELEASE.md 「Firebase」)');
else if (needCloud) ok(`서버 설정 있음 (${firebaseConfig.projectId})`);
const perms = app.android?.permissions || [];
if (FEATURES.gps) {
  perms.includes('ACCESS_FINE_LOCATION') ? ok('위치 권한 선언 (앞에서만, 백그라운드 막음)') : no('gps 를 켰는데 app.json 에 위치 권한이 없음');
  (app.android?.blockedPermissions || []).includes('android.permission.ACCESS_BACKGROUND_LOCATION') ? ok('백그라운드 위치 차단') : no('ACCESS_BACKGROUND_LOCATION 을 막아야 함 (Play 백그라운드 위치 심사 대상이 된다)');
} else if (perms.some((p) => /LOCATION/.test(p))) warn('gps 를 껐는데 위치 권한이 남아 있음 — Play 데이터 보안 답변과 어긋난다');
FEATURES.team ? warn('팀 기능 켜짐 — README 「켜기 전에 먼저 할 일」(신고·차단, 처리방침, 데이터 보안)을 끝냈는지 확인') : ok('팀 기능 꺼짐 (UGC 없음)');

console.log(bad ? `\n✗ ${bad}건을 고쳐야 출시할 수 있습니다.\n` : '\n✓ 출시 점검 통과\n');
process.exit(bad ? 1 : 0);
