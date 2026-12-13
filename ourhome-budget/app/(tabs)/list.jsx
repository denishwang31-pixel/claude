/* 내역 — 달별 거래를 날짜별로. 검색(가맹점·메모·결제수단), 지출/수입/저축 필터, 오래된 달 더 불러오기 */
import React, { useMemo, useState } from 'react';
import { View, Text, SectionList, Pressable, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useBudget } from '../../src/context/AppCtx';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { Field, Btn } from '../../src/components/ui';
import { MonthSwitcher, OwnerFilter, TxRow } from '../../src/components/budget';
import { Icon } from '../../src/components/Icon';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { inRange, totals } from '../../src/lib/stats';
import { today, monthRange } from '../../src/lib/dates';
import { won, dayLabel, signedWon } from '../../src/lib/format';
import { categoryLabel } from '../../src/lib/categories';
import { C, S, R } from '../../src/lib/theme';

const KINDS = [['', '전체'], ['expense', '지출'], ['income', '수입'], ['savings', '저축']];

export default function List() {
  const router = useRouter();
  const pad = useBottomPad();
  const { prepared, loading, nameOf, members, from, loadMore } = useBudget();
  const thisMonth = today().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');

  const r = monthRange(month);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return inRange(prepared, r.from, r.to)
      .filter((t) => !kind || t.l1 === kind)
      .filter((t) => !needle || [t.content, t.memo, t.paymentMethod, categoryLabel(t.cat)].some((x) => String(x || '').toLowerCase().includes(needle)))
      .sort((a, b) => `${b.date}${b.time || ''}`.localeCompare(`${a.date}${a.time || ''}`));
  }, [prepared, r.from, r.to, q, kind]);
  const sections = useMemo(() => {
    const by = {};
    rows.forEach((t) => { (by[t.date] = by[t.date] || []).push(t); });
    return Object.keys(by).sort().reverse().map((d) => ({ title: d, data: by[d], sum: by[d].filter((t) => !t.excluded).reduce((s, t) => s + Number(t.amount || 0), 0) }));
  }, [rows]);
  const sum = totals(rows);
  const older = r.from < from;   // 아직 안 불러온 달

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="내역" right={<Btn small icon={<Icon name="add" size={16} color="#fff" />} onPress={() => router.push('/tx')}>입력</Btn>}>
        <View style={{ marginTop: S.sm, gap: S.sm }}>
          <MonthSwitcher value={month} onChange={setMonth} max={thisMonth} />
          <OwnerFilter />
          <Field placeholder="가맹점·메모·카드 검색" value={q} onChangeText={setQ} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {KINDS.map(([k, label]) => (
              <Pressable key={k || 'all'} onPress={() => setKind(k)} style={{ paddingHorizontal: 12, height: 32, borderRadius: R.pill, justifyContent: 'center', backgroundColor: kind === k ? C.ink : C.fill }}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: kind === k ? '#fff' : C.sub }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ fontSize: 12.5, color: C.sub }}>지출 {won(sum.expense)} · 수입 {won(sum.income)} · {rows.length}건</Text>
        </View>
      </ScreenHeader>
      {loading ? <ActivityIndicator color={C.green} style={{ marginTop: 40 }} /> : (
        <SectionList
          sections={sections}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ paddingHorizontal: S.lg, paddingBottom: pad }}
          stickySectionHeadersEnabled
          renderSectionHeader={({ section }) => (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: C.bg, paddingTop: S.md, paddingBottom: 4 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>{dayLabel(section.title)}</Text>
              <Text style={{ fontSize: 12.5, color: C.faint }}>{signedWon(section.sum)}</Text>
            </View>
          )}
          renderItem={({ item }) => (
            <View style={{ backgroundColor: C.surface, paddingHorizontal: S.md, borderRadius: R.md, marginBottom: 4 }}>
              <TxRow t={item} nameOf={nameOf} showOwner={members.length > 1} />
            </View>
          )}
          ListEmptyComponent={(
            <View style={{ alignItems: 'center', paddingTop: 40, gap: S.md }}>
              <Text style={{ color: C.sub }}>{older ? '이 달은 아직 불러오지 않았습니다.' : '이 달 거래가 없습니다.'}</Text>
              {older && <Btn onPress={loadMore}>1년 더 불러오기</Btn>}
            </View>
          )}
        />
      )}
    </View>
  );
}
