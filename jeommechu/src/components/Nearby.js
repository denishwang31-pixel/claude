/* 처방전 안의 근처 가게 목록 — 카카오 로컬 API (서버 함수 nearby 경유)

   ⚠️ 카카오 조건: 실시간 호출만, 결과 저장·캐싱 금지.
      목록은 이 컴포넌트의 상태로만 있다. 화면을 떠나면 사라진다. AsyncStorage 에 쓰지 않는다.
      트렌드 기록에도 가게 이름·ID 를 넣지 않는다.

   예약
     공개된 예약 API 가 없어서(네이버 예약·캐치테이블·카카오 예약하기 모두 제휴 필요),
     가게의 카카오맵 상세 페이지로 보낸다. 예약을 받는 가게는 그 화면에서 바로 예약할 수 있다.
     전화번호가 있으면 [전화]도 단다. 예약 경로 목록은 src/partners.js.

   토스 미니앱판: 외부 링크가 꺼져 있으면(features.js TOSS_LINKS) 버튼 대신 주소·번호 복사. */
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { canOpen, copyText, openLink } from '../links.js';
import { PARTNERS } from '../partners.js';
import { Btn, Chip, Fine, Mono, useTheme } from '../ui.js';
import { distLabel } from '../engine.js';
import { nearbySearch } from '../cloud.js';

const ALT = canOpen('map') ? ' 아래 지도 버튼으로 찾아 주세요.' : ' 잠시 뒤 다시 열어 주세요.';
const MSG = {
  'functions/resource-exhausted': '오늘 가게 검색이 많아 잠시 쉬어요.' + ALT,
  'functions/unauthenticated': '서버에 연결하지 못했어요.' + ALT,
};

export default function Nearby({ query, title, tab, onTab, locating, locNote, onGo, toast }) {
  const t = useTheme();
  const [st, setSt] = useState({ status: 'idle', places: [], err: '' });
  const [more, setMore] = useState(false);
  const qKey = query ? JSON.stringify(query) : '';

  useEffect(() => {
    if (!query || locating) return undefined;
    let alive = true;
    setSt({ status: 'loading', places: [], err: '' }); setMore(false);
    nearbySearch(query)
      .then((r) => { if (alive) setSt({ status: 'ok', places: (r && r.places) || [], err: '' }); })
      .catch((e) => { if (alive) setSt({ status: 'error', places: [], err: MSG[e && e.code] || '근처 가게를 불러오지 못했어요.' + ALT }); });
    return () => { alive = false; };
  }, [qKey, locating]);

  const go = (via, url, p) => { if (onGo) onGo(via, p); openLink(url); };
  const copy = async (text, what) => { toast && toast((await copyText(text)) ? `${what}를 복사했어요.` : '복사하지 못했어요.'); };
  const list = more ? st.places : st.places.slice(0, 5);

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Mono style={{ flex: 1 }}>{title}</Mono>
        <Chip label="밥집" on={tab === 'food'} onPress={() => onTab('food')} />
        <Chip label="카페" on={tab === 'cafe'} onPress={() => onTab('cafe')} />
      </View>
      {locNote ? <Fine>{locNote}</Fine> : null}
      {locating ? <Fine>내 위치를 확인하는 중…</Fine>
        : st.status === 'loading' ? <Fine>근처 가게를 찾는 중…</Fine>
        : st.status === 'error' ? <Fine>{st.err}</Fine>
        : st.status === 'ok' && !st.places.length ? <Fine>{canOpen('map') ? '걸어갈 만한 거리에 맞는 가게가 없어요. 아래 지도 버튼으로 넓혀 찾아 보세요.' : '걸어갈 만한 거리에 맞는 가게가 없어요. 다른 메뉴로 다시 굴려 보세요.'}</Fine>
        : null}
      {list.map((p) => (
        <View key={p.id} style={{ borderWidth: 1, borderColor: t.line, backgroundColor: t.paper, borderRadius: 12, padding: 12, gap: 8 }}>
          <View style={{ gap: 2 }}>
            <Text style={{ fontWeight: '700', fontSize: 15, color: t.ink }} numberOfLines={1}>{p.name}</Text>
            <Fine>{[p.cat, distLabel(p.dist), p.addr].filter(Boolean).join(' · ')}</Fine>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PARTNERS.filter((x) => x.on && canOpen(x.linkKind) && x.link(p)).map((x) => (
              <Btn key={x.id} size="sm" style={{ flex: 1 }} title={x.label} onPress={() => go(x.id, x.link(p), p)} accessibilityLabel={`${p.name} ${x.label}`} />
            ))}
            {!canOpen('place') && p.addr ? <Btn size="sm" style={{ flex: 1 }} title="주소 복사" onPress={() => copy(p.addr, '주소')} accessibilityLabel={`${p.name} 주소 복사`} /> : null}
            {p.phone && canOpen('tel') ? <Btn size="sm" style={{ flex: 1 }} title="전화" onPress={() => go('tel', `tel:${p.phone.replace(/[^0-9+]/g, '')}`, p)} accessibilityLabel={`${p.name}에 전화하기`} /> : null}
            {p.phone && !canOpen('tel') ? <Btn size="sm" style={{ flex: 1 }} title="번호 복사" onPress={() => copy(p.phone, '전화번호')} accessibilityLabel={`${p.name} 전화번호 복사`} /> : null}
          </View>
        </View>
      ))}
      {st.places.length > 5 && !more ? <Btn size="sm" title={`${st.places.length - 5}곳 더 보기`} onPress={() => setMore(true)} /> : null}
      {st.status === 'ok' && st.places.length ? (
        <Fine>{canOpen('place') ? '장소 정보 제공: 카카오. 예약을 받는 가게는 상세 화면에서 바로 예약할 수 있어요. 목록은 저장하지 않아요.' : '장소 정보 제공: 카카오. 목록은 저장하지 않아요.'}</Fine>
      ) : null}
    </View>
  );
}
