/* 분류 규칙 — "가맹점 이름에 ○○ 이 들어가면 △△ 카테고리". 위에 있는 규칙이 먼저 걸린다.
   규칙은 저장된 거래를 고치지 않고 읽을 때 적용된다 — 규칙을 바꾸면 지난 거래 분류도 바로 바뀐다. */
import React, { useState } from 'react';
import { View, Text, ScrollView, Switch, Alert, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp, useBudget } from '../src/context/AppCtx';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card, SectionTitle, Btn, Field, SegmentedControl, CheckRow } from '../src/components/ui';
import { CategoryPicker } from '../src/components/CategoryPicker';
import { saveRule, deleteRule } from '../src/lib/store';
import { categoryFull } from '../src/lib/categories';
import { C, S, F, R } from '../src/lib/theme';

export default function Rules() {
  const router = useRouter();
  const { householdId } = useApp();
  const { rules } = useBudget();
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState('');
  const [exact, setExact] = useState(false);
  const [l1, setL1] = useState('expense');
  const [picking, setPicking] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/more'));

  const add = async () => {
    if (!keyword.trim() || !category) return;
    try { await saveRule(householdId, { keyword, category, exact }); setKeyword(''); setCategory(''); setExact(false); }
    catch (e) { Alert.alert('저장하지 못했습니다'); }
  };
  const toggle = (r) => saveRule(householdId, { ...r, active: r.active === false }).catch(() => {});
  const remove = (r) => Alert.alert('규칙 삭제', `'${r.keyword}' 규칙을 지울까요?`, [{ text: '취소' }, { text: '삭제', style: 'destructive', onPress: () => deleteRule(householdId, r.id).catch(() => {}) }]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title="분류 규칙" onBack={close} />
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={F.label}>새 규칙</Text>
          <Field value={keyword} onChangeText={setKeyword} placeholder="가맹점·내용에 들어간 글자 (예: 스타벅스)" maxLength={60} style={{ marginTop: S.sm }} />
          <SegmentedControl style={{ marginTop: S.sm }} options={[{ key: 'expense', label: '지출' }, { key: 'income', label: '수입' }, { key: 'savings', label: '저축·투자' }]} value={l1} onChange={(k) => { setL1(k); setCategory(''); }} />
          <Pressable onPress={() => setPicking(true)} style={{ height: 50, borderRadius: R.md, borderWidth: 1, borderColor: C.border, justifyContent: 'center', paddingHorizontal: S.md, marginTop: S.sm }}>
            <Text style={{ color: category ? C.text : C.faint }}>{category ? categoryFull(category) : '카테고리 고르기'}</Text>
          </Pressable>
          <View style={{ marginTop: S.sm }}><CheckRow checked={exact} onToggle={() => setExact((v) => !v)} label="내용이 이 글자와 똑같을 때만" /></View>
          <Btn full disabled={!keyword.trim() || !category} onPress={add} style={{ marginTop: S.md }}>규칙 추가</Btn>
        </Card>

        <SectionTitle hint="위에 있는 것이 먼저">내 규칙 {rules.length}개</SectionTitle>
        <Card>
          {rules.length === 0 ? <Text style={{ color: C.sub }}>아직 규칙이 없습니다. 거래를 고칠 때 [앞으로도]를 켜도 규칙이 생겨요.</Text> : rules.map((r, i) => (
            <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border, gap: S.sm }}>
              <Pressable style={{ flex: 1 }} onLongPress={() => remove(r)}>
                <Text style={{ ...F.bodyBold, color: r.active === false ? C.faint : C.text }}>{r.exact ? `= ${r.keyword}` : r.keyword}</Text>
                <Text style={{ fontSize: 12.5, color: C.sub }}>→ {categoryFull(r.category)}</Text>
              </Pressable>
              <Switch value={r.active !== false} onValueChange={() => toggle(r)} trackColor={{ true: C.green }} />
              <Btn small tone="ghost" onPress={() => remove(r)}>삭제</Btn>
            </View>
          ))}
        </Card>
      </ScrollView>
      <CategoryPicker visible={picking} l1={l1} value={category} onClose={() => setPicking(false)} onPick={(k) => { setCategory(k); setPicking(false); }} />
    </View>
  );
}
