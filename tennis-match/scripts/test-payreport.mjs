/* 송금 뒤 납부 신고 — 송금 완료 문구 읽기 검사 (src/lib/payReport.js, 2026-12-24) */
import { readFileSync } from 'node:fs';
import { parseAmount, parseWhen, guessMethod, reportFromText, reportNote, amountMismatch, parseAccount, pickPeriod, claimWarnings, autoDecision } from '../src/lib/payReport.js';
import { createRequire } from 'node:module';
const serverPay = createRequire(import.meta.url)('../functions/payReport.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('  ✗', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)}, 실제 ${JSON.stringify(a)}`);
const rd = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

console.log('[금액]');
eq(parseAmount('홍길동님에게 30,000원을 보냈어요'), 30000, '쉼표 금액');
eq(parseAmount('30000 원 송금 완료'), 30000, '쉼표 없음');
eq(parseAmount('3만원 보냄'), 30000, '만원');
eq(parseAmount('3만 5천원'), 35000, '만 천원');
eq(parseAmount('송금 완료'), null, '없으면 비움');

console.log('[시각]');
eq(parseWhen('2026.12.24 15:20 송금', '2026-12-24'), '2026-12-24 15:20', '연월일 시각');
eq(parseWhen('12월 24일 오후 3:20', '2026-12-24'), '2026-12-24 15:20', '오후 → 24시간');
eq(parseWhen('12월 24일 오전 12:05', '2026-12-24'), '2026-12-24 00:05', '오전 12시 = 0시');
eq(parseWhen('2026-12-24', null), '2026-12-24', '시각 없이 날짜만');
eq(parseWhen('송금했어요', '2026-12-24'), null, '없으면 비움');

console.log('[문구 → 신고]');
const r = reportFromText('토스\n홍길동님에게 30,000원 보냈어요\n2026.12.24 15:20', '2026-12-24', 'copy');
eq([r.method, r.amount, r.paidAt], ['toss', 30000, '2026-12-24 15:20'], '토스 문구');
eq(guessMethod('카카오페이 송금 완료'), 'kakaopay', '카카오페이');
eq(reportFromText('송금 완료', '2026-12-24', 'kakaopay').method, 'kakaopay', '문구에 없으면 누른 버튼의 수단');
ok(reportFromText('x'.repeat(900)).evidence.length === 500, '증거 문구는 500자까지');
eq(reportNote({ method: 'toss', amount: 30000, paidAt: '2026-12-24 15:20' }), '토스로 30,000원 12/24 15:20 송금했습니다', '총무에게 보일 한 줄');
ok(amountMismatch({ amount: 20000 }, 30000) && !amountMismatch({ amount: 30000 }, 30000) && !amountMismatch({}, 30000), '금액 다름 표시');

console.log('[카카오페이 실제 공유 문구]');
{
  const t = '20,000원을 보냈어요.\n보낸사람: 황*현\n받는사람: 황*현\n입금계좌: 국민 4105\n보낸일시: 2026. 12. 24.(목) 10:37\n카카오페이로 간편하게 송금하고 내 자산을 관리해보세요!';
  const r = reportFromText(t, '2026-12-24');
  eq([r.method, r.amount, r.paidAt, r.acctBank, r.acctLast4], ['kakaopay', 20000, '2026-12-24 10:37', '국민', '4105'], '금액·일시·받은 계좌 끝 4자리');
  eq(parseAccount('입금계좌: 신한은행 110-***-1234'), { bank: '신한', last4: '1234' }, '은행 이름·가려진 번호');
  eq(parseAccount('토스 송금 완료'), null, '계좌 없으면 비움(토스 샘플 없음 — 신고만 올림)');
}

console.log('[어느 달로 신고할지]');
{
  const periods = { '2026-10': { paid: true, amount: 20000 }, '2026-11': { paid: false, amount: 30000 }, '2026-12': { paid: false, amount: 20000 } };
  eq(pickPeriod(periods, 20000, '2026-11'), '2026-11', '방금 송금하러 간 달이 미납이면 그 달');
  eq(pickPeriod(periods, 20000, null), '2026-12', '금액이 같은 미납 달');
  eq(pickPeriod(periods, 99999, null), '2026-11', '금액이 안 맞으면 가장 오래된 미납 달');
  eq(pickPeriod({ '2026-10': { paid: true } }, 20000), null, '미납이 없으면 신고할 곳 없음');
}

console.log('[총무 화면 경고]');
{
  const acc = { bank: '국민', number: '123-456-784105' };
  eq(claimWarnings({ amount: 20000, acctLast4: '4105', acctBank: '국민', paidAt: '2026-12-24 10:37' }, 20000, acc, '2026-12-24'), [], '모두 맞으면 경고 없음');
  const w = claimWarnings({ amount: 10000, acctLast4: '9999', acctBank: '신한', paidAt: '2026-10-01' }, 20000, acc, '2026-12-24');
  ok(w.length === 4 && /금액/.test(w[0]) && /끝자리/.test(w[1]) && /은행/.test(w[2]) && /일 전/.test(w[3]), '금액·계좌 끝자리·은행·오래된 송금 경고');
  ok(/오늘보다 뒤/.test(claimWarnings({ paidAt: '2027-01-05' }, 0, null, '2026-12-24')[0]), '미래 일시 경고');
}

console.log('[자동 확정 — 송금 버튼을 타고 간 신고만]');
{
  const acc = { bank: '국민', number: '123-456-784105' };
  const base = { kind: 'paid', via: 'share', linked: true, amount: 20000, acctBank: '국민', acctLast4: '4105', paidAt: '2026-12-24 10:37' };
  eq(autoDecision(base, 20000, acc, '2026-12-24').auto, true, '링크 + 공유 + 모두 맞음 → 자동 확정');
  eq(autoDecision({ ...base, via: 'prompt', acctBank: '', acctLast4: '' }, 20000, acc, '2026-12-24').auto, true, '팝업 [예]도 자동 확정');
  eq(autoDecision({ ...base, linked: false }, 20000, acc, '2026-12-24').reason, 'not-linked', '버튼을 안 거친 신고 → 총무 확인');
  eq(autoDecision({ ...base, amount: 10000 }, 20000, acc, '2026-12-24').reason, 'mismatch', '금액 다르면 확정 안 함');
  eq(autoDecision({ ...base, acctLast4: '9999' }, 20000, acc, '2026-12-24').reason, 'mismatch', '받은 계좌 다르면 확정 안 함');
  const old = autoDecision({ ...base, paidAt: '2026-10-01' }, 20000, acc, '2026-12-24');
  ok(old.auto && old.warnings.length === 1, '일시만 이상하면 확정하되 경고를 남긴다');
  eq(autoDecision({ ...base, resolved: true }, 20000, acc, '2026-12-24').auto, false, '이미 처리된 신고는 건너뛴다');
  [base, { ...base, amount: 1 }, { ...base, linked: false }, { ...base, paidAt: '2027-02-01' }].forEach((c, i) => {
    eq(serverPay.autoDecision(c, 20000, acc, '2026-12-24'), autoDecision(c, 20000, acc, '2026-12-24'), `서버 사본 같은 답 #${i + 1}`);
  });
}

console.log('[연결]');
ok(/kind: 'paid'/.test(rd('src/lib/firestore.js')) && /evidence: String\(report\.evidence/.test(rd('src/lib/firestore.js')), '확인 요청에 수단·금액·시각·증거');
ok(/rememberPay\(\{ clubId, key, method, amount \}\)/.test(rd('src/components/MyFeesScreen.jsx')) && !/getStringAsync/.test(rd('src/components/MyFeesScreen.jsx')), '송금 버튼을 누르면 기억(붙여넣기는 안 씀)');
const pf = rd('src/components/PayFollowUp.jsx');
ok(/'송금하셨나요\?'/.test(pf) && /markAsked\(p\)/.test(pf) && !/sendPush|requestRsvp/.test(pf), '「송금하셨나요? [예][아니오]」 팝업 — 한 번만, 푸시 없음');
ok(/pickPeriod\(mine\.periods, rep\.amount/.test(pf) && /via: 'share'/.test(pf), '공유받으면 본인 미납 회비로 신고');
ok(/<PayFollowUp clubId=\{clubId\} me=\{me\} \/>/.test(rd('app/(tabs)/_layout.jsx')), '하단 탭에 얹음(어디서나 동작)');
ok(/claimWarnings\(c, amount, payAccount, todayYmd\(\)\)/.test(rd('src/components/DunningScreen.jsx')), '총무 화면: 금액·계좌·일시 경고 + 증거');
const plug = JSON.parse(rd('app.json')).expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-share-intent');
ok(plug && plug[1].disableIOS === true && plug[1].androidIntentFilters.includes('text/*'), '안드로이드만 공유 대상 등록(아이폰 공유 확장은 출시 뒤)');
ok(/try \{[\s\S]*require\('expo-share-intent'\)[\s\S]*\} catch/.test(rd('src/lib/shareIntent.js')), '예전 빌드에 OTA 가 가도 죽지 않는다');
ok(!/READ_NOTIFICATION|BIND_NOTIFICATION_LISTENER/.test(rd('app.json')), '이번 빌드에 알림 접근 권한을 넣지 않았다(플레이 심사 위험 — 출시 뒤로)');

ok(/exports\.onMemberFeeClaim = onDocumentWritten/.test(rd('functions/index.js')), '서버: 링크 신고 자동 확정(배포 필요)');
ok(/tryAutoConfirm\(clubId, c, account\)/.test(rd('app/(tabs)/more.jsx')), '회장·총무 앱도 자동 확정(서버 배포 전 대비)');
ok(/rep\.linked = !!pk && pk === key/.test(rd('src/components/PayFollowUp.jsx')) && /via: 'prompt', linked: true/.test(rd('src/components/PayFollowUp.jsx')), '송금 버튼을 탄 신고만 linked');

console.log(`\n납부 신고 테스트: ${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
