/* 가족과 함께 쓰기 — 초대 코드(소유자가 만듦, 7일) · 코드로 들어가기 · 나가기/해제 (서버 함수: functions/index.js) */
import React, { useState } from 'react';
import { View, Text, ScrollView, Alert, Share } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp, useBudget } from '../src/context/AppCtx';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card, SectionTitle, Btn, Field } from '../src/components/ui';
import { createInvite, joinHousehold, leaveHousehold, renameHousehold } from '../src/lib/store';
import { C, S, F, R } from '../src/lib/theme';

export default function Family() {
  const router = useRouter();
  const { uid, householdId } = useApp();
  const { household, members } = useBudget();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const [hhName, setHhName] = useState(household?.name || '');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/more'));
  const isOwner = household?.ownerUid === uid;
  const shared = members.length > 1;
  const inviteValid = household?.inviteCode && Number(household?.inviteExpiresAt) > Date.now();

  const makeCode = async () => {
    setBusy('invite');
    const r = await createInvite();
    setBusy('');
    if (!r.ok) Alert.alert('초대 코드', r.error);
  };
  const share = () => Share.share({ message: `우리집 가계부를 같이 써요!\n앱 [더보기 → 가족과 함께 쓰기]에서 초대 코드를 넣어 주세요.\n초대 코드: ${household.inviteCode}` }).catch(() => {});
  const join = async () => {
    setBusy('join');
    const r = await joinHousehold(code);
    setBusy('');
    if (!r.ok) { Alert.alert('들어가지 못했습니다', r.error); return; }
    Alert.alert('가족 가계부에 들어왔습니다', '이제 가족과 같은 가계부를 봅니다. 혼자 쓰던 가계부는 그대로 남아 있고, 나오면 다시 보입니다.');
    setCode('');
  };
  const leave = () => Alert.alert(
    isOwner ? '가족 공유 해제' : '가족 가계부에서 나가기',
    isOwner ? '가족들은 각자 혼자 쓰던 가계부로 돌아갑니다. 함께 쓰던 가계부는 내게 남습니다.' : '혼자 쓰던 내 가계부로 돌아갑니다. 함께 쓰던 가계부는 가족에게 남습니다.',
    [{ text: '취소' }, { text: isOwner ? '해제' : '나가기', style: 'destructive', onPress: async () => {
      setBusy('leave');
      const r = await leaveHousehold();
      setBusy('');
      if (!r.ok) Alert.alert('하지 못했습니다', r.error);
    } }],
  );
  const saveName = async () => { try { await renameHousehold(householdId, hhName); } catch (e) { Alert.alert('저장하지 못했습니다'); } };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="가족과 함께 쓰기" onBack={close} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={{ color: C.sub, lineHeight: 21 }}>초대 코드로 가족을 부르면 <Text style={{ fontWeight: '700', color: C.text }}>같은 가계부(거래·예산·규칙)</Text>를 함께 보고 고칩니다. 거래마다 누가 쓴 것인지 남아요.</Text>
        </Card>

        <SectionTitle>함께 쓰는 사람 {members.length}명</SectionTitle>
        <Card>
          {members.map((m, i) => (
            <View key={m.uid} style={{ flexDirection: 'row', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
              <Text style={{ flex: 1, ...F.bodyBold }}>{m.name}{m.uid === uid ? ' (나)' : ''}</Text>
              <Text style={{ color: C.sub }}>{m.role === 'owner' ? '만든 사람' : '가족'}</Text>
            </View>
          ))}
          {shared && (
            <View style={{ flexDirection: 'row', gap: S.sm, marginTop: S.md, alignItems: 'center' }}>
              <Field style={{ flex: 1 }} value={hhName} onChangeText={setHhName} placeholder="가계부 이름 (예: 우리집)" maxLength={40} />
              <Btn small tone="ghost" onPress={saveName}>저장</Btn>
            </View>
          )}
        </Card>

        {isOwner && (
          <>
            <SectionTitle hint="7일 동안 쓸 수 있어요">가족 초대</SectionTitle>
            <Card>
              {inviteValid ? (
                <>
                  <Text style={{ fontSize: 30, fontWeight: '800', letterSpacing: 4, color: C.text, textAlign: 'center' }}>{household.inviteCode}</Text>
                  <Text style={{ textAlign: 'center', color: C.sub, marginTop: 4 }}>{new Date(household.inviteExpiresAt).toLocaleDateString('ko-KR')} 까지</Text>
                  <View style={{ flexDirection: 'row', gap: S.sm, marginTop: S.md }}>
                    <Btn style={{ flex: 1 }} full onPress={share}>코드 보내기</Btn>
                    <Btn style={{ flex: 1 }} full tone="ghost" disabled={!!busy} onPress={makeCode}>새 코드</Btn>
                  </View>
                </>
              ) : <Btn full disabled={!!busy} onPress={makeCode}>{busy === 'invite' ? '만드는 중…' : '초대 코드 만들기'}</Btn>}
            </Card>
          </>
        )}

        {!shared && (
          <>
            <SectionTitle>초대받았나요?</SectionTitle>
            <Card>
              <Field value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder="초대 코드 8자리" autoCapitalize="characters" maxLength={10} />
              <Btn full disabled={code.replace(/[\s-]/g, '').length !== 8 || !!busy} onPress={join} style={{ marginTop: S.sm }}>{busy === 'join' ? '확인 중…' : '가족 가계부에 들어가기'}</Btn>
              <Text style={{ fontSize: 12, color: C.faint, marginTop: S.sm, lineHeight: 18 }}>들어가면 가족 가계부를 보게 되고, 혼자 쓰던 가계부는 그대로 남아 나올 때 다시 보입니다.</Text>
            </Card>
          </>
        )}

        {shared && (
          <View style={{ marginTop: S.xl }}>
            <Btn full tone="ghost" disabled={!!busy} onPress={leave}>{isOwner ? '가족 공유 해제' : '가족 가계부에서 나가기'}</Btn>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
