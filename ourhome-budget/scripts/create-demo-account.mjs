/* ============================================================
   앱스토어·구글 플레이 심사용 데모 계정 만들기 (+ 오늘 기준 3개월치 샘플 거래·예산)

   실행 (서비스 계정 키는 저장소에 두지 않는다 — .gitignore):
     cd ourhome-budget/functions && npm ci && cd ..
     GOOGLE_APPLICATION_CREDENTIALS=/경로/서비스계정.json FIREBASE_PROJECT_ID=<프로젝트ID> \
       DEMO_EMAIL=review@example.com DEMO_PASSWORD='강한비밀번호' npm run demo:create
   · DEMO_PASSWORD 를 안 주면 무작위로 만들어 출력한다
   · 이메일 인증 완료·약관 동의 상태로 만든다(심사자가 바로 들어가게)
   · 다시 실행하면 같은 데모 계정의 거래·예산을 지우고 오늘 기준으로 다시 채운다
   · 안전장치: 같은 이메일의 계정이 데모 계정(이름 '심사용 데모')이 아니면 멈춘다(--force 로 무시)
   · 에뮬레이터로 시험: FIRESTORE_EMULATOR_HOST·FIREBASE_AUTH_EMULATOR_HOST 를 주면 거기에 만든다
   ============================================================ */
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { buildDemoRows, DEMO_BUDGETS } from '../src/lib/demoData.js';
import { autoCategory, isTransferSource } from '../src/lib/categories.js';
import { txFingerprint } from '../src/lib/hash.js';
import { LEGAL_VERSION } from '../src/lib/constants.js';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const DEMO_NAME = '심사용 데모';
const email = String(process.env.DEMO_EMAIL || 'demo@example.com').trim().toLowerCase();
const password = process.env.DEMO_PASSWORD || `${randomBytes(9).toString('base64url')}A1!`;
const force = process.argv.includes('--force');
const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT;
if (!projectId) { console.error('✖ FIREBASE_PROJECT_ID 를 넣어 주세요.'); process.exit(1); }

initializeApp({ projectId });
const auth = getAuth();
const db = getFirestore();

let user = await auth.getUserByEmail(email).catch(() => null);
if (user && user.displayName !== DEMO_NAME && !force) {
  console.error(`✖ ${email} 은(는) 데모 계정이 아닌 기존 계정입니다. 다른 DEMO_EMAIL 을 쓰거나 --force 로 실행하세요.`);
  process.exit(1);
}
if (!user) {
  user = await auth.createUser({ email, password, emailVerified: true, displayName: DEMO_NAME });
  console.log(`✔ 데모 계정 생성: ${email}`);
} else {
  await auth.updateUser(user.uid, { password, emailVerified: true, displayName: DEMO_NAME });
  console.log(`✔ 기존 데모 계정 비밀번호 재설정: ${email}`);
}
const uid = user.uid;
const now = Date.now();
const hh = db.collection('households').doc(uid);

/* 기존 데모 데이터 비우기 — 거래·예산만(가계부·사용자 문서는 다시 씀) */
await db.recursiveDelete(hh.collection('transactions'));
await db.recursiveDelete(hh.collection('budgets'));
await hh.set({ ownerUid: uid, memberUids: [uid], members: { [uid]: { name: DEMO_NAME, role: 'owner', joinedAt: now } }, name: '', createdAt: now, updatedAt: now });
await db.collection('users').doc(uid).set({ householdId: uid, name: DEMO_NAME, email, termsVersion: LEGAL_VERSION, termsAgreedAt: now, createdAt: now, updatedAt: now });

const rows = buildDemoRows(new Date());
let batch = db.batch(); let n = 0;
for (const r of rows) {
  const base = { ...r, txType: r.amount > 0 ? '수입' : '지출', memo: '', owner: uid, source: 'demo' };
  const doc = { ...base, autoCategory: autoCategory(base), customCategory: null, excluded: isTransferSource(base), createdBy: uid, createdAt: now, updatedAt: now };
  batch.set(hh.collection('transactions').doc(txFingerprint(doc)), doc);
  n += 1;
  if (n % 400 === 0) { await batch.commit(); batch = db.batch(); }
}
await batch.commit();
for (const [cat, amount] of Object.entries(DEMO_BUDGETS)) await hh.collection('budgets').doc(cat).set({ amount, updatedAt: now });
console.log(`✔ 샘플 거래 ${rows.length}건 (${rows[0].date} ~ ${rows[rows.length - 1].date}), 예산 ${Object.keys(DEMO_BUDGETS).length}개`);
console.log('\n──── 심사 제출 양식(App Review Information · Play 「앱 액세스」)에 적을 로그인 정보 ────');
console.log(`  이메일   : ${email}`);
console.log(`  비밀번호 : ${password}`);
console.log('  앱 첫 화면 → [이메일로 계속하기] → 로그인');
process.exit(0);
