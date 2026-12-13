/* ============================================================
   Firebase 초기화 — 가계부 전용 새 Firebase 프로젝트 (Court 와 분리)

   값은 빌드할 때 EXPO_PUBLIC_FIREBASE_* 환경변수로 넣는다.
     · 로컬: ourhome-budget/.env (커밋 금지 — .env.example 참고)
     · CI : GitHub Secrets → budget-build.yml / budget-test.yml
   Firebase 웹 설정(apiKey 등)은 비밀번호가 아니라 "어느 프로젝트인지" 알려 주는 값이다.
   데이터 보호는 firestore.rules 가 한다. 그래도 프로젝트가 정해지기 전이라 저장소엔 넣지 않는다.

   ⚠️ 값이 비어 있으면(프로젝트를 아직 안 만듦) 앱은 뜨지만 로그인 화면에 안내만 나온다
      (FIREBASE_READY = false). 빌드 검증(CI)은 이 상태로도 통과한다.
   ⚠️ 리전: Firestore 는 asia-northeast3(서울)로 만든다 — 프로젝트 생성 때 한 번 정하면 못 바꾼다.
   ============================================================ */
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth, initializeAuth, getReactNativePersistence } from 'firebase/auth';
import { authStorage } from './src/lib/authStorage';

/* ⚠️ process.env.EXPO_PUBLIC_… 는 이 모양 그대로 적어야 빌드 때 값으로 바뀐다(구조 분해 금지) */
export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
};

/** 새 Firebase 프로젝트 값이 들어왔는가 */
export const FIREBASE_READY = !!(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

/* 값이 없어도 앱이 죽지 않게 자리표시 값으로 초기화한다(아무 데도 연결되지 않음) */
export const app = initializeApp(FIREBASE_READY ? firebaseConfig : {
  apiKey: 'not-configured', projectId: 'not-configured', appId: '1:0:web:0',
});
export const db = getFirestore(app);

/* ⚠️ getAuth() 만 쓰면 React Native 에서 로그인이 메모리에만 남아 앱을 다시 켜면 풀린다(Court 에서 겪음).
      initializeAuth 로 저장 위치(src/lib/authStorage.js)를 정한다. 두 번 부르면 던지므로 두 번째부터는 getAuth. */
export let authPersistence = '메모리';

function makeAuth() {
  try {
    if (typeof getReactNativePersistence !== 'function') return getAuth(app);
    const a = initializeAuth(app, { persistence: getReactNativePersistence(authStorage) });
    authPersistence = '파일';
    return a;
  } catch (e) {
    try {
      const a = getAuth(app);
      if (a?._initializationPromise) authPersistence = '파일';
      return a;
    } catch (e2) {
      return getAuth(app);
    }
  }
}

export const auth = makeAuth();
