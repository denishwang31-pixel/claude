/* 거래 넣기·고치기 — /tx (새로) · /tx?id=… (고치기)
   카테고리를 직접 고르면 customCategory 로 남아 규칙·자동 분류보다 먼저 쓴다.
   [같은 가맹점은 앞으로도] 를 켜면 분류 규칙도 하나 만든다(기존 웹 앱의 '같은 내역 모두 적용'). */
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, Switch, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useApp, useBudget } from '../src/context/AppCtx';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { Card, Btn, Field, SegmentedControl, CheckRow } from '../src/components/ui';
import { addTransaction, updateTransaction, deleteTransaction, saveRule } from '../src/lib/store';
import { categoryLabel, categoryFull, getL1 } from '../src/lib/categories';
import { CategoryPicker } from '../src/components/CategoryPicker';
import { today, normalizeDate } from '../src/lib/dates';
import { parseAmount } from '../src/lib/format';
import { C, S, F, R } from '../src/lib/theme';

const L = ({ children }) => <Text style={{ ...F.label, marginTop: S.lg, marginBottom: 6 }}>{children}</Text>;

export default function Tx() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { uid, householdId } = useApp();
  const { txs, prepared, members } = useBudget();
  const editing = id ? (prepared.find((t) => t.id === id) || txs?.find((t) => t.id === id)) : null;

  const [kind, setKind] = useState(editing ? (Number(editing.amount) > 0 ? 'income' : getL1(editing.cat) === 'savings' ? 'savings' : 'expense') : 'expense');
  const [amount, setAmount] = useState(editing ? String(Math.abs(Number(editing.amount))) : '');
  const [date, setDate] = useState(editing?.date || today());
  const [time, setTime] = useState(editing?.time?.slice(0, 5) || '');
  const [content, setContent] = useState(editing?.content || '');
  const [category, setCategory] = useState(editing?.customCategory || editing?.cat || '');
  const [payment, setPayment] = useState(editing?.paymentMethod || '');
  const [memo, setMemo] = useState(editing?.memo || '');
  const [owner, setOwner] = useState(editing?.owner || uid);
  const [excluded, setExcluded] = useState(!!editing?.excluded);
  const [makeRule, setMakeRule] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  const pmList = useMemo(() => [...new Set((txs || []).map((t) => t.paymentMethod).filter(Boolean))].slice(0, 8), [txs]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return today(d); };

  const save = async () => {
    const amt = parseAmount(amount);
    const d = normalizeDate(date);
    if (!amt) { Alert.alert('금액', '금액을 넣어 주세요.'); return; }
    if (!d) { Alert.alert('날짜', '날짜를 2026-01-31 처럼 넣어 주세요.'); return; }
    if (!content.trim()) { Alert.alert('내용', '어디에 쓴 돈인지(가맹점·내용)를 넣어 주세요.'); return; }
    const signed = kind === 'income' ? amt : -amt;
    const t = time && /^\d{1,2}:\d{2}$/.test(time) ? `${time.padStart(5, '0')}:00` : '';
    setBusy(true);
    try {
      if (editing) {
        await updateTransaction(householdId, editing.id, {
          date: d, time: t, content: content.trim(), amount: signed, paymentMethod: payment.trim(), memo,
          owner, excluded, customCategory: category && category !== editing.autoCategory ? category : (editing.customCategory ? category : null),
          txType: kind === 'income' ? '수입' : '지출',
        }, editing);
      } else {
        await addTransaction(householdId, uid, {
          date: d, time: t, content, amount: signed, paymentMethod: payment, memo, owner, excluded,
          customCategory: category || null, txType: kind === 'income' ? '수입' : '지출',
        });
      }
      if (makeRule && category && content.trim()) await saveRule(householdId, { keyword: content.trim(), category });
      close();
    } catch (e) {
      Alert.alert('저장하지 못했습니다', '인터넷 연결을 확인해 주세요.');
    }
    setBusy(false);
  };

  const remove = () => Alert.alert('삭제', '이 거래를 지울까요?', [
    { text: '취소' },
    { text: '삭제', style: 'destructive', onPress: async () => { await deleteTransaction(householdId, editing.id).catch(() => {}); close(); } },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader title={editing ? '거래 고치기' : '거래 넣기'} onBack={close} backLabel="닫기" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <SegmentedControl options={[{ key: 'expense', label: '지출' }, { key: 'income', label: '수입' }, { key: 'savings', label: '저축·투자' }]}
            value={kind} onChange={(k) => { setKind(k); setCategory(''); }} />
          <L>금액</L>
          <Field keyboardType="number-pad" placeholder="0" value={amount ? Number(parseAmount(amount)).toLocaleString('ko-KR') : ''} onChangeText={setAmount}
            style={{ fontSize: 22, fontWeight: '800' }} suffix={<Text style={{ color: C.sub }}>원</Text>} />
          <L>날짜 · 시간</L>
          <View style={{ flexDirection: 'row', gap: S.sm }}>
            <Field style={{ flex: 1 }} value={date} onChangeText={setDate} placeholder="2026-01-31" />
            <Field style={{ width: 96 }} value={time} onChangeText={setTime} placeholder="13:30" />
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
            <Btn small tone="ghost" onPress={() => setDate(today())}>오늘</Btn>
            <Btn small tone="ghost" onPress={() => setDate(yesterday())}>어제</Btn>
          </View>
          <L>내용 (가맹점)</L>
          <Field value={content} onChangeText={setContent} placeholder="예: 스타벅스 강남점" maxLength={200} />
          <L>카테고리</L>
          <Pressable onPress={() => setPicking(true)} style={{ height: 52, borderRadius: R.md, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, justifyContent: 'center', paddingHorizontal: S.md }}>
            <Text style={{ fontSize: 15, color: category ? C.text : C.faint }}>{category ? categoryFull(category) : (editing ? `자동: ${categoryLabel(editing.cat)}` : '고르지 않으면 자동으로 분류해요')}</Text>
          </Pressable>
          {!!category && !!content.trim() && (
            <View style={{ marginTop: S.sm }}>
              <CheckRow checked={makeRule} onToggle={() => setMakeRule((v) => !v)} label={`'${content.trim()}' 은 앞으로도 ${categoryLabel(category)}(으)로`} hint="분류 규칙이 하나 생깁니다" />
            </View>
          )}
          <L>결제수단</L>
          <Field value={payment} onChangeText={setPayment} placeholder="예: 신한카드" maxLength={80} />
          {pmList.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {pmList.map((p) => <Btn key={p} small tone={payment === p ? 'soft' : 'ghost'} onPress={() => setPayment(p)}>{p}</Btn>)}
            </View>
          )}
          {members.length > 1 && (
            <>
              <L>누가</L>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {members.map((m) => <Btn key={m.uid} small tone={owner === m.uid ? 'soft' : 'ghost'} onPress={() => setOwner(m.uid)}>{m.name}</Btn>)}
              </View>
            </>
          )}
          <L>메모</L>
          <Field value={memo} onChangeText={setMemo} placeholder="선택" maxLength={500} />
          <Card style={{ marginTop: S.lg, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={F.bodyBold}>집계에서 빼기</Text>
              <Text style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>내 계좌끼리 이체·카드대금처럼 두 번 세면 안 되는 것</Text>
            </View>
            <Switch value={excluded} onValueChange={setExcluded} trackColor={{ true: C.green }} />
          </Card>
          <Btn full cta disabled={busy} onPress={save} style={{ marginTop: S.xl }}>{busy ? '저장 중…' : '저장'}</Btn>
          {editing && <Btn full tone="ghost" onPress={remove} style={{ marginTop: S.sm }}>삭제</Btn>}
        </ScrollView>
      </KeyboardAvoidingView>
      <CategoryPicker visible={picking} l1={kind} value={category} onClose={() => setPicking(false)} onPick={(k) => { setCategory(k); setPicking(false); }} />
    </View>
  );
}
