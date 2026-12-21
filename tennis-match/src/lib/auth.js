/* ============================================================
   PHASE 2 — 인증 계층 (Firebase Auth: 전화번호 인증)
   - 로그인된 uid = members 문서 id (1인 1계정)
   - users/{uid} { clubId, name, gender, grade } ← 라우팅 + 게스트 신청 프로필(FIX-05)

   ⚠️ R-1: expo-firebase-recaptcha 는 deprecated. 실기기 전화인증을 본격화할 때
   @react-native-firebase/auth + EAS dev build 로 전환 검토(아래 sendOtp/confirmOtp 교체).
   ============================================================ */
import {
  onAuthStateChanged, signOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signInAnonymously,
  deleteUser, reauthenticateWithCredential, EmailAuthProvider,
  sendPasswordResetEmail,
  sendEmailVerification,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp, arrayUnion } from 'firebase/firestore';
import { auth, db } from '../../firebaseConfig';

/** 인증 상태 구독 → uid 반환(없으면 null) */
export function subAuth(cb) {
  return onAuthStateChanged(auth, (user) => cb(user ? user.uid : null, user ? authInfo(user) : null));
}

/** 이메일 인증 판단(verify.js)에 넘길 계정 정보 */
export const authInfo = (user) => ({
  isAnonymous: !!user?.isAnonymous,
  emailVerified: !!user?.emailVerified,
  providers: (user?.providerData || []).map((p) => p?.providerId).filter(Boolean),
  createdAt: user?.metadata?.creationTime || 0,
  email: user?.email || '',
});

/** 인증 메일 보내기 — 한국어 안내문으로 */
export async function sendVerify() {
  const user = auth.currentUser;
  if (!user) return { ok: false, reason: '로그인 상태가 아닙니다' };
  try {
    auth.languageCode = 'ko';
    await sendEmailVerification(user);
    return { ok: true };
  } catch (e) {
    const code = e?.code || '';
    if (code.includes('too-many-requests')) return { ok: false, reason: '잠시 후 다시 보내 주세요(너무 자주 보냈습니다)' };
    return { ok: false, reason: '메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요' };
  }
}

/** 메일의 링크를 눌렀는지 다시 확인 — 새 토큰도 받아 둔다(규칙이 인증 여부를 보게 될 때를 위해) */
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

/* ------------------------------------------------------------------
   로그인 방식 (1차: 이메일 / 체험용 익명)
   ⚠️ 전화번호 인증은 Firebase "JS" SDK 로는 RN 에서 recaptcha 웹뷰가 필요한데,
   그 역할을 하던 expo-firebase-recaptcha 가 SDK 48 에서 지원 종료됐다.
   전화 인증은 R-1 2차에서 @react-native-firebase/auth 로 전환하며 붙인다.
   (전환 시 이 파일의 signIn* 만 교체하면 되고 나머지 계층은 그대로)
   ------------------------------------------------------------------ */

/** 이메일 회원가입 → uid */
export async function signUpEmail(email, password) {
  const res = await createUserWithEmailAndPassword(auth, email.trim(), password);
  /* 가입하자마자 인증 메일 — 실패해도 가입은 된 것이라 막지 않는다(인증 화면에서 다시 보낸다) */
  try { auth.languageCode = 'ko'; await sendEmailVerification(res.user); } catch (e) { /* 무시 */ }
  return res.user.uid;
}

/** 이메일 로그인 → uid */
export async function signInEmail(email, password) {
  const res = await signInWithEmailAndPassword(auth, email.trim(), password);
  return res.user.uid;
}

/**
 * 비밀번호 재설정 메일 보내기.
 *
 * ⚠️ 가입되지 않은 이메일이어도 "안 보냈다"고 말하지 않는다.
 *    그렇게 말하면 아무나 이메일을 넣어 보며 "이 사람이 이 앱을
 *    쓰는가"를 알아낼 수 있다(계정 존재 여부 노출). 화면에서는
 *    보냈든 아니든 같은 문구를 보여 준다.
 *
 * @returns {{ok: boolean, reason?: string}} — ok=false 는 형식 오류나
 *          네트워크 문제일 때만. "그런 계정 없음"은 ok=true 로 돌린다.
 */
export async function sendReset(email) {
  const to = String(email || '').trim();
  if (!to) return { ok: false, reason: '이메일을 입력해 주세요' };
  try {
    auth.languageCode = 'ko';   // 메일 안내문을 한국어로(기본은 영어)
    await sendPasswordResetEmail(auth, to);
    return { ok: true };
  } catch (e) {
    const code = e?.code || '';
    if (code.includes('user-not-found')) return { ok: true };   // 위 ⚠️ 참고
    if (code.includes('invalid-email')) return { ok: false, reason: '이메일 형식을 확인해 주세요' };
    if (code.includes('too-many-requests')) {
      return { ok: false, reason: '시도가 너무 많습니다. 잠시 후 다시 해 주세요' };
    }
    if (code.includes('network')) return { ok: false, reason: '네트워크 연결을 확인해 주세요' };
    return { ok: false, reason: '메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요' };
  }
}

/** 체험 모드(익명) 로그인 → uid.
 *  Firebase 콘솔 → Authentication → 로그인 방법 → "익명" 사용 설정 필요.
 *  앱을 지우면 계정이 사라지므로 실사용 전 이메일 계정 사용 권장. */
export async function signInAnon() {
  const res = await signInAnonymously(auth);
  return res.user.uid;
}

/** 로그인 사용자의 소속 clubId (없으면 null → 온보딩) */
export async function getMyClubId(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? snap.data().clubId : null;
}

/** 온보딩 라우팅에 필요한 상태를 한 번에 —
 *  clubId        : 소속 클럽(있으면 바로 앱으로)
 *  pendingClubId : 승인 대기 중인 클럽(있으면 대기 화면)
 *  skipped       : "나중에 하기"를 눌러 클럽 없이 둘러보는 중 */
export async function getMySession(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  const d = snap.exists() ? snap.data() : {};
  return {
    clubId: d.clubId || null,
    pendingClubId: d.pendingClubId || null,
    skipped: !!d.skippedOnboarding,
    profile: d.name ? { name: d.name, gender: d.gender, grade: d.grade, startedAt: d.startedAt } : null,
  };
}

/** 승인 대기 상태 기록 — 앱을 껐다 켜도 대기 화면으로 돌아오게 */
export async function markPendingClub(uid, clubId, profile) {
  await setDoc(doc(db, 'users', uid),
    { pendingClubId: clubId, ...(profile || {}), updatedAt: serverTimestamp() },
    { merge: true });
}

/** "나중에 하기" — 클럽 없이 앱 둘러보기 */
export async function skipOnboarding(uid, profile) {
  await setDoc(doc(db, 'users', uid),
    { skippedOnboarding: true, ...(profile || {}), updatedAt: serverTimestamp() },
    { merge: true });
}

/** 게스트 신청 등에 쓰는 본인 프로필 */
export async function getMyProfile(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? snap.data() : null;
}

/** users/{uid} 에 소속 클럽 + 프로필 기록 (가입 확정 시 대기 상태는 지운다) */
export async function linkUserToClub(uid, clubId, profile) {
  await setDoc(
    doc(db, 'users', uid),
    {
      clubId, ...profile, pendingClubId: null, skippedOnboarding: false, createdAt: serverTimestamp(),
      clubHistory: arrayUnion(clubId),   // 들어간 클럽 기록 — 나가기·계정 삭제 때 정리할 곳(clubLeave.js)
    },
    { merge: true },
  );
}

/** 지금 클럽을 기록에 남긴다 — 2026-12-21 전에 가입한 사람도 앱을 켜면 채워진다 */
export async function rememberClub(uid, clubId) {
  if (!uid || !clubId) return;
  await setDoc(doc(db, 'users', uid), { clubHistory: arrayUnion(clubId) }, { merge: true });
}

/** 들어간 클럽 기록(없으면 지금 클럽만) */
export async function getClubHistory(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  const d = snap.exists() ? snap.data() : {};
  return [...new Set([...(Array.isArray(d.clubHistory) ? d.clubHistory : []), d.clubId].filter(Boolean))];
}

/**
 * 다른 클럽으로 옮긴다 — 새 클럽 가입·생성을 **마친 뒤** 부른다(2026-12-21).
 * users 문서를 새 클럽으로 바꾸고, 이전 클럽에서는 정식으로 나간다(회장 승계 + 회원 문서 비우기).
 * 이전 클럽 정리가 실패해도 가입은 그대로 둔다 — 기록(clubHistory)에 남아 계정 삭제 때 다시 정리된다.
 * @returns {{ left: string|null, leaveError: string|null }}
 */
export async function moveToClub(uid, clubId, profile) {
  let prev = null;
  try { prev = (await getDoc(doc(db, 'users', uid))).data()?.clubId || null; } catch (e) { prev = null; }
  await linkUserToClub(uid, clubId, profile);
  if (!prev || prev === clubId) return { left: null, leaveError: null };
  try {
    /* 순환 import 를 피하려고 여기서 불러온다(clubLeave → firestore) */
    const { retireFromClub } = await import('./clubLeave');
    await retireFromClub(prev, uid);
    return { left: prev, leaveError: null };
  } catch (e) {
    return { left: null, leaveError: e?.message || String(e) };
  }
}

/** 내 프로필을 고치면 users/{uid} 의 이름·성별도 맞춘다(게스트 신청·클럽 없이 둘러볼 때 쓰는 값) */
export async function saveMyProfile(uid, profile) {
  const keep = {};
  ['name', 'gender', 'busu', 'region', 'startedAt'].forEach((k) => { if (profile?.[k] !== undefined) keep[k] = profile[k]; });
  await setDoc(doc(db, 'users', uid), { ...keep, updatedAt: serverTimestamp() }, { merge: true });
}

export const logout = () => signOut(auth);

/* ============================================================
   계정 삭제

   순서가 중요하다
     본인 확인 → 클럽 정리 → 개인정보 삭제 → 로그인 계정 삭제

   왜 본인 확인이 가장 먼저인가
     Firebase 는 마지막 로그인이 오래된 계정의 삭제를 거부한다
     (auth/requires-recent-login). 그걸 마지막에 만나면 이미 데이터는
     지워졌는데 계정만 남는 최악의 상태가 된다. 그래서 맨 앞에서
     한 번 확인해 두고 시작한다.
   ============================================================ */

/** 지금 로그인한 사람의 이메일 (익명 계정이면 빈 문자열) */
export const currentEmail = () => auth.currentUser?.email || '';

/** 익명(체험) 계정인가 — 비밀번호가 없으므로 본인 확인을 건너뛴다 */
export const isAnonymousUser = () => !!auth.currentUser?.isAnonymous;

/**
 * 본인 확인. 이메일 계정이면 비밀번호를 다시 받는다.
 * @returns {{ok: boolean, reason?: string}}
 */
export async function reauthenticate(password) {
  const user = auth.currentUser;
  if (!user) return { ok: false, reason: '로그인 상태가 아닙니다' };
  if (user.isAnonymous) return { ok: true };          // 확인할 비밀번호가 없다
  if (!user.email) return { ok: true };               // 이메일이 아닌 방식
  if (!password) return { ok: false, reason: '비밀번호를 입력하세요' };
  try {
    await reauthenticateWithCredential(
      user, EmailAuthProvider.credential(user.email, password),
    );
    return { ok: true };
  } catch (e) {
    const code = e?.code || '';
    if (code.includes('wrong-password') || code.includes('invalid-credential')) {
      return { ok: false, reason: '비밀번호가 맞지 않습니다' };
    }
    if (code.includes('too-many-requests')) {
      return { ok: false, reason: '시도가 너무 많습니다. 잠시 후 다시 해 주세요' };
    }
    return { ok: false, reason: e?.message || String(e) };
  }
}

/** 로그인 계정 자체를 지운다 — 되돌릴 수 없다 */
export async function deleteAuthUser() {
  const user = auth.currentUser;
  if (!user) return { ok: false, reason: '로그인 상태가 아닙니다' };
  try {
    await deleteUser(user);
    return { ok: true };
  } catch (e) {
    const code = e?.code || '';
    if (code.includes('requires-recent-login')) {
      return { ok: false, reason: '본인 확인이 만료되었습니다. 다시 로그인한 뒤 시도해 주세요' };
    }
    return { ok: false, reason: e?.message || String(e) };
  }
}
