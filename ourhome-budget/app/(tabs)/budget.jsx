/* 예산 — 카테고리별 한 달 예산과 이번 달 사용률. 80%·100% 를 넘으면 휴대폰 알림(budgetAlerts.js) */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, Alert } from 'react-native';
import { useApp, useBudget } from '../../src/context/AppCtx';
import { ScreenHeader } from '../../src/components/ScreenHeader';
import { Card, SectionTitle, Btn, Field, ProgressBar } from '../../src/components/ui';
import { useBottomPad } from '../../src/hooks/useBottomPad';
import { budgetProgress } from '../../src/lib/stats';
import { setBudget } from '../../src/lib/store';
import { askNotificationPermission } from '../../src/lib/budgetAlerts';
import { today } from '../../src/lib/dates';
import { won, pct, parseAmount } from '../../src/lib/format';
import { EXPENSE_TREE, categoryLabel } from '../../src/lib/categories';
import { C, S, F, R } from '../../src/lib/theme';

export default function Budget() {
  const pad = useBottomPad();
  const { householdId } = useApp();
  const { prepared, budgets } = useBudget();
  const month = today().slice(0, 7);
  const progress = useMemo(() => budgetProgress(prepared, budgets, month), [prepared, budgets, month]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});

  const start = () => { setDraft(Object.fromEntries(Object.entries(budgets).map(([k, v]) => [k, String(v)]))); setEditing(true); };
  const save = async () => {
    try {
      const keys = new Set([...Object.keys(budgets), ...Object.keys(draft)]);
      for (const k of keys) {
        const v = parseAmount(draft[k]);
        if (v !== (budgets[k] || 0)) await setBudget(householdId, k, v);
      }
      setEditing(false);
      if (Object.values(draft).some((v) => parseAmount(v) > 0)) {
        const ok = await askNotificationPermission();
        if (!ok) Alert.alert('알림', '알림을 허용하면 예산의 80%·100% 를 넘을 때 알려 드립니다. 휴대폰 설정에서 켤 수 있어요.');
      }
    } catch (e) { Alert.alert('저장 실패', '인터넷 연결을 확인해 주세요.'); }
  };
  const total = progress.reduce((s, p) => s + p.budget, 0);
  const spent = progress.reduce((s, p) => s + p.spent, 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="예산" subtitle="이번 달" right={editing ? <Btn small onPress={save}>저장</Btn> : <Btn small tone="ghost" onPress={start}>예산 정하기</Btn>} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: pad }} keyboardShouldPersistTaps="handled">
        {!editing ? (
          <>
            <Card>
              <Text style={F.label}>예산 합계</Text>
              <Text style={{ fontSize: 26, fontWeight: '800', color: C.text, marginTop: 4 }}>{won(spent)} <Text style={{ fontSize: 15, color: C.faint, fontWeight: '600' }}>/ {won(total)}</Text></Text>
              {total > 0 && <ProgressBar value={spent} max={total} style={{ marginTop: S.md }} />}
            </Card>
            {progress.length === 0 ? (
              <Card style={{ marginTop: S.md }}><Text style={{ color: C.sub, lineHeight: 21 }}>[예산 정하기]를 눌러 카테고리별 한 달 예산을 넣어 보세요. 80%·100% 를 넘으면 알려 드립니다.</Text></Card>
            ) : progress.map((p) => (
              <Card key={p.category} style={{ marginTop: S.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={F.bodyBold}>{categoryLabel(p.category)}</Text>
                  <Text style={{ fontWeight: '700', color: p.ratio >= 1 ? C.danger : p.ratio >= 0.8 ? C.warn : C.text }}>{pct(p.ratio)}</Text>
                </View>
                <View style={{ height: 8, backgroundColor: C.fill, borderRadius: 4, overflow: 'hidden', marginTop: 8 }}>
                  <View style={{ width: `${Math.min(100, p.ratio * 100)}%`, height: '100%', borderRadius: 4, backgroundColor: p.ratio >= 1 ? C.danger : p.ratio >= 0.8 ? '#F59E0B' : C.green }} />
                </View>
                <Text style={{ fontSize: 12.5, color: C.sub, marginTop: 6 }}>{won(p.spent)} / {won(p.budget)} · {p.budget >= p.spent ? `${won(p.budget - p.spent)} 남음` : `${won(p.spent - p.budget)} 초과`}</Text>
              </Card>
            ))}
          </>
        ) : EXPENSE_TREE.map((g) => (
          <View key={g.l2}>
            <SectionTitle>{g.l2}</SectionTitle>
            <Card>
              {g.items.map((it, i) => (
                <View key={it.key} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
                  <Text style={{ flex: 1, ...F.body }}>{it.label}</Text>
                  <Field style={{ width: 150 }} keyboardType="number-pad" placeholder="0" value={draft[it.key] ? Number(parseAmount(draft[it.key])).toLocaleString('ko-KR') : ''}
                    onChangeText={(v) => setDraft((d) => ({ ...d, [it.key]: v }))} suffix={<Text style={{ color: C.sub }}>원</Text>} />
                </View>
              ))}
            </Card>
          </View>
        ))}
        {editing && <Pressable onPress={() => setEditing(false)} style={{ alignItems: 'center', padding: S.lg }}><Text style={{ color: C.sub }}>취소</Text></Pressable>}
      </ScrollView>
    </View>
  );
}
