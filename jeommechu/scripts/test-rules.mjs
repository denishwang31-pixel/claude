/* Firestore 보안 규칙 검사 — 실제 에뮬레이터에서 돈다.
   실행: npx firebase-tools emulators:exec --only firestore --project demo-jeommechu "node scripts/test-rules.mjs"
   (npm run test:rules) — Java 21 이상이 필요하다. 검증 workflow 가 같은 명령을 돌린다. */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, addDoc, collection, updateDoc, deleteDoc, serverTimestamp, Timestamp } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-jeommechu',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };

const me = env.authenticatedContext('u1').firestore();
const anon = env.unauthenticatedContext().firestore();
const days = (d) => Timestamp.fromMillis(Date.now() + d * 86400000);
const log = (extra = {}) => ({
  v: 1, src: 'store', day: '2026-12-15', dow: 2, area: '광화문역', mode: 'survey', menu: 'sundae', act: 'nod',
  pay: false, fri: false, wx: 'rain', mental: 'boss', stomach: 'soup', companion: 'solo',
  exp: days(1095), ...extra,
});

console.log('트렌드 기록 (lunchLogs)');
await t('앱이 보내는 모양 그대로면 쓸 수 있다 (격자 지역 · etc 포함)', async () => {
  await assertSucceeds(addDoc(collection(me, 'lunchLogs'), log()));
  await assertSucceeds(addDoc(collection(me, 'lunchLogs'), log({ area: 'gh:wydm9', mode: 'quick', mental: 'random', stomach: 'random', companion: 'random', wx: null })));
  await assertSucceeds(addDoc(collection(me, 'lunchLogs'), log({ area: 'etc' })));
  await assertSucceeds(addDoc(collection(me, 'lunchLogs'), log({ src: 'toss' })));
  await assertSucceeds(addDoc(collection(me, 'lunchLogs'), log({ act: 'go', via: 'kakao', hr: 12 })));
});
await t('먹었는지 확인 기록: ate/swap 은 check 모드로만, swap 은 실제 메뉴와 함께', async () => {
  const chk = (x) => { const d = log({ mode: 'check', ...x }); delete d.mental; delete d.stomach; delete d.companion; return d; };
  await assertSucceeds(addDoc(collection(me, 'lunchLogs'), chk({ act: 'ate', like: true })));
  await assertSucceeds(addDoc(collection(me, 'lunchLogs'), chk({ act: 'swap', eat: 'pho', like: false })));
  await assertSucceeds(addDoc(collection(me, 'lunchLogs'), chk({ act: 'swap', eat: 'etc' })));
  for (const x of [{ act: 'swap' }, { act: 'ate', eat: 'pho' }, { act: 'nod' }, { act: 'swap', eat: '김치찌개' }, { act: 'ate', like: 'yes' }]) {
    await assertFails(addDoc(collection(me, 'lunchLogs'), chk(x)));
  }
  await assertFails(addDoc(collection(me, 'lunchLogs'), log({ act: 'ate' })));
  await assertFails(addDoc(collection(me, 'lunchLogs'), log({ like: true })));
});
await t('출처는 store/toss 만, go 는 via 와 함께만', async () => {
  for (const extra of [{ src: 'web' }, { src: null }, { act: 'go', hr: 12 }, { act: 'nod', via: 'kakao' }, { act: 'go', via: 'evil.com', hr: 12 },
    { act: 'go', via: 'kakao' }, { act: 'go', via: 'kakao', hr: 24 }, { act: 'go', via: 'kakao', hr: 12.5 }, { act: 'nod', hr: 12 }]) {
    await assertFails(addDoc(collection(me, 'lunchLogs'), log(extra)));
  }
  const noSrc = log(); delete noSrc.src;
  await assertFails(addDoc(collection(me, 'lunchLogs'), noSrc));
});
await t('로그인 없이는 못 쓴다', async () => {
  await assertFails(addDoc(collection(anon, 'lunchLogs'), log()));
});
await t('uid·이름·좌표 같은 칸을 끼워 넣으면 거부', async () => {
  for (const extra of [{ uid: 'u1' }, { name: '김대리' }, { lat: 37.5 }, { place: '광화문 순대국' }]) {
    await assertFails(addDoc(collection(me, 'lunchLogs'), log(extra)));
  }
});
await t('직접 쓴 동네 이름·이상한 값은 거부', async () => {
  for (const extra of [{ area: '우리회사 3층' }, { area: 'gh:WYDM9' }, { menu: 'DROP TABLE' }, { act: 'share' }, { wx: 'tornado' }, { dow: 9 }, { day: '어제' }]) {
    await assertFails(addDoc(collection(me, 'lunchLogs'), log(extra)));
  }
});
await t('보낸 시각 칸은 받지 않고, 삭제 시각은 약 3년 뒤만', async () => {
  await assertFails(addDoc(collection(me, 'lunchLogs'), log({ at: serverTimestamp() })));
  await assertFails(addDoc(collection(me, 'lunchLogs'), log({ at: Timestamp.fromMillis(Date.now()) })));
  await assertFails(addDoc(collection(me, 'lunchLogs'), log({ exp: days(30) })));
  await assertFails(addDoc(collection(me, 'lunchLogs'), log({ exp: days(3650) })));
});
await t('아무도(쓴 사람도) 읽거나 고치거나 지울 수 없다', async () => {
  let id;
  await env.withSecurityRulesDisabled(async (c) => { const r = await addDoc(collection(c.firestore(), 'lunchLogs'), { v: 1 }); id = r.id; });
  await assertFails(getDoc(doc(me, 'lunchLogs', id)));
  await assertFails(updateDoc(doc(me, 'lunchLogs', id), { act: 'nope' }));
  await assertFails(deleteDoc(doc(me, 'lunchLogs', id)));
});

console.log('위치 이용 확인자료 (lbsLedger)');
await t('앱은 읽지도 쓰지도 못한다 (서버 함수만)', async () => {
  await assertFails(addDoc(collection(me, 'lbsLedger'), { uid: 'u1' }));
  await assertFails(getDoc(doc(me, 'lbsLedger', 'x')));
});

console.log('팀 (첫 출시판에서는 닫힘)');
await t('teamOpen() 이 false 인 동안 팀을 만들거나 내 문서를 쓸 수 없다', async () => {
  await assertFails(setDoc(doc(me, 'teams', 'ABC234'), { createdAt: serverTimestamp(), by: 'u1' }));
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'teams', 'ABC234'), { by: 'x' }); });
  await assertFails(setDoc(doc(me, 'teams', 'ABC234', 'people', 'u1'), { name: 'a', day: '2026-12-15', prop: null, picks: {}, reasons: [], rnods: {}, rv: {}, updatedAt: serverTimestamp() }));
});

await env.cleanup();
console.log(`\n통과 ${n}개`);
