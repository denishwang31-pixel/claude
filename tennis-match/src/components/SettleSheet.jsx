/* ============================================================
   모임 뒤 [정산 만들기] — 참석자 1/N 일회성 정산 (2026-12-24)

   일정 카드(회장·총무)에서 연다. 참석자(자동 승격 포함, 게스트 제외)를 그대로 참여자로 넣고,
   총액은 「1인 예상 금액 × 인원」을 제안한다. 저장하면 회비 관리 › 일회성 정산에 생기고,
   거기서 납부 체크·금액 수정을 이어서 한다(src/components/DuesPoolScreen.jsx).
   ============================================================ */
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, Pressable, ScrollView } from 'react-native';
import { addDuesPool } from '../lib/firestore';
import { computeShares, won } from '../lib/duespool';
import { Field, Btn } from './ui';
import { Label } from './pickers';
import { C, F } from '../lib/theme';

/**
 * @param draft  meetingKind.settlementDraft() 결과(없으면 닫힘)
 */
export function SettleSheet({ clubId, draft, onClose, flash }) {
  const [title, setTitle] = useState('');
  const [total, setTotal] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!draft) return;
    setTitle(draft.title || '');
    setTotal(draft.total ? String(draft.total) : '');
    setBusy(false);
  }, [draft]);
  if (!draft) return null;
  const n = (draft.participants || []).length;
  const pool = { splitMode: 'equal', total: Number(total) || 0, participants: draft.participants || [] };
  const { shares } = computeShares(pool);
  const each = n ? Math.max(...Object.values(shares)) : 0;

  const save = async () => {
    if (!n) return flash?.('참석자가 없어 정산을 만들 수 없습니다');
    if (!(Number(total) > 0)) return flash?.('총액을 적어 주세요');
    setBusy(true);
    try {
      await addDuesPool(clubId, {
        title: title.trim() || draft.title,
        category: draft.category,
        date: draft.date,
        dueDate: '',
        splitMode: 'equal',
        total: Math.round(Number(total)),
        perPerson: 0,
        participants: draft.participants,
        custom: {},
        memo: '모임 일정에서 만든 정산',
        groupId: '',
        groupTitle: '',
        closed: false,
        meetingId: draft.meetingId || '',
      });
      flash?.('정산을 만들었습니다 · 더보기 › 회비 관리 › 일회성 정산에서 납부를 체크하세요');
      onClose?.();
    } catch (e) {
      setBusy(false);
      flash?.('정산을 만들지 못했습니다(회장·총무만 만들 수 있습니다)');
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.4)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="닫기" />
        <View style={{ backgroundColor: C.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' }}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            <Text style={F.h3}>정산 만들기 (1/N)</Text>
            <Text style={{ fontSize: 12, color: C.sub, marginTop: 4, lineHeight: 18 }}>
              {`참석자 ${n}명이 총액을 똑같이 나눕니다. 나머지 원은 앞사람부터 1원씩 더 냅니다.`}
            </Text>
            <Label>정산 이름</Label>
            <Field value={title} onChangeText={setTitle} />
            <Label hint="1인 예상 금액 × 인원으로 채워 두었습니다">총액</Label>
            <Field keyboardType="number-pad" suffix="원" value={total}
              onChangeText={(t) => setTotal(t.replace(/[^0-9]/g, ''))} />
            <Text style={{ fontSize: 13, fontWeight: '800', color: C.green, marginTop: 6 }}>
              {n && Number(total) > 0 ? `1인 약 ${won(each)}` : ' '}
            </Text>
            <Text style={{ fontSize: 11.5, color: C.faint, marginTop: 8, lineHeight: 17 }} numberOfLines={3}>
              {(draft.names || []).filter(Boolean).join(', ')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <View style={{ flex: 1 }}><Btn full tone="ghost" onPress={onClose}>취소</Btn></View>
              <View style={{ flex: 1 }}><Btn full disabled={busy} onPress={save}>{busy ? '만드는 중…' : '정산 만들기'}</Btn></View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default SettleSheet;
