/* ============================================================
   로그인 · 회원가입 — Court app/login.jsx 를 가계부에 맞게 줄임

   · 소셜(카카오·네이버·구글·애플)을 위에, 이메일을 아래에. 키가 없는 소셜은 버튼이 안 그려진다
     (src/lib/social.js). 소셜이 하나도 없으면 이메일 칸을 처음부터 펼친다.
   · ⚠️ 가입은 약관·개인정보처리방침 동의 체크가 있어야 버튼이 열린다(명시적 동의).
     소셜로 처음 들어온 사람은 로그인 뒤 동의 화면(app/consent.jsx)을 거친다.
   · ⚠️ 네이티브 모듈은 누를 때 불러온다(socialSignIn.js 머리말 — Court 에서 겪은 시작 직후 종료 방지).
   · Firebase 새 프로젝트 값이 아직 없으면(FIREBASE_READY=false) 안내만 보여 준다.
   ============================================================ */
import React, { useState } from 'react';
import {
  View, Text, Pressable, ScrollView, Platform, Image, KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { FIREBASE_READY } from '../firebaseConfig';
import { signInEmail, signUpEmail, sendReset } from '../src/lib/auth';
import { Btn, Field, CheckRow } from '../src/components/ui';
import { SocialButtons, OrDivider } from '../src/components/SocialButtons';
import { SocialLoginSheet } from '../src/components/SocialLoginSheet';
import { Banner, LegalModal } from '../src/components/common';
import { PROVIDER_SHORT, PROVIDERS, enabledProviders } from '../src/lib/social';
import { LIVE_SOCIAL_CONFIG } from '../src/lib/socialConfig';
import { signInWithGoogle, signInWithApple, signInWithSocialWeb } from '../src/lib/socialSignIn';
import { MIN_PW, loginErrorText, pwChecks, pwPolicyOk } from '../src/lib/loginText';
import { MAIL_HINT } from '../src/lib/verify';
import { C, S, R, F, SHADOW } from '../src/lib/theme';
import { APP_NAME } from '../src/lib/constants';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const insets = useSafeAreaInsets();
  const socials = enabledProviders(LIVE_SOCIAL_CONFIG, Platform.OS);
  const [mode, setMode] = useState('signin');
  const [openEmail, setOpenEmail] = useState(socials.length === 0);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [legal, setLegal] = useState(null);

  const signup = mode === 'signup';
  const canSubmit = EMAIL_RE.test(email.trim())
    && (signup ? pwPolicyOk(pw) && pw2 === pw && agree : pw.length >= MIN_PW) && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setErr(''); setNote(''); setBusy(true);
    try {
      if (signup) await signUpEmail(email, pw); else await signInEmail(email, pw);
      /* 다음 화면은 루트 레이아웃의 가드가 정한다(인증 메일 → 동의 → 홈) */
    } catch (e) { setErr(loginErrorText(e?.code, email)); }
    setBusy(false);
  };

  const reset = async () => {
    setErr(''); setNote('');
    if (!EMAIL_RE.test(email.trim())) { setErr('비밀번호를 다시 정하려면 먼저 이메일을 넣어 주세요.'); return; }
    setBusy(true);
    const r = await sendReset(email);
    setBusy(false);
    if (r.ok) setNote(`${email.trim()} 으로 비밀번호 재설정 메일을 보냈습니다. ${MAIL_HINT}`);
    else setErr(r.reason);
  };

  /* 앱 안 로그인 창(안드로이드 카카오·네이버) */
  const [webLogin, setWebLogin] = useState(null);
  const openInApp = (req) => new Promise((resolve) => setWebLogin({ ...req, resolve }));
  const onWebLoginDone = (url, trail) => { const r = webLogin?.resolve; setWebLogin(null); r?.({ url, trail }); };

  const onSocial = async (p) => {
    setErr(''); setNote(''); setBusy(true);
    const r = p === PROVIDERS.APPLE ? await signInWithApple()
      : p === PROVIDERS.GOOGLE ? await signInWithGoogle()
        : await signInWithSocialWeb(p, {
          onWaiting: () => setNote(`${PROVIDER_SHORT[p]} 로그인 결과를 확인하는 중입니다… 잠시만 기다려 주세요.`),
          openInApp,
        });
    setNote(''); setBusy(false);
    if (r.ok) return;
    if (r.error) setErr(r.error); else if (r.hint) setNote(r.hint);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.surface }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ backgroundColor: C.green, paddingTop: insets.top + 36, paddingBottom: 56, alignItems: 'center' }}>
            <View style={[{ width: 76, height: 76, borderRadius: 22, backgroundColor: '#fff', padding: 3 }, SHADOW.md]}>
              <Image source={require('../assets/icon.png')} style={{ width: '100%', height: '100%', borderRadius: 19 }} />
            </View>
            <Text style={{ fontSize: 26, fontWeight: '800', color: '#fff', marginTop: 14, letterSpacing: -0.6 }}>{APP_NAME}</Text>
            <Text style={{ fontSize: 14, color: '#E6F4EE', marginTop: 4 }}>가족이 함께 쓰는 똑똑한 가계부</Text>
          </View>

          <View style={[{
            flexGrow: 1, backgroundColor: C.surface, borderTopLeftRadius: R.xxl, borderTopRightRadius: R.xxl,
            marginTop: -S.xl, paddingHorizontal: S.xl, paddingTop: S.xl, paddingBottom: insets.bottom + S.xl,
          }, SHADOW.lg]}>
            {!FIREBASE_READY && (
              <Banner tone="danger" text={'이 빌드에는 Firebase 설정이 들어 있지 않습니다.\n새 Firebase 프로젝트를 만든 뒤 EXPO_PUBLIC_FIREBASE_* 값을 넣고 다시 빌드해 주세요(ourhome-budget/README.md).'} />
            )}
            {!!err && <Banner tone="danger" text={err} />}
            {!!note && !err && <Banner text={note} />}

            <SocialButtons onPress={onSocial} disabled={busy || !FIREBASE_READY} divider={false} />

            {socials.length > 0 && !openEmail && (
              <Pressable onPress={() => setOpenEmail(true)} style={{ paddingVertical: S.md, alignItems: 'center' }}>
                <Text style={{ color: C.sub, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' }}>이메일로 계속하기</Text>
              </Pressable>
            )}

            {openEmail && (
              <View>
                {socials.length > 0 && <OrDivider />}
                <View style={{ flexDirection: 'row', backgroundColor: C.fill, borderRadius: R.md, padding: 3, marginBottom: S.md }}>
                  {[['signin', '로그인'], ['signup', '회원가입']].map(([k, label]) => (
                    <Pressable key={k} onPress={() => { setMode(k); setErr(''); setNote(''); }}
                      style={{ flex: 1, height: 40, borderRadius: R.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: mode === k ? C.surface : 'transparent' }}>
                      <Text style={{ fontWeight: '700', color: mode === k ? C.text : C.faint }}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Field placeholder="이메일" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
                <Field
                  placeholder={signup ? '비밀번호 (8자 이상 · 영문 대소문자·숫자·기호)' : '비밀번호'}
                  value={pw} onChangeText={setPw} secureTextEntry={!showPw} autoCapitalize="none"
                  textContentType={signup ? 'newPassword' : 'password'} style={{ marginTop: S.sm }}
                  suffix={<Pressable onPress={() => setShowPw((v) => !v)} hitSlop={10}><Text style={{ color: C.sub, fontSize: 12.5 }}>{showPw ? '숨기기' : '보기'}</Text></Pressable>}
                />
                {signup && (
                  <>
                    <Field placeholder="비밀번호 한 번 더" value={pw2} onChangeText={setPw2} secureTextEntry={!showPw} autoCapitalize="none" style={{ marginTop: S.sm }}
                      error={pw2 && pw2 !== pw ? '비밀번호가 서로 다릅니다' : ''} />
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: S.sm }}>
                      {pwChecks(pw).map((c) => (
                        <Text key={c.label} style={{ fontSize: 11.5, color: c.ok ? C.green : C.faint }}>{c.ok ? '✓' : '·'} {c.label}</Text>
                      ))}
                    </View>
                    <View style={{ marginTop: S.md }}>
                      <CheckRow checked={agree} onToggle={() => setAgree((v) => !v)} label="(필수) 이용약관과 개인정보처리방침에 동의하며, 만 14세 이상입니다" />
                      <View style={{ flexDirection: 'row', gap: S.lg, marginLeft: 34, marginTop: 2 }}>
                        <Pressable onPress={() => setLegal('terms')}><Text style={{ color: C.green, fontSize: 12.5, textDecorationLine: 'underline' }}>이용약관 보기</Text></Pressable>
                        <Pressable onPress={() => setLegal('privacy')}><Text style={{ color: C.green, fontSize: 12.5, textDecorationLine: 'underline' }}>개인정보처리방침 보기</Text></Pressable>
                      </View>
                    </View>
                  </>
                )}
                <Btn full cta disabled={!canSubmit || !FIREBASE_READY} onPress={submit} style={{ marginTop: S.lg }}>
                  {busy ? '잠시만요…' : signup ? '가입하기' : '로그인'}
                </Btn>
                {!signup && (
                  <Pressable onPress={reset} style={{ alignItems: 'center', paddingVertical: S.md }}>
                    <Text style={{ color: C.sub, fontSize: 13 }}>비밀번호를 잊으셨나요?</Text>
                  </Pressable>
                )}
              </View>
            )}

            <Text style={{ fontSize: 11.5, color: C.faint, textAlign: 'center', marginTop: S.lg, lineHeight: 17 }}>
              소셜 계정으로 처음 시작하면 약관 동의 후 가입됩니다.{'\n'}
              <Text onPress={() => setLegal('terms')} style={{ textDecorationLine: 'underline' }}>이용약관</Text>
              {' · '}
              <Text onPress={() => setLegal('privacy')} style={{ textDecorationLine: 'underline' }}>개인정보처리방침</Text>
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <LegalModal which={legal} onClose={() => setLegal(null)} />
      <SocialLoginSheet request={webLogin} onDone={onWebLoginDone} />
    </View>
  );
}
