/* 가족 가계부·계정 삭제 판단 검사 (functions/householdLogic.js) */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const L = createRequire(import.meta.url)('../functions/householdLogic.js');

let n = 0;
const t = (name, fn) => { fn(); n += 1; };
const H = (id, ownerUid, members) => ({
  id, ownerUid, memberUids: Object.keys(members), members: Object.fromEntries(Object.entries(members).map(([k, j]) => [k, { name: k.toUpperCase(), joinedAt: j }])),
});
const NOW = 1_800_000_000_000;

t('초대 코드: 모양·정리', () => {
  let i = 0;
  const code = L.makeInviteCode(() => (i += 1) % 5);
  assert.equal(code.length, 8);
  assert.equal(L.cleanInviteCode(` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `), code);
  assert.equal(L.cleanInviteCode('ABC'), '');
  assert.equal(L.cleanInviteCode('ABCDEFG0'), '');   // 0 은 쓰지 않는 글자
});
t('들어가기: 만료·이미 구성원·소유자+가족 거절', () => {
  const target = H('o', 'o', { o: 1 });
  const invite = { householdId: 'o', expiresAt: NOW + 1 };
  assert.equal(L.joinDecision({ me: { uid: 'a', householdId: 'a' }, current: H('a', 'a', { a: 1 }), target, invite: { ...invite, expiresAt: NOW - 1 }, now: NOW }).code, 'expired');
  assert.equal(L.joinDecision({ me: { uid: 'a', householdId: 'o' }, current: target, target, invite, now: NOW }).code, 'already');
  assert.equal(L.joinDecision({ me: { uid: 'a', householdId: 'a' }, current: H('a', 'a', { a: 1, b: 2 }), target, invite, now: NOW }).code, 'owner-with-members');
  assert.equal(L.joinDecision({ me: { uid: 'a', householdId: 'a' }, current: null, target: null, invite: null, now: NOW }).code, 'not-found');
});
t('들어가기: 혼자 쓰던 사람은 개인 가계부를 남겨 두고 들어간다', () => {
  const d = L.joinDecision({ me: { uid: 'a', householdId: 'a' }, current: H('a', 'a', { a: 1 }), target: H('o', 'o', { o: 1 }), invite: { householdId: 'o', expiresAt: NOW + 1 }, now: NOW });
  assert.deepEqual(d, { ok: true, leaveFrom: null });
});
t('들어가기: 다른 가족 가계부 구성원이면 거기서 빠진다', () => {
  const d = L.joinDecision({ me: { uid: 'a', householdId: 'x' }, current: H('x', 'x', { x: 1, a: 2 }), target: H('o', 'o', { o: 1 }), invite: { householdId: 'o', expiresAt: NOW + 1 }, now: NOW });
  assert.equal(d.leaveFrom, 'x');
});
t('나가기: 구성원은 나만, 소유자는 해제(나머지를 집으로)', () => {
  const h = H('o', 'o', { o: 1, a: 2, b: 3 });
  assert.deepEqual(L.leavePlan({ me: { uid: 'a' }, current: h }), { ok: true, kind: 'leave', householdId: 'o', sendHome: ['a'] });
  const own = L.leavePlan({ me: { uid: 'o' }, current: h });
  assert.equal(own.kind, 'dissolve');
  assert.deepEqual(own.sendHome.sort(), ['a', 'b']);
  assert.equal(L.leavePlan({ me: { uid: 'o' }, current: H('o', 'o', { o: 1 }) }).code, 'not-shared');
});
t('탈퇴: 혼자 쓰는 가계부는 통째로 삭제', () => {
  const p = L.deletionPlan('a', [H('a', 'a', { a: 1 })]);
  assert.deepEqual(p.steps, [{ op: 'deleteHousehold', householdId: 'a' }]);
});
t('탈퇴: 구성원이면 빠지기만 하고 개인 가계부는 삭제', () => {
  const p = L.deletionPlan('a', [H('o', 'o', { o: 1, a: 2 }), H('a', 'a', { a: 1 })]);
  assert.deepEqual(p.steps, [{ op: 'removeMember', householdId: 'o', uid: 'a' }, { op: 'deleteHousehold', householdId: 'a' }]);
});
t('탈퇴: 소유자+가족 — 선택 없으면 거절하고 넘겨받을 후보를 가입 순으로 알려 준다', () => {
  const p = L.deletionPlan('o', [H('o', 'o', { o: 1, b: 3, a: 2 })]);
  assert.equal(p.code, 'group-action-required');
  assert.deepEqual(p.members.map((m) => m.uid), ['a', 'b']);
});
t('탈퇴: 넘기기 — 기본은 가장 먼저 들어온 가족, 지정도 가능, 남이면 거절', () => {
  const h = H('o', 'o', { o: 1, b: 3, a: 2 });
  assert.deepEqual(L.deletionPlan('o', [h], { groupAction: 'transfer' }).steps,
    [{ op: 'transferOwner', householdId: 'o', from: 'o', to: 'a' }, { op: 'removeMember', householdId: 'o', uid: 'o' }]);
  assert.equal(L.deletionPlan('o', [h], { groupAction: 'transfer', newOwnerUid: 'b' }).steps[0].to, 'b');
  assert.equal(L.deletionPlan('o', [h], { groupAction: 'transfer', newOwnerUid: 'zzz' }).code, 'bad-new-owner');
});
t('탈퇴: 삭제 — 가족은 각자 집으로, 가계부는 삭제', () => {
  const p = L.deletionPlan('o', [H('o', 'o', { o: 1, a: 2 })], { groupAction: 'dissolve' });
  assert.deepEqual(p.steps, [{ op: 'sendHome', uid: 'a' }, { op: 'deleteHousehold', householdId: 'o' }]);
});
t('본인 확인 5분 창', () => {
  assert.ok(L.recentlyAuthed(NOW / 1000 - 60, NOW));
  assert.ok(!L.recentlyAuthed(NOW / 1000 - 600, NOW));
  assert.ok(!L.recentlyAuthed(undefined, NOW));
});
t('웹 삭제 요청 입력', () => {
  assert.deepEqual(L.cleanDeletionRequest({ email: ' A@B.co ', message: 'x' }), { ok: true, email: 'a@b.co', message: 'x' });
  assert.equal(L.cleanDeletionRequest({ email: 'nope' }).ok, false);
});

console.log(`✓ test-household: ${n}개 통과`);
