/* 이메일 인증 — 비밀번호로 가입한 사람은 받은 메일의 링크를 눌러야 들어온다 (Court app/verify.jsx 와 같은 흐름)
   구글·애플·카카오·네이버는 그쪽에서 확인된 계정이라 이 화면이 없다(verify.js needsEmailVerify). */
import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../src/context/AppCtx';
import { sendVerify, refreshVerified, logout } from '../src/lib/auth';
import { MAIL_HINT, resendWait } from '../src/lib/verify';
import { Btn, Card } from '../src/components/ui';
import { Banner } from '../src/components/common';
import { C, S, F } from '../src/lib/theme';

export default function Verify() {
  const insets = useSafeAreaInsets();
  const { email, markVerified } = useApp();
  const [sentAt, setSentAt] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  const check = async () => {
    setBusy(true); setErr(''); setNote('');
    const ok = await refreshVerified();
    setBusy(false);
    if (ok) await markVerified(); else setErr('아직 인증이 확인되지 않았습니다. 메일의 링크를 누른 뒤 다시 눌러 주세요.');
  };
  const resend = async () => {
    const wait = resendWait(sentAt);
    if (wait > 0) { setErr(`${wait}초 뒤에 다시 보낼 수 있습니다.`); return; }
    setBusy(true); setErr('');
    const r = await sendVerify();
    setBusy(false);
    if (r.ok) { setSentAt(Date.now()); setNote('인증 메일을 다시 보냈습니다.'); } else setErr(r.reason);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 40, paddingHorizontal: S.xl }}>
      <Text style={F.h1}>이메일을 확인해 주세요</Text>
      <Text style={{ ...F.body, color: C.sub, marginTop: S.sm }}>
        <Text style={{ fontWeight: '700', color: C.text }}>{email}</Text> 으로 보낸 메일의 링크를 누르면 가입이 끝납니다.
      </Text>
      <Card style={{ marginTop: S.xl }}>
        <Text style={{ fontSize: 13, color: C.sub, lineHeight: 20 }}>{MAIL_HINT}</Text>
      </Card>
      <View style={{ marginTop: S.xl }}>
        {!!err && <Banner tone="danger" text={err} />}
        {!!note && !err && <Banner text={note} />}
        <Btn full cta disabled={busy} onPress={check}>인증을 마쳤어요</Btn>
        <Btn full tone="ghost" disabled={busy} onPress={resend} style={{ marginTop: S.sm }}>인증 메일 다시 보내기</Btn>
        <Btn full tone="ghost" onPress={() => logout()} style={{ marginTop: S.sm }}>다른 계정으로 로그인</Btn>
      </View>
    </View>
  );
}
