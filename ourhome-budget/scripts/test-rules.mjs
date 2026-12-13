/* Firestore 보안 규칙 검사 — npm run test:rules (Firestore 에뮬레이터 위에서) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-ourhome-budget',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = env.unauthenticatedContext().firestore();

/* 준비: 엄마(o) 가계부에 아빠(a) 가 구성원, 남(x) 은 따로 */
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'households/o'), { ownerUid: 'o', memberUids: ['o', 'a'], members: { o: { name: '엄마' }, a: { name: '아빠' } }, name: '' });
  await setDoc(doc(db, 'households/x'), { ownerUid: 'x', memberUids: ['x'], members: { x: { name: '남' } }, name: '' });
  await setDoc(doc(db, 'households/o/transactions/t1'), { date: '2026-01-01', content: '이마트', amount: -1000, createdBy: 'o' });
  await setDoc(doc(db, 'users/a'), { householdId: 'o', name: '아빠' });
  await setDoc(doc(db, 'inviteCodes/ABCDEFGH'), { householdId: 'o', expiresAt: Date.now() + 1e6 });
});

let n = 0;
const t = async (name, fn) => { try { await fn(); n += 1; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const tx = (over = {}) => ({ date: '2026-01-02', content: '배민', amount: -20000, createdBy: 'a', ...over });

await t('로그인 안 하면 아무것도 못 읽는다', async () => {
  await assertFails(getDoc(doc(anon, 'households/o')));
  await assertFails(getDoc(doc(anon, 'households/o/transactions/t1')));
});
await t('구성원은 가계부·거래를 읽고 쓴다', async () => {
  await assertSucceeds(getDoc(doc(as('a'), 'households/o')));
  await assertSucceeds(getDocs(collection(as('a'), 'households/o/transactions')));
  await assertSucceeds(setDoc(doc(as('a'), 'households/o/transactions/t2'), tx()));
  await assertSucceeds(updateDoc(doc(as('a'), 'households/o/transactions/t2'), { customCategory: '식비', updatedAt: 1 }));
  await assertSucceeds(deleteDoc(doc(as('a'), 'households/o/transactions/t2')));
});
await t('남은 남의 가계부를 못 본다', async () => {
  await assertFails(getDoc(doc(as('x'), 'households/o')));
  await assertFails(getDocs(collection(as('x'), 'households/o/transactions')));
  await assertFails(setDoc(doc(as('x'), 'households/o/transactions/t3'), tx({ createdBy: 'x' })));
});
await t('거래: 작성자 위조·이상한 값·모르는 칸은 거절', async () => {
  await assertFails(setDoc(doc(as('a'), 'households/o/transactions/t4'), tx({ createdBy: 'o' })));
  await assertFails(setDoc(doc(as('a'), 'households/o/transactions/t4'), tx({ amount: '많이' })));
  await assertFails(setDoc(doc(as('a'), 'households/o/transactions/t4'), tx({ date: '2026/1/2' })));
  await assertFails(setDoc(doc(as('a'), 'households/o/transactions/t4'), tx({ hacked: true })));
  await assertFails(setDoc(doc(as('a'), 'households/o/transactions/t4'), tx({ content: 'x'.repeat(201) })));
  await assertFails(updateDoc(doc(as('a'), 'households/o/transactions/t1'), { createdBy: 'a' }));
});
await t('구성원·소유자·초대 코드는 앱이 못 바꾼다(서버 함수만)', async () => {
  await assertFails(updateDoc(doc(as('a'), 'households/o'), { memberUids: ['o', 'a', 'x'] }));
  await assertFails(updateDoc(doc(as('a'), 'households/o'), { ownerUid: 'a' }));
  await assertFails(updateDoc(doc(as('a'), 'households/o'), { inviteCode: 'ZZZZZZZZ' }));
  await assertSucceeds(updateDoc(doc(as('a'), 'households/o'), { name: '우리집', updatedAt: 1 }));
  await assertFails(deleteDoc(doc(as('o'), 'households/o')));
});
await t('남의 가계부에 나를 끼워 넣을 수 없다', async () => {
  await assertFails(setDoc(doc(as('x'), 'households/o'), { ownerUid: 'x', memberUids: ['x'], members: { x: {} }, name: '' }));
  await assertFails(updateDoc(doc(as('x'), 'users/x'), { householdId: 'o' }));
});
await t('개인 가계부: id 가 내 uid 이고 나 혼자일 때만 만들 수 있다', async () => {
  const me = as('n');
  await assertFails(setDoc(doc(me, 'households/other'), { ownerUid: 'n', memberUids: ['n'], members: { n: {} }, name: '' }));
  await assertFails(setDoc(doc(me, 'households/n'), { ownerUid: 'n', memberUids: ['n', 'o'], members: { n: {} }, name: '' }));
  await assertSucceeds(setDoc(doc(me, 'households/n'), { ownerUid: 'n', memberUids: ['n'], members: { n: { name: '새' } }, name: '', createdAt: 1, updatedAt: 1 }));
});
await t('사용자 문서: 내 것만, householdId 는 처음 만들 때 내 개인 가계부만', async () => {
  const me = as('n');
  await assertFails(setDoc(doc(me, 'users/n'), { householdId: 'o' }));
  await assertSucceeds(setDoc(doc(me, 'users/n'), { householdId: 'n', name: '새', termsVersion: '1', termsAgreedAt: 1, createdAt: 1, updatedAt: 1 }));
  await assertSucceeds(updateDoc(doc(me, 'users/n'), { termsVersion: '2', termsAgreedAt: 2 }));
  await assertFails(updateDoc(doc(me, 'users/n'), { householdId: 'o' }));
  await assertFails(getDoc(doc(as('x'), 'users/n')));
  await assertFails(deleteDoc(doc(me, 'users/n')));
});
await t('예산·규칙·설정: 모양 검사', async () => {
  const a = as('a');
  await assertSucceeds(setDoc(doc(a, 'households/o/budgets/식비'), { amount: 600000, updatedAt: 1 }));
  await assertFails(setDoc(doc(a, 'households/o/budgets/식비'), { amount: -1 }));
  await assertSucceeds(setDoc(doc(a, 'households/o/rules/r1'), { keyword: '스타벅스', category: '카페', exact: false, active: true, order: 1 }));
  await assertFails(setDoc(doc(a, 'households/o/rules/r2'), { keyword: '', category: '카페' }));
  await assertSucceeds(setDoc(doc(a, 'households/o/settings/main'), { hiddenAccounts: ['현대카드'], updatedAt: 1 }));
  await assertFails(setDoc(doc(a, 'households/o/settings/other'), { hiddenAccounts: [] }));
  await assertFails(setDoc(doc(as('x'), 'households/o/budgets/식비'), { amount: 1 }));
});
await t('서버 전용 컬렉션은 앱에서 못 읽고 못 쓴다', async () => {
  await assertFails(getDoc(doc(as('a'), 'inviteCodes/ABCDEFGH')));
  await assertFails(setDoc(doc(as('a'), 'inviteCodes/ZZZZZZZZ'), { householdId: 'o' }));
  await assertFails(setDoc(doc(as('a'), 'deletionRequests/r'), { email: 'a@b.c' }));
  await assertFails(getDoc(doc(as('a'), 'authHandoff/s')));
});

await env.cleanup();
assert.ok(n > 0);
console.log(`✓ test-rules: ${n}개 통과`);
process.exit(0);
