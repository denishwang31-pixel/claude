/* ============================================================
   Firestore 읽기·쓰기 — 화면은 여기만 부른다
   경로: households/{hid}/transactions|rules|budgets|settings (firestore.rules 머리말)

   거래 문서 id = 거래 지문(hash.js txFingerprint)
     같은 엑셀·문자를 두 번 넣어도 같은 문서라 겹치지 않는다. 손으로 넣은 거래는
     입력 시각을 섞어 지문을 만들어 같은 날 같은 금액 두 건도 따로 남는다.
   ============================================================ */
import {
  collection, doc, query, where, orderBy, onSnapshot, getDocs, getDoc,
  setDoc, updateDoc, deleteDoc, writeBatch, documentId,
} from 'firebase/firestore';
import { db, app } from '../../firebaseConfig';
import { txFingerprint } from './hash.js';
import { autoCategory, isTransferSource, normalizeCategory } from './categories.js';
import { FUNCTIONS_REGION } from './constants';

const hh = (hid) => doc(db, 'households', hid);
const col = (hid, name) => collection(db, 'households', hid, name);

/* ---------------- 구독 ---------------- */
export const subHousehold = (hid, cb, onErr) => onSnapshot(hh(hid), (s) => cb(s.exists() ? { id: s.id, ...s.data() } : null), onErr);

/** 거래 — from('YYYY-MM-DD') 이후만 (처음엔 최근 13개월, 내역 화면에서 더 불러오기) */
export function subTransactions(hid, from, cb, onErr) {
  const q = from ? query(col(hid, 'transactions'), where('date', '>=', from), orderBy('date', 'desc'))
    : query(col(hid, 'transactions'), orderBy('date', 'desc'));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr);
}
export const subRules = (hid, cb, onErr) => onSnapshot(col(hid, 'rules'), (s) => cb(
  s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
), onErr);
export const subBudgets = (hid, cb, onErr) => onSnapshot(col(hid, 'budgets'), (s) => {
  const out = {};
  s.docs.forEach((d) => { out[d.id] = Number(d.data().amount) || 0; });
  cb(out);
}, onErr);
export const subSettings = (hid, cb, onErr) => onSnapshot(doc(db, 'households', hid, 'settings', 'main'), (s) => cb(s.exists() ? s.data() : {}), onErr);

/** 전체 거래(내보내기용) */
export async function allTransactions(hid) {
  const s = await getDocs(query(col(hid, 'transactions'), orderBy('date', 'asc')));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/* ---------------- 거래 ---------------- */
/** 입력값 → 저장할 문서 (규칙의 validTx 와 같은 칸만) */
export function txDoc(input, uid, now = Date.now()) {
  const amount = Number(input.amount) || 0;
  const base = {
    date: String(input.date || '').slice(0, 10),
    time: String(input.time || '').slice(0, 8),
    txType: String(input.txType || (amount > 0 ? '수입' : '지출')).slice(0, 8),
    category: String(input.category || '').slice(0, 40),
    subCategory: String(input.subCategory || '').slice(0, 40),
    content: String(input.content || '').trim().slice(0, 200),
    amount,
    paymentMethod: String(input.paymentMethod || '').trim().slice(0, 80),
    memo: String(input.memo || '').slice(0, 500),
    owner: String(input.owner || uid || '').slice(0, 128),
    source: String(input.source || 'manual').slice(0, 16),
  };
  return {
    ...base,
    autoCategory: autoCategory(base),
    customCategory: input.customCategory ? String(input.customCategory).slice(0, 40) : null,
    excluded: input.excluded != null ? !!input.excluded : isTransferSource(base),
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
  };
}

/** 손으로 한 건 넣기 */
export async function addTransaction(hid, uid, input) {
  const now = Date.now();
  const d = txDoc(input, uid, now);
  const id = txFingerprint({ date: d.date, time: `${d.time}#${now}`, content: d.content, amount: d.amount });
  await setDoc(doc(col(hid, 'transactions'), id), d);
  return id;
}

/** 고치기 — 바꿀 수 있는 칸만. 내용·금액이 바뀌면 자동 분류도 다시 */
export async function updateTransaction(hid, id, patch, prev) {
  const allowed = ['date', 'time', 'content', 'amount', 'paymentMethod', 'memo', 'owner', 'customCategory', 'excluded', 'txType'];
  const p = { updatedAt: Date.now() };
  allowed.forEach((k) => { if (k in patch) p[k] = patch[k]; });
  if ('amount' in p) p.amount = Number(p.amount) || 0;
  if ('content' in p || 'amount' in p) {
    p.autoCategory = autoCategory({ ...prev, ...p });
  }
  await updateDoc(doc(col(hid, 'transactions'), id), p);
}

export const deleteTransaction = (hid, id) => deleteDoc(doc(col(hid, 'transactions'), id));

/** 여러 건 지우기 (400건씩 나눠 — 한 번에 500건 제한) */
export async function deleteTransactions(hid, ids) {
  for (let i = 0; i < ids.length; i += 400) {
    const b = writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => b.delete(doc(col(hid, 'transactions'), id)));
    await b.commit();
  }
}

/**
 * 엑셀·문자에서 읽은 여러 건 넣기 — 이미 있는 거래(같은 지문)는 건너뛴다
 * @param rows  excel.js / parseSms.js 결과
 * @param opts  { owner, source, onProgress(done, total) }
 * @returns { inserted, skipped }
 */
export async function importTransactions(hid, uid, rows, { owner, source = 'excel', onProgress } = {}) {
  const now = Date.now();
  const prepared = rows.map((r) => {
    const d = txDoc({ ...r, owner: owner || r.owner || uid, source }, uid, now);
    if (r.fromApp) d.customCategory = normalizeCategory(r.category) || null;   // 이 앱에서 내려받은 파일 — 카테고리 그대로
    if (r.excluded != null && r.fromApp) d.excluded = !!r.excluded;
    return { id: txFingerprint(d), d };
  });
  /* 같은 파일 안의 같은 거래는 하나로 */
  const unique = [...new Map(prepared.map((x) => [x.id, x])).values()];

  /* 이미 있는 것 찾기 — 문서 id 로 30개씩 */
  const existing = new Set();
  for (let i = 0; i < unique.length; i += 30) {
    const ids = unique.slice(i, i + 30).map((x) => x.id);
    const s = await getDocs(query(col(hid, 'transactions'), where(documentId(), 'in', ids)));
    s.docs.forEach((d) => existing.add(d.id));
  }
  const fresh = unique.filter((x) => !existing.has(x.id));
  for (let i = 0; i < fresh.length; i += 400) {
    const b = writeBatch(db);
    fresh.slice(i, i + 400).forEach((x) => b.set(doc(col(hid, 'transactions'), x.id), x.d));
    await b.commit();
    onProgress?.(Math.min(i + 400, fresh.length), fresh.length);
  }
  return { inserted: fresh.length, skipped: rows.length - fresh.length };
}

/* ---------------- 규칙 · 예산 · 설정 ---------------- */
export async function saveRule(hid, rule) {
  const id = rule.id || `r${Date.now().toString(36)}`;
  await setDoc(doc(col(hid, 'rules'), id), {
    keyword: String(rule.keyword || '').trim().slice(0, 60),
    category: String(rule.category || '').slice(0, 40),
    exact: !!rule.exact,
    active: rule.active !== false,
    order: Number(rule.order) || Date.now(),
    updatedAt: Date.now(),
  });
  return id;
}
export const deleteRule = (hid, id) => deleteDoc(doc(col(hid, 'rules'), id));

export async function setBudget(hid, category, amount) {
  const a = Math.max(0, Math.round(Number(amount) || 0));
  if (!a) { await deleteDoc(doc(col(hid, 'budgets'), category)); return; }
  await setDoc(doc(col(hid, 'budgets'), category), { amount: a, updatedAt: Date.now() });
}

export async function setHiddenAccounts(hid, list) {
  await setDoc(doc(db, 'households', hid, 'settings', 'main'), { hiddenAccounts: list.slice(0, 200), updatedAt: Date.now() }, { merge: true });
}

export async function renameHousehold(hid, name) {
  await updateDoc(hh(hid), { name: String(name || '').trim().slice(0, 40), updatedAt: Date.now() });
}

/* ---------------- 서버 함수 ---------------- */
/* firebase/functions 는 부를 때 불러온다 — 앱 시작을 가볍게(그리고 Court 의 "네이티브는 누를 때" 원칙과 같게) */
async function call(name, data) {
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  const fn = httpsCallable(getFunctions(app, FUNCTIONS_REGION), name);
  try {
    const r = await fn(data || {});
    return { ok: true, ...(r.data || {}) };
  } catch (e) {
    const code = e?.details?.code || String(e?.code || '').replace('functions/', '');
    const msg = e?.message && !/^internal$/i.test(e.message) ? e.message : '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    return { ok: false, code, error: msg, details: e?.details || null };
  }
}
export const createInvite = () => call('createInvite');
export const joinHousehold = (code) => call('joinHousehold', { code });
export const leaveHousehold = () => call('leaveHousehold');
export const deleteAccountOnServer = (opts) => call('deleteAccount', opts);

/** 가계부 하나 읽기(가족 화면) */
export async function readHousehold(hid) {
  const s = await getDoc(hh(hid));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}
