/* 가계부 화면 공용 조각 — 달 바꾸기, 누가 필터, 막대 그래프, 거래 한 줄 */
import React from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from './Icon';
import { useBudget } from '../context/AppCtx';
import { addMonths } from '../lib/dates';
import { won, signedWon, monthLabel, shortWon } from '../lib/format';
import { categoryLabel } from '../lib/categories';
import { C, S, R } from '../lib/theme';

export function MonthSwitcher({ value, onChange, max }) {
  const next = addMonths(value, 1);
  const canNext = !max || next <= max;
  const arrow = (name, on, press) => (
    <Pressable onPress={on ? press : undefined} hitSlop={12} style={{ padding: 6, opacity: on ? 1 : 0.25 }}>
      <Icon name={name} size={22} color={C.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: S.md }}>
      {arrow('back', true, () => onChange(addMonths(value, -1)))}
      <Text style={{ fontSize: 17, fontWeight: '800', color: C.text, minWidth: 110, textAlign: 'center' }}>{monthLabel(value)}</Text>
      {arrow('forward', canNext, () => onChange(next))}
    </View>
  );
}

/** 누가 보기 — 가족이 둘 이상일 때만 보인다 */
export function OwnerFilter() {
  const { members, owner, setOwner } = useBudget();
  if (!members || members.length < 2) return null;
  const chip = (id, label) => (
    <Pressable key={id || 'all'} onPress={() => setOwner(id)}
      style={{ paddingHorizontal: 14, height: 34, borderRadius: R.pill, justifyContent: 'center', backgroundColor: owner === id ? C.green : C.fill }}>
      <Text style={{ fontSize: 13, fontWeight: '700', color: owner === id ? '#fff' : C.sub }}>{label}</Text>
    </Pressable>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
      {chip('', '전체')}
      {members.map((m) => chip(m.uid, m.name))}
    </ScrollView>
  );
}

/** 가로 막대 — items: [{ label, value, color, sub }] (값이 큰 것 기준 비율) */
export function HBars({ items, onPress }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <View style={{ gap: 12 }}>
      {items.map((i) => (
        <Pressable key={i.label} onPress={onPress ? () => onPress(i) : undefined}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: C.text }}>{i.label}</Text>
            <Text style={{ fontSize: 14, fontWeight: '700', color: C.text }}>{won(i.value)}{i.sub ? <Text style={{ color: C.faint, fontWeight: '500' }}>  {i.sub}</Text> : null}</Text>
          </View>
          <View style={{ height: 8, backgroundColor: C.fill, borderRadius: 4, overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(2, (i.value / max) * 100)}%`, height: '100%', backgroundColor: i.color || C.green, borderRadius: 4 }} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** 월별 세로 막대 — series: [{ month, income, expense }] */
export function MonthBars({ series }) {
  const max = Math.max(1, ...series.flatMap((s) => [s.income, s.expense]));
  const H = 120;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: H + 18, gap: 6 }}>
        {series.map((s) => (
          <View key={s.month} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 9.5, color: C.faint, marginBottom: 3 }}>{shortWon(s.expense)}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: H }}>
              <View style={{ width: 9, height: Math.max(2, (s.income / max) * H), backgroundColor: C.income, borderRadius: 3, opacity: 0.85 }} />
              <View style={{ width: 9, height: Math.max(2, (s.expense / max) * H), backgroundColor: C.expense, borderRadius: 3 }} />
            </View>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
        {series.map((s) => <Text key={s.month} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: C.sub }}>{Number(s.month.slice(5))}월</Text>)}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: S.lg, marginTop: 10 }}>
        <Text style={{ fontSize: 12, color: C.income }}>■ 수입</Text>
        <Text style={{ fontSize: 12, color: C.expense }}>■ 지출</Text>
      </View>
    </View>
  );
}

/** 거래 한 줄 — 누르면 고치기 */
export function TxRow({ t, nameOf, showOwner }) {
  const router = useRouter();
  const plus = Number(t.amount) > 0;
  return (
    <Pressable onPress={() => router.push({ pathname: '/tx', params: { id: t.id } })}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: S.md, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: t.excluded ? C.faint : C.text, textDecorationLine: t.excluded ? 'line-through' : 'none' }}>{t.content}</Text>
        <Text numberOfLines={1} style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>
          {categoryLabel(t.cat)}{t.paymentMethod ? ` · ${t.paymentMethod}` : ''}{showOwner && nameOf?.(t.owner) ? ` · ${nameOf(t.owner)}` : ''}{t.excluded ? ' · 집계 제외' : ''}
        </Text>
      </View>
      <Text style={{ fontSize: 15, fontWeight: '700', color: plus ? C.income : C.text }}>{signedWon(t.amount)}</Text>
    </Pressable>
  );
}
