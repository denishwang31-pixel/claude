/* ============================================================
   추천 엔진과 집계 — 순수 함수만

   React Native 도, 저장소도, 시계도 직접 읽지 않는다. 시각(now)과
   난수(rand)는 부르는 쪽이 넘긴다. 그래야 scripts/test-logic.mjs 가
   node 에서 같은 입력으로 같은 답을 확인할 수 있다.
   ============================================================ */
import {
  MENUS, MENU, MI, SI, CI, DX, DX2, CAUTION, DAYS, DAYLINE,
  COOL, CTXR, CTXNOTE, VERDICT,
} from './data.js';

export const pad2 = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/* ---------- 오늘 상황 ---------- */
// weather: {day, v} | null — 날씨는 그날만 유지된다
export function ctxFrom({ weather, payday, now }) {
  return {
    w: weather && weather.day === dayKey(now) ? weather.v : null,
    pay: !!payday && now.getDate() === payday,
    fri: now.getDay() === 5,
  };
}

export function ctxNotes(cx) {
  const n = [];
  if (cx.w) n.push(CTXNOTE[cx.w]);
  if (cx.pay) n.push('월급날 · 지갑 방어력 상승');
  return n.join(' / ');
}

/* ---------- 메뉴 고르기 ---------- */
export function scoreMenu(m, ans, cx, recentIds, rand) {
  let sc = ans.mental === 'random'
    ? rand() * 10
    : 2 * m.s[SI[ans.stomach]] + 1.5 * m.m[MI[ans.mental]] + m.c[CI[ans.companion]] + rand() * 1.5;
  if ((cx.w === 'rain' || cx.w === 'cold') && m.s[2] >= 2) sc += 2.5;
  if (cx.w === 'heat') { if (COOL.includes(m.id)) sc += 2.5; if (m.s[2] >= 3) sc -= 2; }
  if (cx.pay && m.s[0] >= 3) sc += 1.5;
  if (recentIds.includes(m.id)) sc -= 3; // 최근 끄덕한 메뉴는 뒤로
  return sc;
}

// seen: 이번 문답에서 이미 보여준 메뉴 id 들. 다 봤으면 처음부터(직전 메뉴만 빼고).
export function pick({ ans, cx, seen, recentIds = [], currentId = null, rand = Math.random }) {
  let pool = MENUS.filter((m) => !seen.includes(m.id));
  let resetSeen = false;
  if (!pool.length) { pool = MENUS.filter((m) => m.id !== currentId); resetSeen = true; }
  let best = pool[0], bestScore = -Infinity;
  for (const m of pool) {
    const sc = scoreMenu(m, ans, cx, recentIds, rand);
    if (sc > bestScore) { bestScore = sc; best = m; }
  }
  return { menu: best, resetSeen };
}

/* ---------- 이유 ---------- */
// 지금 처방전에 찍힌 이유의 종류.
//   멘탈별 기본 이유(boss…) → "억지임" 한 번 → 오늘 상황 이유 또는 범용(any)
//   custom(제보된 이유)이면 null
export function ctxKind(m, cx) {
  if ((cx.w === 'rain' || cx.w === 'cold') && m.s[2] >= 2) return cx.w;
  if (cx.w === 'heat' && COOL.includes(m.id)) return 'heat';
  if (cx.w === 'snow') return 'snow';
  if (cx.pay && m.s[0] >= 3) return 'pay';
  if (cx.fri) return 'fri';
  return null;
}
export function reasonKind({ menu, ans, alt, custom, cx }) {
  if (custom) return null;
  if (alt || ans.mental === 'random') return ctxKind(menu, cx) || 'any';
  return ans.mental;
}
export function reasonText({ menu, ans, alt, custom, cx }) {
  if (custom) return custom;
  const k = reasonKind({ menu, ans, alt, custom, cx });
  return CTXR[k] || menu.r[k];
}
export function reasonByKey(key) {
  const [id, k] = String(key).split(':');
  const m = MENU[id];
  if (!m) return null;
  const text = CTXR[k] || m.r[k];
  return text ? { menu: m, text } : null;
}

/* ---------- 처방전 ---------- */
export function slipFields({ menu, ans, cx, now }) {
  return {
    issued: `${pad2(now.getMonth() + 1)}.${pad2(now.getDate())} ${DAYS[now.getDay()]} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
    dx: DX[ans.mental] || DX.random,
    dx2: DX2[ans.stomach] || DX2.random,
    caution: `${CAUTION[ans.companion] || CAUTION.random} ${DAYLINE[now.getDay()]}`,
    ctx: ctxNotes(cx),
    dessert: menu.d[0],
    dessertWhy: menu.d[1],
  };
}

export function shareText({ menu, ans, reason }) {
  return `[점메추리알 처방전]\n진단: ${DX[ans.mental] || DX.random}\n처방: ${menu.title}\n이유: ${reason}\n식후: ${menu.d[0]}\n\n반박 시 네가 쏘는 걸로 간주함 🐣`;
}

export function mapLinks(loc, kw) {
  const q = encodeURIComponent(`${loc || ""} ${kw}`.trim());
  return { kakao: `https://map.kakao.com/link/search/${q}`, naver: `https://map.naver.com/p/search/${q}` };
}

/* ---------- 주간 리포트 (이 기기 기록만) ---------- */
export function weekStart(now) {
  const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d;
}
function countBy(arr, key) {
  const c = {}; arr.forEach((x) => { c[x[key]] = (c[x[key]] || 0) + 1; });
  return Object.entries(c).sort((a, b) => b[1] - a[1]);
}
export function weekLog(log, now) {
  const s = weekStart(now).getTime();
  return (Array.isArray(log) ? log : []).filter((l) => l && l.t >= s && MENU[l.id]);
}
export function weekReport(log, now) {
  const L = weekLog(log, now), s = weekStart(now), e = new Date(s); e.setDate(e.getDate() + 6);
  const fmt = (d) => `${d.getMonth() + 1}.${d.getDate()}`;
  const r = { range: `${fmt(s)} – ${fmt(e)} · 처방 ${L.length}회`, lines: [], verdict: '이번 주에 끄덕한 처방이 아직 없습니다.', count: L.length };
  if (L.length) {
    const dx = countBy(L, 'm'), mn = countBy(L, 'id');
    r.verdict = VERDICT[dx[0][0]] || VERDICT.random;
    dx.forEach(([k, n]) => r.lines.push([DX[k] || DX.random, `${n}회`]));
    mn.slice(0, 3).forEach(([k, n]) => r.lines.push([`${MENU[k].emoji} ${MENU[k].title}`, `${n}회`]));
  }
  r.text = `[점메추리알 주간 리포트]\n${r.range}\n${r.verdict}\n${r.lines.map((l) => `· ${l[0]} ${l[1]}`).join('\n')}`;
  return r;
}

/* ---------- 팀 데이터 집계 ----------
   people: { [uid]: 그 사람 문서 }. 문서 모양은 src/team.js 머리말 참고.
   다른 사람이 쓴 문서라 모양을 믿지 않는다 — 빠진 칸, 이상한 값은 건너뛴다. */
export function normalizeMine(raw, today) {
  const d = raw ? JSON.parse(JSON.stringify(raw)) : {};
  if (d.day !== today) { d.day = today; d.prop = null; d.picks = {}; }
  if (!d.picks || typeof d.picks !== 'object') d.picks = {};
  if (!Array.isArray(d.reasons)) d.reasons = [];
  if (!d.rnods || typeof d.rnods !== 'object') d.rnods = {};
  if (!d.rv || typeof d.rv !== 'object') d.rv = {};
  if (d.prop === undefined) d.prop = null;
  return d;
}

export function proposals(people, today) {
  const all = Object.entries(people || {});
  return all
    .filter(([, d]) => d && d.day === today && d.prop && MENU[d.prop.menu])
    .map(([id, d]) => {
      let nod = 0, nope = 0;
      all.forEach(([vid, v]) => {
        if (!v || v.day !== today || !v.picks || vid === id) return;
        if (v.picks[id] === 'nod') nod++; else if (v.picks[id] === 'nope') nope++;
      });
      return { id, name: typeof d.name === 'string' ? d.name.slice(0, 20) : '', prop: d.prop, nod, nope };
    })
    .sort((a, b) => (b.nod - b.nope) - (a.nod - a.nope) || (a.prop.t || 0) - (b.prop.t || 0));
}

export function propReason(p) {
  const m = MENU[p.menu];
  if (typeof p.text === 'string' && p.text) return p.text.slice(0, 80);
  return CTXR[p.kind] || m.r[p.kind] || m.r.any;
}

export function crowdReasons(people, menuId, limit = 5) {
  const out = [], docs = Object.entries(people || {});
  docs.forEach(([by, d]) => {
    if (!d || !Array.isArray(d.reasons)) return;
    d.reasons.forEach((r) => {
      if (r && r.menu === menuId && typeof r.text === 'string' && typeof r.id === 'string') out.push({ id: r.id, by, text: r.text.slice(0, 60), nods: 0 });
    });
  });
  out.forEach((r) => docs.forEach(([, d]) => { if (d && d.rnods && d.rnods[r.id]) r.nods++; }));
  return out.sort((a, b) => b.nods - a.nods).slice(0, limit);
}

export function scoreRows(people) {
  const t = {};
  Object.values(people || {}).forEach((d) => {
    if (!d || !d.rv || typeof d.rv !== 'object') return;
    Object.entries(d.rv).forEach(([key, v]) => {
      if (v !== 'nod' && v !== 'nope') return;
      const r = reasonByKey(key);
      if (!r) return;
      const row = t[key] || (t[key] = { key, menu: r.menu, text: r.text, nod: 0, nope: 0 });
      row[v]++;
    });
  });
  return Object.values(t).sort((a, b) =>
    b.nope / (b.nod + b.nope) - a.nope / (a.nod + a.nope) || (b.nod + b.nope) - (a.nod + a.nope));
}

/* ---------- 팀 코드 ---------- */
// 헷갈리는 글자(0 O 1 I L)를 뺀 31자. 6자리 ≈ 8억 8천만 가지.
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function makeTeamCode(rand = Math.random) {
  let s = ''; for (let i = 0; i < 6; i++) s += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length)];
  return s;
}
export function cleanTeamCode(input) {
  const s = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 6 && [...s].every((ch) => CODE_ALPHABET.includes(ch)) ? s : null;
}


/* ---------- 위치 · 근처 가게 ---------- */
/* 좌표를 약 100m 단위로 자른다. 서버·카카오로는 이 값만 간다. */
export const round3 = (n) => Math.round(n * 1000) / 1000;

/* geohash — 트렌드 기록의 "지역"을 약 5km 격자 이름(5자리)으로만 남기기 위해 쓴다. */
const GH = '0123456789bcdefghjkmnpqrstuvwxyz';
export function geohash(lat, lng, len = 5) {
  let la = [-90, 90], lo = [-180, 180], bit = 0, ch = 0, even = true, out = '';
  while (out.length < len) {
    const r = even ? lo : la, v = even ? lng : lat, mid = (r[0] + r[1]) / 2;
    if (v >= mid) { ch = (ch << 1) | 1; r[0] = mid; } else { ch <<= 1; r[1] = mid; }
    even = !even;
    if (++bit === 5) { out += GH[ch]; bit = 0; ch = 0; }
  }
  return out;
}

/* 근처 가게 검색 요청을 만든다.
   gps 좌표가 있으면 그것(반올림), 목록의 역이면 역 좌표, 직접 입력한 동네면 이름으로. */
export function nearbyQuery({ loc, coords, kw, cat = 'FD6', stations = {} }) {
  if (coords) return { kw, cat, at: { lat: round3(coords.lat), lng: round3(coords.lng) } };
  if (stations[loc]) return { kw, cat, at: { ...stations[loc] } };
  return { kw, cat, area: String(loc || '').slice(0, 20) };
}

export function distLabel(m) {
  if (m == null || !isFinite(m)) return '';
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

/* ---------- 점심 트렌드 기록 (익명) ----------
   "요일·날씨·지역별 직장인 점심" 통계용 한 건. 사람을 알아볼 수 있는 칸은 넣지 않는다.
     넣는 것  날짜(일 단위)·요일·날씨 선택·월급날/금요일 여부·지역·문답 답·메뉴·행동
     안 넣는 것  이름·기기·계정 식별자·정확한 좌표·시각(시·분)·직접 입력한 동네 이름
   지역: 목록의 역 → 역 이름 / 내 위치 → 약 5km 격자 / 직접 입력 → 'etc'
   firestore.rules 의 validLog() 가 이 모양을 그대로 검사한다. */
export function trendArea({ loc, coords, stations = {} }) {
  if (coords) return `gh:${geohash(coords.lat, coords.lng, 5)}`;
  if (stations[loc]) return loc;
  return 'etc';
}

export const TREND_ACTS = ['nod', 'nope', 'reroll', 'go'];
export const TREND_VIA = ['kakao', 'catchtable', 'tabling', 'tel'];
export function trendEntry({ ans, cx, menu, act, area, now, src, via }) {
  if (!menu || !TREND_ACTS.includes(act) || !['store', 'toss'].includes(src)) return null;
  if (act === 'go' && !TREND_VIA.includes(via)) return null;
  const quick = ans && ans.mental === 'random';
  const e = {
    v: 1, src, day: dayKey(now), dow: now.getDay(), area: area || 'etc',
    mode: quick ? 'quick' : 'survey', menu: menu.id, act,
    pay: !!(cx && cx.pay), fri: !!(cx && cx.fri), wx: (cx && cx.w) || null,
  };
  // 가게로 넘어간 시간대(1시간 단위, 0~23시). 분·초는 남기지 않는다.
  if (act === 'go') { e.via = via; e.hr = now.getHours(); }
  if (!quick && ans) {
    if (ans.mental) e.mental = ans.mental;
    if (ans.stomach) e.stomach = ans.stomach;
    if (ans.companion) e.companion = ans.companion;
  }
  return e;
}

/* ---------- 내 점심 기록 (이 휴대폰에만) ----------
   diary 한 칸: { d: 'YYYY-MM-DD', id: 처방 메뉴, t, ate: null|'yes'|'other'|'skip', eat: 실제로 먹은 메뉴(다른 거 먹음), like: bool, shop?: { name, url } }
   · 끄덕하면 그날 칸이 생긴다(하루 한 칸, 같은 날 다시 끄덕하면 메뉴만 바뀐다).
   · 다음에 앱을 열면 아직 답하지 않은 최근 칸을 "먹었어요?"로 한 번 묻는다. */
export const DIARY_MAX = 120;
export function diaryAdd(diary, { id, now }) {
  const L = Array.isArray(diary) ? diary.filter(Boolean) : [];
  const d = dayKey(now), last = L[L.length - 1];
  if (last && last.d === d) {
    if (last.ate) return L; // 이미 먹었다고 답한 날이면 그대로
    return [...L.slice(0, -1), { ...last, id, t: now.getTime() }];
  }
  return [...L, { d, id, t: now.getTime(), ate: null, eat: null, like: false }].slice(-DIARY_MAX);
}
export function diaryPending(diary, now) {
  const today = dayKey(now), floor = dayKey(new Date(now.getTime() - 3 * 86400000));
  const L = Array.isArray(diary) ? diary : [];
  for (let i = L.length - 1; i >= 0; i--) {
    const e = L[i];
    if (!e || e.d >= today) continue;
    if (e.d < floor) return null;
    return e.ate ? null : (MENU[e.id] ? e : null);
  }
  return null;
}
export function diaryMark(diary, d, patch) {
  return (Array.isArray(diary) ? diary : []).map((e) => (e && e.d === d ? { ...e, ...patch } : e));
}
/* 실제로 먹은 메뉴: 먹음 → 처방 메뉴, 다른 거 먹음 → 고른 메뉴(목록에 없으면 null) */
export const diaryAte = (e) => (e && e.ate === 'yes' ? e.id : e && e.ate === 'other' && MENU[e.eat] ? e.eat : null);
/* 좋았어요 메뉴: 많이 좋았던 순, 같으면 최근 순 */
export function diaryLiked(diary) {
  const m = new Map();
  (Array.isArray(diary) ? diary : []).forEach((e, i) => {
    const id = diaryAte(e);
    if (!id || !e.like) return;
    const c = m.get(id) || { id, n: 0, last: -1 };
    c.n += 1; c.last = i; m.set(id, c);
  });
  return [...m.values()].sort((a, b) => b.n - a.n || b.last - a.last).map((c) => c.id);
}
/* 트렌드용 "먹었는지" 기록 (동의한 사람만). 처방한 날짜로 남긴다. */
export function ateEntry({ e, area, src }) {
  if (!e || !MENU[e.id] || !['yes', 'other'].includes(e.ate) || !['store', 'toss'].includes(src)) return null;
  const [y, mo, da] = e.d.split('-').map(Number);
  const out = {
    v: 1, src, day: e.d, dow: new Date(y, mo - 1, da).getDay(), area: area || 'etc',
    mode: 'check', menu: e.id, act: e.ate === 'yes' ? 'ate' : 'swap', like: !!e.like,
  };
  if (e.ate === 'other') out.eat = MENU[e.eat] ? e.eat : 'etc';
  return out;
}
