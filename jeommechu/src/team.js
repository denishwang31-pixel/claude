/* ============================================================
   팀 기능 — Firebase (익명 로그인 + Firestore)

   데이터 모양
     teams/{코드}                  { createdAt, by }
     teams/{코드}/people/{uid}     한 사람당 문서 하나. 그 사람만 쓴다.
       name     닉네임 (20자)
       day      'YYYY-MM-DD'. 날이 바뀌면 prop·picks 를 비운다
       prop     오늘 올린 안건 { menu, kind, text?, t } | null
       picks    { 안건 주인 uid: 'nod' | 'nope' }   오늘 한 투표
       reasons  [{ id, menu, text, t }]            내가 제보한 이유 (최대 12개)
       rnods    { 제보 id: 1 }                      내가 끄덕한 제보
       rv       { '메뉴:이유종류': 'nod' | 'nope' } 기본 이유 판정 (성적표)
       updatedAt

   ⚠️ 왜 "한 사람당 문서 하나"인가
     투표·제보·판정을 각자 자기 문서에만 쓰면, 남의 표를 고치거나 지울
     길이 규칙 한 줄(request.auth.uid == uid)로 막힌다. 집계는 읽는 쪽이
     한다(src/engine.js). 팀 인원이 수십 명 수준이라 이걸로 충분하다.
   ============================================================ */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp, getApps } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import {
  getFirestore, doc, getDoc, setDoc, deleteDoc, collection, onSnapshot, serverTimestamp,
} from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig.js';

export const teamAvailable = !!(firebaseConfig && firebaseConfig.projectId);

let app = null, auth = null, db = null;
function boot() {
  if (!teamAvailable) return false;
  if (app) return true;
  app = getApps()[0] || initializeApp(firebaseConfig);
  db = getFirestore(app);
  /* ⚠️ React Native 에서 getAuth() 만 쓰면 로그인이 메모리에만 남아 앱을 껐다
        켜면 새 익명 계정이 생긴다 — 그러면 어제 올린 표·제보와 끊긴다.
        테니스 앱에서 실제로 겪은 일이다(firebaseConfig.js 머리말). */
  try {
    if (Platform.OS !== 'web' && typeof FirebaseAuth.getReactNativePersistence === 'function') {
      auth = FirebaseAuth.initializeAuth(app, { persistence: FirebaseAuth.getReactNativePersistence(AsyncStorage) });
    } else {
      auth = FirebaseAuth.getAuth(app);
    }
  } catch (e) {
    auth = FirebaseAuth.getAuth(app); // 이미 만들어 둔 경우
  }
  return true;
}

export async function ensureUser() {
  if (!boot()) throw Object.assign(new Error('팀 기능이 꺼져 있습니다.'), { code: 'off' });
  if (auth.currentUser) return auth.currentUser.uid;
  await new Promise((res) => { const un = FirebaseAuth.onAuthStateChanged(auth, () => { un(); res(); }); });
  if (auth.currentUser) return auth.currentUser.uid;
  const cred = await FirebaseAuth.signInAnonymously(auth);
  return cred.user.uid;
}

export async function createTeam(code) {
  const uid = await ensureUser();
  const ref = doc(db, 'teams', code);
  const snap = await getDoc(ref);
  if (snap.exists()) return { ok: false, reason: 'taken' };
  await setDoc(ref, { createdAt: serverTimestamp(), by: uid });
  return { ok: true, uid };
}

export async function teamExists(code) {
  await ensureUser();
  const snap = await getDoc(doc(db, 'teams', code));
  return snap.exists();
}

export function watchPeople(code, onData, onError) {
  if (!boot()) { onError && onError({ code: 'off' }); return () => {}; }
  return onSnapshot(collection(db, 'teams', code, 'people'), (snap) => {
    const p = {}; snap.docs.forEach((d) => { p[d.id] = d.data(); });
    onData(p, snap.metadata.fromCache);
  }, (e) => onError && onError(e));
}

// 서버에 저장하는 칸만 골라 보낸다. 규칙(firestore.rules)이 이 칸 목록을 그대로 검사한다.
export async function saveMine(code, uid, d) {
  const body = {
    name: String(d.name || '').slice(0, 20),
    day: d.day,
    prop: d.prop || null,
    picks: d.picks || {},
    reasons: (d.reasons || []).slice(-12),
    rnods: d.rnods || {},
    rv: d.rv || {},
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'teams', code, 'people', uid), body);
}

export async function leaveTeam(code, uid) {
  if (!boot()) return;
  await deleteDoc(doc(db, 'teams', code, 'people', uid));
}

// 설정 → 내 데이터 지우기. 팀 문서를 지우고 익명 계정도 없앤다.
export async function deleteAccount(code) {
  if (!boot() || !auth.currentUser) return;
  if (code) { try { await deleteDoc(doc(db, 'teams', code, 'people', auth.currentUser.uid)); } catch (e) { /* 이미 없음 */ } }
  try { await FirebaseAuth.deleteUser(auth.currentUser); } catch (e) { await FirebaseAuth.signOut(auth); }
}
