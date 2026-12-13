/* 약관 동의 — 소셜로 처음 가입했거나, 약관 버전(LEGAL_VERSION)이 바뀐 뒤 처음 열 때 (기존 웹 앱의 동의 화면)
   동의하지 않으면 로그아웃한다. 동의 기록은 users/{uid}.termsVersion · termsAgreedAt */
import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../src/context/AppCtx';
import { agreeTerms, logout } from '../src/lib/auth';
import { Btn, CheckRow, Card } from '../src/components/ui';
import { Banner, LegalModal } from '../src/components/common';
import { C, S, F } from '../src/lib/theme';

export default function Consent() {
  const insets = useSafeAreaInsets();
  const { uid } = useApp();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [legal, setLegal] = useState(null);

  const ok = async () => {
    setBusy(true); setErr('');
    try { await agreeTerms(uid); } catch (e) { setErr('저장하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); }
    setBusy(false);
    /* 다음 화면은 루트 가드가 users 문서 변화를 보고 연다 */
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 40, paddingHorizontal: S.xl }}>
      <Text style={F.h1}>약관 동의</Text>
      <Text style={{ ...F.body, color: C.sub, marginTop: S.sm }}>우리집 가계부를 쓰려면 아래 내용에 동의해 주세요.</Text>
      <Card style={{ marginTop: S.xl }}>
        <CheckRow checked={agree} onToggle={() => setAgree((v) => !v)} label="(필수) 이용약관과 개인정보처리방침에 동의하며, 만 14세 이상입니다" />
        <View style={{ flexDirection: 'row', gap: S.lg, marginLeft: 34, marginTop: S.sm }}>
          <Pressable onPress={() => setLegal('terms')}><Text style={{ color: C.green, textDecorationLine: 'underline' }}>이용약관 보기</Text></Pressable>
          <Pressable onPress={() => setLegal('privacy')}><Text style={{ color: C.green, textDecorationLine: 'underline' }}>개인정보처리방침 보기</Text></Pressable>
        </View>
      </Card>
      <View style={{ marginTop: S.xl }}>
        {!!err && <Banner tone="danger" text={err} />}
        <Btn full cta disabled={!agree || busy} onPress={ok}>{busy ? '저장 중…' : '동의하고 시작하기'}</Btn>
        <Btn full tone="ghost" onPress={() => logout()} style={{ marginTop: S.sm }}>동의하지 않음 (로그아웃)</Btn>
      </View>
      <LegalModal which={legal} onClose={() => setLegal(null)} />
    </View>
  );
}
