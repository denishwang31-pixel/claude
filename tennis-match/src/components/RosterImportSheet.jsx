/* ============================================================
   명단 붙여넣기 — 오프라인 회원 여러 명 등록 + 코트장 배정 (2026-12-29, src/lib/rosterImport.js)
   운영진만 연다(회원 목록 [+ 추가] 옆). 한 번에 코트장 하나: 코트장을 고르고 명단을 붙여 넣고
   [미리 보기]로 새로 만들 사람·코트장만 더할 사람·확인이 필요한 이름을 본 뒤 [등록].
   ============================================================ */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, Pressable, ScrollView, TextInput } from 'react-native';
import { addMember, assignVenuesBulk } from '../lib/firestore';
import { parseRoster, planRoster } from '../lib/rosterImport';
import { Btn, Chip } from './ui';
import { Label } from './pickers';
import { C, F, R } from '../lib/theme';

const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function RosterImportSheet({ clubId, visible, members, venues, onClose, flash }) {
  const [venueId, setVenueId] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  useEffect(() => { if (visible) { setText(''); setDone(null); setBusy(false); setVenueId(venues[0]?.id || null); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const entries = useMemo(() => parseRoster(text), [text]);
  const plan = useMemo(() => (venueId ? planRoster(entries, members, venueId) : null), [entries, members, venueId]);
  if (!visible) return null;
  const venue = venues.find((v) => v.id === venueId);

  const apply = async () => {
    if (!plan || !venueId) return;
    setBusy(true);
    try {
      for (const c of plan.create) {
        // eslint-disable-next-line no-await-in-loop
        await addMember(clubId, `local:${rid()}`, { name: c.name, gender: c.gender, grade: '', busu: '', region: '', venueIds: [venueId] });
      }
      if (plan.addVenue.length) await assignVenuesBulk(clubId, plan.addVenue.map((m) => m.id), [venueId], 'add');
      setDone({ created: plan.create.length, added: plan.addVenue.length, already: plan.already.length, check: plan.check, dup: plan.dupNames });
      setText('');
      flash?.(`${venue?.name || '코트장'} — 새로 ${plan.create.length}명 · 기존 ${plan.addVenue.length}명 배정`);
    } catch (e) {
      flash?.('등록 중 문제가 생겼습니다. 회원 목록을 확인하고 남은 사람만 다시 붙여 넣어 주세요');
    }
    setBusy(false);
  };

  const Row = ({ title, items, tone }) => (items.length ? (
    <View style={{ marginTop: 8 }}>
      <Text style={{ fontSize: 12.5, fontWeight: '800', color: tone || C.text }}>{`${title} ${items.length}명`}</Text>
      <Text style={{ fontSize: 12, color: C.sub, marginTop: 2, lineHeight: 18 }}>{items.join(', ')}</Text>
    </View>
  ) : null);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.4)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="닫기" />
        <View style={{ backgroundColor: C.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '92%' }}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            <Text style={F.h3}>명단 붙여넣기로 등록</Text>
            <Text style={{ fontSize: 12, color: C.sub, marginTop: 4, lineHeight: 18 }}>
              같은 닉네임의 회원이 이미 있으면 새로 만들지 않고 코트장만 더합니다(기존 코트장은 그대로).
              비슷하지만 다른 이름은 합치지 않고 아래에 알려 드립니다.
            </Text>
            <Label>코트장</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {venues.map((v) => (
                <Chip key={v.id} tone={venueId === v.id ? 'green' : 'outline'} onPress={() => setVenueId(v.id)}>{v.name}</Chip>
              ))}
            </View>
            <Label hint="「남: 이름, 이름」 「여: 이름, 이름」 처럼 줄마다">명단</Label>
            <TextInput value={text} onChangeText={setText} multiline placeholder={'남(3): 쿨쿨, 데니스, 밤송이\n여(2): 썬, 은'}
              placeholderTextColor={C.faint}
              style={{ minHeight: 120, borderWidth: 1, borderColor: C.border, borderRadius: R.md, padding: 10, fontSize: 13, color: C.text, backgroundColor: C.surface, textAlignVertical: 'top' }} />

            {!!plan && entries.length > 0 && (
              <View style={{ marginTop: 12, padding: 12, borderRadius: R.md, backgroundColor: C.fill }}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: C.text }}>{`미리 보기 · ${venue?.name || ''} · ${entries.length}명`}</Text>
                <Row title="새로 만듦" items={plan.create.map((c) => `${c.name}(${c.gender === 'F' ? '여' : '남'}${c.genderGuessed ? '?' : ''})`)} tone={C.green} />
                <Row title="기존 회원에 코트장 추가" items={plan.addVenue.map((m) => m.name)} tone={C.info} />
                <Row title="이미 이 코트장에 있음" items={plan.already.map((m) => m.name)} />
                <Row title="같은 닉네임이 여럿 — 건너뜀(직접 배정)" items={plan.dupNames.map((d) => d.name)} tone={C.danger} />
                <Row title="확인 필요 — 비슷한 이름이 있지만 합치지 않음" items={plan.check.map((c) => `${c.name} ↔ ${c.like.join('/')}`)} tone={C.warn} />
              </View>
            )}

            {!!done && (
              <View style={{ marginTop: 12, padding: 12, borderRadius: R.md, backgroundColor: C.greenSoft }}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: C.green }}>
                  {`등록 완료 — 새로 ${done.created}명 · 기존 회원 배정 ${done.added}명${done.already ? ` · 이미 있음 ${done.already}명` : ''}`}
                </Text>
                {done.check.length > 0 && (
                  <Text style={{ fontSize: 12, color: C.warn, marginTop: 4, lineHeight: 18 }}>
                    {`확인 필요: ${done.check.map((c) => `${c.name} ↔ ${c.like.join('/')}`).join(', ')}`}
                  </Text>
                )}
                <Text style={{ fontSize: 11.5, color: C.sub, marginTop: 4 }}>다른 코트장 명단이 있으면 코트장을 바꿔 이어서 붙여 넣으세요.</Text>
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <View style={{ flex: 1 }}><Btn full tone="ghost" onPress={onClose}>닫기</Btn></View>
              <View style={{ flex: 1 }}>
                <Btn full disabled={busy || !plan || !(plan.create.length + plan.addVenue.length)} onPress={apply}>
                  {busy ? '등록 중…' : plan ? `등록 (${plan.create.length + plan.addVenue.length}명)` : '등록'}
                </Btn>
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default RosterImportSheet;
