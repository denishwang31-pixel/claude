/* ============================================================
   서버 연결 — Firebase (익명 로그인 · Firestore · 서버 함수)

   팀 기능(src/team.js), 근처 가게(nearby), 트렌드 기록(logLunch)이 같이 쓴다.

   익명 로그인을 쓰는 이유
     서버 함수와 기록 쓰기를 "앱에서 온 요청"으로만 받기 위해서다(아무나 두드리지 못하게).
     이름·이메일·전화번호는 받지 않는다. 트렌드 기록에는 이 식별자를 넣지 않는다.
   ============================================================ */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp, getApps } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { getFirestore, collection, addDoc, Timestamp } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { firebaseConfig } from './firebaseConfig.js';
import { FEATURES } from './features.js';

export const cloudAvailable = !!(firebaseConfig && firebaseConfig.projectId);
export const nearbyAvailable = cloudAvailable && FEATURES.nearby;
export const gpsAvailable = nearbyAvailable && FEATURES.gps;
export const trendsAvailable = cloudAvailable && FEATURES.trends;

let app = null, auth = null, db = null, fns = null;
export function boot() {
  if (!cloudAvailable) return null;
  if (app) return { app, auth, db };
  app = getApps()[0] || initializeApp(firebaseConfig);
  db = getFirestore(app);
  /* ⚠️ React Native 에서 getAuth() 만 쓰면 로그인이 메모리에만 남아 앱을 껐다
        켜면 새 익명 계정이 생긴다. 테니스 앱에서 실제로 겪은 일이다. */
  try {
    if (Platform.OS !== 'web' && typeof FirebaseAuth.getReactNativePersistence === 'function') {
      auth = FirebaseAuth.initializeAuth(app, { persistence: FirebaseAuth.getReactNativePersistence(AsyncStorage) });
    } else {
      auth = FirebaseAuth.getAuth(app);
    }
  } catch (e) {
    auth = FirebaseAuth.getAuth(app); // 이미 만들어 둔 경우
  }
  return { app, auth, db };
}

export async function ensureUser() {
  if (!boot()) throw Object.assign(new Error('서버 기능이 꺼져 있습니다.'), { code: 'off' });
  if (auth.currentUser) return auth.currentUser.uid;
  await new Promise((res) => { const un = FirebaseAuth.onAuthStateChanged(auth, () => { un(); res(); }); });
  if (auth.currentUser) return auth.currentUser.uid;
  const cred = await FirebaseAuth.signInAnonymously(auth);
  return cred.user.uid;
}

/* 근처 가게 — 서버 함수 nearby 를 부른다(functions/nearby.js).
   ⚠️ 카카오 조건: 결과를 저장·캐싱하지 말 것. 돌려받은 목록은 화면 상태로만 쓰고 버린다. */
export async function nearbySearch({ kw, cat, at, area }) {
  if (!nearbyAvailable) throw Object.assign(new Error('off'), { code: 'off' });
  await ensureUser();
  if (!fns) fns = getFunctions(app, 'asia-northeast3');
  const call = httpsCallable(fns, 'nearby', { timeout: 12000 });
  const res = await call(at ? { kw, cat, at } : { kw, cat, area });
  return res.data;
}

/* 트렌드 기록 한 건 — 사용자가 동의했을 때만 App.js 가 부른다.
   entry 는 engine.trendEntry() 가 만든 익명 기록. 실패해도 조용히 넘어간다(앱 흐름을 막지 않는다). */
export async function logLunch(entry) {
  if (!trendsAvailable || !entry) return;
  try {
    await ensureUser();
    // exp: 3년 뒤 자동 삭제(Firestore TTL). 처리방침의 보유 기간과 같아야 한다.
    //   보낸 시각이 남지 않게 그날 0시(한국 시간) 기준으로 계산한다. 기록에 시각 칸은 없다.
    const exp = Timestamp.fromMillis(Date.parse(`${entry.day}T00:00:00+09:00`) + 3 * 365 * 24 * 3600 * 1000);
    await addDoc(collection(db, 'lunchLogs'), { ...entry, exp });
  } catch (e) { /* 오프라인·서버 꺼짐: 버린다 */ }
}

/* 내 데이터 지우기 — 익명 계정을 지운다. (트렌드 기록은 누구 것인지 알 수 없어 따로 지울 수 없다) */
export async function deleteCloudUser() {
  if (!boot() || !auth.currentUser) return;
  try { await FirebaseAuth.deleteUser(auth.currentUser); } catch (e) { await FirebaseAuth.signOut(auth).catch(() => {}); }
}

export const firestore = () => (boot() ? db : null);
export const currentAuth = () => (boot() ? auth : null);
