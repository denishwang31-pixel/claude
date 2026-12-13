/* ============================================================
   앱 잠금 + 화면 가리기 (기존 웹 앱의 BiometricGate·privacy-screen 을 옮김)

   · 잠금(선택): [더보기 → 앱 잠금]을 켜면, 앱을 다시 열 때마다 Face ID·지문으로 연다.
     켜기 전에 한 번 인증해 이 기기에서 실제로 되는지 확인한다(안 되면 켜지 않는다).
     설정은 이 기기에만 남는다(deviceStore) — 가족 다른 휴대폰에는 영향 없음.
   · 화면 가리기(항상): 앱이 뒤로 가면(최근 앱 화면) 내용을 덮는다.
     안드로이드는 화면 캡처·녹화도 막는다(expo-screen-capture — FLAG_SECURE).
   · 생체 정보는 앱이 받지 않는다. 운영체제가 "맞다/아니다"만 알려 준다.
   ============================================================ */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, View, Text, Pressable, Platform } from 'react-native';
import { getJSON, setJSON } from '../lib/deviceStore';
import { C, R, F } from '../lib/theme';
import { Icon } from './Icon';

const KEY = 'appLock';
const LOCK_GRACE_MS = 30 * 1000;
const LockCtx = createContext({ enabled: false, setEnabled: async () => ({ ok: false }) });
export const useLock = () => useContext(LockCtx);

async function authenticate(reason) {
  try {
    const LA = await import('expo-local-authentication');
    const has = await LA.hasHardwareAsync();
    const enrolled = has && (await LA.isEnrolledAsync());
    if (!enrolled) return { ok: false, error: '이 기기에 등록된 지문·Face ID 가 없습니다. 휴대폰 설정에서 먼저 등록해 주세요.' };
    const r = await LA.authenticateAsync({ promptMessage: reason, cancelLabel: '취소', disableDeviceFallback: false });
    return r.success ? { ok: true } : { ok: false, error: r.error === 'user_cancel' ? '' : '인증하지 못했습니다.' };
  } catch (e) {
    return { ok: false, error: '이 기기에서는 생체 잠금을 쓸 수 없습니다.' };
  }
}

export function LockGate({ children }) {
  const [enabled, setEnabledState] = useState(false);
  const [locked, setLocked] = useState(false);
  const [covered, setCovered] = useState(false);
  const [msg, setMsg] = useState('');
  const ready = useRef(false);

  useEffect(() => {
    (async () => {
      const on = !!(await getJSON(KEY, false));
      setEnabledState(on);
      if (on) setLocked(true);
      ready.current = true;
    })();
    /* 화면 캡처 막기 — 안드로이드 FLAG_SECURE. 실패해도 앱은 계속 */
    (async () => { try { const SC = await import('expo-screen-capture'); await SC.preventScreenCaptureAsync(); } catch (e) { /* noop */ } })();
  }, []);

  /* 잠깐 다른 앱에 다녀온 것(엑셀 파일 고르기·공유·소셜 로그인 창)은 잠그지 않는다 — 30초 넘게 떠나 있었을 때만.
     최근 앱 화면 가리기는 떠나는 즉시 한다. */
  const leftAt = useRef(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        setCovered(false);
        if (enabled && leftAt.current && Date.now() - leftAt.current > LOCK_GRACE_MS) setLocked(true);
        leftAt.current = 0;
        return;
      }
      setCovered(true);                       // 최근 앱 화면에 내용이 안 보이게
      if (st === 'background' && !leftAt.current) leftAt.current = Date.now();
    });
    return () => sub.remove();
  }, [enabled]);

  const unlock = useCallback(async () => {
    setMsg('');
    const r = await authenticate('가계부 잠금 해제');
    if (r.ok) setLocked(false); else if (r.error) setMsg(r.error);
  }, []);

  /* 잠금 화면이 뜨면 바로 한 번 묻는다 */
  useEffect(() => { if (locked && AppState.currentState === 'active') unlock(); }, [locked, unlock]);

  const setEnabled = useCallback(async (on) => {
    if (on) {
      const r = await authenticate('앱 잠금 켜기');
      if (!r.ok) return { ok: false, error: r.error || '취소했습니다.' };
    }
    await setJSON(KEY, !!on);
    setEnabledState(!!on);
    return { ok: true };
  }, []);

  return (
    <LockCtx.Provider value={{ enabled, setEnabled }}>
      {children}
      {(locked || covered) && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Icon name="lock" size={40} color={C.lime} />
          <Text style={{ ...F.h2, color: '#fff', marginTop: 14 }}>우리집 가계부</Text>
          {locked && (
            <>
              <Pressable onPress={unlock} style={{ marginTop: 24, backgroundColor: C.green, paddingHorizontal: 28, height: 50, borderRadius: R.md, justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{Platform.OS === 'ios' ? 'Face ID 로 열기' : '지문으로 열기'}</Text>
              </Pressable>
              {!!msg && <Text style={{ color: C.lime2, marginTop: 14, textAlign: 'center' }}>{msg}</Text>}
            </>
          )}
        </View>
      )}
    </LockCtx.Provider>
  );
}

export default LockGate;
