/* 통계 — 최근 6개월 수입·지출, 카테고리별(대분류 → 소분류), 결제수단별, 정기 결제(구독) */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { useBudget } from '../../src/context/AppCtx';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { Card, SectionTitle, SegmentedControl } from '../../src/components/ui';
import { MonthSwitcher, OwnerFilter, HBars, MonthBars } from '../../src/components/budget';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { monthlySeries, categoryBreakdown, inRange, accountBreakdown, detectSubscriptions } from '../../src/lib/stats';
import { today, monthRange } from '../../src/lib/dates';
import { won, pct } from '../../src/lib/format';
import { categoryLabel, L2_COLOR } from '../../src/lib/categories';
import { C, S, F, CHART } from '../../src/lib/theme';

export default function Stats() {
  const pad = useBottomPad();
  const { prepared, hidden } = useBudget();
  const thisMonth = today().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [l1, setL1] = useState('expense');
  const [openL2, setOpenL2] = useState('');

  const r = monthRange(month);
  const monthTx = useMemo(() => inRange(prepared, r.from, r.to), [prepared, r.from, r.to]);
  const series = useMemo(() => monthlySeries(prepared, month, 6), [prepared, month]);
  const groups = useMemo(() => categoryBreakdown(monthTx, l1), [monthTx, l1]);
  const accounts = useMemo(() => accountBreakdown(monthTx, hidden).slice(0, 8), [monthTx, hidden]);
  const subs = useMemo(() => detectSubscriptions(prepared, thisMonth), [prepared, thisMonth]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="통계" />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: pad }}>
        <OwnerFilter />
        <MonthSwitcher value={month} onChange={setMonth} max={thisMonth} />

        <SectionTitle>최근 6개월</SectionTitle>
        <Card><MonthBars series={series} /></Card>

        <SectionTitle>카테고리별</SectionTitle>
        <SegmentedControl options={[{ key: 'expense', label: '지출' }, { key: 'income', label: '수입' }, { key: 'savings', label: '저축·투자' }]} value={l1} onChange={setL1} />
        <Card style={{ marginTop: S.sm }}>
          {groups.length === 0 ? <Text style={{ color: C.sub }}>이 달 내역이 없습니다.</Text> : groups.map((g, i) => (
            <View key={g.l2} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
              <Pressable onPress={() => setOpenL2(openL2 === g.l2 ? '' : g.l2)}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: L2_COLOR[g.l2] || CHART[i % CHART.length] }} />
                  <Text style={{ flex: 1, ...F.bodyBold }}>{g.l2}</Text>
                  <Text style={{ fontSize: 12.5, color: C.faint }}>{pct(g.ratio)}</Text>
                  <Text style={{ ...F.bodyBold, minWidth: 96, textAlign: 'right' }}>{won(g.total)}</Text>
                </View>
              </Pressable>
              {openL2 === g.l2 && g.items.map((it) => (
                <View key={it.cat} style={{ flexDirection: 'row', paddingLeft: 18, paddingTop: 6 }}>
                  <Text style={{ flex: 1, color: C.sub }}>{categoryLabel(it.cat)}</Text>
                  <Text style={{ color: C.sub }}>{won(it.total)}</Text>
                </View>
              ))}
            </View>
          ))}
        </Card>

        <SectionTitle hint="이 달 기준">결제수단별</SectionTitle>
        <Card>
          {accounts.length === 0 ? <Text style={{ color: C.sub }}>내역이 없습니다.</Text>
            : <HBars items={accounts.map((a, i) => ({ label: a.name, value: a.expense, color: CHART[i % CHART.length], sub: `${a.count}건` }))} />}
        </Card>

        <SectionTitle hint="최근 4개월 중 3달 이상 같은 금액">정기 결제</SectionTitle>
        <Card>
          {subs.length === 0 ? <Text style={{ color: C.sub }}>찾은 정기 결제가 없습니다.</Text> : (
            <>
              <Text style={{ ...F.bodyBold, marginBottom: 8 }}>매달 약 {won(subs.reduce((s, x) => s + x.monthly, 0))}</Text>
              {subs.map((s) => (
                <View key={s.content} style={{ flexDirection: 'row', paddingVertical: 6 }}>
                  <Text style={{ flex: 1, color: C.text }}>{s.content}</Text>
                  <Text style={{ color: C.sub, marginRight: 10 }}>매달 {s.day}일쯤</Text>
                  <Text style={{ fontWeight: '700' }}>{won(s.monthly)}</Text>
                </View>
              ))}
            </>
          )}
        </Card>
      </ScrollView>
    </View>
  );
}
