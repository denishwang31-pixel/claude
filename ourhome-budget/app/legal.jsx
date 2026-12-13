/* 이용약관 · 개인정보처리방침 (앱 안) — 웹 /privacy, /terms 와 같은 글(legalText.js).
   빈칸이 남아 있으면 맨 위에 경고 — 그대로 스토어에 올리면 안 된다(Court LegalScreen 과 같음) */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card, Chip } from '../src/components/ui';
import { TERMS, PRIVACY, pendingBlanks } from '../src/lib/legalText';
import { C, S } from '../src/lib/theme';

export default function Legal() {
  const router = useRouter();
  const [tab, setTab] = useState('privacy');
  const blanks = useMemo(() => pendingBlanks(), []);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/more'));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="약관 · 개인정보처리방침" onBack={close} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 60 }}>
        {blanks.length > 0 && (
          <Card style={{ backgroundColor: C.warnBg, marginBottom: S.md }}>
            <Text style={{ fontWeight: '800', color: C.warn }}>아직 채우지 않은 곳이 {blanks.length}군데 있습니다</Text>
            <Text style={{ fontSize: 12, color: C.text, marginTop: 6 }}>스토어에 올리기 전에 src/lib/legalText.js 에서 채워 주세요.</Text>
            {blanks.map((b) => <Text key={b} style={{ fontSize: 12, color: C.warn, marginTop: 2 }}>· {b}</Text>)}
          </Card>
        )}
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: S.md }}>
          <Chip tone={tab === 'privacy' ? 'green' : 'outline'} onPress={() => setTab('privacy')}>개인정보처리방침</Chip>
          <Chip tone={tab === 'terms' ? 'green' : 'outline'} onPress={() => setTab('terms')}>이용약관</Chip>
        </View>
        <Card><Text selectable style={{ fontSize: 13, color: C.text, lineHeight: 21 }}>{tab === 'privacy' ? PRIVACY : TERMS}</Text></Card>
        <Text style={{ fontSize: 11.5, color: C.faint, marginTop: S.md }}>회원 탈퇴는 [더보기] → [내 정보 · 회원 탈퇴]에 있습니다.</Text>
      </ScrollView>
    </View>
  );
}
