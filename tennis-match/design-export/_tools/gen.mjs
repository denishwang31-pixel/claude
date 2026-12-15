/* ============================================================
   피그마용 화면 SVG 생성기 (앱 코드와 무관 — 디자인 자료만 만든다)

   node design-export/_tools/gen.mjs
     → design-export/ 아래에 화면별 SVG, 00_사이트맵.svg, INDEX.md 를 다시 쓴다.

   · 한 장 = 휴대폰 화면 390×844 (iPhone 14 기준, 피그마 기본 프레임)
   · 글꼴 Noto Sans KR, 글자는 <text> 그대로 → 피그마에서 글자 수정 가능
   · 색은 src/lib/theme.js 토큰(v4 Courtside Precision)과 같다
   · 이름·날짜·금액은 모두 예시 데이터다 (실제 회원 정보 없음)
   ============================================================ */
import { mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS, GROUPS } from './screens.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..');

const C = {
  ink: '#132A22', green: '#0E6B4F', green2: '#10B981', greenSoft: '#E8F8F2',
  lime: '#8FD6B8', lime2: '#BFE3D3', bg: '#F8FAFC', surface: '#FFFFFF',
  text: '#0F172A', sub: '#475569', faint: '#94A3B8', border: '#E2E8F0', fill: '#F1F5F9',
  danger: '#DC2626', dangerBg: '#FEF2F2', warn: '#B45309', warnBg: '#FFFBEB',
  info: '#2563EB', infoBg: '#EFF6FF', male: '#3A5FA8', maleBg: '#EEF2F9',
  female: '#B04A66', femaleBg: '#F9EFF2',
};
const W = 390, H = 844, P = 16, TABBAR = 83, STATUS = 47;
const FONT = "Noto Sans KR";

/* ---------- 글자 폭 어림 (말줄임·줄바꿈용) ---------- */
function cw(ch, size) {
  const c = ch.codePointAt(0);
  if (c >= 0x1100 && (c <= 0x11ff || (c >= 0x2e80 && c <= 0xd7ff) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef))) return size * 0.94;
  if (c > 0x2000) return size * 0.9;
  if (ch === ' ') return size * 0.26;
  if (/[A-Z0-9]/.test(ch)) return size * 0.6;
  if (/[il.,:;'|!]/.test(ch)) return size * 0.28;
  return size * 0.52;
}
const tw = (s, size) => [...String(s)].reduce((a, ch) => a + cw(ch, size), 0);
function fit(s, size, max) {
  s = String(s);
  if (tw(s, size) <= max) return s;
  const arr = [...s];
  while (arr.length && tw(arr.join('') + '…', size) > max) arr.pop();
  return arr.join('') + '…';
}
function wrap(s, size, max, lines = 3) {
  const out = []; let cur = '';
  for (const word of String(s).split(' ')) {
    const t = cur ? cur + ' ' + word : word;
    if (tw(t, size) <= max) cur = t;
    else { if (cur) out.push(cur); cur = word; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = fit(out[lines - 1] + '…', size, max); }
  return out.map((l) => fit(l, size, max));
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function T(x, y, s, { size = 15, w = 500, color = C.text, anchor = 'start', max } = {}) {
  const v = max ? fit(s, size, max) : s;
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${w}" fill="${color}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}>${esc(v)}</text>`;
}
const R = (x, y, w, h, { r = 0, fill = C.surface, stroke, sw = 1 } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}"${r ? ` rx="${r}"` : ''} fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${sw}"` : ''}/>`;
const chevron = (x, y, color = C.faint) => `<path d="M${x} ${y - 5} l5 5 l-5 5" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
const card = (x, y, w, h) => `<rect x="${x}" y="${y + 1}" width="${w}" height="${h}" rx="16" fill="#0F172A" opacity="0.04"/>` + R(x, y, w, h, { r: 16, stroke: C.border });

const TONE = {
  info: [C.infoBg, C.info], warn: [C.warnBg, C.warn], danger: [C.dangerBg, C.danger],
  green: [C.greenSoft, C.green], gray: [C.fill, C.sub], male: [C.maleBg, C.male], female: [C.femaleBg, C.female],
};
function pill(x, y, label, tone = 'green', size = 12) {
  const [bg, fg] = TONE[tone] || TONE.green;
  const w = tw(label, size) + 16;
  return { svg: R(x, y, w, 22, { r: 11, fill: bg }) + T(x + 8, y + 15.5, label, { size, w: 600, color: fg }), w };
}

/* ---------- 아이콘 (단순 도형 — 피그마에서 교체하기 쉽게) ---------- */
const ICON = {
  home: (x, y, c) => `<path d="M${x + 3} ${y + 11} L${x + 12} ${y + 3} L${x + 21} ${y + 11} V${y + 21} H${x + 3} Z" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`,
  schedule: (x, y, c) => `<rect x="${x + 3}" y="${y + 5}" width="18" height="16" rx="3" fill="none" stroke="${c}" stroke-width="2"/><path d="M${x + 3} ${y + 10} H${x + 21} M${x + 8} ${y + 3} V${y + 7} M${x + 16} ${y + 3} V${y + 7}" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`,
  match: (x, y, c) => `<circle cx="${x + 12}" cy="${y + 12}" r="9" fill="none" stroke="${c}" stroke-width="2"/><path d="M${x + 5} ${y + 6} Q${x + 12} ${y + 12} ${x + 5} ${y + 18} M${x + 19} ${y + 6} Q${x + 12} ${y + 12} ${x + 19} ${y + 18}" fill="none" stroke="${c}" stroke-width="1.6"/>`,
  levelup: (x, y, c) => `<path d="M${x + 13} ${y + 2} L${x + 5} ${y + 14} H${x + 12} L${x + 11} ${y + 22} L${x + 19} ${y + 10} H${x + 12} Z" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`,
  more: (x, y, c) => [6, 12, 18].map((d) => `<circle cx="${x + d}" cy="${y + 12}" r="2.2" fill="${c}"/>`).join(''),
  dot: (x, y, c) => `<circle cx="${x + 8}" cy="${y + 8}" r="4" fill="${c}"/>`,
};

const TABS = [['home', '홈'], ['schedule', '일정'], ['match', '대진'], ['levelup', '레벨업'], ['more', '더보기']];

function statusBar(dark) {
  const c = dark ? '#FFFFFF' : C.text;
  return `<g id="상태표시줄">${T(32, 32, '9:41', { size: 16, w: 700, color: c })}` +
    `<rect x="${W - 74}" y="21" width="18" height="11" rx="2" fill="${c}"/>` +
    `<path d="M${W - 50} 32 a9 9 0 0 1 14 0" fill="none" stroke="${c}" stroke-width="2"/>` +
    `<rect x="${W - 32}" y="20" width="22" height="12" rx="3.5" fill="none" stroke="${c}" stroke-width="1.2"/><rect x="${W - 30}" y="22" width="16" height="8" rx="2" fill="${c}"/></g>`;
}
function tabBar(active) {
  const y = H - TABBAR, cw2 = W / 5;
  let s = `<g id="하단 탭바">${R(0, y, W, TABBAR, { fill: C.surface })}<path d="M0 ${y} H${W}" stroke="${C.border}"/>`;
  TABS.forEach(([k, l], i) => {
    const col = k === active ? C.green : C.faint;
    const cx = cw2 * i + cw2 / 2;
    s += `<g id="탭 ${l}">${ICON[k](cx - 12, y + 9, col)}${T(cx, y + 48, l, { size: 11, w: k === active ? 700 : 500, color: col, anchor: 'middle' })}</g>`;
  });
  return s + `<rect x="${W / 2 - 67}" y="${H - 13}" width="134" height="5" rx="2.5" fill="${C.text}"/></g>`;
}

/* ---------- 블록 렌더러: 각 블록은 (y) → {svg, h} ---------- */
const IW = W - P * 2;
const B = {
  gap: (y, n = 8) => ({ svg: '', h: n }),
  text: (y, s, o = {}) => {
    const size = o.size || 15; const lines = wrap(s, size, IW, o.lines || 3); const lh = size * 1.5;
    return { svg: lines.map((l, i) => T(P, y + size + i * lh, l, { size, w: o.w || 500, color: o.color || C.sub })).join(''), h: lines.length * lh + 4 };
  },
  sec: (y, title, hint, right) => {
    let s = T(P, y + 38, title, { size: 17, w: 700 });
    if (right) s += T(W - P, y + 38, right, { size: 13, w: 600, color: C.green, anchor: 'end' });
    if (hint) s += T(P, y + 58, fit(hint, 13, IW), { size: 13, w: 500, color: C.sub });
    return { svg: s, h: hint ? 70 : 50 };
  },
  hero: (y, o) => {
    const h = o.h || (o.chips ? 150 : 124);
    let s = R(P, y, IW, h, { r: 20, fill: C.ink });
    if (o.kicker) s += T(P + 20, y + 30, o.kicker, { size: 13, w: 600, color: C.lime });
    s += T(P + 20, y + 62, o.title, { size: 24, w: 800, color: '#FFFFFF', max: IW - 40 });
    if (o.sub) s += T(P + 20, y + 90, o.sub, { size: 14, w: 500, color: C.lime2, max: IW - 40 });
    if (o.big) s += T(W - P - 20, y + 62, o.big, { size: 30, w: 800, color: C.lime, anchor: 'end' });
    if (o.chips) {
      let x = P + 20;
      o.chips.forEach((c) => { const w = tw(c, 12) + 20; s += R(x, y + 108, w, 26, { r: 13, fill: '#FFFFFF', stroke: undefined }).replace('fill="#FFFFFF"', 'fill="#FFFFFF" fill-opacity="0.12"') + T(x + 10, y + 125, c, { size: 12, w: 600, color: '#FFFFFF' }); x += w + 8; });
    }
    return { svg: `<g id="히어로 카드">${s}</g>`, h: h + 12 };
  },
  rows: (y, rows) => {
    const rh = 48; const h = rows.length * rh + 8;
    let s = card(P, y, IW, h);
    rows.forEach(([k, v, tone], i) => {
      const ry = y + 4 + i * rh;
      if (i) s += `<path d="M${P + 16} ${ry} H${W - P - 16}" stroke="${C.border}"/>`;
      s += T(P + 16, ry + 30, k, { size: 15, w: 500, color: C.sub, max: IW * 0.5 });
      if (tone) { const p = pill(0, 0, v, tone); s += `<g transform="translate(${W - P - 16 - p.w} ${ry + 13})">${p.svg}</g>`; }
      else s += T(W - P - 16, ry + 30, v, { size: 15, w: 700, anchor: 'end', max: IW * 0.45 });
    });
    return { svg: `<g id="정보 카드">${s}</g>`, h: h + 12 };
  },
  list: (y, items) => {
    const rh = 60; const h = items.length * rh + 8;
    let s = card(P, y, IW, h);
    items.forEach(([label, sub, right, tone], i) => {
      const ry = y + 4 + i * rh;
      if (i) s += `<path d="M${P + 16} ${ry} H${W - P - 16}" stroke="${C.border}"/>`;
      s += R(P + 16, ry + 15, 30, 30, { r: 8, fill: C.fill }) + ICON.dot(P + 23, ry + 22, C.sub);
      let rw = 0;
      if (right) { const p = pill(0, 0, right, tone || 'gray'); rw = p.w + 8; s += `<g transform="translate(${W - P - 34 - p.w} ${ry + 19})">${p.svg}</g>`; }
      const tx = P + 56, maxw = IW - 56 - 34 - rw;
      s += T(tx, sub ? ry + 27 : ry + 36, label, { size: 15, w: 600, max: maxw });
      if (sub) s += T(tx, ry + 47, sub, { size: 13, w: 500, color: C.sub, max: maxw });
      s += chevron(W - P - 22, ry + 30);
    });
    return { svg: `<g id="목록">${s}</g>`, h: h + 12 };
  },
  chips: (y, labels, active = 0) => {
    let x = P, s = '';
    labels.forEach((l, i) => {
      const w = tw(l, 13) + 26; if (x + w > W - P) return;
      const on = i === active;
      s += R(x, y, w, 34, { r: 17, fill: on ? C.green : C.surface, stroke: on ? undefined : C.border }) + T(x + w / 2, y + 22, l, { size: 13, w: 600, color: on ? '#FFFFFF' : C.text, anchor: 'middle' });
      x += w + 8;
    });
    return { svg: `<g id="칩">${s}</g>`, h: 46 };
  },
  seg: (y, opts, active = 0) => {
    const w = IW / opts.length;
    let s = R(P, y, IW, 44, { r: 12, fill: C.fill });
    opts.forEach((o, i) => {
      if (i === active) s += R(P + 4 + i * w, y + 4, w - 8, 36, { r: 9, fill: C.surface, stroke: C.border });
      s += T(P + i * w + w / 2, y + 27, o, { size: 14, w: i === active ? 700 : 500, color: i === active ? C.text : C.sub, anchor: 'middle', max: w - 12 });
    });
    return { svg: `<g id="세그먼트">${s}</g>`, h: 56 };
  },
  btn: (y, label, tone = 'primary') => {
    const st = { primary: [C.green, '#FFFFFF', null], ghost: [C.fill, C.text, null], outline: [C.surface, C.green, C.green], danger: [C.dangerBg, C.danger, null], dark: [C.ink, '#FFFFFF', null] }[tone];
    return { svg: `<g id="버튼 ${esc(label)}">${R(P, y, IW, 52, { r: 12, fill: st[0], stroke: st[2] })}${T(W / 2, y + 32, label, { size: 16, w: 700, color: st[1], anchor: 'middle' })}</g>`, h: 64 };
  },
  btns: (y, list) => {
    const w = (IW - 8 * (list.length - 1)) / list.length; let s = '';
    list.forEach(([l, tone], i) => {
      const st = { primary: [C.green, '#FFFFFF'], ghost: [C.fill, C.text], danger: [C.dangerBg, C.danger], outline: [C.surface, C.green] }[tone || 'ghost'];
      const x = P + i * (w + 8);
      s += R(x, y, w, 48, { r: 12, fill: st[0], stroke: tone === 'outline' ? C.green : undefined }) + T(x + w / 2, y + 30, l, { size: 15, w: 700, color: st[1], anchor: 'middle', max: w - 12 });
    });
    return { svg: `<g id="버튼 묶음">${s}</g>`, h: 60 };
  },
  input: (y, label, ph, val) => {
    let s = T(P, y + 14, label, { size: 13, w: 600, color: C.sub });
    s += R(P, y + 22, IW, 56, { r: 12, fill: C.surface, stroke: C.border }) + T(P + 16, y + 56, val || ph, { size: 15, w: 500, color: val ? C.text : C.faint, max: IW - 32 });
    return { svg: `<g id="입력 ${esc(label)}">${s}</g>`, h: 90 };
  },
  stats: (y, items) => {
    const w = (IW - 8 * (items.length - 1)) / items.length; let s = '';
    items.forEach(([k, v, color], i) => {
      const x = P + i * (w + 8);
      s += card(x, y, w, 76) + T(x + 14, y + 26, k, { size: 12, w: 600, color: C.sub, max: w - 20 }) + T(x + 14, y + 58, v, { size: 22, w: 800, color: color || C.text, max: w - 20 });
    });
    return { svg: `<g id="숫자 요약">${s}</g>`, h: 88 };
  },
  table: (y, head, rows, hl = -1) => {
    const rh = 40, cols = head.length, h = (rows.length + 1) * rh + 4;
    const widths = head.map((_, i) => (i === 0 ? IW * 0.34 : (IW * 0.66) / (cols - 1)));
    let s = card(P, y, IW, h);
    s += `<path d="M${P} ${y + rh} H${W - P}" stroke="${C.border}"/>`;
    let x = P + 12;
    head.forEach((hd, i) => { s += T(i ? x + widths[i] - 24 : x, y + 26, hd, { size: 12, w: 700, color: C.sub, anchor: i ? 'end' : 'start' }); x += widths[i]; });
    rows.forEach((r, ri) => {
      const ry = y + rh * (ri + 1);
      if (ri === hl) s += R(P + 1, ry + 2, IW - 2, rh - 2, { fill: C.greenSoft });
      x = P + 12;
      r.forEach((c, i) => { s += T(i ? x + widths[i] - 24 : x, ry + 26, c, { size: 14, w: i ? 600 : 500, anchor: i ? 'end' : 'start', max: widths[i] - 12 }); x += widths[i]; });
    });
    return { svg: `<g id="표">${s}</g>`, h: h + 12 };
  },
  note: (y, text, tone = 'info') => {
    const [bg, fg] = TONE[tone]; const lines = wrap(text, 13, IW - 32, 3); const h = 22 + lines.length * 20;
    return { svg: `<g id="안내">${R(P, y, IW, h, { r: 12, fill: bg })}${lines.map((l, i) => T(P + 16, y + 26 + i * 20, l, { size: 13, w: 600, color: fg })).join('')}</g>`, h: h + 12 };
  },
  match: (y, court, time, a, b, score, state) => {
    let s = card(P, y, IW, 104);
    s += T(P + 16, y + 26, `${court} · ${time}`, { size: 12, w: 700, color: C.sub });
    if (state) { const p = pill(0, 0, state, state === '진행 중' ? 'green' : state === '완료' ? 'gray' : 'info'); s += `<g transform="translate(${W - P - 16 - p.w} ${y + 10})">${p.svg}</g>`; }
    s += T(P + 16, y + 58, a, { size: 15, w: 700, max: IW - 120 }) + T(P + 16, y + 86, b, { size: 15, w: 700, max: IW - 120 });
    if (score) { const [x1, x2] = score.split(':'); s += T(W - P - 20, y + 58, x1, { size: 20, w: 800, color: C.green, anchor: 'end' }) + T(W - P - 20, y + 86, x2, { size: 20, w: 800, anchor: 'end' }); }
    return { svg: `<g id="경기 카드">${s}</g>`, h: 116 };
  },
  meet: (y, date, title, place, rsvp) => {
    let s = card(P, y, IW, 112);
    s += R(P + 16, y + 16, 52, 56, { r: 12, fill: C.greenSoft });
    const [m, d, wd] = date.split(' ');
    s += T(P + 42, y + 36, m, { size: 11, w: 700, color: C.green, anchor: 'middle' }) + T(P + 42, y + 60, d, { size: 20, w: 800, color: C.green, anchor: 'middle' });
    s += T(P + 82, y + 38, title, { size: 16, w: 700, max: IW - 100 }) + T(P + 82, y + 62, `${wd} · ${place}`, { size: 13, w: 500, color: C.sub, max: IW - 100 });
    const opts = ['참석', '불참', '미응답'];
    const bw = (IW - 32 - 16) / 3;
    opts.forEach((o, i) => { const on = o === rsvp; s += R(P + 16 + i * (bw + 8), y + 78, bw, 26, { r: 13, fill: on ? C.green : C.fill }) + T(P + 16 + i * (bw + 8) + bw / 2, y + 96, o, { size: 12, w: 700, color: on ? '#FFFFFF' : C.sub, anchor: 'middle' }); });
    return { svg: `<g id="모임 카드">${s}</g>`, h: 124 };
  },
  toggles: (y, items) => {
    const rh = 58, h = items.length * rh + 8; let s = card(P, y, IW, h);
    items.forEach(([label, on, sub], i) => {
      const ry = y + 4 + i * rh;
      if (i) s += `<path d="M${P + 16} ${ry} H${W - P - 16}" stroke="${C.border}"/>`;
      s += T(P + 16, sub ? ry + 26 : ry + 34, label, { size: 15, w: 600, max: IW - 100 });
      if (sub) s += T(P + 16, ry + 45, sub, { size: 12, w: 500, color: C.sub, max: IW - 100 });
      s += R(W - P - 66, ry + 15, 50, 28, { r: 14, fill: on ? C.green : C.border }) + `<circle cx="${on ? W - P - 30 : W - P - 52}" cy="${ry + 29}" r="11" fill="#FFFFFF"/>`;
    });
    return { svg: `<g id="스위치 목록">${s}</g>`, h: h + 12 };
  },
  bars: (y, items) => {
    const rh = 36, h = items.length * rh + 20; let s = card(P, y, IW, h);
    items.forEach(([label, pct, v], i) => {
      const ry = y + 14 + i * rh;
      s += T(P + 16, ry + 16, label, { size: 13, w: 600, max: 80 });
      s += R(P + 100, ry + 6, IW - 170, 10, { r: 5, fill: C.fill }) + R(P + 100, ry + 6, Math.max(10, (IW - 170) * pct), 10, { r: 5, fill: C.green2 });
      s += T(W - P - 16, ry + 16, v, { size: 13, w: 700, anchor: 'end' });
    });
    return { svg: `<g id="막대 그래프">${s}</g>`, h: h + 12 };
  },
  people: (y, names, picked = []) => {
    let x = P, yy = y, s = '';
    names.forEach((n, i) => {
      const w = tw(n, 13) + 34; if (x + w > W - P) { x = P; yy += 42; }
      const on = picked.includes(i); const g = i % 3 === 1 ? 'female' : 'male'; const [bg, fg] = TONE[g];
      s += R(x, yy, w, 34, { r: 17, fill: on ? C.green : bg }) + `<circle cx="${x + 14}" cy="${yy + 17}" r="4" fill="${on ? '#FFFFFF' : fg}"/>` + T(x + 24, yy + 22, n, { size: 13, w: 600, color: on ? '#FFFFFF' : fg });
      x += w + 8;
    });
    return { svg: `<g id="회원 칩">${s}</g>`, h: yy - y + 46 };
  },
  empty: (y, title, sub) => {
    let s = R(P, y, IW, 120, { r: 16, fill: C.surface, stroke: C.border });
    s += `<circle cx="${W / 2}" cy="${y + 36}" r="16" fill="${C.fill}"/>` + T(W / 2, y + 76, title, { size: 15, w: 700, anchor: 'middle' });
    if (sub) s += T(W / 2, y + 98, sub, { size: 13, w: 500, color: C.sub, anchor: 'middle', max: IW - 32 });
    return { svg: `<g id="빈 상태">${s}</g>`, h: 132 };
  },
  bracket: (y, rounds) => {
    // rounds: [[ 'A1 김민준·이서연', ...], ...] — 왼쪽에서 오른쪽으로
    const colW = (IW - 8) / rounds.length; const bh = 44; let s = card(P, y, IW, 290);
    rounds.forEach((games, r) => {
      const gap = 270 / games.length;
      games.forEach((g, i) => {
        const x = P + 8 + r * colW, gy = y + 10 + gap * i + gap / 2 - bh / 2;
        s += R(x, gy, colW - 12, bh, { r: 8, fill: r === rounds.length - 1 ? C.greenSoft : C.fill });
        const [t1, t2] = g.split('/');
        s += T(x + 6, gy + 18, t1, { size: 11, w: 600, max: colW - 24 }) + T(x + 6, gy + 36, t2 || '', { size: 11, w: 600, color: C.sub, max: colW - 24 });
        if (r < rounds.length - 1) s += `<path d="M${x + colW - 12} ${gy + bh / 2} H${x + colW - 2}" stroke="${C.faint}"/>`;
      });
    });
    return { svg: `<g id="대진표">${s}</g>`, h: 302 };
  },
  timetable: (y, courts, slots) => {
    // slots: [[시간, [코트1 경기, 코트2 경기...]], ...]
    const tw0 = 52, cwd = (IW - tw0) / courts.length, rh = 52; const h = 36 + slots.length * rh;
    let s = card(P, y, IW, h);
    courts.forEach((c, i) => { s += T(P + tw0 + i * cwd + cwd / 2, y + 24, c, { size: 12, w: 700, color: C.sub, anchor: 'middle' }); });
    slots.forEach(([t, games], r) => {
      const ry = y + 36 + r * rh;
      s += `<path d="M${P} ${ry} H${W - P}" stroke="${C.border}"/>` + T(P + 10, ry + 30, t, { size: 12, w: 700, color: C.sub });
      games.forEach((g, i) => {
        if (!g) return; const x = P + tw0 + i * cwd + 4; const hl = g.startsWith('*');
        s += R(x, ry + 6, cwd - 8, rh - 12, { r: 8, fill: hl ? '#FEF3C7' : C.greenSoft, stroke: hl ? '#F59E0B' : undefined });
        const [a, b] = g.replace('*', '').split('/');
        s += T(x + 6, ry + 22, a, { size: 11, w: 700, max: cwd - 18 }) + T(x + 6, ry + 38, b || '', { size: 11, w: 600, color: C.sub, max: cwd - 18 });
      });
    });
    return { svg: `<g id="시간표">${s}</g>`, h: h + 12 };
  },
  grid: (y, items) => {
    // 홈 바로가기 같은 2열 타일
    const w = (IW - 8) / 2, th = 76; let s = '';
    items.forEach(([l, sub], i) => {
      const x = P + (i % 2) * (w + 8), yy = y + Math.floor(i / 2) * (th + 8);
      s += card(x, yy, w, th) + R(x + 14, yy + 14, 28, 28, { r: 8, fill: C.greenSoft }) + ICON.dot(x + 20, yy + 20, C.green);
      s += T(x + 50, yy + 33, l, { size: 14, w: 700, max: w - 60 }) + T(x + 14, yy + 62, sub, { size: 12, w: 500, color: C.sub, max: w - 24 });
    });
    return { svg: `<g id="바로가기 타일">${s}</g>`, h: Math.ceil(items.length / 2) * (th + 8) + 4 };
  },
  logo: (y) => ({
    svg: `<g id="로고"><rect x="${W / 2 - 36}" y="${y}" width="72" height="72" rx="20" fill="${C.green}"/><circle cx="${W / 2}" cy="${y + 36}" r="18" fill="none" stroke="${C.lime}" stroke-width="3"/><path d="M${W / 2 - 13} ${y + 24} Q${W / 2} ${y + 36} ${W / 2 - 13} ${y + 48} M${W / 2 + 13} ${y + 24} Q${W / 2} ${y + 36} ${W / 2 + 13} ${y + 48}" fill="none" stroke="${C.lime}" stroke-width="2.4"/>${T(W / 2, y + 112, 'Court', { size: 30, w: 800, anchor: 'middle' })}</g>`,
    h: 128,
  }),
  center: (y, s, size = 14, color = C.sub, w = 500) => ({ svg: T(W / 2, y + size + 2, s, { size, w, color, anchor: 'middle', max: IW }), h: size * 1.6 + 4 }),
  social: (y, label, bg, fg, stroke) => ({ svg: `<g id="버튼 ${esc(label)}">${R(P, y, IW, 52, { r: 12, fill: bg, stroke })}<circle cx="${P + 28}" cy="${y + 26}" r="9" fill="${fg}" opacity="0.85"/>${T(W / 2, y + 32, label, { size: 16, w: 700, color: fg, anchor: 'middle' })}</g>`, h: 62 }),
  fab: (y, label) => ({ svg: '', h: 0, fab: label }),
};

function header(s) {
  let svg = '', y = STATUS;
  if (s.header === 'none') return { svg, y: STATUS + 8 };
  if (s.back) {
    svg += `<g id="화면 머리">${R(0, y, W, 52, { fill: C.bg })}<path d="M${P + 10} ${y + 19} l-7 7 l7 7" fill="none" stroke="${C.text}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
    svg += T(P + 18, y + 32, s.back, { size: 15, w: 500, color: C.sub });
    svg += T(W / 2, y + 32, s.title, { size: 17, w: 700, anchor: 'middle', max: 200 });
    if (s.action) svg += T(W - P, y + 32, s.action, { size: 15, w: 700, color: C.green, anchor: 'end' });
    svg += `</g>`;
    return { svg, y: y + 56 };
  }
  svg += `<g id="화면 머리">`;
  if (s.clubLine !== false) svg += T(P, y + 22, '한강 테니스클럽 (예시)', { size: 13, w: 600, color: C.sub });
  svg += T(P, y + 54, s.title, { size: 26, w: 800 });
  if (s.action) svg += T(W - P, y + 50, s.action, { size: 15, w: 700, color: C.green, anchor: 'end' });
  svg += `</g>`;
  return { svg, y: y + 70 };
}

function renderScreen(s) {
  const hasTab = !!s.tab;
  const bottom = hasTab ? H - TABBAR : H - 20;
  const hd = header(s);
  let y = hd.y, body = '', fab = null;
  for (const [kind, ...args] of s.blocks) {
    if (!B[kind]) throw new Error(`${s.file}: 모르는 블록 ${kind}`);
    const r = B[kind](y, ...args);
    if (r.fab) fab = r.fab;
    body += r.svg; y += r.h;
  }
  const overflow = y > bottom;
  let fabSvg = '';
  if (fab) {
    const w = tw(fab, 15) + 48, fy = bottom - 68;
    fabSvg = `<g id="떠 있는 버튼 ${esc(fab)}"><rect x="${W - P - w}" y="${fy + 2}" width="${w}" height="52" rx="26" fill="#0F172A" opacity="0.15"/>${R(W - P - w, fy, w, 52, { r: 26, fill: C.green })}${T(W - P - w / 2, fy + 32, fab, { size: 15, w: 700, color: '#FFFFFF', anchor: 'middle' })}</g>`;
  }
  const name = s.file.split('/').pop();
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<title>${esc(name)}</title>
<desc>${esc(`Court · ${s.path} · 들어가는 법: ${s.via}`)}</desc>
<defs><clipPath id="본문영역"><rect x="0" y="${STATUS}" width="${W}" height="${bottom - STATUS}"/></clipPath></defs>
<g id="${esc(name)}">
${R(0, 0, W, H, { fill: s.dark ? C.ink : C.bg })}
<g id="본문" clip-path="url(#본문영역)">
${hd.svg}
${body}
</g>
${overflow ? `<rect x="0" y="${bottom - 28}" width="${W}" height="28" fill="${C.bg}" opacity="0.85"/>${T(W / 2, bottom - 10, '▼ 아래로 더 있음 (스크롤)', { size: 11, w: 600, color: C.faint, anchor: 'middle' })}` : ''}
${fabSvg}
${statusBar(s.dark)}
${hasTab ? tabBar(s.tab) : `<rect x="${W / 2 - 67}" y="${H - 13}" width="134" height="5" rx="2.5" fill="${s.dark ? '#FFFFFF' : C.text}"/>`}
</g>
</svg>
`;
}

/* ---------- 사이트맵 한 장 ---------- */
function sitemap() {
  const cols = []; // [{title, items:[s]}]
  for (const g of GROUPS) {
    if (g.children) cols.push({ top: g, title: '메인', num: g.num, items: SCREENS.filter((s) => s.group === g.num) });
    if (g.children) g.children.forEach((c) => cols.push({ top: g, title: c.title, num: c.num, items: SCREENS.filter((s) => s.group === c.num) }));
    else cols.push({ top: g, title: g.title, num: g.num, items: SCREENS.filter((s) => s.group === g.num) });
  }
  const colW = 290, gap = 20, boxH = 58, x0 = 40;
  const width = x0 * 2 + cols.length * colW + (cols.length - 1) * gap;
  const maxItems = Math.max(...cols.map((c) => c.items.length));
  const height = 330 + maxItems * (boxH + 10) + 60;
  let s = R(0, 0, width, height, { fill: C.bg });
  s += T(x0, 64, 'Court 화면 사이트맵', { size: 34, w: 800 }) + T(x0, 96, '탭 → 메뉴 묶음 → 화면 · 각 칸 아래 작은 글씨 = 그 화면으로 들어가는 버튼', { size: 16, w: 500, color: C.sub });
  // 루트
  s += R(x0, 124, 180, 44, { r: 12, fill: C.ink }) + T(x0 + 90, 152, 'Court 앱', { size: 16, w: 700, color: '#FFFFFF', anchor: 'middle' });
  const busY = 196;
  s += `<path d="M${x0 + 90} 168 V${busY} H${x0 + (cols.length - 1) * (colW + gap) + colW / 2}" fill="none" stroke="${C.faint}" stroke-width="1.5"/>`;
  // 상위(탭) 띠
  const tops = [];
  cols.forEach((c, i) => { const t = tops.find((tt) => tt.g === c.top); if (t) t.end = i; else tops.push({ g: c.top, start: i, end: i }); });
  tops.forEach((t) => {
    const x = x0 + t.start * (colW + gap), w = (t.end - t.start + 1) * colW + (t.end - t.start) * gap;
    s += `<path d="M${x + w / 2} ${busY} V214" stroke="${C.faint}" stroke-width="1.5"/>`;
    s += R(x, 214, w, 40, { r: 10, fill: C.green }) + T(x + w / 2, 240, `${t.g.num}_${t.g.title}${t.g.note ? ' · ' + t.g.note : ''}`, { size: 15, w: 700, color: '#FFFFFF', anchor: 'middle', max: w - 20 });
  });
  cols.forEach((c, i) => {
    const x = x0 + i * (colW + gap);
    let y = 268;
    if (c.top.children) { s += R(x, y, colW, 34, { r: 8, fill: C.greenSoft }) + T(x + 12, y + 23, `${c.num}_${c.title}`, { size: 14, w: 700, color: C.green, max: colW - 24 }); y += 44; }
    else y += 8;
    s += `<path d="M${x + 10} ${y - 8} V${y + (c.items.length - 1) * (boxH + 10) + boxH / 2}" stroke="${C.border}" stroke-width="2"/>`;
    c.items.forEach((it) => {
      s += `<path d="M${x + 10} ${y + boxH / 2} H${x + 20}" stroke="${C.border}" stroke-width="2"/>`;
      s += R(x + 20, y, colW - 20, boxH, { r: 10, fill: C.surface, stroke: C.border });
      s += T(x + 32, y + 24, `${it.id} ${it.name}`, { size: 13, w: 700, max: colW - 44 });
      s += T(x + 32, y + 44, `▸ ${it.via}`, { size: 11, w: 500, color: C.sub, max: colW - 44 });
      y += boxH + 10;
    });
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<title>00_사이트맵</title>
<g id="00_사이트맵">
${s}
</g>
</svg>
`;
}

/* ---------- INDEX.md ---------- */
function indexMd() {
  let md = `# Court 화면 SVG (피그마용)

- 화면 ${SCREENS.length}장 · 한 장 = 390×844 (휴대폰 한 화면) · 글꼴 **Noto Sans KR** · 글자는 외곽선이 아닌 글자 그대로
- 이름·날짜·금액은 전부 **예시 데이터**입니다.
- 화면이 한 장보다 길면 아래에 「▼ 아래로 더 있음」 표시를 두고 첫 화면 높이만 그렸습니다.
- 앱 코드 기준일: 2026-12-15. 다시 만들기: \`node design-export/_tools/gen.mjs\` (내용은 \`_tools/screens.mjs\`).
- 한 장짜리 전체 트리: [00_사이트맵.svg](00_사이트맵.svg)

## 내려받기 (GitHub에서 한 번에)

1. 저장소 페이지에서 브랜치를 \`claude/tennis-app-roadmap-review-oxol8b\` 로 바꿉니다.
2. 초록 **Code** 버튼 → **Download ZIP**. 압축을 풀고 \`tennis-match/design-export/\` 폴더만 쓰면 됩니다.
   - 이 폴더만 받고 싶으면: download-directory.github.io 에 \`tennis-match/design-export\` 폴더 주소를 붙여 넣으면 그 폴더만 ZIP으로 받습니다.

## 피그마에 넣는 순서

1. 컴퓨터에 **Noto Sans KR** 글꼴이 있는지 확인합니다 (피그마 웹은 구글 글꼴이라 바로 됩니다. 데스크톱 앱에서 글자가 다른 글꼴로 보이면 Google Fonts에서 설치).
2. 피그마 파일에서 탭(번호 폴더)마다 페이지를 하나씩 만듭니다. 예: \`00_시작\`, \`01_홈\` … \`05_더보기\`.
3. 탐색기/Finder에서 그 폴더의 SVG 파일들을 **한꺼번에 선택해 캔버스로 끌어다 놓습니다**. 파일마다 프레임 하나가 생기고, 이름이 파일명(번호_화면명)으로 붙습니다.
4. 프레임들이 겹쳐 들어오면 모두 선택 → 오른쪽 패널 **Tidy up**(정렬) 으로 번호 순서대로 늘어놓습니다.
5. \`00_사이트맵.svg\` 는 맨 앞 페이지에 따로 넣습니다.
6. 글자는 더블클릭하면 바로 고칠 수 있습니다. 아이콘은 단순 도형이니 피그마의 아이콘 컴포넌트로 바꿔 끼우면 됩니다.

## 전체 화면 트리

탭(하단 탭바) → 메뉴 묶음 → 화면. 괄호 안은 **그 화면으로 들어가는 버튼**입니다.

`;
  for (const g of GROUPS) {
    md += `### ${g.num}_${g.title}${g.note ? ` — ${g.note}` : ''}\n\n`;
    const line = (s) => `- \`${s.file}\` — **${s.name}** (${s.via})${s.perm ? ` · 보이는 사람: ${s.perm}` : ''}\n`;
    if (g.children) {
      SCREENS.filter((s) => s.group === g.num).forEach((s) => { md += line(s); });
      g.children.forEach((c) => {
        md += `- **${c.num}_${c.title}**${c.note ? ` (${c.note})` : ''}\n`;
        SCREENS.filter((s) => s.group === c.num).forEach((s) => { md += '  ' + line(s); });
      });
    } else SCREENS.filter((s) => s.group === g.num).forEach((s) => { md += line(s); });
    md += '\n';
  }
  md += `## 앱 코드와의 대응

| 화면 파일 | 앱 코드 |
|---|---|
${SCREENS.map((s) => `| ${s.id} ${s.name} | \`${s.src}\` |`).join('\n')}
`;
  return md;
}

/* ---------- 쓰기 ---------- */
for (const d of readdirSync(OUT)) if (/^\d\d_/.test(d)) rmSync(join(OUT, d), { recursive: true, force: true });
for (const s of SCREENS) {
  const p = join(OUT, s.file);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, renderScreen(s));
}
writeFileSync(join(OUT, '00_사이트맵.svg'), sitemap());
writeFileSync(join(OUT, 'INDEX.md'), indexMd());
console.log(`화면 ${SCREENS.length}장 + 사이트맵 + INDEX.md 생성 → ${OUT}`);
