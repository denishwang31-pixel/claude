/* 카드·계좌 숨기기 — 숨긴 결제수단의 거래는 모든 화면·통계에서 빠진다(지우지는 않는다). 가계부 전체 설정 */
import React, { useMemo } from 'react';
import { View, Text, ScrollView, Switch } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp, useBudget } from '../src/context/AppCtx';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card } from '../src/components/ui';
import { setHiddenAccounts } from '../src/lib/store';
import { won } from '../src/lib/format';
import { C, S, F } from '../src/lib/theme';

export default function Accounts() {
  const router = useRouter();
  const { householdId } = useApp();
  const { txs, hidden } = useBudget();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/more'));
  const list = useMemo(() => {
    const by = {};
    (txs || []).forEach((t) => {
      const k = t.paymentMethod;
      if (!k) return;
      const a = (by[k] = by[k] || { name: k, count: 0, spent: 0 });
      a.count += 1;
      if (Number(t.amount) < 0 && !t.excluded) a.spent -= Number(t.amount);
    });
    hidden.forEach((h) => { if (!by[h]) by[h] = { name: h, count: 0, spent: 0 }; });
    return Object.values(by).sort((a, b) => b.count - a.count);
  }, [txs, hidden]);
  const toggle = (name, on) => setHiddenAccounts(householdId, on ? hidden.filter((h) => h !== name) : [...new Set([...hidden, name])]).catch(() => {});

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="카드·계좌 숨기기" onBack={close} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 60 }}>
        <Text style={{ color: C.sub, marginBottom: S.md, lineHeight: 21 }}>끈 카드·계좌의 거래는 모든 화면과 통계에서 빠집니다. 지워지지는 않아서 다시 켜면 돌아와요. (최근 13개월 기준 목록)</Text>
        <Card>
          {list.length === 0 ? <Text style={{ color: C.sub }}>결제수단이 적힌 거래가 없습니다.</Text> : list.map((a, i) => {
            const on = !hidden.includes(a.name);
            return (
              <View key={a.name} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ ...F.bodyBold, color: on ? C.text : C.faint }}>{a.name}</Text>
                  <Text style={{ fontSize: 12, color: C.sub }}>{a.count}건 · 지출 {won(a.spent)}</Text>
                </View>
                <Switch value={on} onValueChange={(v) => toggle(a.name, v)} trackColor={{ true: C.green }} />
              </View>
            );
          })}
        </Card>
      </ScrollView>
    </View>
  );
}
