/* 이메일 인증 — 누구를 막는가 (src/lib/verify.js) */
import { needsEmailVerify, VERIFY_REQUIRED_FROM, resendWait, MAIL_HINT } from '../src/lib/verify.js';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗', m); } };
const NEW = '2026-09-28T03:00:00Z';
const OLD = '2026-08-01T00:00:00Z';

console.log('[누구를 막나]');
ok(needsEmailVerify({ providers: ['password'], emailVerified: false, createdAt: NEW }), '새로 가입한 비밀번호 계정 · 미인증 → 막는다');
ok(!needsEmailVerify({ providers: ['password'], emailVerified: true, createdAt: NEW }), '인증을 마쳤으면 통과');
ok(!needsEmailVerify({ providers: ['password'], emailVerified: false, createdAt: OLD }), '이 기능 전에 가입한 회원은 잠그지 않는다');
ok(!needsEmailVerify({ providers: ['google.com'], emailVerified: true, createdAt: NEW }), '구글은 통과');
ok(!needsEmailVerify({ providers: ['password', 'google.com'], emailVerified: true, createdAt: NEW }), '구글이 붙은 계정은 인증된 것');
ok(!needsEmailVerify({ providers: [], emailVerified: false, createdAt: NEW }), '카카오·네이버(커스텀 토큰)는 통과');
ok(!needsEmailVerify({ isAnonymous: true, providers: [], createdAt: NEW }), '둘러보기는 통과');
ok(!needsEmailVerify(null), '로그인 안 됨');
ok(needsEmailVerify({ providers: ['password'], createdAt: Date.parse(NEW) }), '가입 시각이 숫자여도');
ok(!needsEmailVerify({ providers: ['password'], createdAt: 'Mon, 01 Sep 2026 00:00:00 GMT' }), 'Firebase 시각 문자열(예전)도 읽는다');
ok(needsEmailVerify({ providers: ['password'], createdAt: 'Mon, 28 Sep 2026 01:00:00 GMT' }), 'Firebase 시각 문자열(새)도 읽는다');
ok(VERIFY_REQUIRED_FROM === '2026-09-27T15:00:00Z', '기준은 한국 9/28 0시');

console.log('[다시 보내기 간격]');
ok(resendWait(0) === 0, '처음은 바로');
ok(resendWait(1000, 1000 + 10_000) === 50, '10초 뒤면 50초 기다림');
ok(resendWait(1000, 1000 + 61_000) === 0, '1분 지나면 바로');
ok(/스팸함/.test(MAIL_HINT) && /firebaseapp\.com/.test(MAIL_HINT), '메일 안내에 스팸함과 보내는 주소');

console.log('[연결]');
const layout = readFileSync(new URL('../app/_layout.jsx', import.meta.url), 'utf8');
ok(/needsVerify/.test(layout) && /'\/verify'/.test(layout), '라우팅 가드가 인증 화면으로 보낸다');
const auth = readFileSync(new URL('../src/lib/auth.js', import.meta.url), 'utf8');
ok(/sendEmailVerification/.test(auth), '가입하면 인증 메일을 보낸다');
ok((auth.match(/languageCode = 'ko'/g) || []).length >= 2, '인증·재설정 메일을 한국어로');

console.log('[클럽 있는 사람의 새 클럽 만들기·다른 클럽 찾기 (2026-12-21)]');
ok(/wasInOnboarding\.current && !inOnboarding/.test(layout), '온보딩 표시는 온보딩에 들어갔다 나왔을 때만 지운다');
ok(!/onboardingIntent && segments\[0\] !== 'onboarding'\) setOnboardingIntent\(false\)/.test(layout), '이동 전에 표시를 지우는 예전 규칙이 없다');
{
  const more = readFileSync(new URL('../app/(tabs)/more.jsx', import.meta.url), 'utf8');
  ok(/openOnboarding\?\.\(\); router\.push\('\/onboarding\?mode=create'\)/.test(more), '[새 클럽 만들기] → 표시 켜고 이동');
  ok(/const go = \(\) => \{ openOnboarding\?\.\(\); resetOnboarding\?\.\(\); router\.push\('\/onboarding'\); \}/.test(more), '[다른 클럽 찾기] → 표시 켜고 이동');
}

console.log('[둘러보기 홈의 새 클럽 만들기 · 데모 데이터 공지 (2026-12-22)]');
{
  const home = readFileSync(new URL('../app/(tabs)/index.jsx', import.meta.url), 'utf8');
  ok(/openOnboarding\?\.\(\); router\.push\('\/onboarding\?mode=create'\)/.test(home), '홈 [새 클럽 만들기]도 표시 켜고 이동(둘러보는 사람이 튕기지 않게)');
  const seed = readFileSync(new URL('../src/lib/seed.js', import.meta.url), 'utf8');
  ok(/authorId: authorUid/.test(seed), '데모 공지에 글쓴이(규칙이 요구)');
  const onb = readFileSync(new URL('../app/onboarding.jsx', import.meta.url), 'utf8');
  ok(/try \{ await seedClub\(clubId, withDemo, uid\); \} catch/.test(onb), '데모·기본 설정이 실패해도 클럽 만들기는 이어진다');
}

console.log('[모임 날짜 형식 맞추기 (2026-12-22)]');
{
  const { normYmd, isYmd } = await import('../src/lib/today.js');
  ok(normYmd('20261218') === '2026-12-18' && normYmd('2026.12.18') === '2026-12-18' && normYmd('2026/1/8') === '2026-01-08', '다른 형식 날짜를 YYYY-MM-DD 로');
  ok(normYmd('2026-12-18') === '2026-12-18' && normYmd('2026-12-18T06:00') === '2026-12-18', '정상·시각 붙은 값');
  ok(normYmd('12월 18일') === '12월 18일' && normYmd('20261340') === '20261340', '알아볼 수 없으면 그대로');
  ok(isYmd('2026-12-18') && !isYmd('20261218'), 'isYmd');
  const fsrc = readFileSync(new URL('../src/lib/firestore.js', import.meta.url), 'utf8');
  ok((fsrc.match(/date: normYmd\(x\.date\)/g) || []).length >= 2, '모임을 읽을 때 날짜를 맞춘다(구독·지난 모임)');
  const home = readFileSync(new URL('../app/(tabs)/index.jsx', import.meta.url), 'utf8');
  ok(/isYmd\(meeting\.date\)/.test(home) && /날짜 확인 필요/.test(home), '홈 카드는 깨진 숫자 대신 원래 값을 보여 준다');
}

console.log('[상태표시줄 글자색 (2026-12-22)]');
ok(/<StatusBar style="dark" \/>/.test(layout) && /from 'expo-status-bar'/.test(layout), '앱 전체 상태표시줄 글자는 어둡게(밝은 바탕)');
{
  const pm = readFileSync(new URL('../src/components/onepoint/PlayerModal.jsx', import.meta.url), 'utf8');
  ok(/<StatusBar style="light" \/>/.test(pm), '어두운 재생 화면에서는 밝게');
}

console.log(`\n이메일 인증 테스트: ${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
