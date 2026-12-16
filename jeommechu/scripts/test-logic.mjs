/* 추천 엔진·집계 검사. 실행: npm test
   src/engine.js 와 src/data.js 는 React Native 를 import 하지 않으므로 node 에서 그대로 돈다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MENUS, MENU, QUESTIONS, CTXR, LOCS, LOC_COORDS, WEATHER } from '../src/data.js';
import * as E from '../src/engine.js';
import { PARTNERS, VIA } from '../src/partners.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };
const fixed = (v) => () => v;
const at = (s) => new Date(s);
const noCtx = { w: null, pay: false, fri: false };

console.log('데이터');
t('메뉴마다 점수표·이유·디저트가 빠짐없다', () => {
  for (const m of MENUS) {
    assert.equal(m.m.length, 4, m.id); assert.equal(m.s.length, 4, m.id); assert.equal(m.c.length, 3, m.id);
    for (const k of ['boss', 'client', 'empty', 'peace', 'any']) assert.ok(m.r[k] && m.r[k].length > 5, `${m.id}.${k}`);
    assert.equal(m.d.length, 2, m.id);
  }
  assert.equal(new Set(MENUS.map((m) => m.id)).size, MENUS.length, '메뉴 id 중복');
});
t('질문 답이 엔진 색인표에 모두 있다', () => {
  const idx = { mental: ['boss', 'client', 'empty', 'peace'], stomach: ['heavy', 'clean', 'soup', 'quick'], companion: ['solo', 'buddies', 'team'] };
  for (const q of QUESTIONS) assert.deepEqual(q.opts.map((o) => o[0]), idx[q.key]);
});

console.log('추천');
t('해장 답이면 국물 메뉴가 나온다', () => {
  const { menu } = E.pick({ ans: { mental: 'empty', stomach: 'soup', companion: 'solo' }, cx: noCtx, seen: [], rand: fixed(0) });
  assert.ok(menu.s[2] >= 3, menu.id);
});
t('관리 답이면 포케가 나온다', () => {
  const { menu } = E.pick({ ans: { mental: 'peace', stomach: 'clean', companion: 'solo' }, cx: noCtx, seen: [], rand: fixed(0) });
  assert.equal(menu.id, 'poke');
});
t('다시 굴리면 본 메뉴는 안 나온다', () => {
  const ans = { mental: 'boss', stomach: 'heavy', companion: 'buddies' };
  const seen = [];
  for (let i = 0; i < MENUS.length; i++) {
    const { menu } = E.pick({ ans, cx: noCtx, seen, rand: Math.random });
    assert.ok(!seen.includes(menu.id), `${i}번째에 ${menu.id} 중복`); seen.push(menu.id);
  }
  const again = E.pick({ ans, cx: noCtx, seen, currentId: seen.at(-1), rand: Math.random });
  assert.ok(again.resetSeen); assert.notEqual(again.menu.id, seen.at(-1), '한 바퀴 돈 뒤 직전 메뉴가 바로 또 나오면 안 된다');
});
t('최근에 먹은 메뉴는 뒤로 밀린다', () => {
  const ans = { mental: 'peace', stomach: 'clean', companion: 'solo' };
  const { menu } = E.pick({ ans, cx: noCtx, seen: [], recentIds: ['poke'], rand: fixed(0) });
  assert.notEqual(menu.id, 'poke');
});
t('비 오는 날엔 국물 가산점, 폭염엔 감점', () => {
  const ans = { mental: 'boss', stomach: 'heavy', companion: 'team' };
  const dry = E.scoreMenu(MENU.haejang, ans, noCtx, [], fixed(0));
  assert.equal(E.scoreMenu(MENU.haejang, ans, { ...noCtx, w: 'rain' }, [], fixed(0)), dry + 2.5);
  assert.ok(E.scoreMenu(MENU.sundae, ans, { ...noCtx, w: 'heat' }, [], fixed(0)) < E.scoreMenu(MENU.sundae, ans, noCtx, [], fixed(0)));
});

console.log('오늘 상황');
t('날씨는 고른 날만 유효하다', () => {
  const now = at('2026-12-10T12:00:00');
  assert.equal(E.ctxFrom({ weather: { day: '2026-12-10', v: 'rain' }, payday: 25, now }).w, 'rain');
  assert.equal(E.ctxFrom({ weather: { day: '2026-12-09', v: 'rain' }, payday: 25, now }).w, null);
});
t('월급날·금요일 판정', () => {
  const c = E.ctxFrom({ weather: null, payday: 25, now: at('2026-12-25T12:00:00') });
  assert.ok(c.pay); assert.ok(c.fri, '2026-12-25 는 금요일');
  assert.ok(!E.ctxFrom({ weather: null, payday: 0, now: at('2026-12-25T12:00:00') }).pay, '월급날 끔');
});

console.log('이유');
t('기본 → 억지임 → 상황 이유 순서', () => {
  const ans = { mental: 'client', stomach: 'soup', companion: 'solo' };
  const cx = { ...noCtx, w: 'rain' };
  assert.equal(E.reasonText({ menu: MENU.haejang, ans, alt: false, cx }), MENU.haejang.r.client);
  assert.equal(E.reasonText({ menu: MENU.haejang, ans, alt: true, cx }), CTXR.rain);
  assert.equal(E.reasonText({ menu: MENU.haejang, ans, alt: true, cx: noCtx }), MENU.haejang.r.any);
  assert.equal(E.reasonText({ menu: MENU.haejang, ans, alt: false, custom: '제보 이유니까', cx }), '제보 이유니까');
  assert.equal(E.reasonKind({ menu: MENU.haejang, ans, alt: false, custom: '제보', cx }), null, '제보 이유는 성적표에 안 들어간다');
});
t('성적표 키로 이유를 되찾는다', () => {
  assert.equal(E.reasonByKey('mala:boss').text, MENU.mala.r.boss);
  assert.equal(E.reasonByKey('mala:rain').text, CTXR.rain);
  assert.equal(E.reasonByKey('nope:boss'), null);
  assert.equal(E.reasonByKey('mala:zzz'), null);
});

console.log('팀 집계');
const today = '2026-12-10';
const people = {
  a: { name: '민제', day: today, prop: { menu: 'jeyuk', kind: 'empty', t: 1 }, picks: {}, reasons: [{ id: 'r1', menu: 'mala', text: '국물이 빨개야 얼굴 빨간 게 티가 안 나니까.' }], rnods: { r1: 1 }, rv: { 'mala:boss': 'nope' } },
  b: { name: '혜진', day: today, prop: { menu: 'mala', kind: 'boss', t: 2 }, picks: { a: 'nod' }, reasons: [], rnods: { r1: 1 }, rv: { 'mala:boss': 'nope', 'haejang:rain': 'nod' } },
  c: { day: today, prop: null, picks: { a: 'nod', b: 'nope' }, rv: { 'mala:boss': 'nod' } },
  old: { day: '2026-12-09', prop: { menu: 'burger', kind: 'any', t: 0 }, picks: { a: 'nope', b: 'nope' } },
  junk: { day: today, prop: { menu: 'does-not-exist' }, picks: 'x', reasons: 'x', rv: { 'x:y': 'nod', 'mala:boss': 'maybe' } },
};
t('안건 집계: 오늘 것만, 끄덕−반박 순', () => {
  const p = E.proposals(people, today);
  assert.deepEqual(p.map((x) => [x.id, x.nod, x.nope]), [['a', 2, 0], ['b', 0, 1]]);
  assert.equal(E.propReason(p[0].prop), MENU.jeyuk.r.empty);
});
t('제보 이유: 끄덕 수를 센다', () => {
  const c = E.crowdReasons(people, 'mala');
  assert.equal(c.length, 1); assert.equal(c[0].nods, 2); assert.equal(c[0].by, 'a');
  assert.equal(E.crowdReasons(people, 'poke').length, 0);
});
t('성적표: 억지 비율 높은 순, 이상한 값은 버린다', () => {
  const r = E.scoreRows(people);
  assert.deepEqual(r.map((x) => [x.key, x.nod, x.nope]), [['mala:boss', 1, 2], ['haejang:rain', 1, 0]]);
});
t('내 문서는 날이 바뀌면 안건·투표만 비운다', () => {
  const d = E.normalizeMine({ ...people.old, reasons: [{ id: 'q' }], rv: { 'mala:boss': 'nod' } }, today);
  assert.equal(d.prop, null); assert.deepEqual(d.picks, {});
  assert.equal(d.reasons.length, 1); assert.deepEqual(d.rv, { 'mala:boss': 'nod' });
  assert.deepEqual(E.normalizeMine(undefined, today), { day: today, prop: null, picks: {}, reasons: [], rnods: {}, rv: {} });
});

console.log('주간 리포트');
t('이번 주(월요일부터)만 센다', () => {
  const now = at('2026-12-10T12:00:00'); // 목요일
  const log = [
    { id: 'mala', m: 'boss', t: at('2026-12-07T12:00:00').getTime() },   // 월
    { id: 'mala', m: 'boss', t: at('2026-12-09T12:00:00').getTime() },
    { id: 'poke', m: 'peace', t: at('2026-12-10T12:00:00').getTime() },
    { id: 'burger', m: 'client', t: at('2026-12-06T12:00:00').getTime() }, // 지난주 일요일
    { id: 'gone', m: 'boss', t: now.getTime() },
  ];
  const r = E.weekReport(log, now);
  assert.equal(r.count, 3);
  assert.equal(r.verdict, '이번 주의 주범은 팀장입니다.');
  assert.match(r.range, /^12\.7 – 12\.13/);
  assert.ok(r.text.includes('마라탕 & 꿔바로우 2회'));
});

console.log('팀 코드');
t('만든 코드는 늘 검사를 통과하고, 헷갈리는 글자는 막는다', () => {
  for (let i = 0; i < 200; i++) { const c = E.makeTeamCode(); assert.equal(E.cleanTeamCode(c), c); assert.match(c, /^[2-9A-HJKMNP-Z]{6}$/); }
  assert.equal(E.cleanTeamCode('ab c23d'), 'ABC23D', '소문자·띄어쓰기는 받아 준다');
  assert.equal(E.cleanTeamCode('ABC23'), null, '5자리');
  assert.equal(E.cleanTeamCode(' k7m-p2q '), 'K7MP2Q');
  assert.equal(E.cleanTeamCode('O0I1L2'), null);
});
t('보안 규칙의 팀 코드 검사가 앱이 만드는 글자와 같다', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const m = rules.match(/code\.matches\('(\^\[[^\]]+\]\{6\}\$)'\)/);
  assert.ok(m, '규칙에서 팀 코드 정규식을 못 찾음');
  const re = new RegExp(m[1]);
  for (const ch of E.CODE_ALPHABET) assert.ok(re.test(ch.repeat(6)), `규칙이 ${ch} 를 막는다`);
  for (const ch of '01ILO') assert.ok(!re.test(ch.repeat(6)), `규칙이 ${ch} 를 받는다`);
});

console.log('공유');
t('지도 링크는 근무지+검색어를 인코딩한다', () => {
  const l = E.mapLinks('성수역', '마라탕');
  assert.equal(l.kakao, 'https://map.kakao.com/link/search/%EC%84%B1%EC%88%98%EC%97%AD%20%EB%A7%88%EB%9D%BC%ED%83%95');
});

console.log('위치 · 근처 가게');
t('지도 링크: 내 위치 모드(근무지 없음)면 검색어만', () => {
  assert.equal(E.mapLinks('', '카페').kakao, 'https://map.kakao.com/link/search/%EC%B9%B4%ED%8E%98');
});
t('목록의 모든 역에 좌표가 있고 서울·경기 범위 안이다', () => {
  for (const l of LOCS) {
    const c = LOC_COORDS[l]; assert.ok(c, `${l} 좌표 없음`);
    assert.ok(c.lat > 37.2 && c.lat < 37.8 && c.lng > 126.7 && c.lng < 127.3, `${l} 좌표 이상`);
  }
});
t('근처 검색 요청: 내 위치 > 역 좌표 > 지역 이름, 좌표는 100m 단위로 자름', () => {
  assert.deepEqual(E.nearbyQuery({ loc: '광화문역', coords: { lat: 37.57123, lng: 126.97689 }, kw: '순대국', stations: LOC_COORDS }),
    { kw: '순대국', cat: 'FD6', at: { lat: 37.571, lng: 126.977 } });
  assert.deepEqual(E.nearbyQuery({ loc: '강남역', kw: '카페', cat: 'CE7', stations: LOC_COORDS }), { kw: '카페', cat: 'CE7', at: LOC_COORDS['강남역'] });
  assert.deepEqual(E.nearbyQuery({ loc: '문정역', kw: '포케', stations: LOC_COORDS }), { kw: '포케', cat: 'FD6', area: '문정역' });
});
t('거리 표시', () => {
  assert.equal(E.distLabel(234), '230m'); assert.equal(E.distLabel(3), '10m'); assert.equal(E.distLabel(1530), '1.5km'); assert.equal(E.distLabel(null), '');
});
t('geohash: 알려진 값과 같고 5자리(약 5km)', () => {
  assert.equal(E.geohash(57.64911, 10.40744, 11), 'u4pruydqqvj'); // 위키백과 예시
  assert.equal(E.geohash(37.571, 126.977).length, 5);
  assert.equal(E.geohash(37.571, 126.977), E.geohash(37.566, 126.982), '광화문·을지로입구는 같은 칸');
});

console.log('트렌드 기록 (익명)');
const RULES = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const ruleKeys = (() => { const m = RULES.match(/validLog\(d\) \{\s*return d\.keys\(\)\.hasOnly\(\[([^\]]+)\]\)/); return m ? m[1].match(/'([a-z]+)'/g).map((x) => x.slice(1, -1)) : []; })();
t('지역: 내 위치=5km 격자, 목록 역=역 이름, 직접 입력=etc (입력한 글은 보내지 않음)', () => {
  assert.match(E.trendArea({ loc: '광화문역', coords: { lat: 37.571, lng: 126.977 }, stations: LOC_COORDS }), /^gh:[0-9b-hjkmnp-z]{5}$/);
  assert.equal(E.trendArea({ loc: '광화문역', stations: LOC_COORDS }), '광화문역');
  assert.equal(E.trendArea({ loc: '우리회사 3층', stations: LOC_COORDS }), 'etc');
});
t('기록 한 건: 사람을 알아볼 칸이 없고, 보안 규칙이 받는 칸만 쓴다', () => {
  const e = E.trendEntry({ ans: { mental: 'boss', stomach: 'soup', companion: 'solo' }, cx: { w: 'rain', pay: true, fri: false }, menu: MENU.sundae, act: 'nod', area: '광화문역', src: 'store', now: at('2026-12-15T12:10:00') });
  assert.deepEqual(e, { v: 1, src: 'store', day: '2026-12-15', dow: 2, area: '광화문역', mode: 'survey', menu: 'sundae', act: 'nod', pay: true, fri: false, wx: 'rain', mental: 'boss', stomach: 'soup', companion: 'solo' });
  for (const k of [...Object.keys(e), 'exp']) assert.ok(ruleKeys.includes(k), `규칙에 없는 칸: ${k}`);
  for (const bad of ['uid', 'name', 'lat', 'lng', 'time', 'at', 'device', 'place']) assert.ok(!ruleKeys.includes(bad), `규칙이 ${bad} 를 받는다`);
});
t('바로 처방(질문 없음)은 답을 넣지 않고, 이상한 행동은 기록하지 않는다', () => {
  const e = E.trendEntry({ ans: { mental: 'random', stomach: 'random', companion: 'random' }, cx: { w: null, pay: false, fri: true }, menu: MENU.pho, act: 'reroll', area: 'etc', src: 'toss', now: at('2026-12-18T12:00:00') });
  assert.equal(e.mode, 'quick'); assert.equal('mental' in e, false); assert.equal(e.fri, true); assert.equal(e.wx, null);
  assert.equal(E.trendEntry({ ans: {}, cx: {}, menu: MENU.pho, act: 'share', area: 'etc', src: 'store', now: new Date() }), null);
});
t('출처(스토어/토스)가 없거나 개발용 웹이면 기록하지 않는다', () => {
  const base = { ans: {}, cx: {}, menu: MENU.pho, act: 'nod', area: 'etc', now: new Date() };
  assert.equal(E.trendEntry(base), null);
  assert.equal(E.trendEntry({ ...base, src: 'web' }), null);
  assert.equal(E.trendEntry({ ...base, src: 'toss' }).src, 'toss');
});
t('가게로 넘어감(go)은 어디로(via)만 남기고, via 없는 go·이상한 via 는 버린다', () => {
  const base = { ans: {}, cx: {}, menu: MENU.pho, area: '강남역', src: 'store', now: new Date() };
  const e = E.trendEntry({ ...base, act: 'go', via: 'kakao' });
  assert.equal(e.act, 'go'); assert.equal(e.via, 'kakao'); assert.equal(e.hr, base.now.getHours());
  assert.equal('hr' in E.trendEntry({ ...base, act: 'nod' }), false, '시간대는 go 기록에만');
  assert.equal(E.trendEntry({ ...base, act: 'go' }), null);
  assert.equal(E.trendEntry({ ...base, act: 'go', via: 'https://evil' }), null);
  assert.equal('via' in E.trendEntry({ ...base, act: 'nod', via: 'kakao' }), false);
  for (const v of E.TREND_VIA) assert.ok(RULES.includes(`'${v}'`), `규칙에 via ${v} 없음`);
  for (const a of E.TREND_ACTS) assert.ok(RULES.includes(`'${a}'`), `규칙에 act ${a} 없음`);
});
t('예약 경로 목록이 기록 via 와 맞고, 켜진 것은 공개 경로(카카오)뿐', () => {
  for (const p of PARTNERS) assert.ok(E.TREND_VIA.includes(p.id), `via 에 ${p.id} 없음`);
  assert.deepEqual([...VIA].sort(), [...E.TREND_VIA].sort());
  assert.deepEqual(PARTNERS.filter((p) => p.on).map((p) => p.id), ['kakao']);
  assert.equal(PARTNERS[0].link({ url: 'https://place.map.kakao.com/1' }), 'https://place.map.kakao.com/1');
});
t('내 점심 기록: 끄덕하면 하루 한 칸, 다음 날 "먹었어요?" 한 번', () => {
  let D = E.diaryAdd([], { id: 'sundae', now: at('2026-12-14T12:05:00') });
  D = E.diaryAdd(D, { id: 'pho', now: at('2026-12-14T12:20:00') }); // 같은 날 다시 끄덕 → 메뉴만 바뀜
  assert.equal(D.length, 1); assert.equal(D[0].id, 'pho');
  assert.equal(E.diaryPending(D, at('2026-12-14T18:00:00')), null, '당일에는 묻지 않는다');
  assert.equal(E.diaryPending(D, at('2026-12-15T09:00:00')).d, '2026-12-14');
  assert.equal(E.diaryPending(D, at('2026-12-19T09:00:00')), null, '3일 넘게 지나면 묻지 않는다');
  D = E.diaryMark(D, '2026-12-14', { ate: 'yes', like: true });
  assert.equal(E.diaryPending(D, at('2026-12-15T09:00:00')), null, '답하면 다시 묻지 않는다');
  assert.equal(E.diaryAdd(D, { id: 'sundae', now: at('2026-12-14T13:00:00') })[0].id, 'pho', '답한 날은 바뀌지 않는다');
});
t('좋았던 메뉴: 실제로 먹은 메뉴 기준, 많이·최근 순', () => {
  const D = [
    { d: '2026-12-10', id: 'pho', ate: 'yes', like: true },
    { d: '2026-12-11', id: 'pho', ate: 'other', eat: 'sundae', like: true },
    { d: '2026-12-12', id: 'sundae', ate: 'yes', like: true },
    { d: '2026-12-13', id: 'pho', ate: 'skip', like: true },
    { d: '2026-12-14', id: 'pho', ate: 'other', eat: 'etc', like: true },
  ];
  assert.deepEqual(E.diaryLiked(D), ['sundae', 'pho']);
});
t('먹었는지 기록(트렌드): 처방한 날짜로, 다른 거 먹음은 실제 메뉴(없으면 etc)만', () => {
  const e = E.ateEntry({ e: { d: '2026-12-14', id: 'pho', ate: 'other', eat: 'sundae', like: true }, area: '강남역', src: 'toss' });
  assert.deepEqual(e, { v: 1, src: 'toss', day: '2026-12-14', dow: 1, area: '강남역', mode: 'check', menu: 'pho', act: 'swap', like: true, eat: 'sundae' });
  assert.equal(E.ateEntry({ e: { d: '2026-12-14', id: 'pho', ate: 'other', eat: '우리집밥' }, src: 'store' }).eat, 'etc');
  assert.equal(E.ateEntry({ e: { d: '2026-12-14', id: 'pho', ate: 'yes' }, src: 'store' }).act, 'ate');
  assert.equal(E.ateEntry({ e: { d: '2026-12-14', id: 'pho', ate: 'skip' }, src: 'store' }), null);
  assert.equal(E.ateEntry({ e: { d: '2026-12-14', id: 'pho', ate: 'yes' }, src: 'web' }), null);
  for (const k of Object.keys(e)) assert.ok(ruleKeys.includes(k), `규칙에 없는 칸: ${k}`);
});
t('규칙이 받는 값 목록이 앱의 날씨·답·메뉴와 맞다', () => {
  for (const [w] of WEATHER) assert.ok(RULES.includes(`'${w}'`), `규칙에 날씨 ${w} 없음`);
  for (const q of QUESTIONS) for (const [v] of q.opts) assert.ok(new RegExp(`d\\.${q.key} in \\[[^\\]]*'${v}'`).test(RULES), `규칙에 ${q.key}=${v} 없음`);
  for (const m of MENUS) assert.match(m.id, /^[a-z]{2,20}$/, `메뉴 id ${m.id} 가 규칙 형식과 다름`);
  for (const l of LOCS) assert.match(l, /^[가-힣0-9]{1,12}역$/, `역 이름 ${l} 이 규칙 형식과 다름`);
});

console.log(`\n통과 ${n}개`);
