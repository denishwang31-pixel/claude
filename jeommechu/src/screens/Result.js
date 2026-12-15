import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { canOpen, copyText, openLink } from '../links.js';
import Slip from '../components/Slip.js';
import { Btn, Chip, Fine, Mono, useTheme } from '../ui.js';
import { mapLinks, nearbyQuery } from '../engine.js';
import { LOC_COORDS } from '../data.js';
import Nearby from '../components/Nearby.js';

/* 사유를 한 글자씩 찍는다. 처방전의 주인공은 메뉴가 아니라 이유다. */
function useTyped(text) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const iv = setInterval(() => setN((k) => { if (k >= text.length) { clearInterval(iv); return k; } return k + 1; }), 24);
    return () => clearInterval(iv);
  }, [text]);
  return text.slice(0, n);
}

export default function Result({
  r, loc, team, teamOn, crowd, canPost, nearbyOn, here, onGo, toast,
  onNod, onNope, onReroll, onShare, onPost, onUseReason, onReport, onToggleReasonNod, onDeleteReason,
}) {
  const t = useTheme();
  const typed = useTyped(r.reason);
  // here: { gps, coords, locating, note } — App.js 가 메모리에만 들고 있는 현재 위치 상태
  const gps = !!(here && here.gps && here.coords);
  const where = gps ? '' : loc; // 내 위치일 때는 지도 앱이 현재 위치 주변을 찾는다
  const links = mapLinks(where, r.menu.kw);
  const cafe = mapLinks(where, '카페');
  const [tab, setTab] = useState('food');
  useEffect(() => { setTab('food'); }, [r.menu.id]);
  const query = nearbyOn ? nearbyQuery({
    loc, coords: gps ? here.coords : null, stations: LOC_COORDS,
    kw: tab === 'cafe' ? '카페' : r.menu.kw, cat: tab === 'cafe' ? 'CE7' : 'FD6',
  }) : null;
  const placeName = here && here.gps ? '내 위치' : loc;
  const [draft, setDraft] = useState('');
  const scroll = useRef(null);
  useEffect(() => { scroll.current && scroll.current.scrollTo({ y: 0, animated: false }); }, [r.menu.id]);

  const open = (url) => openLink(url);
  const mapOk = canOpen('map');

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Slip f={r.f} menu={r.menu} reason={typed} reasonLabel={r.label} nodded={r.nodded} />

      <View style={{ gap: 8 }}>
        {nearbyOn ? (
          <Nearby query={query} tab={tab} onTab={setTab} locating={!!(here && here.locating)} locNote={here && here.note}
            title={`${placeName} 근처 ${tab === 'cafe' ? '카페' : r.menu.kw}`} onGo={onGo} toast={toast} />
        ) : <Mono>{`${loc} 근처 ${r.menu.kw} 찾기`}</Mono>}
        {mapOk ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn size="md" style={{ flex: 1 }} title="카카오맵에서 보기" onPress={() => open(links.kakao)} />
            <Btn size="md" style={{ flex: 1 }} title="네이버 지도에서 보기" onPress={() => open(links.naver)} />
          </View>
        ) : !nearbyOn ? (
          <Btn size="md" title="검색어 복사" onPress={async () => { toast && toast((await copyText(`${where} ${r.menu.kw}`.trim())) ? '검색어를 복사했어요. 지도 앱에 붙여 넣으세요.' : '복사하지 못했어요.'); }} />
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: t.line, borderRadius: 12, padding: 12 }}>
          <Text style={{ fontSize: 22 }}>☕</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', fontSize: 13, color: t.ink }}>{`식후 페어링: ${r.f.dessert}`}</Text>
            <Fine>{r.f.dessertWhy}</Fine>
          </View>
          {nearbyOn || mapOk ? <Btn size="sm" title="카페 찾기" onPress={() => (nearbyOn ? setTab('cafe') : open(cafe.kakao))} /> : null}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        {r.nodded ? (
          <>
            <Btn kind="yolk" title="단톡방에 쏘기 (반박 불가)" onPress={onShare} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {canPost ? <Btn size="md" style={{ flex: 1 }} title={r.posted ? '팀 투표에 올림' : '팀 투표에 올리기'} disabled={r.posted} onPress={onPost} /> : null}
              <Btn size="md" style={{ flex: 1 }} title="다른 알 굴리기" onPress={onReroll} />
            </View>
          </>
        ) : (
          <>
            <Btn kind="yolk" title="끄덕끄덕, 이걸로 간다" onPress={onNod} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn size="md" style={{ flex: 1 }} title={r.nopeLabel} onPress={onNope} />
              <Btn size="md" style={{ flex: 1 }} title="다른 알 굴리기" onPress={onReroll} />
              <Btn size="md" style={{ flex: 1 }} title="단톡방에 쏘기" onPress={onShare} />
            </View>
          </>
        )}
      </View>

      {/* 팀 기능이 꺼진 빌드에서는 이 칸을 통째로 숨긴다(심사 2.1 미완성 기능 방지). */}
      {teamOn ? (
        <View style={{ gap: 6 }}>
          <Mono>{`제보된 이유 · ${r.menu.title.split(' & ')[0]}`}</Mono>
          {!team.code ? (
            <Fine>팀에 들어가면 팀원들이 제보한 이유를 보고, 더 납득되는 이유를 직접 제보할 수 있어요.</Fine>
          ) : team.status !== 'on' ? (
            <Fine>{team.status === 'error' ? '제보된 이유에 연결하지 못했어요.' : '제보된 이유를 불러오는 중입니다.'}</Fine>
          ) : (
            <>
              {crowd.length ? crowd.map((c) => (
                <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: t.line }}>
                  <Text style={{ flex: 1, fontSize: 13, color: t.ink, lineHeight: 19 }}>{c.text}</Text>
                  <Chip label={`끄덕 ${c.nods}`} on={c.mine} onPress={() => onToggleReasonNod(c.id)} />
                  <Chip label="이걸로" onPress={() => onUseReason(c.text)} />
                  {c.by === team.uid ? <Chip label="삭제" onPress={() => onDeleteReason(c.id)} /> : null}
                </View>
              )) : <Fine>아직 제보된 이유가 없어요. 첫 이유를 남겨보세요.</Fine>}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <TextInput
                  value={draft} onChangeText={setDraft} maxLength={60}
                  placeholder="더 납득되는 이유 제보 (…니까)" placeholderTextColor={t.ink2}
                  accessibilityLabel="이 메뉴의 이유 제보하기"
                  style={{ flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.paper, color: t.ink, paddingHorizontal: 12, fontSize: 14 }} />
                <Btn size="md" title="제보" onPress={() => { if (onReport(draft)) setDraft(''); }} />
              </View>
            </>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}
