/* 결제 문자 붙여넣기 — 카드 승인·은행 입출금 문자를 여러 건 한꺼번에 붙여 넣으면 나눠서 읽는다(parseSms.js)
   ⚠️ 문자 읽기 권한은 받지 않는다. 이용자가 복사해 붙인 글만 읽는다. */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, TextInput, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '../src/context/AppCtx';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card, Btn } from '../src/components/ui';
import { parsePaymentSms, splitMessages } from '../src/lib/parseSms';
import { importTransactions } from '../src/lib/store';
import { autoCategory, categoryLabel } from '../src/lib/categories';
import { signedWon } from '../src/lib/format';
import { C, S, F, R } from '../src/lib/theme';

export default function Sms() {
  const router = useRouter();
  const { uid, householdId } = useApp();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const parsed = useMemo(() => splitMessages(text).map((m) => ({ raw: m, p: parsePaymentSms(m) })), [text]);
  const ok = parsed.filter((x) => x.p);

  const run = async () => {
    setBusy(true);
    try {
      const rows = ok.map(({ p }) => ({
        date: p.txDate, time: p.txTime ? `${p.txTime}:00` : '', content: p.content, amount: p.txType === '수입' ? p.amount : -p.amount,
        txType: p.txType, paymentMethod: p.issuer, memo: '',
      }));
      const r = await importTransactions(householdId, uid, rows, { source: 'sms' });
      Alert.alert('넣었습니다', `${r.inserted}건을 넣었고, 이미 있던 ${r.skipped}건은 건너뛰었습니다.`, [{ text: '확인', onPress: close }]);
    } catch (e) {
      Alert.alert('넣지 못했습니다', '인터넷 연결을 확인해 주세요.');
    } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="결제 문자 붙여넣기" onBack={close} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 60, gap: S.md }} keyboardShouldPersistTaps="handled">
        <Text style={{ color: C.sub, lineHeight: 21 }}>문자 앱에서 카드 승인·입출금 문자를 길게 눌러 복사한 뒤 붙여 넣으세요. 여러 건은 빈 줄로 나눠 주세요.</Text>
        <TextInput multiline value={text} onChangeText={setText} placeholder={'[Web발신]\n신한카드(1234)승인 홍*동 12,500원 일시불 03/04 12:30 스타벅스'}
          placeholderTextColor={C.faint}
          style={{ minHeight: 160, backgroundColor: C.surface, borderRadius: R.md, borderWidth: 1, borderColor: C.border, padding: S.md, fontSize: 14, color: C.text, textAlignVertical: 'top' }} />
        {parsed.length > 0 && (
          <Card>
            <Text style={F.label}>읽은 결과 {ok.length} / {parsed.length}건</Text>
            {parsed.map((x, i) => (
              <View key={i} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
                {x.p ? (
                  <View style={{ flexDirection: 'row' }}>
                    <Text style={{ width: 82, color: C.sub, fontSize: 12.5 }}>{x.p.txDate}</Text>
                    <Text style={{ flex: 1, fontSize: 13 }} numberOfLines={1}>{x.p.content} <Text style={{ color: C.faint }}>{categoryLabel(autoCategory({ content: x.p.content, amount: x.p.txType === '수입' ? 1 : -1 }))}</Text></Text>
                    <Text style={{ fontWeight: '700', fontSize: 13 }}>{signedWon(x.p.txType === '수입' ? x.p.amount : -x.p.amount)}</Text>
                  </View>
                ) : <Text style={{ color: C.danger, fontSize: 12.5 }} numberOfLines={2}>읽지 못함: {x.raw}</Text>}
              </View>
            ))}
          </Card>
        )}
        <Btn full cta disabled={!ok.length || busy} onPress={run}>{busy ? '넣는 중…' : `${ok.length}건 넣기`}</Btn>
      </ScrollView>
    </View>
  );
}
