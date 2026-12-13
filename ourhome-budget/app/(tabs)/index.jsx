/* 홈 — 이번 달 한눈에: 수입·지출·저축·남은 돈, 이번 주 리포트, 예산 경고, 많이 쓴 곳, 빠른 입력 */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useBudget, useApp } from '../../src/context/AppCtx';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { Card, SectionTitle, QuickTile, EmptyState, Btn } from '../../src/components/ui';
import { MonthSwitcher, OwnerFilter, HBars } from '../../src/components/budget';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { totals, inRange, categoryBreakdown, budgetProgress } from '../../src/lib/stats';
import { today, monthRange } from '../../src/lib/dates';
import { won, pct } from '../../src/lib/format';
import { categoryLabel, L2_COLOR } from '../../src/lib/categories';
import { C, S, F } from '../../src/lib/theme';

function weekRange(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (d.getDay() + 6) % 7;   // 월요일 시작
  const start = new Date(d); start.setDate(d.getDate() - dow);
  const prev = new Date(start); prev.setDate(start.getDate() - 7);
  const f = (x) => today(x);
  const prevEnd = new Date(start); prevEnd.setDate(start.getDate() - 1);
  return { from: f(start), to: f(d), prevFrom: f(prev), prevTo: f(prevEnd) };
}

export default function Home() {
  const router = useRouter();
  const pad = useBottomPad();
  const { name } = useApp();
  const { prepared, budgets, loading, error, household } = useBudget();
  const thisMonth = today().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);

  const r = monthRange(month);
  const monthTx = useMemo(() => inRange(prepared, r.from, r.to), [prepared, r.from, r.to]);
  const sum = useMemo(() => totals(monthTx), [monthTx]);
  const top = useMemo(() => categoryBreakdown(monthTx).slice(0, 5), [monthTx]);
  const warn = useMemo(() => budgetProgress(prepared, budgets, month).filter((p) => p.ratio >= 0.8), [prepared, budgets, month]);
  const week = useMemo(() => {
    const w = weekRange();
    const a = totals(inRange(prepared, w.from, w.to));
    const b = totals(inRange(prepared, w.prevFrom, w.prevTo));
    return { expense: a.expense, income: a.income, diff: b.expense > 0 ? (a.expense - b.expense) / b.expense : null };
  }, [prepared]);

  const shared = (household?.memberUids || []).length > 1;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title={shared ? (household?.name || '우리집 가계부') : '우리집 가계부'} subtitle={name ? `${name}님, 반가워요` : ''} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: pad, gap: S.md }}>
        {!!error && <Card style={{ backgroundColor: C.dangerBg }}><Text style={{ color: C.danger }}>데이터를 불러오지 못했습니다 ({error}). 인터넷 연결을 확인해 주세요.</Text></Card>}
        <OwnerFilter />
        <MonthSwitcher value={month} onChange={setMonth} max={thisMonth} />

        {loading ? <ActivityIndicator color={C.green} style={{ marginTop: 40 }} /> : (
          <>
            <Card>
              <Text style={F.label}>이번 달 지출</Text>
              <Text style={{ fontSize: 30, fontWeight: '800', color: C.text, letterSpacing: -0.8, marginTop: 4 }}>{won(sum.expense)}</Text>
              <View style={{ flexDirection: 'row', marginTop: S.md, gap: S.md }}>
                {[['수입', sum.income, C.income], ['저축·투자', sum.savings, C.saving], ['남은 돈', sum.net, sum.net < 0 ? C.danger : C.text]].map(([k, v, col]) => (
                  <View key={k} style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, color: C.sub }}>{k}</Text>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: col, marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{won(v)}</Text>
                  </View>
                ))}
              </View>
            </Card>

            <View style={{ flexDirection: 'row', gap: S.sm }}>
              <QuickTile icon="add" label="직접 입력" onPress={() => router.push('/tx')} />
              <QuickTile icon="sms" label="문자 붙여넣기" onPress={() => router.push('/sms')} />
              <QuickTile icon="excel" label="엑셀 올리기" onPress={() => router.push('/import')} />
            </View>

            {month === thisMonth && (
              <Card>
                <Text style={F.label}>이번 주 (월요일부터)</Text>
                <Text style={{ fontSize: 20, fontWeight: '800', color: C.text, marginTop: 4 }}>지출 {won(week.expense)}</Text>
                {week.diff != null && (
                  <Text style={{ fontSize: 13, marginTop: 4, color: week.diff > 0 ? C.danger : C.green }}>
                    지난주보다 {pct(Math.abs(week.diff))} {week.diff > 0 ? '더 썼어요' : '덜 썼어요'}
                  </Text>
                )}
              </Card>
            )}

            {warn.length > 0 && (
              <Card style={{ backgroundColor: C.warnBg }}>
                <Text style={{ fontWeight: '800', color: C.warn }}>예산 주의</Text>
                {warn.map((w) => (
                  <Text key={w.category} style={{ color: C.text, marginTop: 6 }}>
                    {categoryLabel(w.category)} — {won(w.spent)} / {won(w.budget)} ({pct(w.ratio)})
                  </Text>
                ))}
              </Card>
            )}

            <SectionTitle right={<Btn small tone="ghost" onPress={() => router.push('/(tabs)/stats')}>통계</Btn>}>많이 쓴 곳</SectionTitle>
            {top.length === 0 ? (
              <EmptyState title="아직 이 달 거래가 없어요" body="카드사 엑셀을 올리거나 결제 문자를 붙여 넣으면 자동으로 분류됩니다." action={<Btn full onPress={() => router.push('/import')}>엑셀 올리기</Btn>} />
            ) : (
              <Card>
                <HBars items={top.map((g) => ({ label: g.l2, value: g.total, color: L2_COLOR[g.l2], sub: pct(g.ratio) }))} onPress={() => router.push('/(tabs)/stats')} />
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
