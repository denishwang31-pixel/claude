/* 모임 종류 · 정원 · 대기자 · 정산 만들기 검사 (src/lib/meetingKind.js, 2026-12-24) */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  KIND, kindOf, isTennis, tennisOnly, suggestCapacity, capOf, waitValue, isWaitValue,
  effectiveState, myStatus, isGoing, joinValue, promotionPatch, settlementDraft,
} from '../src/lib/meetingKind.js';
import { rsvpSummary, rsvpGroups } from '../src/lib/scheduleView.js';
import { isAnswered } from '../src/lib/constants.js';

const require = createRequire(import.meta.url);
const server = require('../functions/meetingKind.js');
const rd = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('  ✗', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)}, 실제 ${JSON.stringify(a)}`);

console.log('[모임 종류]');
eq(kindOf({}), 'tennis', 'kind 없는 예전 모임은 테니스');
eq(kindOf({ kind: 'dinner' }), 'dinner', '회식');
eq(kindOf({ kind: 'weird' }), 'tennis', '모르는 값은 테니스');
ok(isTennis({}) && !isTennis({ kind: 'general' }), 'isTennis');
eq(tennisOnly([{ id: 'a' }, { id: 'b', kind: 'dinner' }, { id: 'c', kind: 'tennis' }]).map((m) => m.id), ['a', 'c'], '대진·랭킹·출석률은 테니스만');

console.log('[정원]');
eq(suggestCapacity(3), 12, '테니스 제안 = 면수 × 4');
eq(suggestCapacity(0), null, '면수 없으면 제안 없음');
eq([capOf({ capacity: 8 }), capOf({ capacity: '' }), capOf({ capacity: 0 }), capOf({})], [8, null, null, null], '비우면 무제한');

console.log('[대기자 — 정원이 차면 순번, 취소 나면 자동 승격]');
{
  const m = { capacity: 2, rsvp: { a: 'yes', b: 'yes' } };
  ok(isWaitValue(joinValue(m, 'c', 1000)), '꽉 차면 대기');
  eq(joinValue({ capacity: 3, rsvp: { a: 'yes' } }, 'c', 1), 'yes', '자리 있으면 바로 참석');
  eq(joinValue({ rsvp: { a: 'yes' } }, 'c', 1), 'yes', '정원 없으면 바로 참석');
  const full = { capacity: 2, rsvp: { a: 'yes', b: 'yes', c: waitValue(2000), d: waitValue(1000) } };
  eq(myStatus(full, 'd'), { status: 'wait', order: 1, of: 2 }, '먼저 누른 사람이 대기 1번');
  eq(myStatus(full, 'c'), { status: 'wait', order: 2, of: 2 }, '나중 사람이 2번');
  eq(joinValue(full, 'c', 9999), waitValue(2000), '이미 대기면 순번 유지');
  const cancel = { ...full, rsvp: { ...full.rsvp, a: 'no' } };
  const st = effectiveState(cancel);
  eq([st.promoted, st.waiting.map((w) => w.id), st.going], [['d'], ['c'], 2], '한 명 취소 → 대기 1번 자동 승격');
  ok(isGoing(cancel, 'd') && !isGoing(cancel, 'c'), '승격된 사람은 참석으로 센다');
  eq(promotionPatch(cancel, 'admin'), { d: 'yes' }, '운영진 앱은 승격 저장');
  eq(promotionPatch(cancel, 'd'), { d: 'yes' }, '본인 앱은 자기 것만');
  eq(promotionPatch(cancel, 'x'), {}, '남의 앱은 아무것도 안 씀(규칙상 남의 칸 못 씀)');
  const guest = { capacity: 3, rsvp: { a: 'yes', b: 'yes', c: waitValue(1) }, guests: [{ name: 'g' }] };
  eq(effectiveState(guest).promoted, [], '게스트도 정원에 센다');
  const grown = { ...full, capacity: 4 };
  eq(effectiveState(grown).promoted, ['d', 'c'], '정원을 늘리면 순서대로 승격');
  const shrunk = { capacity: 1, rsvp: { a: 'yes', b: 'yes' } };
  eq(effectiveState(shrunk).yes.length, 2, '정원을 줄여도 이미 참석은 그대로');
  ok(isAnswered(waitValue(5)), '대기도 답한 것(투표 요청을 또 보내지 않음)');
  const sum = rsvpSummary([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }], cancel);
  eq([sum.yes, sum.wait, sum.no, sum.none, sum.cap], [2, 1, 1, 1, 2], '요약: 승격은 참석, 대기는 따로, 미응답에 안 넣음');
  const g = rsvpGroups([{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다' }, { id: 'd', name: '라' }], cancel);
  eq(g.wait.map((p) => [p.id, p.order]), [['c', 1]], '명단에 대기 순번');
}

console.log('[정산 만들기 — 참석자 1/N]');
{
  const m = { id: 'm1', kind: 'dinner', title: '송년 회식', date: '2026-12-27', costPerHead: 30000, capacity: 2,
    rsvp: { a: 'yes', b: 'no', c: waitValue(1), d: waitValue(2) }, guests: [{ name: '손님' }] };
  const d = settlementDraft(m, (id) => ({ a: '가', c: '다' }[id] || ''));
  eq([d.title, d.category, d.participants, d.total, d.splitMode, d.meetingId], ['송년 회식', '회식', ['a'], 30000, 'equal', 'm1'], '정원 2 = 참석 1 + 게스트 1 → 참여자는 회원만(게스트 제외)');
  const d2 = settlementDraft({ date: '2026-12-27', kind: 'general', rsvp: { a: 'yes', b: 'yes' } });
  eq([d2.title, d2.category, d2.total], ['12/27 일반 모임', '기타', 0], '제목·금액 없으면 기본값');
}

console.log('[서버 사본이 같은 답]');
{
  const cases = [
    { capacity: 2, rsvp: { a: 'yes', b: 'no', c: waitValue(3), d: waitValue(1) } },
    { rsvp: { a: waitValue(1), b: waitValue(2) } },
    { capacity: 3, rsvp: { a: 'yes', b: 'yes', c: waitValue(1) }, guests: [{}] },
    { kind: 'dinner', capacity: 5, rsvp: {} },
  ];
  cases.forEach((c, i) => {
    eq(server.effectiveState(c), effectiveState(c), `effectiveState 같음 #${i + 1}`);
    eq(server.promotionPatch(c), promotionPatch(c, 'admin'), `promotionPatch 같음 #${i + 1}`);
    eq(server.kindOf(c), kindOf(c), `kindOf 같음 #${i + 1}`);
  });
  eq(server.promotedBetween({ rsvp: { a: waitValue(1), b: 'yes' } }, { rsvp: { a: 'yes', b: 'yes' } }), ['a'], '대기 → 참석으로 바뀐 사람만 알림');
  ok(/새 회식/.test(server.newMeetingText({ kind: 'dinner', title: '송년', date: '2026-12-27' }).title), '회식 새 모임 알림 문구');
  ok(/새 모임 등록/.test(server.newMeetingText({ date: '2026-12-27' }).title), '테니스는 예전 문구 그대로');
}

console.log('[연결]');
{
  const sch = rd('app/(tabs)/schedule.jsx');
  ok(/MEETING_KINDS\.map/.test(sch) && /kindFields\(\)/.test(sch), '일정 폼에 모임 종류');
  ok(/nd\.kind === MKIND\.TENNIS && \(<>/.test(sch), '테니스가 아니면 면수·타임·점수 숨김');
  ok(/joinValue\(mt, me\)/.test(sch), '일정 카드 [참석]은 정원을 본다');
  ok(/tennis && \(isAdmin \|\| mt\.matches/.test(sch), '대진 버튼은 테니스만');
  ok(/setSettle\(settlementDraft\(mt, nameOf\)\)/.test(sch) && /canFees &&/.test(sch), '[정산 만들기]는 회장·총무');
  const home = rd('app/(tabs)/index.jsx');
  ok((home.match(/answer\(m, RSVP\.YES\)/g) || []).length === 2 && /onPick=\{\(v\) => answer\(meeting, v\)\}/.test(home), '홈 참석 버튼도 정원을 본다');
  ok(/isTennis\(meeting\) \? weatherFor/.test(home), '홈 날씨는 테니스만');
  ok(/tennisOnly\(meetings\)\.filter/.test(rd('app/(tabs)/match.jsx')), '대진 화면은 테니스만');
  ok(/tennisOnly\(older \? mergeMeetings/.test(rd('app/(tabs)/rank.jsx')), '랭킹은 테니스만');
  ok(/tennisOnly\(meetings\)\.filter\(\(m\) => !m\.canceled && m\.date <= today\(\)\)/.test(rd('src/components/AttendanceScreen.jsx')), '출석률은 테니스만');
  ok(/promotionPatch\(m, realStaff \? 'admin' : me\)/.test(rd('src/hooks/useClub.js')), '앱이 승격을 저장(운영진 전부·회원 자기 것)');
  const fn = rd('functions/index.js');
  ok(/meetingKind\.newMeetingText\(mt\)/.test(fn), '서버: 새 모임 알림 종류별 문구');
  ok(/meetingKind\.promotionPatch\(after\)/.test(fn) && /'✅ 대기에서 참석 확정'/.test(fn), '서버: 승격 저장 + 본인·운영진 알림');
  ok(/mt\.canceled \|\| !meetingKind\.isTennis\(mt\)/.test(fn), '서버: 우천 알림은 테니스만');
  ok(!/match \/meetings[\s\S]{0,200}waitOrder/.test(rd('firestore.rules')), '보안 규칙은 바꾸지 않았다(대기 시각은 rsvp 값에)');
}

console.log(`\n모임 종류·정원 테스트: ${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
