/* Firestore Security Rules 테스트 (FIX-03/04/05 검증)
   실행: npm run test:rules  (= firebase emulators:exec --only firestore "node scripts/test-rules.mjs")
   요구: Java 17+, firebase-tools, @firebase/rules-unit-testing */
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, collectionGroup,
  getDocs, query, where, deleteField, arrayUnion,
} from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-tennis-rules',
  firestore: {
    rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
    host: '127.0.0.1',
    port: Number(process.env.FIRESTORE_EMULATOR_PORT || 8089),
  },
});

let pass = 0, fail = 0;
/* ⚠️ 실패한 것은 따로 모아 **맨 끝에 다시 찍는다**.

   이 검사는 에뮬레이터 로그를 수백 줄 쏟아내고, CI 로그 창은 끝부분만
   보여 준다. 실제로 한 번 그랬다 — "295 통과 / 1 실패"만 보이고 어느
   검사가 깨졌는지는 로그 위쪽에 묻혀서, 고칠 곳을 알 수가 없었다.
   실패를 못 찾는 검사는 없는 것보다 조금 나은 정도다. */
const failures = [];
async function T(name, promise) {
  try { await promise; pass++; console.log('  ✓', name); }
  catch (e) {
    fail++;
    const why = e.message?.split('\n')[0] || '';
    failures.push(`${name} — ${why}`);
    console.error('  ✗', name, '\n    ', why);
  }
}

/**
 * 규칙을 끄고 자료를 심는다.
 *
 * ⚠️ ctx.firestore() 를 한 번만 부른다. 한 콜백 안에서 두 번 부르면
 *    "Firestore has already been started and its settings can no longer
 *    be changed" 로 죽는다. 실제로 그렇게 막혔다 — 규칙이 틀린 줄 알고
 *    규칙을 고치고 있었는데, 정작 깨진 것은 검사 코드였다.
 *    이 헬퍼를 쓰면 부를 일 자체가 없다.
 */
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));

/* ---- 픽스처: 클럽/총무/회원/초대코드/모임/게시글/게스트모집 ---- */
const CLUB = 'club1';
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'clubs', CLUB), { name: '테스트클럽', ownerId: 'owner1', inviteCode: 'ABC234' });
  await setDoc(doc(db, 'inviteCodes', 'ABC234'), { clubId: CLUB, clubName: '테스트클럽' });
  await setDoc(doc(db, 'clubs', CLUB, 'members', 'owner1'), { name: '회장', gender: 'M', grade: 'B', role: '회장', status: '활동' });
  await setDoc(doc(db, 'clubs', CLUB, 'members', 'mem1'), { name: '회원1', gender: 'F', grade: 'B', role: '회원', status: '활동' });
  await setDoc(doc(db, 'clubs', CLUB, 'members', 'mem2'), { name: '회원2', gender: 'M', grade: 'C', role: '회원', status: '활동' });
  await setDoc(doc(db, 'clubs', CLUB, 'meetings', 'mt1'), { date: '2099-01-01', rsvp: { mem1: 'no' }, guests: [], matches: [], restScores: {}, canceled: false });
  await setDoc(doc(db, 'clubs', CLUB, 'posts', 'p1'), { type: 'notice', title: '공지', body: '내용', author: '총무', authorId: 'owner1', pinned: true, comments: [] });
  await setDoc(doc(db, 'guestPosts', 'gp1'), { clubId: CLUB, clubName: '테스트클럽', date: '2099-01-01', slots: 2 });
  // 앱 운영자 명단 — 콘솔에서만 만들 수 있는 문서(클라이언트 쓰기 불가)
  await setDoc(doc(db, 'appAdmins', 'appboss'), { note: '앱 운영자' });
});

const owner = env.authenticatedContext('owner1').firestore();   // 총무
const mem1 = env.authenticatedContext('mem1').firestore();      // 일반 회원
const joiner = env.authenticatedContext('newbie').firestore();  // 비멤버(가입 희망)
const outsider = env.authenticatedContext('other9').firestore();// 타 클럽 사용자
const anon = env.unauthenticatedContext().firestore();

console.log('\n[초대코드 / 가입 (FIX-04)]');
await T('로그인 사용자 초대코드 단건 조회 허용',
  assertSucceeds(getDoc(doc(joiner, 'inviteCodes', 'ABC234'))));
await T('비로그인 초대코드 조회 거부',
  assertFails(getDoc(doc(anon, 'inviteCodes', 'ABC234'))));
await T('초대코드 목록 열거 거부',
  assertFails(getDocs(collection(joiner, 'inviteCodes'))));
await T('유효 초대코드로 자가 가입 허용',
  assertSucceeds(setDoc(doc(joiner, 'clubs', CLUB, 'members', 'newbie'),
    { name: '신규', gender: 'M', grade: 'B', role: '회원', status: '활동', joinCode: 'ABC234' })));
await T('초대코드 없이 자가 가입 거부',
  assertFails(setDoc(doc(outsider, 'clubs', CLUB, 'members', 'other9'),
    { name: '침입', gender: 'M', grade: 'B', role: '회원', status: '활동' })));
await T('틀린 초대코드 가입 거부',
  assertFails(setDoc(doc(outsider, 'clubs', CLUB, 'members', 'other9'),
    { name: '침입', gender: 'M', grade: 'B', role: '회원', status: '활동', joinCode: 'WRONG1' })));
await T('타인 uid 문서 생성 거부(비관리자)',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'members', 'someoneelse'),
    { name: 'x', role: '회원', status: '활동', joinCode: 'ABC234' })));
await T('총무의 회원 문서 생성 허용(오프라인 등록/시드)',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'members', 'local:abc'),
    { name: '수기', gender: 'F', grade: 'B', role: '회원', status: '활동' })));

console.log('\n[모임 RSVP (FIX-03 S-2)]');
await T('본인 RSVP 변경 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'), { 'rsvp.mem1': 'yes' })));
await T('타인 RSVP 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'), { 'rsvp.mem2': 'yes' })));
await T('회원의 rsvp 외 필드 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'), { canceled: true })));
await T('총무의 모임 편집 허용(대진 저장)',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'meetings', 'mt1'), { matches: [{ id: 'x' }] })));

/* rsvpBy — "누가 눌렀는지". 서버가 이걸 보고 본인이 마음을 바꾼 것만
   운영진에게 알린다. 남의 이름으로 쓸 수 있으면 알림을 조작할 수 있다. */
await T('본인 RSVP + rsvpBy 동시 기록 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'),
    { 'rsvp.mem1': 'maybe', 'rsvpBy.mem1': 'mem1' })));
await T('rsvpBy 를 남의 이름으로 쓰는 것 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'),
    { 'rsvp.mem1': 'yes', 'rsvpBy.mem1': 'owner1' })));
await T('타인의 rsvpBy 항목 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'),
    { 'rsvpBy.mem2': 'mem1' })));

/* ---------- 점수 보고 ----------
   회원이 점수를 넣게 열었다. 열면서 규칙이 반드시 지켜야 하는 것:
     · 그 경기에 **뛴 사람만** 넣는다
     · 확정은 넣은 팀의 **반대 팀**만, 넣은 본인은 불가
     · 확정할 때 숫자를 못 바꾼다
     · 확정된 뒤에는 회원이 못 건드린다(운영진만)
   화면에서 버튼을 감추는 것으로는 부족하다 — 앱 밖에서 요청을 꾸밀 수
   있다. 그래서 전부 규칙에서 막히는지 여기서 확인한다.

   이 절 전용 선수를 따로 만든다. 다른 절에서 역할이 바뀌는 회원을
   쓰면, 그 절 순서가 바뀔 때 여기가 이유 없이 깨진다. */
console.log('\n[점수 보고]');
await seed(async (db) => {
  for (const id of ['p1', 'p2', 'p3', 'p4', 'p5']) {
    await setDoc(doc(db, 'clubs', CLUB, 'members', id),
      { name: id, gender: 'M', grade: 'B', role: '회원', status: '활동' });
  }
  await setDoc(doc(db, 'clubs', CLUB, 'meetings', 'mt2'), {
    date: '2099-02-02', rsvp: {}, guests: [], restScores: {}, canceled: false,
    matches: [
      { id: 'r1c1', round: 1, court: 1, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'] },
      { id: 'done1', round: 1, court: 2, teamA: ['p1', 'p2'], teamB: ['p3', 'p4'] },
    ],
    lineup: {
      r1c1: { A: ['p1', 'p2'], B: ['p3', 'p4'] },
      done1: { A: ['p1', 'p2'], B: ['p3', 'p4'] },
    },
    scores: {},
    finals: { done1: { a: 6, b: 3, by: 'p1', confirmBy: 'p3' } },
  });
});
const P = (id) => env.authenticatedContext(id).firestore();
const MT = (who) => doc(P(who), 'clubs', CLUB, 'meetings', 'mt2');
const op = (kind, by, match = 'r1c1') => ({ kind, match, by, at: Date.now() });
const rep = (by, side, a = 6, b = 3) => ({ a, b, by, side, at: 1 });

/* ---- 누가 넣을 수 있나 ---- */
await T('경기에 안 뛴 회원은 점수를 못 넣는다',
  assertFails(updateDoc(MT('p5'), { 'scores.r1c1': rep('p5', 'A'), scoreOp: op('report', 'p5') })));
await T('상대 팀인 척 팀을 속여 넣는 것 거부',
  assertFails(updateDoc(MT('p1'), { 'scores.r1c1': rep('p1', 'B'), scoreOp: op('report', 'p1') })));
await T('남의 이름으로 넣는 것 거부',
  assertFails(updateDoc(MT('p1'), { 'scores.r1c1': rep('p3', 'B'), scoreOp: op('report', 'p1') })));
await T('scoreOp 를 남의 이름으로 적는 것 거부',
  assertFails(updateDoc(MT('p1'), { 'scores.r1c1': rep('p1', 'A'), scoreOp: op('report', 'p3') })));
await T('동점은 거부',
  assertFails(updateDoc(MT('p1'), { 'scores.r1c1': rep('p1', 'A', 5, 5), scoreOp: op('report', 'p1') })));
await T('scoreOp 없이 점수만 쓰는 것 거부',
  assertFails(updateDoc(MT('p1'), { 'scores.r1c1': rep('p1', 'A') })));
/* ⚠️ scoreOp 에 다른 경기 이름을 대고 이 경기를 고치는 속임수 */
await T('scoreOp 에 적은 경기와 다른 경기를 고치는 것 거부',
  assertFails(updateDoc(MT('p1'),
    { 'scores.r1c1': rep('p1', 'A'), scoreOp: op('report', 'p1', 'done1') })));
await T('뛴 사람은 자기 팀으로 넣을 수 있다',
  assertSucceeds(updateDoc(MT('p1'), { 'scores.r1c1': rep('p1', 'A'), scoreOp: op('report', 'p1') })));

/* ---- 누가 확인할 수 있나 ---- */
const fin = (confirmBy, a = 6, b = 3) => ({ a, b, by: 'p1', confirmBy, at: 2 });
await T('넣은 본인은 확정 불가',
  assertFails(updateDoc(MT('p1'), {
    'finals.r1c1': fin('p1'), 'scores.r1c1': deleteField(), scoreOp: op('confirm', 'p1'),
  })));
await T('같은 팀 동료도 확정 불가',
  assertFails(updateDoc(MT('p2'), {
    'finals.r1c1': fin('p2'), 'scores.r1c1': deleteField(), scoreOp: op('confirm', 'p2'),
  })));
await T('안 뛴 회원은 확정 불가',
  assertFails(updateDoc(MT('p5'), {
    'finals.r1c1': fin('p5'), 'scores.r1c1': deleteField(), scoreOp: op('confirm', 'p5'),
  })));
/* ⚠️ 확인하는 척하며 숫자를 바꿔 넣는 속임수 */
await T('확정하면서 숫자를 바꾸는 것 거부',
  assertFails(updateDoc(MT('p3'), {
    'finals.r1c1': fin('p3', 3, 6), 'scores.r1c1': deleteField(), scoreOp: op('confirm', 'p3'),
  })));
await T('상대 팀은 받은 숫자 그대로 확정할 수 있다',
  assertSucceeds(updateDoc(MT('p3'), {
    'finals.r1c1': fin('p3'), 'scores.r1c1': deleteField(), scoreOp: op('confirm', 'p3'),
  })));

/* ---- 확정된 뒤 ---- */
await T('확정된 경기에 회원이 다시 넣는 것 거부',
  assertFails(updateDoc(MT('p1'), { 'scores.done1': rep('p1', 'A'), scoreOp: op('report', 'p1', 'done1') })));
await T('회원이 확정된 점수를 고치는 것 거부',
  assertFails(updateDoc(MT('p1'), {
    'finals.done1': { a: 1, b: 9, by: 'p1', confirmBy: 'p3' }, scoreOp: op('confirm', 'p1', 'done1'),
  })));
await T('회원이 확정된 점수를 지우는 것 거부',
  assertFails(updateDoc(MT('p3'), { 'finals.done1': deleteField(), scoreOp: op('reject', 'p3', 'done1') })));
await T('운영진은 확정된 점수를 고칠 수 있다',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'meetings', 'mt2'),
    { 'finals.done1': { a: 1, b: 9, by: 'owner1', confirmBy: 'owner1', admin: true } })));

/* ---- 아니라고 하기 ---- */
await seed(async (db) => {
  await updateDoc(doc(db, 'clubs', CLUB, 'meetings', 'mt2'),
    { 'scores.r2': rep('p1', 'A'), 'lineup.r2': { A: ['p1', 'p2'], B: ['p3', 'p4'] } });
});
await T('안 뛴 회원은 남의 점수를 지우지 못한다',
  assertFails(updateDoc(MT('p5'), { 'scores.r2': deleteField(), scoreOp: op('reject', 'p5', 'r2') })));
await T('상대 팀은 "아니다"로 점수를 물릴 수 있다',
  assertSucceeds(updateDoc(MT('p3'), { 'scores.r2': deleteField(), scoreOp: op('reject', 'p3', 'r2') })));

/* ---- 점수를 여는 김에 다른 것까지 열리면 안 된다 ---- */
await T('점수와 함께 대진표를 바꾸는 것 거부',
  assertFails(updateDoc(MT('p1'), {
    'scores.r1c1': rep('p1', 'A'), scoreOp: op('report', 'p1'), matches: [{ id: 'x' }],
  })));
/* ⚠️ 명단을 고쳐 자기를 선수로 끼워 넣는 속임수 */
await T('명단(lineup)에 자기를 끼워 넣는 것 거부',
  assertFails(updateDoc(MT('p5'), {
    'lineup.r1c1': { A: ['p5', 'p2'], B: ['p3', 'p4'] },
    'scores.r1c1': rep('p5', 'A'), scoreOp: op('report', 'p5'),
  })));
await T('클럽 밖 사람은 점수도 못 넣는다',
  assertFails(updateDoc(doc(outsider, 'clubs', CLUB, 'meetings', 'mt2'),
    { 'scores.r1c1': rep('other9', 'A'), scoreOp: op('report', 'other9') })));
/* 참석 응답은 여전히 된다 — 점수 규칙을 붙이다 기존 길을 막으면 안 된다 */
await T('참석 응답은 예전처럼 된다',
  assertSucceeds(updateDoc(MT('p5'), { 'rsvp.p5': 'yes' })));

/* 역할 겸임 — roles 배열이 새 권한 통로가 되면 안 된다.
   규칙은 role 문자열 하나로 판단하므로, roles 에 몰래 '회장'을 넣어
   화면상 권한을 얻는 길을 막아야 한다. */
console.log('\n[역할 겸임]');
await T('회장의 겸임 지정 허용(운영진+리드)',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem2'),
    { roles: ['운영진', '리드'], role: '운영진' })));
await T('회원의 roles 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem2'),
    { roles: ['운영진', '리드'], role: '운영진' })));
await T('본인이 자기 roles 를 바꾸는 것 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'),
    { roles: ['회장'], role: '회장' })));
await T('role 은 그대로 두고 roles 에만 회장을 넣는 것 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'),
    { roles: ['회장', '회원'] })));
await T('회장은 roles 로 회장 겸임도 지정 가능',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem2'),
    { roles: ['총무', '리드'], role: '총무' })));
await T('회원의 프로필 수정은 roles 를 안 건드리면 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { region: '서울 강남구' })));

/* 이 블록이 바꿔 놓은 상태를 되돌린다.
   안 되돌리면 뒤 테스트가 "같은 값 쓰기"가 되어 diff() 가 비고, 규칙이
   빈 집합에 대해 참을 돌려주면서 거부돼야 할 것이 통과한다.
   (회비 테스트에서 한 번 당한 적이 있는 함정이다) */
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'mem2'),
    { name: '회원2', gender: 'M', grade: 'C', role: '회원', status: '활동' });
});

/* 2026-10 역할 단순화 — 운영진 대표가 임명을 위임받는다. 총무는 운영진에게 켜는 권한(roles 배열) */
console.log('\n[운영진 대표 · 총무 켜기]');
await env.withSecurityRulesDisabled(async (ctx) => {
  const f = ctx.firestore();
  await setDoc(doc(f, 'clubs', CLUB, 'members', 'head1'), { name: '대표', gender: 'M', grade: 'B', role: '운영진 대표', roles: ['운영진 대표'], status: '활동' });
  await setDoc(doc(f, 'clubs', CLUB, 'members', 'staff1'), { name: '운영', gender: 'F', grade: 'B', role: '운영진', roles: ['운영진'], status: '활동' });
  await setDoc(doc(f, 'clubs', CLUB, 'members', 'tre1'), { name: '총무겸', gender: 'F', grade: 'B', role: '운영진 대표', roles: ['운영진 대표', '총무'], status: '활동' });
  await setDoc(doc(f, 'clubs', CLUB, 'fees', '2026-09'), { paid: {} });
});
const headDb = env.authenticatedContext('head1').firestore();
const staffDb = env.authenticatedContext('staff1').firestore();
await T('운영진 대표는 회원을 운영진(선택 코트장)으로',
  assertSucceeds(updateDoc(doc(headDb, 'clubs', CLUB, 'members', 'mem2'),
    { roles: ['운영진'], role: '운영진', staffVenueIds: ['v1'] })));
await T('운영진 대표는 운영진에게 총무를 켤 수 있다',
  assertSucceeds(updateDoc(doc(headDb, 'clubs', CLUB, 'members', 'staff1'),
    { roles: ['총무', '운영진'], role: '총무' })));
await T('운영진 대표는 회장을 세울 수 없다',
  assertFails(updateDoc(doc(headDb, 'clubs', CLUB, 'members', 'mem2'), { roles: ['회장'], role: '회장' })));
await T('운영진 대표는 다른 운영진 대표를 세울 수 없다',
  assertFails(updateDoc(doc(headDb, 'clubs', CLUB, 'members', 'mem1'), { roles: ['운영진 대표'], role: '운영진 대표' })));
await T('운영진 대표는 회장의 역할을 바꿀 수 없다',
  assertFails(updateDoc(doc(headDb, 'clubs', CLUB, 'members', 'owner1'), { roles: ['회원'], role: '회원' })));
await T('일반 운영진은 역할을 못 바꾼다',
  assertFails(updateDoc(doc(staffDb, 'clubs', CLUB, 'members', 'mem1'), { roles: ['운영진'], role: '운영진' })));
await T('일반 운영진은 운영 범위도 못 바꾼다',
  assertFails(updateDoc(doc(staffDb, 'clubs', CLUB, 'members', 'mem1'), { staffVenueIds: ['v1'] })));
await T('본인이 자기 운영 범위를 바꾸는 것 거부',
  assertFails(updateDoc(doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'members', 'mem2'), { staffVenueIds: [] })));
await T('회장은 운영진 대표를 세운다',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem1'), { roles: ['운영진 대표'], role: '운영진 대표' })));
await T('총무를 켠 운영진 대표(roles 에 총무)는 회비를 본다',
  assertSucceeds(getDoc(doc(env.authenticatedContext('tre1').firestore(), 'clubs', CLUB, 'fees', '2026-09'))));
await T('총무를 켜지 않은 운영진 대표는 회비를 못 본다',
  assertFails(getDoc(doc(headDb, 'clubs', CLUB, 'fees', '2026-09'))));
await env.withSecurityRulesDisabled(async (ctx) => {
  const f = ctx.firestore();
  await setDoc(doc(f, 'clubs', CLUB, 'members', 'mem1'), { name: '회원1', gender: 'F', grade: 'B', role: '회원', status: '활동' });
  await setDoc(doc(f, 'clubs', CLUB, 'members', 'mem2'), { name: '회원2', gender: 'M', grade: 'C', role: '회원', status: '활동' });
  await deleteDoc(doc(f, 'clubs', CLUB, 'fees', '2026-09'));
});

console.log('\n[참석 투표 요청]');
await T('총무의 투표 요청 생성 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'j1'),
    { type: 'rsvpAsk', meetingId: 'mt1', by: 'owner1', targets: ['mem1'], status: 'queued' })));
await T('일반 회원의 투표 요청 생성 거부(전체 알림 통로가 되면 안 된다)',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'pushJobs', 'j2'),
    { type: 'rsvpAsk', meetingId: 'mt1', by: 'mem1', status: 'queued' })));
await T('남의 이름으로 요청 생성 거부',
  assertFails(setDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'j3'),
    { type: 'rsvpAsk', meetingId: 'mt1', by: 'mem1', status: 'queued' })));
await T('모르는 종류의 작업 생성 거부',
  assertFails(setDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'j4'),
    { type: 'broadcast', by: 'owner1' })));
await T('발송 결과 위조 거부(서버만 쓴다)',
  assertFails(updateDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'j1'), { status: 'done', sent: 99 })));
await T('일반 회원의 요청 내역 조회 거부',
  assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'pushJobs', 'j1'))));
await T('총무의 요청 내역 조회 허용',
  assertSucceeds(getDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'j1'))));

console.log('\n[게시판 (FIX-03 S-3)]');
await T('회원 댓글 추가 허용(comments만)',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'posts', 'p1'),
    { comments: [{ id: 'c1', author: '회원1', body: '넵' }] })));
await T('회원의 공지 본문 덮어쓰기 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'posts', 'p1'), { title: '해킹' })));
await T('회원 글 작성 허용(본인 authorId)',
  assertSucceeds(setDoc(doc(mem1, 'clubs', CLUB, 'posts', 'p2'),
    { type: 'free', title: '자유', body: 'ㅎㅇ', author: '회원1', authorId: 'mem1', comments: [] })));
await T('authorId 위조 글 작성 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'posts', 'p3'),
    { type: 'free', title: 'x', body: 'x', author: '총무', authorId: 'owner1', comments: [] })));

console.log('\n[게시판 말머리]');
/* 공지는 "운영진이 한 말"이라는 신뢰 표시다. 아무나 달 수 있으면
   그 표시가 의미를 잃는다. 화면에서 가리는 것만으로는 부족하다. */
await T('회원의 일반 글 작성 허용',
  assertSucceeds(setDoc(doc(mem1, 'clubs', CLUB, 'posts', 'pb1'),
    { kind: 'court', title: '오늘 6시 양도', authorId: 'mem1', eventDate: '2099-01-01' })));
await T('회원의 공지 작성 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'posts', 'pb2'),
    { kind: 'notice', title: '가짜 공지', authorId: 'mem1' })));
await T('회원의 글 고정 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'posts', 'pb3'),
    { kind: 'free', title: '올려치기', authorId: 'mem1', pinned: true })));
await T('예전 형식(type)으로도 회원의 공지 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'posts', 'pb4'),
    { type: 'notice', title: '가짜 공지', authorId: 'mem1' })));
await T('운영진의 공지 작성 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'posts', 'pb5'),
    { kind: 'notice', title: '진짜 공지', authorId: 'owner1', pinned: true })));

console.log('\n[게시판 공개 범위]');
/* ⚠️ 방향을 한 번 틀리면 클럽 안에서만 하던 이야기가 전국에 열린다.
   되돌릴 수 없는 방향이라 규칙으로 확실히 못 박는다. */
await T('공개 글은 다른 클럽 사람도 읽는다', (async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'clubs', CLUB, 'posts', 'pubPost'),
      { kind: 'recruit', title: '회원 모집', authorId: 'owner1',
        clubId: CLUB, audience: 'public' });
    await setDoc(doc(db, 'clubs', CLUB, 'posts', 'clubPost'),
      { kind: 'free', title: '우리끼리', authorId: 'owner1',
        clubId: CLUB, audience: 'club' });
    await setDoc(doc(db, 'clubs', CLUB, 'posts', 'oldPost'),
      { type: 'free', title: '예전 글', authorId: 'owner1' });
  });
  return assertSucceeds(getDoc(doc(outsider, 'clubs', CLUB, 'posts', 'pubPost')));
})());
await T('클럽 전용 글은 다른 클럽 사람이 못 읽는다',
  assertFails(getDoc(doc(outsider, 'clubs', CLUB, 'posts', 'clubPost'))));
/* ⚠️ 이게 제일 중요하다. 지금까지 쌓인 글에는 audience 가 아예 없다.
   기본값을 잘못 잡으면 그 글이 전부 한순간에 밖으로 나간다. */
await T('audience 가 없는 예전 글은 밖으로 안 나간다',
  assertFails(getDoc(doc(outsider, 'clubs', CLUB, 'posts', 'oldPost'))));
await T('우리 클럽 회원은 클럽 전용 글을 읽는다',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'posts', 'clubPost'))));
await T('우리 클럽 회원은 예전 글도 읽는다',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'posts', 'oldPost'))));
/* 컬렉션 그룹 질의 — 공개 조건이 붙어 있으면 통과, 없으면 거부.
   ⚠️ 이 질의는 중첩 경로 규칙이 아니라 {path=**} 규칙을 본다.
      그걸 모르면 "규칙은 맞는데 목록이 계속 빈다"로 한참 헤맨다. */
await T('공개 글만 걸러 읽는 컬렉션 그룹 질의 허용',
  assertSucceeds(getDocs(query(collectionGroup(outsider, 'posts'), where('audience', '==', 'public')))));
await T('조건 없는 컬렉션 그룹 질의 거부',
  assertFails(getDocs(collectionGroup(outsider, 'posts'))));
await T('클럽 전용을 노린 컬렉션 그룹 질의 거부',
  assertFails(getDocs(query(collectionGroup(outsider, 'posts'), where('audience', '==', 'club')))));

console.log('\n[게스트 모집 (FIX-05)]');
await T('타 클럽 사용자도 모집글 읽기 허용(공개)',
  assertSucceeds(getDoc(doc(outsider, 'guestPosts', 'gp1'))));
await T('본인 신청 문서 생성 허용',
  assertSucceeds(setDoc(doc(outsider, 'guestPosts', 'gp1', 'applicants', 'other9'),
    { uid: 'other9', name: '외부인', gender: 'M', grade: 'B', status: 'applied' })));
await T('타인 명의 신청 거부',
  assertFails(setDoc(doc(outsider, 'guestPosts', 'gp1', 'applicants', 'mem1'),
    { uid: 'mem1', name: '사칭', status: 'applied' })));
await T('신청자 본인의 확정(status 변경) 거부',
  assertFails(updateDoc(doc(outsider, 'guestPosts', 'gp1', 'applicants', 'other9'),
    { status: 'confirmed' })));
await T('모집 클럽 총무의 확정 허용',
  assertSucceeds(updateDoc(doc(owner, 'guestPosts', 'gp1', 'applicants', 'other9'),
    { status: 'confirmed' })));
await T('일반 회원의 모집글 생성 거부',
  assertFails(setDoc(doc(mem1, 'guestPosts', 'gp2'), { clubId: CLUB, date: '2099-02-01', slots: 2 })));
await T('총무의 모집글 생성 허용',
  assertSucceeds(setDoc(doc(owner, 'guestPosts', 'gp2'), { clubId: CLUB, clubName: '테스트클럽', date: '2099-02-01', slots: 2 })));

/* ⚠️ "우리 클럽만" 으로 올린 글은 규칙에서 막혀야 한다. 화면에서만
   거르면 앱이 아닌 방법으로 그대로 읽힌다 — 비공개라고 적어 놓고
   실제로는 전부 읽히는 것이 제일 나쁘다. 글쓴이는 안 보인다고 믿고
   연락처나 사정을 적는다. */
await T('우리 클럽만 글을 총무가 올릴 수 있다', (async () => {
  await seed((db) => setDoc(doc(db, 'guestPosts', 'gpClub'),
    { clubId: CLUB, clubName: '테스트클럽', date: '2099-03-01', slots: 2, audience: 'club' }));
  return assertSucceeds(getDoc(doc(mem1, 'guestPosts', 'gpClub')));
})());
await T('우리 클럽만 글은 타 클럽 사용자가 못 읽는다',
  assertFails(getDoc(doc(outsider, 'guestPosts', 'gpClub'))));
await T('audience 가 없는 예전 글은 공개로 본다',
  assertSucceeds(getDoc(doc(outsider, 'guestPosts', 'gp1'))));

console.log('\n[클럽 생성(온보딩)]');
await T('오너 클럽 생성 + 본인 멤버 문서 허용', (async () => {
  const nb = env.authenticatedContext('founder').firestore();
  await assertSucceeds(setDoc(doc(nb, 'clubs', 'club2'), { name: '새클럽', ownerId: 'founder' }));
  await assertSucceeds(setDoc(doc(nb, 'clubs', 'club2', 'members', 'founder'),
    { name: '창립자', gender: 'M', grade: 'B', role: '총무', status: '활동' }));
})());
await T('ownerId 불일치 클럽 생성 거부',
  assertFails(setDoc(doc(mem1, 'clubs', 'club3'), { name: '사칭클럽', ownerId: 'owner1' })));

console.log('\n[NTRP 등급]');
await T('본인 셀프 평가 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { ntrpSelf: 3.5 })));
await T('타인에 대한 내 투표 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem2'), { 'ntrpVotes.mem1': 3.5 })));
await T('타인 명의 투표 위조 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem2'), { 'ntrpVotes.owner1': 5.0 })));
await T('일반 회원의 인증등급 설정 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem2'), { ntrpCertified: 5.0 })));
await T('운영진의 인증등급 설정 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem2'), { ntrpCertified: 4.0 })));
await T('회원이 남의 이름/역할 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem2'), { role: '총무' })));

console.log('\n[출석 / 대회 / 커플]');
await T('총무의 출석 체크 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'meetings', 'mt1'), { 'attendance.mem1': true })));
await T('일반 회원의 출석 조작 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'), { 'attendance.mem2': true })));
await T('총무의 대회 개설 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'tournaments', 't1'),
    { name: '봄대회', date: '2099-03-01', entries: [], stage: 'group', status: 'ongoing' })));
await T('회원의 대회 읽기 허용',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'))));
await T('회원의 대회 결과 조작 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'), { status: 'finished' })));

/* ---- 대회 참가 신청 ----
   회원이 자기 칸만 쓸 수 있어야 한다. 신청하는 척하며 정원을 늘리거나
   남의 신청을 지우는 것을 여기서 막는다. */
await T('회원의 본인 참가 신청 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'),
    { 'applicants.mem1': { name: '회원1', at: '2026-09-01' } })));
await T('회원의 본인 신청 취소 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'),
    { 'applicants.mem1': deleteField() })));
await T('남의 이름으로 신청 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'),
    { 'applicants.mem2': { name: '회원2' } })));
await T('신청과 함께 정원 고치기 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'),
    { 'applicants.mem1': { name: '회원1' }, signup: { open: true, cap: 999 } })));
await T('총무의 모집 설정 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'tournaments', 't1'),
    { signup: { open: true, cap: 16, deadline: '2099-02-25', fee: 20000, note: '' } })));

/* 남의 신청을 지우는 것 — 정원 마감 직전에 남을 밀어내는 짓을 막는다.
   먼저 규칙을 끄고 남의 신청을 심어 둔다(그래야 지울 것이 생긴다). */
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'clubs', CLUB, 'tournaments', 't1'),
    { applicants: { mem2: { name: '회원2' } } }, { merge: true });
});
await T('남의 신청 지우기 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'),
    { 'applicants.mem2': deleteField() })));
await T('내 신청을 넣으면서 남의 신청 지우기 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'),
    { applicants: { mem1: { name: '회원1' } } })));
await T('남의 신청이 있어도 내 신청은 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'tournaments', 't1'),
    { 'applicants.mem1': { name: '회원1' } })));
await T('비회원의 참가 신청 거부',
  assertFails(updateDoc(doc(outsider, 'clubs', CLUB, 'tournaments', 't1'),
    { 'applicants.other9': { name: '남' } })));
// Firestore 는 중첩 배열 불가 → 객체 배열로 저장(firestore.js setPairs 가 변환)
await T('총무의 커플/페어 설정 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'meta', 'pairs'),
    { couples: [{ a: 'mem1', b: 'mem2' }], fixedPairs: [] })));
await T('회원의 커플/페어 설정 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'meta', 'pairs'), { couples: [], fixedPairs: [] })));

console.log('\n[코트장 / 대진 설정]');
await T('총무의 코트장 등록 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'venues', 'v1'),
    { name: '올림픽공원', courts: 3, startTime: '10:00', endTime: '13:00', roundMinutes: 40, leadId: 'mem1' })));
await T('회원의 코트장 읽기 허용',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'venues', 'v1'))));
await T('회원의 코트장 수정 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'venues', 'v1'), { courts: 99 })));
await T('총무의 대진 기본설정 저장 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'meta', 'matchConfig'),
    { defaultRoundType: 'MX', skillBalance: true, allowMixed: false })));
await T('회원의 대진 기본설정 변경 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'meta', 'matchConfig'), { defaultRoundType: 'SINGLES' })));
await T('회원의 모임 타임유형(roundPlan) 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'), { roundPlan: { 1: 'SINGLES' } })));
await T('총무의 타임유형 변경 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'meetings', 'mt1'), { roundPlan: { 1: 'SINGLES' } })));

console.log('\n[역할 임명 / 지출 / 용품·원포인트]');
// mem2 로 임명 테스트(뒤 테스트가 쓰는 mem1 은 일반 회원으로 유지)
await T('회장의 역할 임명 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem2'), { role: '리드' })));
await T('임명된 리드도 운영 권한 보유(일정 수정)',
  assertSucceeds(updateDoc(doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'meetings', 'mt1'), { courts: 3 })));
await T('리드는 회비 조회 거부(회장·총무 전용)',
  assertFails(getDoc(doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'fees', '2026-07'))));
await T('리드는 지출 등록 거부(회장·총무 전용)',
  assertFails(setDoc(doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'expenses', 'e9'),
    { date: '2099-02-01', category: '기타', amount: 1000 })));
await T('리드는 역할 임명 불가(회장 전용)',
  assertFails(updateDoc(doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'members', 'mem1'), { role: '총무' })));
// 예전 이름 '책임리더' 도 리드와 같게 인정되는지
await env.withSecurityRulesDisabled(async (ctx) => {
  await updateDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'mem2'), { role: '책임리더' });
});
await T('예전 역할명 책임리더도 운영 권한 인정',
  assertSucceeds(updateDoc(doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'meetings', 'mt1'), { courts: 2 })));
// '운영진' 역할도 운영 권한은 있으나 회비는 못 본다
await env.withSecurityRulesDisabled(async (ctx) => {
  await updateDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'mem2'), { role: '운영진' });
});
await T('운영진의 일정 수정 허용',
  assertSucceeds(updateDoc(doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'meetings', 'mt1'), { courts: 4 })));
await T('운영진의 회비 조회 거부(회장·총무 전용)',
  assertFails(getDoc(doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'fees', '2026-07'))));
// 원상 복구 — 이후 테스트가 mem2 를 일반 회원으로 가정
await env.withSecurityRulesDisabled(async (ctx) => {
  await updateDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'mem2'), { role: '회원' });
});

/* 구 버전 클럽 구제 — 예전에는 클럽 생성자에게 '총무'를 줬다.
   그러면 회장이 아무도 없는데 임명은 회장만 할 수 있어 교착에 빠진다.
   소유자(ownerId)는 저장된 역할과 무관하게 회장으로 인정해야 한다. */
await env.withSecurityRulesDisabled(async (ctx) => {
  await updateDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'owner1'), { role: '총무' });
});
await T('소유자는 역할이 총무여도 임명 가능(교착 해소)',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem2'), { role: '운영진' })));
await T('소유자는 자기 역할을 회장으로 올릴 수 있다',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'owner1'), { role: '회장' })));
await T('소유자는 회비도 볼 수 있다',
  assertSucceeds(getDoc(doc(owner, 'clubs', CLUB, 'fees', '2026-07'))));
await T('소유자가 아닌 총무는 임명 불가',
  assertFails(updateDoc(doc(env.authenticatedContext('mem2').firestore(),
    'clubs', CLUB, 'members', 'mem1'), { role: '회장' })));
await env.withSecurityRulesDisabled(async (ctx) => {
  await updateDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'mem2'), { role: '회원' });
});
await T('일반 회원의 역할 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem2'), { role: '총무' })));
await T('본인이 자기 역할 승격 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { role: '회장' })));
await T('회원 본인 프로필(성별·지역) 수정 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { gender: 'M', region: '서울 송파구' })));
await T('본인이 자기 조 올리기 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { grade: 'A' })));
await T('본인이 자기 부수 올리기 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { busu: '1부' })));
await T('운영진의 회원 부수·조 배정 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem1'), { busu: '3부', grade: 'A' })));
/* 출생 연도 — 비어 있을 때 본인이 한 번, 그 뒤로는 회장만. 확인 표시는 운영진만 */
await T('본인의 출생 연도 처음 입력 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { birthYear: 1980 })));
await T('본인의 출생 연도 바꾸기 거부(잠금)',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { birthYear: 1990 })));
await T('본인이 자기 출생 연도에 확인 표시 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { birthYearCheckedBy: 'mem1', birthYearCheckedAt: 'x' })));
await T('운영진의 출생 연도 확인 표시 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem1'), { birthYearCheckedBy: 'owner1', birthYearCheckedAt: 'x' })));
await T('회장의 출생 연도 초기화 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem1'), { birthYear: 0, birthYearCheckedBy: '', birthYearCheckedAt: '' })));
await T('운영진의 회원 삭제 허용',
  assertSucceeds(deleteDoc(doc(owner, 'clubs', CLUB, 'members', 'local:abc'))));
await T('회장의 지출 등록 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'expenses', 'e1'),
    { date: '2099-01-05', category: '코트 대관', amount: 120000, venueId: null })));
await T('코트장별 지출 등록 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'expenses', 'e2'),
    { date: '2099-01-06', category: '코트 대관', amount: 80000, venueId: 'v1' })));
await T('일반 회원의 지출 조회 거부(회장·총무 전용)',
  assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'expenses', 'e1'))));
await T('일반 회원의 회비 조회 거부(회장·총무 전용)',
  assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'fees', '2026-07'))));
await T('운영진의 원포인트 영상 등록 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'tips', 't1'), { title: '포핸드', category: '포핸드', url: 'https://youtu.be/abc' })));
await T('회원의 원포인트 조회 허용',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'tips', 't1'))));
await T('일반 회원의 원포인트 영상 등록 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'tips', 't2'), { title: 'x', category: '서브', url: 'https://youtu.be/abc' })));
await T('일반 회원의 원포인트 추천 표시 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'tips', 't1'), { pinned: true })));
await T('일반 회원의 원포인트 영상 삭제 거부',
  assertFails(deleteDoc(doc(mem1, 'clubs', CLUB, 'tips', 't1'))));
await T('운영진의 원포인트 추천·수정 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'tips', 't1'), { pinned: true, level: 'beginner' })));

console.log('\n[구력 확인제도 — startedAt 잠금]');
await T('비어 있을 때 본인이 처음 입력 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { startedAt: '2019-03-01' })));
await T('기록된 구력을 본인이 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { startedAt: '2024-01-01' })));
await T('기록된 구력을 총무가 변경 거부(회장 아님)', (async () => {
  // mem2 를 잠시 총무로 만들어 확인 후 복구
  await env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'mem2'), { role: '총무' });
  });
  const r = assertFails(updateDoc(
    doc(env.authenticatedContext('mem2').firestore(), 'clubs', CLUB, 'members', 'mem1'),
    { startedAt: '2024-01-01' },
  ));
  await r;
  await env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'mem2'), { role: '회원' });
  });
})());
await T('회장의 구력 초기화 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'members', 'mem1'), { startedAt: '' })));
await T('초기화 후 본인이 다시 입력 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { startedAt: '2019-03-01' })));
await T('구력 잠금과 무관한 필드는 그대로 수정 가능',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'), { region: '경기 성남시' })));
// 뒤 테스트가 mem1 프로필을 쓰므로 startedAt 은 남겨둬도 무방

console.log('\n[참가투표]');
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'clubs', CLUB, 'polls', 'pl1'),
    { type: 'choice', title: '유니폼 색', options: ['빨강', '파랑'], votes: {}, closed: false });
  await setDoc(doc(db, 'clubs', CLUB, 'polls', 'pl2'),
    { type: 'attend', title: '마감된 투표', votes: {}, closed: true });
});
await T('회원의 투표 조회 허용',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'polls', 'pl1'))));
await T('회원이 자기 표 던지기 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'polls', 'pl1'), { 'votes.mem1': '0' })));
await T('남의 표 조작 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'polls', 'pl1'), { 'votes.mem2': '1' })));
await T('회원의 투표 제목 변경 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'polls', 'pl1'), { title: '바꿔치기' })));
await T('회원의 투표 마감 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'polls', 'pl1'), { closed: true })));
await T('마감된 투표에 표 던지기 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'polls', 'pl2'), { 'votes.mem1': 'yes' })));
await T('회원의 투표 개설 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'polls', 'pl3'), { title: '맘대로', votes: {} })));
await T('운영진의 투표 개설 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'polls', 'pl3'),
    { type: 'attend', title: '회식', votes: {}, closed: false })));
await T('운영진의 투표 마감 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'polls', 'pl3'), { closed: true })));
await T('회원의 투표 삭제 거부',
  assertFails(deleteDoc(doc(mem1, 'clubs', CLUB, 'polls', 'pl3'))));
await T('운영진의 투표 삭제 허용',
  assertSucceeds(deleteDoc(doc(owner, 'clubs', CLUB, 'polls', 'pl3'))));
await T('비멤버의 투표 조회 거부',
  assertFails(getDoc(doc(outsider, 'clubs', CLUB, 'polls', 'pl1'))));

console.log('\n[없앤 기능은 막혀 있다 — 클럽 채팅]');
/* 채팅 기능을 걷어냈다. 화면과 코드를 지우는 것으로는 부족하다 —
   규칙이 남아 있으면 그 경로는 여전히 열려 있고, 앱이 아닌 다른
   방법으로 읽고 쓸 수 있다. 기본값이 "모두 거부"인지 확인한다. */
await T('없앤 채팅에 회원도 쓸 수 없다',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'messages', 'msg1'),
    { body: '안녕하세요', authorId: 'mem1' })));
await T('없앤 채팅은 회원도 읽을 수 없다',
  assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'messages', 'msg1'))));
await T('없앤 채팅은 운영진도 읽을 수 없다',
  assertFails(getDoc(doc(owner, 'clubs', CLUB, 'messages', 'msg1'))));

console.log('\n[서비스 현황 카운터]');
await T('로그인 사용자의 카운터 증가 허용',
  assertSucceeds(setDoc(doc(mem1, 'stats', 'service'), { clubs: 1 }, { merge: true })));
await T('비로그인 카운터 증가 거부',
  assertFails(setDoc(doc(anon, 'stats', 'service'), { clubs: 99 }, { merge: true })));
await T('카운터 삭제 거부(운영진도)',
  assertFails(deleteDoc(doc(owner, 'stats', 'service'))));

console.log('\n[공개 클럽 목록 / 가입 신청 승인]');
await T('운영진의 공개 목록 등록 허용',
  assertSucceeds(setDoc(doc(owner, 'clubDirectory', CLUB),
    { name: '테스트클럽', nameLower: '테스트클럽', region: '경기 과천시', memberCount: 3, searchable: true })));
await T('비회원도 공개 목록 조회 허용(검색)',
  assertSucceeds(getDoc(doc(outsider, 'clubDirectory', CLUB))));
await T('비회원의 공개 목록 열거 허용(검색)',
  assertSucceeds(getDocs(collection(outsider, 'clubDirectory'))));
await T('비로그인 공개 목록 조회 거부',
  assertFails(getDoc(doc(anon, 'clubDirectory', CLUB))));
await T('타 클럽 사용자의 공개 목록 변조 거부',
  assertFails(updateDoc(doc(outsider, 'clubDirectory', CLUB), { name: '탈취됨' })));
await T('일반 회원의 공개 목록 변조 거부',
  assertFails(updateDoc(doc(mem1, 'clubDirectory', CLUB), { memberCount: 999 })));

await T('비회원의 가입 신청 생성 허용',
  assertSucceeds(setDoc(doc(outsider, 'clubs', CLUB, 'joinRequests', 'other9'),
    { name: '신청자', gender: 'M', status: 'pending' })));
await T('남의 이름으로 가입 신청 거부',
  assertFails(setDoc(doc(outsider, 'clubs', CLUB, 'joinRequests', 'someoneelse'),
    { name: '사칭', status: 'pending' })));
await T('처음부터 approved 로 신청 거부',
  assertFails(setDoc(doc(joiner, 'clubs', CLUB, 'joinRequests', 'newbie'),
    { name: '자가승인', status: 'approved' })));
await T('신청에 role 끼워넣기 거부',
  assertFails(setDoc(doc(joiner, 'clubs', CLUB, 'joinRequests', 'newbie'),
    { name: '자가임명', status: 'pending', role: '회장' })));
await T('신청자 본인의 신청 조회 허용',
  assertSucceeds(getDoc(doc(outsider, 'clubs', CLUB, 'joinRequests', 'other9'))));
await T('남의 신청 조회 거부',
  assertFails(getDoc(doc(joiner, 'clubs', CLUB, 'joinRequests', 'other9'))));
await T('운영진의 신청 목록 열람 허용',
  assertSucceeds(getDocs(collection(owner, 'clubs', CLUB, 'joinRequests'))));
await T('일반 회원의 신청 목록 열람 거부',
  assertFails(getDocs(collection(mem1, 'clubs', CLUB, 'joinRequests'))));
await T('신청자가 스스로 승인 처리 거부',
  assertFails(updateDoc(doc(outsider, 'clubs', CLUB, 'joinRequests', 'other9'), { status: 'approved' })));
await T('일반 회원의 승인 처리 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'joinRequests', 'other9'), { status: 'approved' })));
await T('운영진의 승인 처리 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'joinRequests', 'other9'), { status: 'approved' })));
await T('승인 후 운영진의 회원 등록 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'members', 'other9'),
    { name: '신청자', gender: 'M', grade: 'B', role: '회원', status: '활동' })));
await T('신청자 본인의 신청 취소(삭제) 허용',
  assertSucceeds(deleteDoc(doc(outsider, 'clubs', CLUB, 'joinRequests', 'other9'))));
// 원상 복구 — 뒤의 "비멤버" 테스트가 other9 를 외부인으로 가정한다
await env.withSecurityRulesDisabled(async (ctx) => {
  await deleteDoc(doc(ctx.firestore(), 'clubs', CLUB, 'members', 'other9'));
});

console.log('\n[용품 = 앱 운영자 전용(루트 /gear)]');
const appAdmin = env.authenticatedContext('appboss').firestore();
await T('앱 운영자의 용품 등록 허용',
  assertSucceeds(setDoc(doc(appAdmin, 'gear', 'g1'), { title: '라켓', category: '라켓', price: 290000 })));
await T('앱 운영자의 용품 수정 허용',
  assertSucceeds(updateDoc(doc(appAdmin, 'gear', 'g1'), { price: 250000 })));
await T('일반 회원의 용품 조회 허용(전 클럽 공용)',
  assertSucceeds(getDoc(doc(mem1, 'gear', 'g1'))));
await T('타 클럽 사용자도 용품 조회 허용',
  assertSucceeds(getDoc(doc(outsider, 'gear', 'g1'))));
await T('비로그인 용품 조회 거부',
  assertFails(getDoc(doc(anon, 'gear', 'g1'))));
await T('클럽 운영진(총무)의 용품 등록 거부',
  assertFails(setDoc(doc(owner, 'gear', 'g2'), { title: '몰래광고' })));
await T('일반 회원의 용품 등록 거부',
  assertFails(setDoc(doc(mem1, 'gear', 'g3'), { title: '몰래광고' })));
await T('일반 회원의 용품 삭제 거부',
  assertFails(deleteDoc(doc(mem1, 'gear', 'g1'))));
await T('앱 운영자의 용품 삭제 허용',
  assertSucceeds(deleteDoc(doc(appAdmin, 'gear', 'g1'))));
await T('앱 운영자 명단 조회 허용(내 권한 확인용)',
  assertSucceeds(getDoc(doc(mem1, 'appAdmins', 'appboss'))));
await T('앱 운영자 명단 자가 등록 거부',
  assertFails(setDoc(doc(mem1, 'appAdmins', 'mem1'), { note: '내가 운영자' })));
/* 2026-08-21 정책 변경: 앱 운영자는 앱 안에서 인수인계할 수 있어야 한다.
   예전에는 콘솔에서만 가능해서 내가 사라지면 아무도 관리할 수 없었다.
   ⚠️ 여기서 mem1 을 승격시키면 뒤따르는 광고 집계 테스트가 통째로 무너진다
      (mem1 이 앱 운영자가 되어 "회원은 못 본다"가 거짓이 된다).
      실제로 그렇게 깨졌다. 승격 대상은 아무 데도 안 쓰는 uid 로 둔다. */
await T('앱 운영자가 명단에 다른 사람을 추가 허용(인수인계)',
  assertSucceeds(setDoc(doc(appAdmin, 'appAdmins', 'spare-admin'), { note: '승격' })));
await T('추가한 사람을 다시 내리기 허용',
  assertSucceeds(deleteDoc(doc(appAdmin, 'appAdmins', 'spare-admin'))));

console.log('\n[광고 집계(루트 /adStats)]');
await T('회원의 노출/클릭 집계 기록 허용',
  assertSucceeds(setDoc(doc(mem1, 'adStats', 'g1'), { impressions: 1 }, { merge: true })));
await T('타 클럽 사용자도 집계 기록 허용',
  assertSucceeds(setDoc(doc(outsider, 'adStats', 'g1'), { clicks: 1 }, { merge: true })));
await T('비로그인 집계 기록 거부',
  assertFails(setDoc(doc(anon, 'adStats', 'g1'), { clicks: 1 }, { merge: true })));
await T('회원의 광고 성과 조회 거부(앱 운영자 전용)',
  assertFails(getDoc(doc(mem1, 'adStats', 'g1'))));
await T('앱 운영자의 광고 성과 조회 허용',
  assertSucceeds(getDoc(doc(appAdmin, 'adStats', 'g1'))));
await T('회원의 집계 삭제 거부',
  assertFails(deleteDoc(doc(mem1, 'adStats', 'g1'))));

console.log('\n[일회성 정산 — 참여자는 자기 몫을 알아야 한다]');
await T('회장의 일회성 정산 개설 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'duesPools', 'p1'),
    { title: '9월 회식', total: 120000, participants: ['mem1'], paid: {} })));
await T('회원의 정산 조회 허용(내 몫이 얼마인지)',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'duesPools', 'p1'))));
await T('회원이 자기 납부를 체크하는 것 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'duesPools', 'p1'), { 'paid.mem1': true })));
await T('회원의 정산 개설 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'duesPools', 'p2'), { title: '가짜' })));
await T('비회원의 정산 조회 거부',
  assertFails(getDoc(doc(env.authenticatedContext('outsider2').firestore(),
    'clubs', CLUB, 'duesPools', 'p1'))));

console.log('\n[회원 개인 납부 내역 — 본인은 보되 고칠 수는 없다]');
await T('회장의 개인 납부 기록 작성 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'memberFees', 'mem1'),
    { periods: { '2026-08': { paid: true, amount: 30000 } } })));
await T('본인의 납부 내역 조회 허용',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'memberFees', 'mem1'))));
await T('남의 납부 내역 조회 거부',
  assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'memberFees', 'mem2'))));
await T('본인이 자기 납부 여부를 바꾸는 것 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'memberFees', 'mem1'),
    { periods: { '2026-09': { paid: true, amount: 30000 } } })));
await T('본인이 미납을 납부로 뒤집는 것 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'memberFees', 'mem1'),
    { 'periods.2026-08.paid': false })));
await T('본인의 확인 요청(claims) 작성 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'memberFees', 'mem1'),
    { claims: { '2026-08': { note: '8/1 이체했습니다', resolved: false } } })));
await T('claims 와 함께 periods 를 바꾸는 것 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'memberFees', 'mem1'),
    { claims: { '2026-09': {} }, periods: { '2026-09': { paid: true } } })));
await T('남의 확인 요청 작성 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'memberFees', 'mem2'),
    { claims: { '2026-08': { note: '가짜' } } })));
await T('회장은 확인 요청을 처리할 수 있다',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'memberFees', 'mem1'),
    { claims: { '2026-08': { resolved: true } } }, { merge: true })));
await T('비회원의 개인 납부 내역 조회 거부',
  assertFails(getDoc(doc(env.authenticatedContext('outsider').firestore(),
    'clubs', CLUB, 'memberFees', 'mem1'))));

console.log('\n[총무 도구 — 회비 관련 문서는 회장·총무만]');
await T('회장의 입금자명 별칭 저장 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'meta', 'feeAliases'), { map: { 김철수부인: 'mem1' } })));
await T('일반 회원의 별칭 조회 거부',
  assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'meta', 'feeAliases'))));
await T('일반 회원의 별칭 저장 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'meta', 'feeAliases'), { map: {} })));
await T('회장의 독촉 기록 저장 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'meta', 'dunning'), { sent: { '2026-08': { first: '2026-08-11' } } })));
await T('일반 회원의 독촉 기록 조회 거부',
  assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'meta', 'dunning'))));
await T('회장의 회비 외 수입 등록 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'incomes', 'i1'),
    { label: '게스트비', amount: 60000, date: '2026-01-01' })));
await T('일반 회원의 수입 조회 거부',
  assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'incomes', 'i1'))));
await T('인수인계 이력은 회원도 조회 가능(누가 총무인지)',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'meta', 'handover'))));
await T('일반 회원의 인수인계 이력 수정 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'meta', 'handover'), { history: [] })));
await T('편성 규칙은 회원도 조회 가능',
  assertSucceeds(getDoc(doc(mem1, 'clubs', CLUB, 'meta', 'rules'))));

/* ---------------- 클럽 교류전 ----------------
   두 클럽이 같은 문서를 본다. 권한을 한쪽에 몰아 두지 않으면
   마지막에 누른 쪽이 이기는 대진표가 된다. */
console.log('\n[클럽 교류전]');
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  // 상대 클럽 B — 회장 bpres, 회원 bmem
  await setDoc(doc(db, 'clubs', 'club2'), { name: '상대클럽', ownerId: 'bpres', inviteCode: 'ZZZ999' });
  await setDoc(doc(db, 'clubs', 'club2', 'members', 'bpres'), { name: 'B회장', gender: 'M', role: '회장', status: '활동' });
  await setDoc(doc(db, 'clubs', 'club2', 'members', 'bmem'), { name: 'B회원', gender: 'F', role: '회원', status: '활동' });
  await setDoc(doc(db, 'clubMatches', 'cm1'), {
    kind: 'linked', hostClubId: CLUB, hostClubName: '테스트클럽',
    guestClubId: 'club2', guestClubName: '상대클럽',
    date: '2099-09-01', status: 'pending', createdBy: 'owner1',
    config: {}, hostRoster: [], guestRoster: [], matches: [],
  });
});
const bpres = env.authenticatedContext('bpres').firestore();
const bmem = env.authenticatedContext('bmem').firestore();

await T('주최 클럽 운영진의 교류전 개설 허용',
  assertSucceeds(setDoc(doc(owner, 'clubMatches', 'cm2'), {
    kind: 'linked', hostClubId: CLUB, hostClubName: '테스트클럽',
    guestClubId: 'club2', guestClubName: '상대클럽',
    date: '2099-10-01', status: 'pending', createdBy: 'owner1',
  })));
await T('남의 클럽 이름으로 개설 거부',
  assertFails(setDoc(doc(bpres, 'clubMatches', 'cm3'), {
    kind: 'linked', hostClubId: CLUB, hostClubName: '테스트클럽',
    guestClubId: 'club2', status: 'pending', createdBy: 'bpres',
  })));
await T('일반 회원의 개설 거부',
  assertFails(setDoc(doc(mem1, 'clubMatches', 'cm4'), {
    kind: 'linked', hostClubId: CLUB, guestClubId: 'club2',
    status: 'pending', createdBy: 'mem1',
  })));
await T('수락 상태로 바로 만드는 것 거부(상대 동의 없이 진행 금지)',
  assertFails(setDoc(doc(owner, 'clubMatches', 'cm5'), {
    kind: 'linked', hostClubId: CLUB, guestClubId: 'club2',
    status: 'accepted', createdBy: 'owner1',
  })));

await T('양쪽 클럽 회원 모두 읽기 허용(선수도 대진을 봐야 한다)',
  assertSucceeds(getDoc(doc(mem1, 'clubMatches', 'cm1'))));
await T('상대 클럽 회원도 읽기 허용',
  assertSucceeds(getDoc(doc(bmem, 'clubMatches', 'cm1'))));
await T('무관한 클럽 사용자의 읽기 거부',
  assertFails(getDoc(doc(outsider, 'clubMatches', 'cm1'))));

await T('초대받은 클럽 운영진의 수락 허용',
  assertSucceeds(updateDoc(doc(bpres, 'clubMatches', 'cm1'),
    { status: 'accepted', respondedBy: 'bpres' })));
await T('초대받은 클럽의 자기 명단 입력 허용',
  assertSucceeds(updateDoc(doc(bpres, 'clubMatches', 'cm1'),
    { guestRoster: [{ id: 'bmem', name: 'B회원', gender: 'F' }] })));
await T('초대받은 클럽이 주최 명단을 고치는 것 거부',
  assertFails(updateDoc(doc(bpres, 'clubMatches', 'cm1'),
    { hostRoster: [{ id: 'x', name: '가짜' }] })));
await T('초대받은 클럽이 대진표를 고치는 것 거부(운영은 주최가 한다)',
  assertFails(updateDoc(doc(bpres, 'clubMatches', 'cm1'),
    { matches: [{ id: 'm1', teamA: [], teamB: [] }] })));
await T('초대받은 클럽이 설정을 고치는 것 거부',
  assertFails(updateDoc(doc(bpres, 'clubMatches', 'cm1'), { config: { courts: 9 } })));
await T('초대받은 클럽이 임의 상태로 바꾸는 것 거부',
  assertFails(updateDoc(doc(bpres, 'clubMatches', 'cm1'), { status: 'done' })));
await T('상대 클럽 일반 회원의 수락 거부',
  assertFails(updateDoc(doc(bmem, 'clubMatches', 'cm1'), { status: 'accepted' })));

await T('주최 클럽 운영진의 대진 저장 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubMatches', 'cm1'),
    { matches: [{ id: 'm1', round: 1, court: 1, teamA: [], teamB: [] }] })));
await T('주최 클럽의 설정 변경 허용',
  assertSucceeds(updateDoc(doc(owner, 'clubMatches', 'cm1'), { config: { courts: 3, rounds: 5 } })));
await T('주최가 상대 클럽을 몰래 갈아치우는 것 거부',
  assertFails(updateDoc(doc(owner, 'clubMatches', 'cm1'), { guestClubId: 'club3' })));
await T('주최가 주최 클럽 자체를 바꾸는 것 거부',
  assertFails(updateDoc(doc(owner, 'clubMatches', 'cm1'), { hostClubId: 'club2' })));
await T('주최 클럽 일반 회원의 대진 수정 거부',
  assertFails(updateDoc(doc(mem1, 'clubMatches', 'cm1'), { matches: [] })));
await T('무관한 사용자의 수정 거부',
  assertFails(updateDoc(doc(outsider, 'clubMatches', 'cm1'), { status: 'canceled' })));
await T('상대 클럽의 삭제 거부',
  assertFails(deleteDoc(doc(bpres, 'clubMatches', 'cm1'))));
await T('주최 클럽의 삭제 허용',
  assertSucceeds(deleteDoc(doc(owner, 'clubMatches', 'cm2'))));

console.log('\n[회비/기타]');
await T('회원 회비 쓰기 거부',
  assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'fees', '2026-07'), { paid: { mem1: true } })));
await T('비멤버의 클럽 문서 읽기 거부',
  assertFails(getDoc(doc(outsider, 'clubs', CLUB))));

console.log('\n[앱 운영자 명단 — 인수인계는 되되, 아무나 되면 안 된다]');
await T('앱 운영자가 다른 사람을 앱 운영자로 세우기 허용',
  assertSucceeds(setDoc(doc(appAdmin, 'appAdmins', 'newboss'), { note: '인수인계' })));
await T('일반 회원이 스스로 앱 운영자가 되는 것 거부',
  assertFails(setDoc(doc(mem1, 'appAdmins', 'mem1'), { note: '내가 왕' })));
await T('클럽 회장이라도 앱 운영자를 세우는 것 거부',
  assertFails(setDoc(doc(owner, 'appAdmins', 'owner1'), { note: '회장이니까' })));
await T('앱 운영자가 남을 내리는 것 허용',
  assertSucceeds(deleteDoc(doc(appAdmin, 'appAdmins', 'newboss'))));
await T('앱 운영자가 스스로를 내리는 것 거부 — 마지막 한 명이면 아무도 안 남는다',
  assertFails(deleteDoc(doc(appAdmin, 'appAdmins', 'appboss'))));
await T('일반 회원의 앱 운영자 삭제 거부',
  assertFails(deleteDoc(doc(mem1, 'appAdmins', 'appboss'))));

console.log('\n[공개 클럽 목록 — 앱 운영자도 노출을 끌 수 있다]');
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'clubDirectory', 'club9'),
    { name: '남의클럽', searchable: true });
});
await T('앱 운영자가 남의 클럽 노출을 끄는 것 허용',
  assertSucceeds(setDoc(doc(appAdmin, 'clubDirectory', 'club9'), { searchable: false }, { merge: true })));
await T('그 클럽 운영진의 수정은 그대로 허용',
  assertSucceeds(setDoc(doc(owner, 'clubDirectory', CLUB), { searchable: true }, { merge: true })));
await T('무관한 회원의 남의 클럽 목록 수정 거부',
  assertFails(setDoc(doc(mem1, 'clubDirectory', 'club9'), { searchable: true }, { merge: true })));

console.log('\n[테스트 알림 일감 — 남에게 쏘는 통로가 되면 안 된다]');
await T('운영진이 본인 이름으로 테스트 일감 만들기 허용',
  assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'tj1'),
    { type: 'test', by: 'owner1', status: 'queued' })));
await T('남의 이름으로 테스트 일감 만들기 거부',
  assertFails(setDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'tj2'),
    { type: 'test', by: 'mem1', status: 'queued' })));
/* 2026-12-22 정책 변경: 테스트 알림은 본인에게만 가므로 일반 회원도 요청할 수 있다 */
await T('일반 회원의 자기 테스트 일감 생성 허용',
  assertSucceeds(setDoc(doc(mem1, 'clubs', CLUB, 'pushJobs', 'tj3'),
    { type: 'test', by: 'mem1', status: 'queued' })));
await T('모르는 종류의 일감 거부',
  assertFails(setDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'tj4'),
    { type: 'spam', by: 'owner1', status: 'queued' })));
await T('클라이언트가 결과를 조작하는 것 거부(update 전면 차단)',
  assertFails(updateDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'tj1'), { status: 'done' })));

console.log('\n[푸시 토큰 — 본인이 자기 문서에 쓸 수 있어야 알림이 산다]');
/* 알림이 통째로 죽는 경로가 두 개다: 토큰을 못 받거나, 받아도 저장을 못 하거나.
   저장 쪽은 규칙이 막으면 조용히 실패하므로 여기서 못박아 둔다. */
await T('본인이 자기 문서에 pushToken 쓰기 허용',
  assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'),
    { pushToken: 'ExponentPushToken[aaaa]' })));
await T('남의 문서에 pushToken 쓰기 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem2'),
    { pushToken: 'ExponentPushToken[bbbb]' })));
await T('비멤버가 남의 문서에 pushToken 쓰기 거부',
  assertFails(updateDoc(doc(outsider, 'clubs', CLUB, 'members', 'mem1'),
    { pushToken: 'ExponentPushToken[cccc]' })));
await T('토큰을 쓰면서 role 을 몰래 끼워 넣는 것 거부',
  assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'members', 'mem1'),
    { pushToken: 'ExponentPushToken[dddd]', role: '회장' })));

console.log('\n[코치 — 승인이 곧 지급 결정이라 상태는 앱 운영자만]');
/* 픽스처: 코치 프로필 두 건과 영상 한 건.
   coach1 은 아직 대기, coach2 는 이미 승인된 상태로 둔다. */
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'coaches', 'coach1'),
    { name: '김코치', regionText: '서울 강남구', career: '10년', status: 'pending' });
  await setDoc(doc(db, 'coaches', 'coach2'),
    { name: '박코치', regionText: '서울 송파구', career: '8년', status: 'approved',
      reviewedBy: 'appboss', reviewedAt: '2026-08-01' });
  await setDoc(doc(db, 'coachVideos', 'v1'),
    { coachId: 'coach1', title: '포핸드', url: 'https://youtu.be/aaaaaa', status: 'pending' });
  await setDoc(doc(db, 'coachVideos', 'v2'),
    { coachId: 'coach1', title: '백핸드', url: 'https://youtu.be/bbbbbb', status: 'approved' });
  await setDoc(doc(db, 'coachBillings', 'coach1_2026-08'),
    { coachId: 'coach1', month: '2026-08', amount: 50000, status: 'billed' });
  await setDoc(doc(db, 'gearOrders', 'o1'),
    { buyerUid: 'mem1', title: '라켓', amount: 53000, status: 'placed', addr: '서울시 ...' });
});

const coach1 = env.authenticatedContext('coach1').firestore();
const coach2 = env.authenticatedContext('coach2').firestore();
const boss = env.authenticatedContext('appboss').firestore();

await T('로그인 회원의 코치 목록 읽기 허용',
  assertSucceeds(getDocs(collection(mem1, 'coaches'))));
await T('비로그인 코치 읽기 거부',
  assertFails(getDoc(doc(anon, 'coaches', 'coach2'))));

await T('본인 프로필 생성 허용(대기 상태로)',
  assertSucceeds(setDoc(doc(env.authenticatedContext('coach3').firestore(), 'coaches', 'coach3'),
    { name: '최코치', regionText: '경기 성남시', career: '3년', status: 'pending' })));
await T('남의 uid 로 프로필 생성 거부',
  assertFails(setDoc(doc(coach1, 'coaches', 'coach9'),
    { name: '가짜', regionText: '서울', career: '1년', status: 'pending' })));
await T('처음부터 승인 상태로 만드는 것 거부',
  assertFails(setDoc(doc(env.authenticatedContext('coach4').firestore(), 'coaches', 'coach4'),
    { name: '자칭', regionText: '서울', career: '1년', status: 'approved' })));
await T('만들면서 심사 기록을 끼워 넣는 것 거부',
  assertFails(setDoc(doc(env.authenticatedContext('coach5').firestore(), 'coaches', 'coach5'),
    { name: '자칭', regionText: '서울', career: '1년', status: 'pending', reviewedBy: 'appboss' })));

await T('본인이 대기 상태에서 내용 수정 허용',
  assertSucceeds(updateDoc(doc(coach1, 'coaches', 'coach1'), { career: '11년', status: 'pending' })));
await T('본인이 스스로 승인으로 올리는 것 거부',
  assertFails(updateDoc(doc(coach1, 'coaches', 'coach1'), { status: 'approved' })));
await T('본인이 심사자 기록을 쓰는 것 거부',
  assertFails(updateDoc(doc(coach1, 'coaches', 'coach1'),
    { status: 'pending', reviewedBy: 'appboss' })));
/* 순서가 중요하다 — 아래 두 건은 coach2 가 'approved' 인 상태에서 시작해야 한다.
   먼저 "대기로 내리는" 쪽을 돌리면 coach2 가 pending 이 되어, 다음 검사가
   막혀야 할 이유 자체를 잃고 조용히 통과해 버린다. 실제로 한 번 겪었다. */
await T('승인 상태를 유지한 채 내용만 바꾸는 것 거부',
  assertFails(updateDoc(doc(coach2, 'coaches', 'coach2'), { career: '20년' })));
await T('승인된 프로필을 본인이 고치면 대기로 내려가야 통과',
  assertSucceeds(updateDoc(doc(coach2, 'coaches', 'coach2'), { career: '9년', status: 'pending' })));
await T('남의 프로필 수정 거부',
  assertFails(updateDoc(doc(coach1, 'coaches', 'coach2'), { career: '조작', status: 'pending' })));
await T('일반 회원의 코치 프로필 수정 거부',
  assertFails(updateDoc(doc(mem1, 'coaches', 'coach1'), { status: 'pending', career: '조작' })));
await T('앱 운영자의 승인 허용',
  assertSucceeds(updateDoc(doc(boss, 'coaches', 'coach1'),
    { status: 'approved', reviewedBy: 'appboss', reviewedAt: '2026-08-19' })));
await T('앱 운영자의 반려 허용',
  assertSucceeds(updateDoc(doc(boss, 'coaches', 'coach1'),
    { status: 'rejected', rejectReason: '경력 확인 불가', reviewedBy: 'appboss' })));

console.log('\n[코치 영상]');
await T('회원의 영상 목록 읽기 허용',
  assertSucceeds(getDocs(collection(mem1, 'coachVideos'))));
await T('본인 영상 등록 허용(대기 상태로)',
  assertSucceeds(setDoc(doc(coach1, 'coachVideos', 'v3'),
    { coachId: 'coach1', title: '발리', url: 'https://youtu.be/cccccc', status: 'pending' })));
await T('남의 이름으로 영상 등록 거부',
  assertFails(setDoc(doc(coach1, 'coachVideos', 'v4'),
    { coachId: 'coach2', title: '도용', url: 'https://youtu.be/dddddd', status: 'pending' })));
await T('처음부터 승인된 영상 등록 거부',
  assertFails(setDoc(doc(coach1, 'coachVideos', 'v5'),
    { coachId: 'coach1', title: '무단', url: 'https://youtu.be/eeeeee', status: 'approved' })));
await T('본인 영상 내용 수정 허용(대기로)',
  assertSucceeds(updateDoc(doc(coach1, 'coachVideos', 'v1'), { title: '포핸드 교정', status: 'pending' })));
await T('본인이 자기 영상을 승인하는 것 거부',
  assertFails(updateDoc(doc(coach1, 'coachVideos', 'v1'), { status: 'approved' })));
await T('승인된 영상을 승인 상태 그대로 바꿔치우는 것 거부',
  assertFails(updateDoc(doc(coach1, 'coachVideos', 'v2'), { url: 'https://youtu.be/zzzzzz' })));
await T('남의 영상 수정 거부',
  assertFails(updateDoc(doc(coach2, 'coachVideos', 'v1'), { title: '조작', status: 'pending' })));
await T('앱 운영자의 영상 승인 허용',
  assertSucceeds(updateDoc(doc(boss, 'coachVideos', 'v1'),
    { status: 'approved', reviewedBy: 'appboss' })));
await T('본인 영상 삭제 허용',
  assertSucceeds(deleteDoc(doc(coach1, 'coachVideos', 'v3'))));
await T('남의 영상 삭제 거부',
  assertFails(deleteDoc(doc(coach2, 'coachVideos', 'v1'))));

console.log('\n[코치 광고비 — 코치가 앱에 내는 돈. 앱 운영자의 장부]');
await T('코치 본인도 청구 내역을 볼 수 없다',
  assertFails(getDoc(doc(coach1, 'coachBillings', 'coach1_2026-08'))));
await T('일반 회원의 청구 내역 읽기 거부',
  assertFails(getDoc(doc(mem1, 'coachBillings', 'coach1_2026-08'))));
await T('코치가 자기 청구액을 깎는 것 거부',
  assertFails(updateDoc(doc(coach1, 'coachBillings', 'coach1_2026-08'), { amount: 0 })));
await T('코치가 스스로 입금 완료로 바꾸는 것 거부',
  assertFails(updateDoc(doc(coach1, 'coachBillings', 'coach1_2026-08'), { status: 'paid' })));
await T('앱 운영자의 청구 내역 읽기 허용',
  assertSucceeds(getDoc(doc(boss, 'coachBillings', 'coach1_2026-08'))));
await T('앱 운영자의 입금 확인 허용',
  assertSucceeds(updateDoc(doc(boss, 'coachBillings', 'coach1_2026-08'), { status: 'paid' })));

console.log('\n[용품 주문 — 배송지가 남의 눈에 보이면 안 된다]');
await T('본인 주문 읽기 허용',
  assertSucceeds(getDoc(doc(mem1, 'gearOrders', 'o1'))));
await T('남의 주문 읽기 거부',
  assertFails(getDoc(doc(coach1, 'gearOrders', 'o1'))));
await T('앱 운영자의 주문 읽기 허용',
  assertSucceeds(getDoc(doc(boss, 'gearOrders', 'o1'))));
await T('본인 이름으로 주문 접수 허용',
  assertSucceeds(setDoc(doc(mem1, 'gearOrders', 'o2'),
    { buyerUid: 'mem1', title: '그립', amount: 8000, status: 'placed', addr: '서울시 ...' })));
await T('남의 이름으로 주문 접수 거부',
  assertFails(setDoc(doc(mem1, 'gearOrders', 'o3'),
    { buyerUid: 'coach1', title: '도용', amount: 8000, status: 'placed', addr: 'x' })));
await T('접수 상태에서 본인 취소 허용',
  assertSucceeds(updateDoc(doc(mem1, 'gearOrders', 'o2'), { status: 'canceled' })));
await T('회원이 스스로 입금 확인으로 넘기는 것 거부',
  assertFails(updateDoc(doc(mem1, 'gearOrders', 'o1'), { status: 'paid' })));
await T('앱 운영자의 상태 변경 허용',
  assertSucceeds(updateDoc(doc(boss, 'gearOrders', 'o1'), { status: 'paid' })));
await T('회원의 주문 삭제 거부',
  assertFails(deleteDoc(doc(mem1, 'gearOrders', 'o1'))));

/* ============================================================
   공개 대회 — 협회·지자체가 여는 큰 대회 게시판.
   아무나 올리면 광고판이 되고, 요강이 틀린 대회에 헛걸음한 사람이
   앱을 탓하게 된다. 그래서 등록은 앱 운영자만.
   ============================================================ */
console.log('\n[공개 대회]');
await T('앱 운영자의 대회 등록 허용',
  assertSucceeds(setDoc(doc(appAdmin, 'openTournaments', 'op1'),
    { name: '2026 던롭 X-OPEN', sido: '서울', startDate: '2099-10-10' })));
await T('회원의 대회 읽기 허용',
  assertSucceeds(getDoc(doc(mem1, 'openTournaments', 'op1'))));
await T('타 클럽 사용자도 읽기 허용(클럽과 무관한 정보다)',
  assertSucceeds(getDocs(collection(outsider, 'openTournaments'))));
await T('비로그인 읽기 거부',
  assertFails(getDoc(doc(anon, 'openTournaments', 'op1'))));
await T('클럽 운영진의 대회 등록 거부(앱 운영자 전용)',
  assertFails(setDoc(doc(owner, 'openTournaments', 'op2'),
    { name: '우리가 올린 대회', startDate: '2099-10-10' })));
await T('회원의 대회 수정 거부',
  assertFails(updateDoc(doc(mem1, 'openTournaments', 'op1'), { name: '바뀜' })));
await T('회원의 대회 삭제 거부',
  assertFails(deleteDoc(doc(mem1, 'openTournaments', 'op1'))));
await T('앱 운영자의 대회 수정 허용',
  assertSucceeds(updateDoc(doc(appAdmin, 'openTournaments', 'op1'), { signupTo: '2099-10-01' })));

/* ============================================================
   코트 정보 신고 — 누가 어느 코트를 보려 했는지는 남이 알 일이 아니다
   ============================================================ */
console.log('\n[코트 정보 신고]');
await T('회원의 신고 접수 허용',
  assertSucceeds(setDoc(doc(mem1, 'courtReports', 'r1'),
    { courtName: '염곡', kind: '링크가 안 열림', by: 'mem1', status: 'open' })));
await T('남의 이름으로 신고 거부',
  assertFails(setDoc(doc(mem1, 'courtReports', 'r2'),
    { courtName: '염곡', kind: '기타', by: 'mem2', status: 'open' })));
await T('처리 완료 상태로 바로 넣는 것 거부',
  assertFails(setDoc(doc(mem1, 'courtReports', 'r3'),
    { courtName: '염곡', kind: '기타', by: 'mem1', status: 'done' })));
await T('비로그인 신고 거부',
  assertFails(setDoc(doc(anon, 'courtReports', 'r4'),
    { courtName: '염곡', kind: '기타', by: 'x', status: 'open' })));

/* 신고에는 uid 가 들어간다. 목록이 열려 있으면 "누가 어느 코트를
   보려 했는지"가 남에게 보인다. */
await T('본인 신고라도 읽기 거부(앱 운영자 전용)',
  assertFails(getDoc(doc(mem1, 'courtReports', 'r1'))));
await T('남의 신고 목록 열람 거부',
  assertFails(getDocs(collection(outsider, 'courtReports'))));
await T('앱 운영자의 신고 목록 열람 허용',
  assertSucceeds(getDocs(collection(appAdmin, 'courtReports'))));

/* 낸 사람이 나중에 내용을 바꾸면 기록의 뜻이 없어진다 */
await T('신고자 본인의 수정 거부',
  assertFails(updateDoc(doc(mem1, 'courtReports', 'r1'), { note: '역시 됩니다' })));
await T('앱 운영자의 처리 표시 허용',
  assertSucceeds(updateDoc(doc(appAdmin, 'courtReports', 'r1'), { status: 'done' })));
await T('앱 운영자도 신고 삭제 거부(기록은 남는다)',
  assertFails(deleteDoc(doc(appAdmin, 'courtReports', 'r1'))));

console.log('\n[원포인트 — 앱 운영자만 올리고 고친다 (2026-12-16)]');
{
  const opAdmin = env.authenticatedContext('appboss').firestore();
  /* 앞의 코치 검사가 coach2 를 대기로 돌려놓으므로 따로 승인된 코치를 둔다 */
  await seed((db) => setDoc(doc(db, 'coaches', 'coach3'), { name: '최코치', status: 'approved' }));
  const opCoach = env.authenticatedContext('coach3').firestore();     // 승인된 코치
  const opPending = env.authenticatedContext('coach1').firestore();   // 대기 중인 코치
  const V = (o = {}) => ({ category: '포핸드', url: 'https://youtu.be/AAAAAAAAAAA',
    note: '', videoId: 'AAAAAAAAAAA', pinned: false, ...o });
  /* 예전에 코치가 올려 둔 영상(지금은 무료 편집 게재로만 남는다) */
  await seed((db) => setDoc(doc(db, 'onepoint', 'c1'), V({ title: '예전 제목', createdBy: 'coach3', coachId: 'coach3', coachName: '최코치' })));
  await T('앱 운영자의 영상 등록 허용(제목 없이)',
    assertSucceeds(setDoc(doc(opAdmin, 'onepoint', 'a1'), V({ createdBy: 'appboss', pinned: true }))));
  await T('앱 운영자도 코치 표시를 달아 등록 거부',
    assertFails(setDoc(doc(opAdmin, 'onepoint', 'a9'), V({ createdBy: 'appboss', coachId: 'coach3', coachName: '최코치' }))));
  await T('승인된 코치의 등록 거부',
    assertFails(setDoc(doc(opCoach, 'onepoint', 'c2'), V({ createdBy: 'coach3', coachId: 'coach3', coachName: '최코치' }))));
  await T('승인 대기 코치의 등록 거부',
    assertFails(setDoc(doc(opPending, 'onepoint', 'p1'), V({ createdBy: 'coach1', coachId: 'coach1' }))));
  await T('클럽 운영진(앱 운영자 아님)의 등록 거부',
    assertFails(setDoc(doc(owner, 'onepoint', 'o1'), V({ createdBy: 'owner1' }))));
  await T('일반 회원의 등록 거부',
    assertFails(setDoc(doc(mem1, 'onepoint', 'm1'), V({ createdBy: 'mem1' }))));
  await T('정해진 칸 말고 다른 칸 거부',
    assertFails(setDoc(doc(opAdmin, 'onepoint', 'a2'), V({ createdBy: 'appboss', hack: 1 }))));
  await T('로그인한 회원의 조회 허용',
    assertSucceeds(getDoc(doc(mem1, 'onepoint', 'c1'))));
  await T('비로그인 조회 거부',
    assertFails(getDoc(doc(anon, 'onepoint', 'c1'))));
  await T('코치가 예전에 올린 자기 영상도 수정 거부',
    assertFails(updateDoc(doc(opCoach, 'onepoint', 'c1'), { note: '메모' })));
  await T('코치가 예전 자기 영상 삭제 거부',
    assertFails(deleteDoc(doc(opCoach, 'onepoint', 'c1'))));
  await T('앱 운영자의 코치 영상 수정 허용(예전 제목 지우기 포함)',
    assertSucceeds(updateDoc(doc(opAdmin, 'onepoint', 'c1'), { title: deleteField(), note: '메모', pinned: true })));
  await T('앱 운영자도 올린 사람을 바꾸는 것 거부',
    assertFails(updateDoc(doc(opAdmin, 'onepoint', 'c1'), { createdBy: 'appboss' })));
  await T('앱 운영자의 비공개 처리 허용',
    assertSucceeds(updateDoc(doc(opAdmin, 'onepoint', 'c1'), { hidden: true })));
  await T('hidden 이 참·거짓이 아니면 거부',
    assertFails(updateDoc(doc(opAdmin, 'onepoint', 'a1'), { hidden: 'yes' })));
  await T('일반 회원의 수정·비공개 거부',
    assertFails(updateDoc(doc(mem1, 'onepoint', 'a1'), { hidden: true })));
  await T('앱 운영자의 삭제 허용',
    assertSucceeds(deleteDoc(doc(opAdmin, 'onepoint', 'c1'))));
  await T('앱 운영자의 삭제 허용(자기 영상)',
    assertSucceeds(deleteDoc(doc(opAdmin, 'onepoint', 'a1'))));

  console.log('\n[코치 탭 광고(adMonths) — 앱 운영자만]');
  await T('코치가 자기 프로필에 광고 달 넣기 거부',
    assertFails(updateDoc(doc(opCoach, 'coaches', 'coach3'), { adMonths: ['2026-12'], status: 'pending' })));
  await T('코치가 광고 달을 넣어 새로 만들기 거부',
    assertFails(setDoc(doc(env.authenticatedContext('coach9').firestore(), 'coaches', 'coach9'), { name: 'x', status: 'draft', adMonths: ['2026-12'] })));
  await T('앱 운영자의 광고 달 지정 허용',
    assertSucceeds(updateDoc(doc(opAdmin, 'coaches', 'coach3'), { adMonths: ['2026-12'] })));

  console.log('\n[원포인트 봤어요·저장 — 본인만]');
  await T('본인 봤어요 기록 허용',
    assertSucceeds(setDoc(doc(mem1, 'onepointStates', 'mem1'), { watched: { c1: true } }, { merge: true })));
  await T('본인 저장 끄기(칸 지우기) 허용',
    assertSucceeds(setDoc(doc(mem1, 'onepointStates', 'mem1'), { saved: { c1: deleteField() } }, { merge: true })));
  await T('본인 기록 읽기 허용',
    assertSucceeds(getDoc(doc(mem1, 'onepointStates', 'mem1'))));
  await T('남의 기록 읽기 거부(앱 운영자도)',
    assertFails(getDoc(doc(opAdmin, 'onepointStates', 'mem1'))));
  await T('남의 기록 쓰기 거부',
    assertFails(setDoc(doc(opAdmin, 'onepointStates', 'mem1'), { watched: { c1: true } }, { merge: true })));
  await T('정해진 칸 말고 다른 칸 거부',
    assertFails(setDoc(doc(mem1, 'onepointStates', 'mem1'), { role: '회장' }, { merge: true })));
  await T('비로그인 쓰기 거부',
    assertFails(setDoc(doc(anon, 'onepointStates', 'x'), { watched: {} })));
}

console.log('\n[용품 추천 이유 — 코치·고수·앱 운영자만]');
{
  await seed(async (db) => {
    await setDoc(doc(db, 'gear', 'g1'), { title: '블레이드', category: '라켓' });
    await setDoc(doc(db, 'coaches', 'coach4'), { name: '한코치', status: 'approved' });
    await setDoc(doc(db, 'clubs', CLUB, 'members', 'pro1'), { name: '고수', ntrpCertified: 4.5, startedAt: '2012-05-01', role: '회원' });
    await setDoc(doc(db, 'clubs', CLUB, 'members', 'self1'), { name: '셀프', ntrpSelf: 5.0, startedAt: '2010-01-01', role: '회원' });
    await setDoc(doc(db, 'clubs', CLUB, 'members', 'new1'), { name: '신입고수', ntrpCertified: 4.5, startedAt: `${new Date().getFullYear() - 2}-01-01`, role: '회원' });
  });
  const cCoach = env.authenticatedContext('coach4').firestore();
  const cPro = env.authenticatedContext('pro1').firestore();
  const cSelf = env.authenticatedContext('self1').firestore();
  const cNew = env.authenticatedContext('new1').firestore();
  const P = (uid, o) => ({ gearId: 'g1', uid, text: '컨트롤이 좋아요', ...o });
  await T('승인된 코치의 추천 허용',
    assertSucceeds(setDoc(doc(cCoach, 'gearPicks', 'g1_coach4'), P('coach4', { kind: 'coach', name: '한코치' }))));
  await T('코치가 다른 이름으로 추천 거부',
    assertFails(setDoc(doc(cCoach, 'gearPicks', 'g1_coach4'), P('coach4', { kind: 'coach', name: '국대코치' }))));
  await T('인증 NTRP 4.5·구력 5년 이상 회원의 추천 허용',
    assertSucceeds(setDoc(doc(cPro, 'gearPicks', 'g1_pro1'), P('pro1', { kind: 'player', name: '고수', ntrp: 4.5, startedAt: '2012-05-01', clubId: CLUB }))));
  await T('NTRP 를 부풀려 적은 추천 거부',
    assertFails(setDoc(doc(cPro, 'gearPicks', 'g1_pro1'), P('pro1', { kind: 'player', name: '고수', ntrp: 5.0, startedAt: '2012-05-01', clubId: CLUB }))));
  await T('셀프 평가 NTRP 만 있는 회원 거부',
    assertFails(setDoc(doc(cSelf, 'gearPicks', 'g1_self1'), P('self1', { kind: 'player', name: '셀프', ntrp: 5.0, startedAt: '2010-01-01', clubId: CLUB }))));
  await T('구력 5년 미만 회원 거부',
    assertFails(setDoc(doc(cNew, 'gearPicks', 'g1_new1'), P('new1', { kind: 'player', name: '신입고수', ntrp: 4.5, startedAt: `${new Date().getFullYear() - 2}-01-01`, clubId: CLUB }))));
  await T('일반 회원이 코치라고 적은 추천 거부',
    assertFails(setDoc(doc(mem1, 'gearPicks', 'g1_mem1'), P('mem1', { kind: 'coach', name: '김코치' }))));
  await T('앱 운영자의 추천 허용',
    assertSucceeds(setDoc(doc(appAdmin, 'gearPicks', 'g1_appboss'), P('appboss', { kind: 'editor', name: 'Court' }))));
  await T('남의 이름(문서 아이디)으로 추천 거부',
    assertFails(setDoc(doc(cCoach, 'gearPicks', 'g1_pro1'), P('coach4', { kind: 'coach', name: '한코치' }))));
  await T('없는 상품에 추천 거부',
    assertFails(setDoc(doc(cCoach, 'gearPicks', 'zz_coach4'), P('coach4', { gearId: 'zz', kind: 'coach', name: '한코치' }))));
  await T('너무 긴 추천 거부',
    assertFails(setDoc(doc(cCoach, 'gearPicks', 'g1_coach4'), P('coach4', { kind: 'coach', name: '한코치', text: 'x'.repeat(121) }))));
  await T('로그인한 회원의 추천 읽기 허용',
    assertSucceeds(getDoc(doc(mem1, 'gearPicks', 'g1_coach4'))));
  await T('남의 추천 삭제 거부',
    assertFails(deleteDoc(doc(cPro, 'gearPicks', 'g1_coach4'))));
  await T('앱 운영자의 추천 삭제 허용',
    assertSucceeds(deleteDoc(doc(appAdmin, 'gearPicks', 'g1_pro1'))));
  await T('본인 추천 삭제 허용',
    assertSucceeds(deleteDoc(doc(cCoach, 'gearPicks', 'g1_coach4'))));
}

console.log('\n[회비 알림 손 발송 일감 — 회장·총무만]');
{
  const DJ = (o = {}) => ({ type: 'dunning', stageKey: 'final', period: '2026-09', scopeId: null, by: 'owner1', status: 'queued', ...o });
  await T('총무의 회비 알림 발송 요청 허용',
    assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'd1'), DJ())));
  await T('일반 회원의 회비 알림 발송 요청 거부',
    assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'pushJobs', 'd2'), DJ({ by: 'mem1' }))));
  await T('남의 이름으로 발송 요청 거부',
    assertFails(setDoc(doc(owner, 'clubs', CLUB, 'pushJobs', 'd3'), DJ({ by: 'mem1' }))));
}

console.log('\n[오프라인 회원 합치기 일감 — 회장·총무만]');
{
  await seed((db) => setDoc(doc(db, 'clubs', CLUB, 'members', 'local:zz1'), { name: '오프라인김', gender: 'M' }));
  const J = (o = {}) => ({ type: 'mergeOffline', offlineId: 'local:zz1', uid: 'mem1', by: 'owner1', status: 'queued', ...o });
  await T('총무의 합치기 요청 허용',
    assertSucceeds(setDoc(doc(owner, 'clubs', CLUB, 'memberJobs', 'j1'), J())));
  await T('일반 회원의 합치기 요청 거부',
    assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'memberJobs', 'j2'), J({ by: 'mem1' }))));
  await T('남의 이름(by)으로 요청 거부',
    assertFails(setDoc(doc(owner, 'clubs', CLUB, 'memberJobs', 'j3'), J({ by: 'mem1' }))));
  await T('오프라인 아이디가 아닌 회원을 합치기 거부',
    assertFails(setDoc(doc(owner, 'clubs', CLUB, 'memberJobs', 'j4'), J({ offlineId: 'mem2' }))));
  await T('오프라인끼리 합치기 거부',
    assertFails(setDoc(doc(owner, 'clubs', CLUB, 'memberJobs', 'j5'), J({ uid: 'local:zz1' }))));
  await T('클럽에 없는 회원과 합치기 거부',
    assertFails(setDoc(doc(owner, 'clubs', CLUB, 'memberJobs', 'j6'), J({ uid: 'nobody' }))));
  await T('다른 종류의 일감 거부',
    assertFails(setDoc(doc(owner, 'clubs', CLUB, 'memberJobs', 'j7'), J({ type: 'deleteAll' }))));
  await T('요청 결과를 앱에서 고치기 거부',
    assertFails(updateDoc(doc(owner, 'clubs', CLUB, 'memberJobs', 'j1'), { status: 'done' })));
  await T('운영진의 결과 읽기 허용',
    assertSucceeds(getDoc(doc(owner, 'clubs', CLUB, 'memberJobs', 'j1'))));
  await T('클럽 밖 사용자의 결과 읽기 거부',
    assertFails(getDoc(doc(outsider, 'clubs', CLUB, 'memberJobs', 'j1'))));
}

/* ---------- 앱 오류 기록 ---------- */
{
  const { serverTimestamp, addDoc, collection } = await import('firebase/firestore');
  const ok = (uid) => ({ uid, message: 'TypeError: x is undefined', stack: 'at Foo', where: 'boundary', path: '/(tabs)/more', app: { version: '1.0.0', updateId: 'u', platform: 'android', os: '36' }, at: serverTimestamp() });
  await T('자기 오류 기록 남기기 허용',
    assertSucceeds(addDoc(collection(mem1, 'clientErrors'), ok('mem1'))));
  await T('남의 uid 로 남기기 거부',
    assertFails(addDoc(collection(mem1, 'clientErrors'), ok('owner1'))));
  await T('로그인 안 한 사람 거부',
    assertFails(addDoc(collection(anon, 'clientErrors'), ok(''))));
  await T('정해진 칸 밖 거부',
    assertFails(addDoc(collection(mem1, 'clientErrors'), { ...ok('mem1'), extra: 'x' })));
  await T('너무 긴 문구 거부',
    assertFails(addDoc(collection(mem1, 'clientErrors'), { ...ok('mem1'), message: 'x'.repeat(401) })));
  await T('회원은 오류 기록 읽기 거부',
    assertFails(getDocs(collection(mem1, 'clientErrors'))));
  await T('앱 관리자는 읽기 허용',
    assertSucceeds(getDocs(collection(env.authenticatedContext('appboss').firestore(), 'clientErrors'))));
}

/* ---- 대회 점수: 운영진 여럿이 같은 때 넣어도 모두 남는다 (2026-10-08 대회 전날 점검) ----
   예전엔 점수 하나를 넣을 때마다 휴대폰이 들고 있던 경기 목록 전체를 썼다. 다른 운영진이 방금 넣은 점수를
   아직 못 받은 휴대폰이 저장하면 그 점수가 지워졌다. 이제는 서버의 지금 목록에 그 경기 점수만 얹는다
   (lib/firestore.js setTournamentScore = 트랜잭션 + lib/teamLeague.js applyScore). */
console.log('\n[대회 점수 — 동시에 넣어도 모두 남는다]');
{
  const { runTransaction } = await import('firebase/firestore');
  const { applyScore } = await import('../src/lib/teamLeague.js');
  const fresh = () => [1, 2, 3].map((c) => ({ id: `g${c}`, round: 1, court: c, teamA: ['a'], teamB: ['b'], score: null }));
  const reset = () => seed((f) => setDoc(doc(f, 'clubs', CLUB, 'tournaments', 'race'), { name: 'race', stage: 'league', league: { matches: fresh() } }));
  const save = (fs, id, score) => runTransaction(fs, async (tx) => {
    const ref = doc(fs, 'clubs', CLUB, 'tournaments', 'race');
    const snap = await tx.get(ref);
    const r = applyScore(snap.data()?.league?.matches, id, score);
    if (r.error) throw new Error(r.error);
    tx.update(ref, { 'league.matches': r.matches });
  });
  const scores = async () => (await getDoc(doc(owner, 'clubs', CLUB, 'tournaments', 'race'))).data().league.matches.map((m) => (m.score ? `${m.score.a}:${m.score.b}` : '-')).join(',');
  const expect = async (want) => { const got = await scores(); if (got !== want) throw new Error(`점수 ${got} (기대 ${want})`); };

  await reset();
  await T('운영진 셋이 다른 코트 점수를 동시에 저장', Promise.all([
    save(owner, 'g1', { a: 6, b: 3 }), save(staffDb, 'g2', { a: 4, b: 6 }), save(headDb, 'g3', { a: 5, b: 5 }),
  ]));
  await T('세 점수가 모두 남는다', expect('6:3,4:6,5:5'));
  await T('점수 지우기도 그 경기만', save(staffDb, 'g2', null).then(() => expect('6:3,-,5:5')));
  await T('없는 경기 점수는 저장하지 않는다', save(owner, 'zz', { a: 6, b: 0 }).then(() => { throw new Error('저장됨'); }, (e) => { if (e.message !== 'noMatch') throw e; }));
  await T('일반 회원은 점수를 못 넣는다', assertFails(save(mem1, 'g1', { a: 0, b: 6 })));

  /* 예전 방식(옛 목록 통째로 쓰기)이 왜 위험했는지 — 같은 상황에서 먼저 넣은 점수가 사라진다 */
  await reset();
  const stale = fresh();
  await updateDoc(doc(owner, 'clubs', CLUB, 'tournaments', 'race'), { 'league.matches': applyScore(stale, 'g1', { a: 6, b: 3 }).matches });
  await updateDoc(doc(staffDb, 'clubs', CLUB, 'tournaments', 'race'), { 'league.matches': applyScore(stale, 'g2', { a: 4, b: 6 }).matches });
  await T('(예전 방식 재현) 옛 목록 통째로 쓰면 먼저 넣은 점수가 지워진다', expect('-,4:6,-'));
}

/* ---- 엑셀 작업 링크 일감 (2026-10-17) — 운영진이 만들고, 올라온 내용은 서버만 ---- */
console.log('\n[엑셀 작업 링크 일감]');
{
  const { serverTimestamp } = await import('firebase/firestore');
  const job = (by, extra = {}) => ({ by, status: 'waiting', tournamentId: 't1', tournamentName: '대회', fileName: 'a.xlsx', template: 'UEs=', expiresAt: Date.now() + 3 * 3600 * 1000, createdAt: serverTimestamp(), ...extra });
  await T('운영진은 일감을 만든다', assertSucceeds(setDoc(doc(staffDb, 'clubs', CLUB, 'importJobs', 'j1'), job('staff1'))));
  await T('운영진은 일감을 읽는다', assertSucceeds(getDoc(doc(staffDb, 'clubs', CLUB, 'importJobs', 'j1'))));
  await T('회원은 일감을 못 만든다', assertFails(setDoc(doc(mem1, 'clubs', CLUB, 'importJobs', 'j2'), job('mem1'))));
  await T('회원은 일감을 못 읽는다', assertFails(getDoc(doc(mem1, 'clubs', CLUB, 'importJobs', 'j1'))));
  await T('남의 이름으로 못 만든다', assertFails(setDoc(doc(staffDb, 'clubs', CLUB, 'importJobs', 'j3'), job('owner1'))));
  await T('올라온 척(uploaded)으로 못 만든다', assertFails(setDoc(doc(staffDb, 'clubs', CLUB, 'importJobs', 'j4'), job('staff1', { status: 'uploaded' }))));
  await T('올라온 내용을 앱이 못 적는다', assertFails(setDoc(doc(staffDb, 'clubs', CLUB, 'importJobs', 'j5'), job('staff1', { sheetsJson: '{}' }))));
  await T('너무 오래 열린 링크는 못 만든다', assertFails(setDoc(doc(staffDb, 'clubs', CLUB, 'importJobs', 'j6'), job('staff1', { expiresAt: Date.now() + 9 * 3600 * 1000 }))));
  await T('앱은 일감을 고치지 못한다(서버만)', assertFails(updateDoc(doc(staffDb, 'clubs', CLUB, 'importJobs', 'j1'), { status: 'uploaded' })));
}

if (failures.length) {
  console.log('\n실패한 검사 —');
  failures.forEach((f) => console.log('  ✗', f));
}
console.log('\n[클럽에서 나가기·다시 들어오기 (2026-12-21)]');
{
  /* 다른 클럽(club7)을 따로 둔다 — 위 검사들의 club1 회원 상태를 건드리지 않게 */
  const C7 = 'club7';
  await seed(async (db) => {
    await setDoc(doc(db, 'clubs', C7), { name: '옮길클럽', ownerId: 'pres7' });
    await setDoc(doc(db, 'inviteCodes', 'SEVEN7'), { clubId: C7, clubName: '옮길클럽' });
    await setDoc(doc(db, 'clubs', C7, 'members', 'pres7'), { name: '회장7', gender: 'M', grade: 'A', role: '회장', roles: ['회장'], status: '활동' });
    await setDoc(doc(db, 'clubs', C7, 'members', 'staff7'), { name: '운영7', gender: 'F', grade: 'B', role: '운영진', roles: ['운영진'], status: '활동', phone: '010-0000-0000', pushToken: 'tok' });
    await setDoc(doc(db, 'clubs', C7, 'members', 'mem7'), { name: '회원7', gender: 'M', grade: 'C', role: '회원', status: '활동', pushToken: 'tok2' });
  });
  const pres7 = env.authenticatedContext('pres7').firestore();
  const staff7 = env.authenticatedContext('staff7').firestore();
  const mem7 = env.authenticatedContext('mem7').firestore();
  const LEAVE = { role: '회원', roles: ['회원'], status: '탈퇴', deleted: true, deletedAt: 'T', pushToken: deleteField() };

  await T('일반 회원이 스스로 나가기(회원 문서 비우기) 허용',
    assertSucceeds(updateDoc(doc(mem7, 'clubs', C7, 'members', 'mem7'), LEAVE)));
  await T('나간 뒤에는 클럽 문서를 못 읽는다',
    assertFails(getDoc(doc(mem7, 'clubs', C7))));
  await T('나간 뒤에는 회원 목록을 못 읽는다',
    assertFails(getDocs(collection(mem7, 'clubs', C7, 'members'))));
  await T('나간 사람이 스스로 회장으로 되살리기 거부',
    assertFails(updateDoc(doc(mem7, 'clubs', C7, 'members', 'mem7'), { deleted: false, status: '활동', role: '회장', roles: ['회장'] })));
  await T('나간 사람이 초대코드 없이 되돌아오기 거부',
    assertFails(setDoc(doc(mem7, 'clubs', C7, 'members', 'mem7'), { name: '회원7', role: '회원', status: '활동' })));
  await T('나간 사람이 초대코드로 다시 들어오기 허용',
    assertSucceeds(setDoc(doc(mem7, 'clubs', C7, 'members', 'mem7'), { name: '회원7', gender: 'M', role: '회원', status: '활동', joinCode: 'SEVEN7' })));
  await T('다시 들어온 뒤에는 클럽을 읽는다',
    assertSucceeds(getDoc(doc(mem7, 'clubs', C7))));

  await T('운영진이 스스로 나가며 역할을 회원으로 내리기 허용',
    assertSucceeds(updateDoc(doc(staff7, 'clubs', C7, 'members', 'staff7'), { ...LEAVE, phone: deleteField() })));
  await T('나가는 척하며 등급 바꾸기 거부',
    assertFails(updateDoc(doc(mem7, 'clubs', C7, 'members', 'mem7'), { ...LEAVE, grade: 'A' })));
  await T('나가는 척하며 회장으로 올리기 거부',
    assertFails(updateDoc(doc(mem7, 'clubs', C7, 'members', 'mem7'), { ...LEAVE, role: '회장', roles: ['회장'] })));

  /* 회장이 옮겨 갈 때 — 먼저 남은 사람을 회장으로 올리고 소유자를 넘긴 뒤, 자기 문서를 비운다 */
  await seed((db) => updateDoc(doc(db, 'clubs', C7, 'members', 'staff7'), { role: '운영진', roles: ['운영진'], status: '활동', deleted: false }));
  await T('회장이 나가기 전 운영진을 회장으로 승계 허용',
    assertSucceeds(updateDoc(doc(pres7, 'clubs', C7, 'members', 'staff7'), { role: '회장', roles: arrayUnion('회장') })));
  await T('회장이 클럽 소유자를 승계자에게 넘기기 허용',
    assertSucceeds(updateDoc(doc(pres7, 'clubs', C7), { ownerId: 'staff7' })));
  await T('회장이 스스로 나가기(회원 문서 비우기) 허용',
    assertSucceeds(updateDoc(doc(pres7, 'clubs', C7, 'members', 'pres7'), LEAVE)));
  await T('나간 전 회장은 클럽을 못 고친다',
    assertFails(updateDoc(doc(pres7, 'clubs', C7), { name: '바꿈' })));
  await T('새 회장(승계자)은 클럽을 고친다',
    assertSucceeds(updateDoc(doc(staff7, 'clubs', C7), { name: '옮길클럽2' })));
}

console.log('\n[새 사용자가 클럽 만들기 + 데모 데이터 (2026-12-22)]');
{
  const fam = env.authenticatedContext('fam1').firestore();
  const cref = doc(collection(fam, 'clubs'));
  await T('새 사용자의 클럽 문서 만들기 허용',
    assertSucceeds(setDoc(cref, { name: '테스트', settings: {}, ownerId: 'fam1', image: '', joinPassword: '' })));
  await T('만든 사람의 회장 회원 문서 허용',
    assertSucceeds(setDoc(doc(fam, 'clubs', cref.id, 'members', 'fam1'), { name: '가족', gender: 'F', role: '회장', status: '활동' })));
  await T('초대코드 만들기 허용',
    assertSucceeds(setDoc(doc(fam, 'inviteCodes', 'FAM111'), { clubId: cref.id, clubName: '테스트' })));
  await T('편성 규칙·코트·클럽 정보 허용',
    assertSucceeds(Promise.all([
      setDoc(doc(fam, 'clubs', cref.id, 'meta', 'rules'), { order: null }),
      updateDoc(cref, { inviteCode: 'FAM111' }),
      setDoc(doc(collection(fam, 'clubs', cref.id, 'courts')), { name: '코트' }),
    ])));
  await T('데모 회원·모임 허용',
    assertSucceeds(Promise.all([
      setDoc(doc(collection(fam, 'clubs', cref.id, 'members')), { name: '데모', gender: 'M', grade: 'B', role: '회원', status: '활동' }),
      setDoc(doc(collection(fam, 'clubs', cref.id, 'meetings')), { date: '2099-01-01', rsvp: {}, guests: [], matches: [], restScores: {}, canceled: false }),
    ])));
  await T('데모 공지 — 작성자(authorId) 없어도 회장은 허용(업데이트 못 받은 예전 앱의 클럽 만들기를 살림)',
    assertSucceeds(setDoc(doc(collection(fam, 'clubs', cref.id, 'posts')), { type: 'notice', title: '정기모임 안내', body: 'x', author: '총무', pinned: true, comments: [] })));
  await T('데모 공지 — 작성자를 넣으면 허용',
    assertSucceeds(setDoc(doc(collection(fam, 'clubs', cref.id, 'posts')), { type: 'notice', title: '정기모임 안내', body: 'x', author: '총무', authorId: 'fam1', pinned: true, comments: [] })));
}

console.log('\n[회원의 나에게 테스트 알림 (2026-12-22)]');
{
  const jref = doc(collection(mem1, 'clubs', CLUB, 'pushJobs'));
  await T('일반 회원이 자기 테스트 알림 요청 허용',
    assertSucceeds(setDoc(jref, { type: 'test', by: 'mem1', status: 'queued' })));
  await T('본인 테스트 알림 결과 읽기 허용',
    assertSucceeds(getDoc(jref)));
  await T('남의 이름으로 테스트 알림 요청 거부',
    assertFails(setDoc(doc(collection(mem1, 'clubs', CLUB, 'pushJobs')), { type: 'test', by: 'owner1', status: 'queued' })));
  await T('일반 회원의 참석 요청 알림(전체 발송) 거부',
    assertFails(setDoc(doc(collection(mem1, 'clubs', CLUB, 'pushJobs')), { type: 'rsvpAsk', by: 'mem1', meetingId: 'mt1' })));
  await T('일반 회원이 테스트에 다른 칸(대상 등) 끼워 넣기 거부',
    assertFails(setDoc(doc(collection(mem1, 'clubs', CLUB, 'pushJobs')), { type: 'test', by: 'mem1', to: ['owner1'] })));
  await T('비회원의 테스트 알림 요청 거부',
    assertFails(setDoc(doc(collection(outsider, 'clubs', CLUB, 'pushJobs')), { type: 'test', by: 'other9' })));
}

console.log('\n[글쓴이 없는 글 — 운영진만 (2026-12-22)]');
{
  await T('일반 회원이 글쓴이 없이 글 쓰기 거부',
    assertFails(setDoc(doc(collection(mem1, 'clubs', CLUB, 'posts')), { type: 'free', title: 'x', body: 'y', pinned: false, comments: [] })));
  await T('운영진이 남의 이름(authorId)으로 글 쓰기 거부',
    assertFails(setDoc(doc(collection(owner, 'clubs', CLUB, 'posts')), { type: 'notice', title: 'x', body: 'y', authorId: 'mem1', pinned: true, comments: [] })));
  await T('일반 회원은 여전히 공지를 못 쓴다',
    assertFails(setDoc(doc(collection(mem1, 'clubs', CLUB, 'posts')), { type: 'notice', title: 'x', body: 'y', authorId: 'mem1', pinned: false, comments: [] })));
}

console.log('\n[대기 순번 — 규칙 변경 없이 자기 칸에 (2026-12-24)]');
{
  await T('회원이 자기 참석 칸에 대기 값 쓰기 허용',
    assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'), { 'rsvp.mem1': 'wait@1767000000000', 'rsvpBy.mem1': 'mem1' })));
  await T('회원이 자기 승격(대기 → 참석) 저장 허용',
    assertSucceeds(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'), { 'rsvp.mem1': 'yes', 'rsvpBy.mem1': 'mem1' })));
  await T('회원이 남의 대기를 참석으로 올리기 거부(운영진·서버만)',
    assertFails(updateDoc(doc(mem1, 'clubs', CLUB, 'meetings', 'mt1'), { 'rsvp.mem2': 'yes', 'rsvpBy.mem2': 'mem2' })));
  await T('운영진이 대기자를 참석으로 올리기 허용',
    assertSucceeds(updateDoc(doc(owner, 'clubs', CLUB, 'meetings', 'mt1'), { 'rsvp.mem2': 'yes', 'rsvpBy.mem2': 'mem2' })));
}

await env.cleanup();

console.log(`\n규칙 테스트: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
