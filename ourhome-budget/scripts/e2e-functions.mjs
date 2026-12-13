/* ============================================================
   서버 함수 끝까지 검사 — Auth·Firestore·Functions 에뮬레이터 위에서 앱과 같은 SDK 로
   npm run test:e2e

   시나리오
     엄마(owner)·아빠·아이 가입 → 각자 개인 가계부(앱이 만든다, 규칙 통과)
     엄마가 초대 코드 → 아빠·아이 들어오기 → 아빠가 거래 넣기(엄마 가계부에)
     아이 나가기 → 개인 가계부로 복귀
     엄마 탈퇴(선택 없이) → 거절 / (넘기기) → 아빠가 주인, 거래 남음, 엄마 사용자·계정 삭제
     아빠 탈퇴(혼자) → 가계부·거래 모두 삭제
   ============================================================ */
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, writeBatch, collection, getDocs } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';

const PROJECT = 'demo-ourhome-budget';
let n = 0;
const step = (name) => { n += 1; console.log(`  ✓ ${name}`); };

function client(label) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT, appId: '1:1:web:1' }, label);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const fns = getFunctions(app, 'asia-northeast3');
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const call = async (name, data) => {
    try { return { ok: true, ...(await httpsCallable(fns, name)(data || {})).data }; } catch (e) { return { ok: false, code: e?.details?.code, error: e.message }; }
  };
  return { app, auth, db, call };
}

/** 앱의 ensureUser 와 같은 쓰기(규칙을 지나간다) */
async function signUp(c, email, name) {
  const { user } = await createUserWithEmailAndPassword(c.auth, email, 'Passw0rd!');
  const now = Date.now();
  const b = writeBatch(c.db);
  b.set(doc(c.db, 'households', user.uid), { ownerUid: user.uid, memberUids: [user.uid], members: { [user.uid]: { name, role: 'owner', joinedAt: now } }, name: '', createdAt: now, updatedAt: now });
  b.set(doc(c.db, 'users', user.uid), { householdId: user.uid, name, email, termsVersion: '1', termsAgreedAt: now, createdAt: now, updatedAt: now });
  await b.commit();
  return user.uid;
}
const hid = async (c, uid) => (await getDoc(doc(c.db, 'users', uid))).data().householdId;

const mom = client('mom'); const dad = client('dad'); const kid = client('kid');
const M = await signUp(mom, 'mom@test.io', '엄마');
const D = await signUp(dad, 'dad@test.io', '아빠');
const K = await signUp(kid, 'kid@test.io', '아이');
step('세 명 가입 — 개인 가계부는 앱이 직접 만든다');

assert.equal((await dad.call('createInvite')).ok, true);   // 혼자여도 소유자는 코드를 만들 수 있다
const inv = await mom.call('createInvite');
assert.equal(inv.ok, true); assert.equal(inv.code.length, 8);
step(`엄마가 초대 코드 ${inv.code}`);

assert.equal((await dad.call('joinHousehold', { code: 'ZZZZZZZZ' })).code, 'not-found');
assert.equal((await dad.call('joinHousehold', { code: inv.code.toLowerCase() })).ok, true);
assert.equal((await kid.call('joinHousehold', { code: inv.code })).ok, true);
assert.equal(await hid(dad, D), M);
assert.equal((await dad.call('joinHousehold', { code: inv.code })).code, 'already');
step('아빠·아이가 들어옴 (틀린 코드·두 번 들어오기는 거절)');

await setDoc(doc(dad.db, 'households', M, 'transactions', 't1'), { date: '2026-12-01', content: '이마트', amount: -50000, createdBy: D });
assert.equal((await getDocs(collection(mom.db, 'households', M, 'transactions'))).size, 1);
step('아빠가 넣은 거래를 엄마가 본다');

assert.equal((await mom.call('joinHousehold', { code: (await dad.call('createInvite')).code || 'AAAAAAAA' })).ok, false);
step('가족이 있는 소유자는 다른 가계부에 못 들어간다');

assert.equal((await kid.call('leaveHousehold')).kind, 'leave');
assert.equal(await hid(kid, K), K);
assert.deepEqual((await getDoc(doc(mom.db, 'households', M))).data().memberUids.sort(), [M, D].sort());
step('아이가 나가서 개인 가계부로 돌아감');

const denied = await mom.call('deleteAccount', {});
assert.equal(denied.code, 'group-action-required');
step('엄마 탈퇴 — 넘기기/삭제를 안 고르면 거절');

await signInWithEmailAndPassword(mom.auth, 'mom@test.io', 'Passw0rd!');   // 본인 확인(새 토큰)
assert.equal((await mom.call('deleteAccount', { groupAction: 'transfer' })).ok, true);
const after = (await getDoc(doc(dad.db, 'households', M))).data();
assert.equal(after.ownerUid, D);
assert.deepEqual(after.memberUids, [D]);
assert.equal((await getDocs(collection(dad.db, 'households', M, 'transactions'))).size, 1);
assert.equal((await dad.call('createInvite')).ok, true);   // 새 주인은 초대 코드를 만들 수 있다
step('넘기기 — 아빠가 새 주인, 거래는 그대로');

await signOut(mom.auth);
await assert.rejects(signInWithEmailAndPassword(mom.auth, 'mom@test.io', 'Passw0rd!'));
step('엄마 로그인 계정 삭제됨');

await signInWithEmailAndPassword(dad.auth, 'dad@test.io', 'Passw0rd!');
assert.equal((await dad.call('deleteAccount', {})).ok, true);
await signInWithEmailAndPassword(kid.auth, 'kid@test.io', 'Passw0rd!');
assert.equal((await getDoc(doc(kid.db, 'users', K))).exists(), true);
await assert.rejects(getDocs(collection(kid.db, 'households', M, 'transactions')));   // 남의 가계부(이제 없음)
step('아빠(혼자) 탈퇴 — 가계부·거래 삭제');

/* 가계부 삭제(dissolve) — 이모가 아이 가계부에 들어온 뒤 아이가 탈퇴하며 삭제를 고른다 */
const aunt = client('aunt');
const A = await signUp(aunt, 'aunt@test.io', '이모');
const inv2 = await kid.call('createInvite');
assert.equal((await aunt.call('joinHousehold', { code: inv2.code })).ok, true);
await setDoc(doc(aunt.db, 'households', K, 'transactions', 'k1'), { date: '2026-12-02', content: 'GS25', amount: -3000, createdBy: A });
await signInWithEmailAndPassword(kid.auth, 'kid@test.io', 'Passw0rd!');
assert.equal((await kid.call('deleteAccount', { groupAction: 'dissolve' })).ok, true);
assert.equal(await hid(aunt, A), A);
assert.equal((await getDoc(doc(aunt.db, 'households', A))).data().ownerUid, A);
await assert.rejects(getDoc(doc(aunt.db, 'households', K)));   // 지워져서 구성원 아님 → 규칙 거절
step('가계부 삭제 — 이모는 자기 가계부로, 아이 가계부는 삭제');

/* 웹 삭제 요청 */
const url = `http://127.0.0.1:5001/${PROJECT}/asia-northeast3/deletionRequest`;
const post = (body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => [r.status, await r.json()]);
assert.deepEqual(await post({ email: 'bad' }), [400, { ok: false, error: '이메일 형식이 올바르지 않습니다.' }]);
assert.deepEqual((await post({ email: 'Gone@Test.io', message: '카카오' }))[1], { ok: true });
const statuses = [];
for (let i = 0; i < 5; i += 1) statuses.push((await post({ email: 'x@y.io' }))[0]);
assert.equal(statuses.at(-1), 429);   // 시간당 5번까지
step('웹 삭제 요청 — 형식 검사, 접수, 시간당 5회 제한');

await Promise.all([mom, dad, kid, aunt].map((c) => deleteApp(c.app)));
console.log(`✓ e2e-functions: ${n}단계 통과`);
process.exit(0);
