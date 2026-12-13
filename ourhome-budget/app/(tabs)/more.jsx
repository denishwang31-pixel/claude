/* 더보기 — 가족 공유, 분류 규칙, 계좌 숨기기, 엑셀, 앱 잠금, 약관, 계정(회원 탈퇴) */
import React, { useState } from 'react';
import { View, Text, ScrollView, Switch, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp, useBudget } from '../../src/context/AppCtx';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { Card, SectionTitle, ListRow } from '../../src/components/ui';
import { Icon } from '../../src/components/Icon';
import { useLock } from '../../src/components/LockGate';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { logout } from '../../src/lib/auth';
import { pendingBlanks } from '../../src/lib/legalText';
import { C, S } from '../../src/lib/theme';

export default function More() {
  const router = useRouter();
  const pad = useBottomPad();
  const { email, name } = useApp();
  const { members } = useBudget();
  const lock = useLock();
  const [lockBusy, setLockBusy] = useState(false);
  const blanks = pendingBlanks();

  const toggleLock = async (on) => {
    setLockBusy(true);
    const r = await lock.setEnabled(on);
    setLockBusy(false);
    if (!r.ok && r.error) Alert.alert('앱 잠금', r.error);
  };
  const row = (icon, label, path, sub, first) => (
    <ListRow first={first} icon={icon} label={label} sub={sub} onPress={() => router.push(path)} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="더보기" subtitle={name ? `${name} · ${email}` : email} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: pad }}>
        <SectionTitle>가계부</SectionTitle>
        <Card style={{ paddingVertical: 0 }}>
          {row('family', '가족과 함께 쓰기', '/family', members.length > 1 ? `${members.length}명이 함께 쓰는 중` : '초대 코드로 가족을 초대해요', true)}
          {row('rules', '분류 규칙', '/rules', '가맹점 이름으로 카테고리를 정해 둬요')}
          {row('accounts', '카드·계좌 숨기기', '/accounts', '숨긴 카드는 모든 화면에서 빠져요')}
        </Card>

        <SectionTitle>가져오기 · 내보내기</SectionTitle>
        <Card style={{ paddingVertical: 0 }}>
          {row('excel', '엑셀 올리기', '/import', '카드사·은행·뱅크샐러드 엑셀', true)}
          {row('sms', '결제 문자 붙여넣기', '/sms', '여러 건을 한 번에')}
          {row('download', '엑셀로 내려받기', '/export', '전체 거래를 .xlsx 로')}
        </Card>

        <SectionTitle>보안</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
            <Icon name="lock" size={20} color={C.green} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: C.text }}>앱 잠금 (Face ID·지문)</Text>
              <Text style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>이 휴대폰에서 앱을 열 때마다 확인해요</Text>
            </View>
            <Switch value={lock.enabled} disabled={lockBusy} onValueChange={toggleLock} trackColor={{ true: C.green }} />
          </View>
        </Card>

        <SectionTitle>계정</SectionTitle>
        <Card style={{ paddingVertical: 0 }}>
          {row('person', '내 정보 · 회원 탈퇴', '/account', email, true)}
          {row('legal', '이용약관 · 개인정보처리방침', '/legal', blanks.length ? `⚠️ 채우지 않은 곳 ${blanks.length}군데` : '')}
          <ListRow icon="logout" label="로그아웃" onPress={() => Alert.alert('로그아웃', '로그아웃할까요?', [{ text: '취소' }, { text: '로그아웃', onPress: () => logout() }])} />
        </Card>
      </ScrollView>
    </View>
  );
}
