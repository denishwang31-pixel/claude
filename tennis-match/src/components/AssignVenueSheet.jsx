/* ============================================================
   회원을 코트장에 넣는 시트 (2026-12-29 — 「코트장 일괄 배정」을 바꿈)

   예전엔 「여러 명 골라 배정」 모드를 켜고, 같은 코트장이 「덮어쓰기」 줄과 「＋추가」 줄에 두 번 나왔다.
   무엇이 다른지 헷갈리고, 모드가 있다는 것도 잘 몰랐다(앱 주인). 이제 두 길만 있다.

     1) 코트장을 먼저 고른다 — 회원 목록 위 「코트장별 회원」에서 코트장을 고르면 [＋ 회원 추가].
        누르면 그 코트장에 **아직 없는** 회원이 체크 상자로 나오고, 고른 사람을 그 코트장에 더한다.
     2) 미배정 안내 — 「미배정 N명 · 코트장에 넣기」를 누르면 미배정 회원이 체크 상자로 나온다.
        사람을 고른 뒤 아래 코트장 칩을 누르면 그 코트장에 들어가고 칩이 녹색이 된다. 다시 누르면 빠진다.
        여러 코트장에 함께 넣으려면(겸소속) 칩을 여러 개 누른다. [배정 해제]는 고른 사람의 코트장을 모두 비운다.

   한 사람씩은 예전처럼 회원 이름을 눌러 「코트장」에서 고른다(MembersScreen).
   ============================================================ */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, Pressable, ScrollView } from 'react-native';
import { assignVenuesBulk } from '../lib/firestore';
import { Btn, Chip } from './ui';
import { C, F } from '../lib/theme';

/**
 * @param mode     { kind: 'venue', venueId } | { kind: 'unassigned' } | null(닫힘)
 * @param members  클럽 회원(실시간) — 칩 색은 지금 값으로 다시 계산한다
 */
export function AssignVenueSheet({ clubId, mode, members, venues, onClose, flash }) {
  const [picked, setPicked] = useState({});
  const [busy, setBusy] = useState(false);
  /* 목록은 연 순간의 사람들로 고정한다 — 넣는 즉시 목록에서 빠지면 무엇을 눌렀는지 헷갈린다 */
  const [listIds, setListIds] = useState([]);
  useEffect(() => {
    if (!mode) return;
    const alive = (members || []).filter((m) => m && m.id && m.deleted !== true && m.status !== '탈퇴');
    const list = mode.kind === 'venue'
      ? alive.filter((m) => !(m.venueIds || []).includes(mode.venueId))
      : alive.filter((m) => !(m.venueIds || []).length);
    setListIds(list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ko')).map((m) => m.id));
    setPicked({});
    setBusy(false);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => Object.fromEntries((members || []).map((m) => [m.id, m])), [members]);
  if (!mode) return null;
  const ids = Object.keys(picked).filter((k) => picked[k]);
  const venue = mode.kind === 'venue' ? venues.find((v) => v.id === mode.venueId) : null;
  const allIn = (vid) => ids.length > 0 && ids.every((id) => (byId[id]?.venueIds || []).includes(vid));

  const run = async (venueIds, how, msg) => {
    if (!ids.length) return flash?.('회원을 먼저 고르세요');
    setBusy(true);
    try {
      await assignVenuesBulk(clubId, ids, venueIds, how);
      flash?.(msg);
    } catch (e) {
      flash?.('배정에 실패했습니다');
    }
    setBusy(false);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.4)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="닫기" />
        <View style={{ backgroundColor: C.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '88%', paddingBottom: 24 }}>
          <View style={{ padding: 20, paddingBottom: 8 }}>
            <Text style={F.h3}>{venue ? `${venue.name}에 회원 추가` : '미배정 회원 코트장에 넣기'}</Text>
            <Text style={{ fontSize: 12, color: C.sub, marginTop: 4, lineHeight: 18 }}>
              {venue
                ? '이 코트장에 아직 없는 회원입니다. 고른 뒤 아래 버튼을 누르세요. 다른 코트장 소속은 그대로 남습니다(겸소속).'
                : '회원을 고른 뒤 코트장 칩을 누르면 바로 들어갑니다. 여러 곳에 넣으려면 칩을 여러 개 누르세요.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Chip tone="outline" onPress={() => setPicked(Object.fromEntries(listIds.map((id) => [id, true])))}>{`전체 선택 ${listIds.length}명`}</Chip>
              {ids.length > 0 && <Chip tone="outline" onPress={() => setPicked({})}>선택 해제</Chip>}
            </View>
          </View>
          <ScrollView style={{ paddingHorizontal: 20 }} contentContainerStyle={{ paddingBottom: 8 }}>
            {listIds.length === 0 && (
              <Text style={{ fontSize: 13, color: C.faint, paddingVertical: 12 }}>
                {venue ? '모든 회원이 이미 이 코트장에 있습니다.' : '미배정 회원이 없습니다.'}
              </Text>
            )}
            {listIds.map((id) => {
              const m = byId[id];
              if (!m) return null;
              const on = !!picked[id];
              const where = (m.venueIds || []).map((vid) => venues.find((v) => v.id === vid)?.name).filter(Boolean);
              return (
                <Pressable key={id} onPress={() => setPicked({ ...picked, [id]: !on })}
                  accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
                  <View style={{
                    width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
                    borderColor: on ? C.green : C.faint, backgroundColor: on ? C.green : 'transparent',
                  }}>
                    {on && <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>✓</Text>}
                  </View>
                  <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: C.text }}>{m.name}</Text>
                  {where.length > 0 && <Text style={{ fontSize: 11.5, color: C.faint }}>{where.join(', ')}</Text>}
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={{ paddingHorizontal: 20, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border }}>
            {venue ? (
              <Btn full disabled={busy || !ids.length}
                onPress={() => run([venue.id], 'add', `${ids.length}명을 ${venue.name}에 넣었습니다`).then(onClose)}>
                {ids.length ? `${ids.length}명 ${venue.name}에 추가` : '회원을 고르세요'}
              </Btn>
            ) : (
              <>
                <Text style={{ fontSize: 12, color: C.sub, marginBottom: 6 }}>{`${ids.length}명 선택 · 코트장을 누르면 들어가고, 다시 누르면 빠집니다`}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {venues.map((v) => {
                    const on = allIn(v.id);
                    return (
                      <Chip key={v.id} tone={on ? 'green' : 'outline'}
                        onPress={() => (busy ? null : on
                          ? run([v.id], 'remove', `${v.name}에서 뺐습니다`)
                          : run([v.id], 'add', `${v.name}에 넣었습니다`))}>
                        {on ? `✓ ${v.name}` : v.name}
                      </Chip>
                    );
                  })}
                  <Chip tone="red" onPress={() => (busy ? null : run([], 'set', '배정을 해제했습니다'))}>배정 해제</Chip>
                </View>
                <View style={{ marginTop: 12 }}><Btn full tone="ghost" onPress={onClose}>완료</Btn></View>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default AssignVenueSheet;
