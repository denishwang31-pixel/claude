/* ============================================================
   인증 계층 — Court src/lib/auth.js 에서 가져와 가계부에 맞게 줄임
   · 로그인된 uid → users/{uid} { householdId, termsVersion … }
   · 처음 로그인하면 개인 가계부(households/{uid})와 사용자 문서를 만든다(규칙이 허락하는 유일한 생성)
   ============================================================ */
import {
  onAuthStateChanged, signOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  reauthenticateWithCredential, EmailAuthProvider,
  sendPasswordResetEmail, sendEmailVerification,
} from 'firebase/auth';
import { doc, getDoc, setDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../../firebaseConfig';
import { LEGAL_VERSION } from './constants';

/** 인증 상태 구독 → (uid|null, info) */
export function subAuth(cb) {
  return onAuthStateChanged(auth, (user) => cb(user ? user.uid : null, user ? authInfo(user) : null));
}

export const authInfo = (user) => ({
  isAnonymous: !!user?.isAnonymous,
  emailVerified: !!user?.emailVerified,
  providers: (user?.providerData || []).map((p) => p?.providerId).filter(Boolean),
  createdAt: user?.metadata?.creationTime || 0,
  email: user?.email || '',
  name: user?.displayName || '',
});

export async function sendVerify() {
  const user = auth.currentUser;
  if (!user) return { ok: false, reason: '로그인 상태가 아닙니다' };
  try {
    auth.languageCode = 'ko';
    await sendEmailVerification(user);
    return { ok: true };
  } catch (e) {
    if (String(e?.code || '').includes('too-many-requests')) return { ok: false, reason: '잠시 후 다시 보내 주세요(너무 자주 보냈습니다)' };
    return { ok: false, reason: '메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요' };
  }
}

export async function refreshVerified() {
  const user = auth.currentUser;
  if (!user) return false;
  try {
    await user.reload();
    if (auth.currentUser?.emailVerified) await auth.currentUser.getIdToken(true);
    return !!auth.currentUser?.emailVerified;
  } catch (e) {
    return false;
  }
}

/** 이메일 가입 → uid (가입하자마자 인증 메일) */
export async function signUpEmail(email, password) {
  const res = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try { auth.languageCode = 'ko'; await sendEmailVerification(res.user); } catch (e) { /* 인증 화면에서 다시 보낸다 */ }
  return res.user.uid;
}

export async function signInEmail(email, password) {
  const res = await signInWithEmailAndPassword(auth, email.trim(), password);
  return res.user.uid;
}

/** 비밀번호 재설정 — 가입 안 된 주소여도 "보냈다"고 한다(가입 여부 노출 방지) */
export async function sendReset(email) {
  const to = String(email || '').trim();
  if (!to) return { ok: false, reason: '이메일을 입력해 주세요' };
  try {
    auth.languageCode = 'ko';
    await sendPasswordResetEmail(auth, to);
    return { ok: true };
  } catch (e) {
    const code = e?.code || '';
    if (code.includes('user-not-found')) return { ok: true };
    if (code.includes('invalid-email')) return { ok: false, reason: '이메일 형식을 확인해 주세요' };
    if (code.includes('too-many-requests')) return { ok: false, reason: '시도가 너무 많습니다. 잠시 후 다시 해 주세요' };
    if (code.includes('network')) return { ok: false, reason: '네트워크 연결을 확인해 주세요' };
    return { ok: false, reason: '메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요' };
  }
}

/**
 * 첫 로그인 준비 — 사용자 문서·개인 가계부가 없으면 만든다. 있으면 읽기만.
 * @returns { householdId, termsVersion, name }
 */
export async function ensureUser(uid, info) {
  const ref = doc(db, 'users', uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const d = snap.data();
    return { householdId: d.householdId || uid, termsVersion: d.termsVersion || '', name: d.name || '' };
  }
  const name = String(info?.name || (info?.email || '').split('@')[0] || '').slice(0, 40);
  const now = Date.now();
  const b = writeBatch(db);
  b.set(doc(db, 'households', uid), {
    ownerUid: uid, memberUids: [uid], members: { [uid]: { name, role: 'owner', joinedAt: now } },
    name: '', createdAt: now, updatedAt: now,
  });
  b.set(ref, {
    householdId: uid, name, email: String(info?.email || '').slice(0, 320), createdAt: now, updatedAt: now,
  });
  await b.commit();
  return { householdId: uid, termsVersion: '', name };
}

/** 지금 버전 약관에 동의 */
export async function agreeTerms(uid) {
  await setDoc(doc(db, 'users', uid), { termsVersion: LEGAL_VERSION, termsAgreedAt: Date.now(), updatedAt: Date.now() }, { merge: true });
}

export async function readUser(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? snap.data() : null;
}

export async function saveMyName(uid, name) {
  await setDoc(doc(db, 'users', uid), { name: String(name || '').trim().slice(0, 40), updatedAt: Date.now() }, { merge: true });
}

export const logout = () => signOut(auth);
export const currentEmail = () => auth.currentUser?.email || '';

/** 본인 확인(이메일 계정) — 비밀번호를 다시 받는다 */
export async function reauthenticate(password) {
  const user = auth.currentUser;
  if (!user) return { ok: false, reason: '로그인 상태가 아닙니다' };
  if (!user.email) return { ok: true };
  if (!password) return { ok: false, reason: '비밀번호를 입력하세요' };
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    return { ok: true };
  } catch (e) {
    const code = e?.code || '';
    if (code.includes('wrong-password') || code.includes('invalid-credential')) return { ok: false, reason: '비밀번호가 맞지 않습니다' };
    if (code.includes('too-many-requests')) return { ok: false, reason: '시도가 너무 많습니다. 잠시 후 다시 해 주세요' };
    return { ok: false, reason: e?.message || String(e) };
  }
}

/** 본인 확인 방법 — Court accountDelete.reauthMethod 와 같다 */
export function reauthMethod(user = auth.currentUser) {
  if (!user) return 'none';
  const uid = String(user.uid || '');
  if (uid.startsWith('kakao:')) return 'kakao';
  if (uid.startsWith('naver:')) return 'naver';
  const ids = (user.providerData || []).map((p) => p?.providerId);
  if (ids.includes('password')) return 'password';
  if (ids.includes('google.com')) return 'google';
  if (ids.includes('apple.com')) return 'apple';
  return 'none';
}
export const REAUTH_LABEL = { kakao: '카카오', naver: '네이버', google: '구글', apple: 'Apple', password: '이메일' };
/** Firebase·서버 함수 모두 5분 — 여유를 두고 4분 */
export const REAUTH_FRESH_MS = 4 * 60 * 1000;
export const reauthFresh = (at, now = Date.now()) => !!at && now - at >= 0 && now - at < REAUTH_FRESH_MS;
