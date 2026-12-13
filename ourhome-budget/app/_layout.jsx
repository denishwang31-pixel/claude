/* ============================================================
   루트 레이아웃 — 로그인 연동 + 라우팅 가드 (Court app/_layout.jsx 구조)

   라우팅 규칙
     Firebase 설정 전(새 프로젝트 값 없음) → /login (안내만)
     로그인 안 됨                         → /login
     이메일 인증 전(비밀번호 가입)          → /verify
     약관 동의 전(또는 약관 버전이 바뀜)     → /consent
     그 밖                                → /(tabs)

   가계부 id 는 users/{uid}.householdId 를 실시간으로 본다 — 가족 가계부에 들어가거나 나가면
   (서버 함수가 이 값을 바꾼다) 화면이 곧바로 그 가계부로 바뀐다.
   ============================================================ */
import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, Linking, Alert, AppState } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, auth, FIREBASE_READY } from '../firebaseConfig';
import { subAuth, ensureUser, authInfo } from '../src/lib/auth';
import { needsEmailVerify } from '../src/lib/verify';
import { handleLateSocialUrl, checkPendingSocial } from '../src/lib/socialSignIn';
import { LEGAL_VERSION } from '../src/lib/constants';
import { AppCtx } from '../src/context/AppCtx';
import { BudgetProvider } from '../src/context/BudgetProvider';
import { LockGate } from '../src/components/LockGate';
import { C } from '../src/lib/theme';

const EMPTY = { uid: null, householdId: null, needsVerify: false, termsVersion: '', email: '', name: '' };

export default function RootLayout() {
  const [session, setSession] = useState(EMPTY);
  const [loading, setLoading] = useState(FIREBASE_READY);
  const router = useRouter();
  const segments = useSegments();

  /* 로그인 상태 → 사용자 문서 준비 → 사용자 문서 실시간 구독
     handleUser 는 이메일 인증을 마쳤을 때(verify 화면) 한 번 더 부른다 — 인증은 로그인 상태
     변화가 아니라서 구독이 다시 불리지 않는다. */
  const handleUser = useRef(null);
  useEffect(() => {
    if (!FIREBASE_READY) return undefined;
    let unsubUser = null;
    handleUser.current = async (uid, info) => {
      unsubUser?.(); unsubUser = null;
      if (!uid) { setSession(EMPTY); setLoading(false); return; }
      if (needsEmailVerify(info)) {
        setSession({ ...EMPTY, uid, needsVerify: true, email: info?.email || '' });
        setLoading(false);
        return;
      }
      try {
        const u = await ensureUser(uid, info);
        setSession({ uid, householdId: u.householdId, needsVerify: false, termsVersion: u.termsVersion, email: info?.email || '', name: u.name });
        unsubUser = onSnapshot(doc(db, 'users', uid), (s) => {
          const d = s.data();
          if (d) setSession((x) => ({ ...x, householdId: d.householdId || uid, termsVersion: d.termsVersion || '', name: d.name || '' }));
        }, () => {});
      } catch (e) {
        Alert.alert('연결 오류', '가계부를 불러오지 못했습니다. 인터넷 연결을 확인하고 앱을 다시 열어 주세요.');
        setSession({ ...EMPTY, uid, email: info?.email || '' });
      }
      setLoading(false);
    };
    const unsub = subAuth((uid, info) => handleUser.current(uid, info));
    return () => { unsub(); unsubUser?.(); };
  }, []);

  /* 카카오·네이버 로그인 결과가 로그인 창 밖으로 늦게 온 경우 (Court 와 같음) */
  useEffect(() => {
    if (!FIREBASE_READY) return undefined;
    const onUrl = async (url) => {
      try { const r = await handleLateSocialUrl(url); if (r && !r.ok && r.error) Alert.alert('로그인', r.error); } catch (e) { /* 다시 시도하면 된다 */ }
    };
    Linking.getInitialURL().then((u) => u && onUrl(u)).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => onUrl(e?.url));
    const appSub = AppState.addEventListener('change', async (st) => {
      if (st !== 'active') return;
      try { const r = await checkPendingSocial(); if (r && !r.ok && r.error) Alert.alert('로그인', r.error); } catch (e) { /* 다음에 */ }
    });
    return () => { sub?.remove?.(); appSub?.remove?.(); };
  }, []);

  const needsConsent = !!session.uid && !session.needsVerify && !!session.householdId && session.termsVersion !== LEGAL_VERSION;

  /* 라우팅 가드 */
  useEffect(() => {
    if (loading) return;
    const root = segments[0];
    const go = (path) => { if (`/${root || ''}` !== path) router.replace(path); };
    if (!session.uid) { if (root !== 'login') router.replace('/login'); return; }
    if (session.needsVerify) { go('/verify'); return; }
    if (!session.householdId) { if (root !== 'login') router.replace('/login'); return; }
    if (needsConsent) { go('/consent'); return; }
    if (!root || root === 'login' || root === 'verify' || root === 'consent') router.replace('/(tabs)');
  }, [loading, session, segments, needsConsent]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.lime} />
      </View>
    );
  }

  /* 이메일 인증을 마쳤다 — 사용자 문서를 준비하고 원래 길로 */
  const markVerified = async () => {
    const u = auth.currentUser;
    if (u) await handleUser.current?.(u.uid, authInfo(u));
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppCtx.Provider value={{ ...session, markVerified }}>
          <LockGate>
            <BudgetProvider>
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="login" />
                <Stack.Screen name="verify" />
                <Stack.Screen name="consent" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="tx" options={{ presentation: 'modal' }} />
              </Stack>
            </BudgetProvider>
          </LockGate>
        </AppCtx.Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
