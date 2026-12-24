/* 송금 뒤 납부 신고 — 송금 완료 문구 읽기 검사 (src/lib/payReport.js, 2026-12-24) */
import { readFileSync } from 'node:fs';
import { parseAmount, parseWhen, guessMethod, reportFromText, reportNote, amountMismatch } from '../src/lib/payReport.js';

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

console.log('[연결]');
ok(/kind: 'paid'/.test(rd('src/lib/firestore.js')) && /evidence: String\(report\.evidence/.test(rd('src/lib/firestore.js')), '확인 요청에 수단·금액·시각·증거');
ok(/sent\?\.key === r\.key/.test(rd('src/components/MyFeesScreen.jsx')) && /Clipboard\.getStringAsync/.test(rd('src/components/MyFeesScreen.jsx')), '송금 앱에 다녀오면 [납부 신고]·[붙여넣기]');
ok(/amountMismatch\(c, amount\)/.test(rd('src/components/DunningScreen.jsx')), '총무 화면: 금액 다름·증거 표시');
ok(!/READ_NOTIFICATION|BIND_NOTIFICATION_LISTENER/.test(rd('app.json')), '이번 빌드에 알림 접근 권한을 넣지 않았다(플레이 심사 위험 — 출시 뒤로)');

console.log(`\n납부 신고 테스트: ${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
