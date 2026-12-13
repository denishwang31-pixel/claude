/* ============================================================
   내 정보 · 회원 탈퇴 — Court DeleteAccountScreen 의 흐름을 가계부에 맞게

   탈퇴 순서 (순서가 중요하다 — Court 에서 겪은 것)
     1. 본인 확인 — 이메일 가입은 비밀번호, 소셜 가입은 그 회사로 한 번 더 로그인(같은 계정일 때만)
        마지막에 하면 서버가 "본인 확인이 오래됐다"며 거절할 때 데이터만 지워진 채 남는다. 그래서 맨 앞.
     2. 카카오·네이버·구글 「연결된 서비스」 끊기 / 애플 토큰 철회(애플 심사 요구사항)
        로그인 계정을 지우기 전에 해야 우리 서버가 누구인지 확인할 수 있다. 실패해도 탈퇴는 계속.
     3. 서버 함수 deleteAccount — 가계부 정리(소유자+가족이면 넘기기/삭제 선택) → 사용자 문서 → 로그인 계정
   '탈퇴' 를 정확히 입력해야 버튼이 열린다.
   ============================================================ */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Alert, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp, useBudget } from '../src/context/AppCtx';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card, SectionTitle, Btn, Field, Chip } from '../src/components/ui';
import { Banner } from '../src/components/common';
import { SocialLoginSheet } from '../src/components/SocialLoginSheet';
import { auth } from '../firebaseConfig';
import {
  reauthenticate, reauthMethod, REAUTH_LABEL, reauthFresh, sendReset, currentEmail, logout, saveMyName,
} from '../src/lib/auth';
import { signInWithGoogle, signInWithApple, signInWithSocialWeb } from '../src/lib/socialSignIn';
import { unlinkSocial, revokeGoogle, revokeApple } from '../src/lib/socialUnlink';
import { deleteAccountOnServer } from '../src/lib/store';
import { DELETE_CONFIRM_WORD } from '../src/lib/constants';
import { C, S, F, R } from '../src/lib/theme';

const unlinkFailText = (method) => {
  const who = REAUTH_LABEL[method];
  if (!who || method === 'password') return '';
  return `${who} 쪽 연결은 끊지 못했습니다. ${who} 계정 설정의 「연결된 서비스」에서 우리집 가계부를 직접 끊을 수 있습니다.`;
};

export default function Account() {
  const router = useRouter();
  const { uid, name } = useApp();
  const { household, members } = useBudget();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/more'));
  const [myName, setMyName] = useState(name || '');

  const method = useMemo(() => reauthMethod(auth.currentUser), []);
  const social = method !== 'password' && !!REAUTH_LABEL[method];
  const email = currentEmail();
  const [pw, setPw] = useState('');
  const [typed, setTyped] = useState('');
  const [verifiedAt, setVerifiedAt] = useState(0);
  const [tokens, setTokens] = useState({ google: '', apple: '' });
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  const isOwner = household?.ownerUid === uid;
  const others = members.filter((m) => m.uid !== uid);
  const needChoice = isOwner && others.length > 0;
  const [groupAction, setGroupAction] = useState('');
  const [newOwner, setNewOwner] = useState('');

  /* 앱 안 로그인 창(안드로이드 카카오·네이버) */
  const [webLogin, setWebLogin] = useState(null);
  const openInApp = (req) => new Promise((resolve) => setWebLogin({ ...req, resolve }));
  const onWebLoginDone = (url, trail) => { const r = webLogin?.resolve; setWebLogin(null); r?.({ url, trail }); };

  const verifySocial = async () => {
    setErr(''); setNote(''); setBusy('verify');
    const r = method === 'google' ? await signInWithGoogle({ reauth: true })
      : method === 'apple' ? await signInWithApple({ reauth: true })
        : await signInWithSocialWeb(method, { openInApp, expectUid: uid });
    setBusy('');
    if (r.ok && r.uid === uid) { setTokens({ google: r.accessToken || '', apple: r.authorizationCode || '' }); setVerifiedAt(Date.now()); return; }
    if (r.error) setErr(r.error); else if (r.hint) setNote(r.hint);
  };
  const onReset = async () => {
    const r = await sendReset(email);
    if (r.ok) setNote(`${email} 으로 비밀번호 재설정 메일을 보냈습니다.`); else setErr(r.reason);
  };

  const verified = social ? reauthFresh(verifiedAt) : !!pw;
  const ready = verified && typed.trim() === DELETE_CONFIRM_WORD && (!needChoice || !!groupAction) && !busy;

  const run = async () => {
    setErr(''); setNote('');
    let unlinkMsg = '';
    try {
      setBusy('reauth');
      if (social) {
        if (!reauthFresh(verifiedAt)) { setVerifiedAt(0); setErr(`본인 확인 후 시간이 지났습니다. [${REAUTH_LABEL[method]}로 본인 확인]을 한 번 더 눌러 주세요.`); setBusy(''); return; }
      } else {
        const a = await reauthenticate(pw);
        if (!a.ok) { setErr(a.reason); setBusy(''); return; }
      }
      await auth.currentUser?.getIdToken(true);   // 서버가 본인 확인 시각(auth_time)을 새 토큰으로 본다

      if (social) {
        setBusy('unlink');
        const u = method === 'google' ? await revokeGoogle(tokens.google)
          : method === 'apple' ? await revokeApple(tokens.apple) : await unlinkSocial();
        if (!u?.ok) unlinkMsg = unlinkFailText(method);
      }

      setBusy('delete');
      const r = await deleteAccountOnServer({ groupAction: needChoice ? groupAction : undefined, newOwnerUid: groupAction === 'transfer' && newOwner ? newOwner : undefined });
      if (!r.ok) { setErr(r.error); setBusy(''); return; }
      await logout().catch(() => {});
      Alert.alert('탈퇴했습니다', `그동안 이용해 주셔서 감사합니다.${unlinkMsg ? `\n\n${unlinkMsg}` : ''}`);
    } catch (e) {
      setErr(e?.message || String(e));
      setBusy('');
    }
  };

  const saveName = async () => { try { await saveMyName(uid, myName); setNote('이름을 저장했습니다. 가족 목록의 이름은 다음에 가족 가계부에 들어갈 때 바뀝니다.'); } catch (e) { setErr('저장하지 못했습니다.'); } };
  const radio = (key, label, desc) => (
    <Pressable onPress={() => setGroupAction(key)} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8 }}>
      <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: groupAction === key ? C.green : C.border, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
        {groupAction === key && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.green }} />}
      </View>
      <View style={{ flex: 1 }}><Text style={F.bodyBold}>{label}</Text><Text style={{ fontSize: 12.5, color: C.sub, marginTop: 2, lineHeight: 18 }}>{desc}</Text></View>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="내 정보 · 회원 탈퇴" onBack={close} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={F.label}>로그인</Text>
          <Text style={{ ...F.body, marginTop: 4 }}>{email || '(이메일 없음)'} · {REAUTH_LABEL[method] || '기타'} 로그인</Text>
          <Text style={{ ...F.label, marginTop: S.md }}>이름</Text>
          <View style={{ flexDirection: 'row', gap: S.sm, alignItems: 'center', marginTop: 6 }}>
            <Field style={{ flex: 1 }} value={myName} onChangeText={setMyName} maxLength={40} placeholder="가족에게 보일 이름" />
            <Btn small tone="ghost" onPress={saveName}>저장</Btn>
          </View>
        </Card>

        <SectionTitle>회원 탈퇴</SectionTitle>
        <Card style={{ backgroundColor: C.dangerBg }}>
          <Text style={{ fontWeight: '800', color: C.danger }}>탈퇴하면 되돌릴 수 없습니다</Text>
          <Text style={{ color: C.text, marginTop: 6, lineHeight: 20 }}>
            로그인 계정, 내 가계부의 거래·분류 규칙·예산·설정·숨긴 계좌, 가족 가계부 구성원 정보가 바로 지워집니다.
            {method === 'apple' ? ' 애플 계정 연결(토큰)도 철회합니다.' : social ? ` ${REAUTH_LABEL[method]} 쪽 연결도 끊습니다.` : ''}
          </Text>
        </Card>

        {!isOwner && others.length > 0 && (
          <Card style={{ marginTop: S.sm }}><Text style={{ color: C.sub, lineHeight: 20 }}>가족 가계부 구성원입니다. 탈퇴해도 함께 쓰던 가계부는 만든 사람에게 남고, 목록에서 내 이름만 빠집니다.</Text></Card>
        )}

        {needChoice && (
          <Card style={{ marginTop: S.sm }}>
            <Text style={{ ...F.bodyBold, marginBottom: 4 }}>함께 쓰는 가족이 {others.length}명 있습니다. 가계부를 어떻게 할까요?</Text>
            {radio('transfer', '가족에게 넘기기', '가계부와 거래가 그대로 남고, 고른 가족이 새 주인이 됩니다.')}
            {groupAction === 'transfer' && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginLeft: 30, marginBottom: 6 }}>
                {others.map((m, i) => (
                  <Chip key={m.uid} tone={(newOwner || others[0].uid) === m.uid ? 'green' : 'outline'} onPress={() => setNewOwner(m.uid)}>{m.name}{i === 0 ? ' (먼저 들어온 가족)' : ''}</Chip>
                ))}
              </View>
            )}
            {radio('dissolve', '가계부 삭제', '함께 쓰던 가계부를 모두 지웁니다. 가족들은 각자 혼자 쓰던 가계부로 돌아갑니다.')}
          </Card>
        )}

        <SectionTitle hint={social ? `${REAUTH_LABEL[method]} 가입` : email}>본인 확인</SectionTitle>
        <Card>
          {social ? (
            <>
              <Text style={{ color: C.text, lineHeight: 20 }}>{REAUTH_LABEL[method]}로 가입해 비밀번호가 없습니다. 가입할 때 쓴 {REAUTH_LABEL[method]} 계정으로 한 번 더 로그인해 주세요.</Text>
              <View style={{ marginTop: S.md }}>
                {reauthFresh(verifiedAt) ? <Chip tone="green">✓ 본인 확인됨 · 4분 안에 탈퇴를 마쳐 주세요</Chip>
                  : <Btn full tone="outline" disabled={!!busy} onPress={verifySocial}>{busy === 'verify' ? '확인 중…' : `${REAUTH_LABEL[method]}로 본인 확인`}</Btn>}
              </View>
            </>
          ) : (
            <>
              <Field value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" placeholder="가계부 비밀번호" />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                <Text style={{ flex: 1, fontSize: 12, color: C.faint }}>비밀번호가 기억나지 않으면 재설정 메일로 새로 정할 수 있어요.</Text>
                <Btn small tone="ghost" onPress={onReset}>재설정 메일</Btn>
              </View>
            </>
          )}
        </Card>

        <SectionTitle>확인</SectionTitle>
        <Card>
          <Text style={{ color: C.sub }}>아래 칸에 <Text style={{ fontWeight: '800', color: C.danger }}>{DELETE_CONFIRM_WORD}</Text> 라고 입력하세요.</Text>
          <Field value={typed} onChangeText={setTyped} placeholder={DELETE_CONFIRM_WORD} style={{ marginTop: S.sm }} />
        </Card>

        <View style={{ marginTop: S.md }}>
          {!!err && <Banner tone="danger" text={err} />}
          {!!note && !err && <Banner text={note} />}
          <Btn full tone="danger" disabled={!ready} onPress={run}>
            {busy === 'reauth' ? '본인 확인 중…' : busy === 'unlink' ? '연결 끊는 중…' : busy === 'delete' ? '삭제 중…' : '모든 데이터 삭제하고 탈퇴'}
          </Btn>
        </View>
        <Text style={{ fontSize: 11.5, color: C.faint, marginTop: S.md, lineHeight: 17 }}>
          앱을 쓸 수 없다면 웹의 계정 삭제 페이지(/delete-account)에서 요청할 수도 있습니다.
        </Text>
      </ScrollView>
      <SocialLoginSheet request={webLogin} onDone={onWebLoginDone} />
    </View>
  );
}
