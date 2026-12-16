/* ============================================================
   원포인트 — 화면 밖에서 판단하는 것들 (선반·검색·시작 시각)

   화면(src/components/onepoint/)은 그리기만 하고, "무엇을 어느 순서로
   보여 줄지"는 전부 여기서 정한다. 그래야 scripts/test-onepoint.mjs 가
   휴대폰 없이 검사할 수 있다.

   ⚠️ 예전 영상(새 필드가 없는 것)도 똑같이 보여야 한다.
      videoId·level·pinned 는 모두 없을 수 있다. 없으면 읽을 때 계산하거나
      없는 대로 둔다.
   ============================================================ */
import { TIP_CATEGORIES } from './constants.js';

export const CATEGORIES = TIP_CATEGORIES;

export const NEWEST_COUNT = 6;
export const SHELF_MAX = 10;
export const RECENT_MAX = 5;

/** 「영역별로 보기」 칸의 그림(Ionicons 이름) — scripts/test-onepoint.mjs 가 실제로 있는 이름인지 본다 */
export const CATEGORY_ICON = {
  포핸드: 'arrow-redo-outline',
  백핸드: 'arrow-undo-outline',
  발리: 'grid-outline',
  서브: 'body-outline',
  스매시: 'flash-outline',
  풋워크: 'footsteps-outline',
  전술: 'easel-outline',
  기타: 'ellipsis-horizontal-circle-outline',
};

/** 수준 — 저장은 영어 키, 화면은 한글 */
export const LEVELS = [
  { key: 'beginner', label: '입문' },
  { key: 'intermediate', label: '중급' },
  { key: 'advanced', label: '상급' },
];
export const levelLabel = (k) => (LEVELS.find((l) => l.key === k) || {}).label || '';

/* React Native 의 URL 구현은 searchParams 가 빠져 있을 수 있어 정규식으로 읽는다. */
const YT_ID = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/;

export const parseYouTubeId = (url) => {
  const m = String(url || '').trim().match(YT_ID);
  return m ? m[1] : null;
};

export const thumbUrl = (id) => (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null);

/** 저장된 videoId 가 없으면(예전 영상) 주소에서 계산 */
export const videoIdOf = (v) => (v && v.videoId) || parseYouTubeId(v && v.url);

/** 제목을 채워 줄 oEmbed 주소. API 키가 필요 없다. */
export const oembedUrl = (url) =>
  `https://www.youtube.com/oembed?url=${encodeURIComponent(String(url || '').trim())}&format=json`;

/* ---------------- 저작권 표기 · 원본 정보 (2026-12-16) ----------------
   제목·채널명·썸네일은 서버(onepoint 문서)에 **적지 않는다**. 화면에 그릴 때마다
   유튜브 oEmbed 로 원본을 받아 쓴다 — 원저작자가 제목을 바꾸면 그대로 따라간다.
   예전에 적어 둔 title 은 oEmbed 를 못 받을 때(삽입 금지·네트워크)만 대신 쓴다. */

export const SOURCE_NAME = 'YouTube';
/** "출처: 지스타테니스 (YouTube)" — 채널명을 아직 못 받았으면 "출처: YouTube" */
export const sourceLabel = (channel) =>
  (String(channel || '').trim() ? `출처: ${String(channel).trim()} (${SOURCE_NAME})` : `출처: ${SOURCE_NAME}`);

/** 원포인트 첫 화면 맨 아래 고지 */
export const ONEPOINT_NOTICE =
  '본 메뉴의 영상은 YouTube에 공개된 공식 채널의 콘텐츠를 YouTube 공식 플레이어(API)로 연결하여 무료로 제공합니다. '
  + '모든 영상의 저작권 및 관련 권리는 각 원저작자(채널)에 있으며, 본 앱은 해당 크리에이터와의 공식 제휴·협찬 관계를 의미하지 않습니다. '
  + '권리자 본인의 게시 중단 요청 시 즉시 비공개 처리합니다.';

/** 재생 화면 맨 아래 한 줄 */
export const detailNotice = (channel) =>
  `${sourceLabel(channel)} · 본 영상은 YouTube 공식 플레이어로 제공되며, 모든 권리는 원저작자에게 있습니다.`;

/** 게시 중단 요청 메일 — 받는 주소는 이용약관 「문의」의 이메일(legalText.js contactEmail) */
export function takedownMailto(email, v, channel) {
  if (!email || !v) return null;
  const id = videoIdOf(v) || '';
  const subject = `[Court 원포인트] 게시 중단 요청 (${id})`;
  const body = [
    '권리자 확인 후 지체 없이 비공개 처리합니다. 아래를 적어 보내 주세요.',
    '',
    `영상: https://youtu.be/${id}`,
    `채널: ${channel || ''}`,
    '권리자(채널) 이름:',
    '요청하시는 분과 채널의 관계:',
    '연락처:',
  ].join('\n');
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * 화면에 그릴 영상 — 문서 + oEmbed 원본 정보.
 * @param meta  { title, channel, width, height } 또는 없음
 */
export function withMeta(v, meta) {
  const m = meta || {};
  return {
    ...v,
    title: String(m.title || v.title || '').trim() || 'YouTube 영상',
    channel: m.channel || '',
    vertical: isVertical(v, m),
  };
}

/** 세로 영상(쇼츠)인가 — 주소가 /shorts/ 이거나 oEmbed 가 세로 크기를 줄 때 */
export function isVertical(v, meta) {
  if (/youtube\.com\/shorts\//.test(String((v && v.url) || ''))) return true;
  const w = Number(meta && meta.width);
  const h = Number(meta && meta.height);
  return w > 0 && h > w;
}

/** 플레이어 칸 크기 — 가로 16:9, 세로(쇼츠) 9:16. 세로는 화면 높이의 maxH 비율을 넘지 않게 좁힌다 */
export function playerBox(screenW, screenH, vertical, { maxWidth = 900, maxH = 0.62 } = {}) {
  const w = Math.round(Math.min(screenW, maxWidth));
  if (!vertical) return { width: w, height: Math.round((w * 9) / 16) };
  const h = Math.min(Math.round((w * 16) / 9), Math.round(screenH * maxH));
  return { width: Math.round((h * 9) / 16), height: h };
}

/** 회원에게 보이는 영상 — 운영자가 비공개로 돌린 것은 앱 관리자에게만 */
export const visibleTo = (videos, isAppAdmin) =>
  (videos || []).filter((v) => isAppAdmin || !v.hidden);

/**
 * 메모나 주소에서 시작 시각(초)을 찾는다.
 * "3분부터", "1분 30초부터", "3:00", "?t=90", "t=1m30s"
 */
export function parseStartAt(note, url) {
  if (url) {
    const t = String(url).match(/[?&](?:t|start)=(?:(\d+)m)?(\d+)s?\b/);
    if (t) return (t[1] ? +t[1] * 60 : 0) + +t[2];
  }
  if (!note) return null;
  const s = String(note);
  const mmss = s.match(/(\d{1,2}):([0-5]\d)/);
  if (mmss) return +mmss[1] * 60 + +mmss[2];
  const ko = s.match(/(\d{1,2})\s*분(?:\s*(\d{1,2})\s*초)?\s*(?:부터|~|에서)/);
  if (ko) return +ko[1] * 60 + (ko[2] ? +ko[2] : 0);
  const sec = s.match(/(\d{1,3})\s*초\s*(?:부터|~)/);
  if (sec) return +sec[1];
  return null;
}

export const formatClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const formatStart = (s) => `${formatClock(s)}부터 보기`;

/** 목록에 없는 영역으로 적힌 옛 영상은 [기타]로 본다 — 안 그러면 어디서도 안 보인다 */
export const catOf = (v) => (CATEGORIES.includes(v && v.category) ? v.category : '기타');

/**
 * 등록 시각(밀리초).
 * ⚠️ 방금 올린 영상은 서버 시각이 아직 안 와서 비어 있다(null). 그걸
 *    0 으로 보면 방금 올린 게 맨 뒤로 간다. 가장 새것으로 본다.
 */
export function ms(t) {
  if (t == null) return Number.MAX_SAFE_INTEGER;
  if (typeof t === 'number') return t;
  if (typeof t.toMillis === 'function') return t.toMillis();
  if (typeof t.seconds === 'number') return t.seconds * 1000;
  const p = Date.parse(t);
  return Number.isNaN(p) ? 0 : p;
}

const byNew = (a, b) => ms(b.createdAt) - ms(a.createdAt);
export const byPinnedThenNew = (a, b) =>
  Number(!!b.pinned) - Number(!!a.pinned) || byNew(a, b);

/** 한 영역의 영상 — 추천 먼저, 그다음 최신 */
export const inCategory = (videos, c) =>
  (videos || []).filter((v) => catOf(v) === c).sort(byPinnedThenNew);

/** 영상이 있는 영역과 개수, 영역 순서대로 */
export function categoryCounts(videos) {
  return CATEGORIES
    .map((c) => ({ category: c, count: (videos || []).filter((v) => catOf(v) === c).length }))
    .filter((x) => x.count > 0);
}

/**
 * 첫 화면을 어떻게 그릴지.
 *   empty    영상 0개
 *   shelves  1개 이상 — 새로 올라온 영상 / 저장한 영상 / 영역별 선반
 *
 * 예전 명세는 5개 이하면 줄 목록으로 바꿨는데, 실제로 영상이 적은 첫
 * 단계에서 시안과 전혀 다른 화면이 나와 버렸다(앱 주인이 "시안과 너무
 * 다르다"). 개수와 상관없이 늘 같은 선반 화면을 쓴다.
 *
 * 「새로 올라온 영상」은 영상이 있는 영역이 두 개 이상일 때만 둔다.
 * 영역이 하나뿐이면 그 영역 선반과 똑같은 줄이 두 번 나온다.
 */
export function buildShelves(videos, savedIds = new Set()) {
  const all = videos || [];
  if (all.length === 0) return { mode: 'empty' };

  const saved = all.filter((v) => savedIds.has(v.id)).sort(byPinnedThenNew);
  const byCategory = CATEGORIES
    .map((c) => {
      const items = inCategory(all, c);
      return { category: c, count: items.length, items: items.slice(0, SHELF_MAX) };
    })
    .filter((s) => s.count > 0);
  const newest = byCategory.length >= 2 ? [...all].sort(byNew).slice(0, NEWEST_COUNT) : [];
  return { mode: 'shelves', newest, saved, byCategory };
}

/**
 * 이 영상을 고치거나 지울 수 있나 — **앱 관리자만**(2026-12-16 수익화 정리, 규칙과 같다).
 * 예전엔 승인된 코치가 자기 영상을 올리고 고쳤다. 코치에게 원포인트 노출 대가를 받지
 * 않기로 하면서 원포인트는 운영자가 고른 무료 영상만 싣는다. 예전에 코치가 올린 영상은
 * 그대로 두되(무료 편집 게재) 코치도 더는 고치지 못한다.
 */
export function canManage(v, { me, isAppAdmin }) {
  if (!v || !me) return false;
  return !!isAppAdmin;
}
export const canPin = ({ isAppAdmin }) => !!isAppAdmin;
/** 비공개 처리(권리자 요청 등) — 앱 관리자만 */
export const canHide = ({ isAppAdmin }) => !!isAppAdmin;
export const canUpload = ({ isAppAdmin }) => !!isAppAdmin;

/**
 * 예전 자리(클럽별 tips)에서 옮길 영상.
 * 이미 같은 영상이 앱 전체에 있으면 옮기지 않고 지우기만 한다.
 * @returns {{ copy: [...], drop: [...] }}
 */
export function legacyMoves(legacy, current) {
  const have = new Set((current || []).map(videoIdOf).filter(Boolean));
  const copy = [];
  const drop = [];
  (legacy || []).forEach((t) => {
    const id = videoIdOf(t);
    if (!id || have.has(id)) { drop.push(t); return; }
    have.add(id);
    copy.push(t);
  });
  return { copy, drop };
}

/* 띄어쓰기·대소문자 무시 — "스플릿 스텝" = "스플릿스텝" */
export const norm = (s = '') => String(s || '').toLowerCase().replace(/\s+/g, '');

/** 제목(3) > 메모(2) > 영역(1) 순으로 점수를 매겨 찾는다 */
export function searchVideos(videos, q) {
  const k = norm(q);
  if (!k) return [];
  return (videos || [])
    .map((v) => ({
      v,
      score: (norm(v.title).includes(k) ? 3 : 0)
        + (norm(v.note).includes(k) ? 2 : 0)
        + (norm(catOf(v)).includes(k) ? 1 : 0)
        + (norm(v.channel).includes(k) ? 1 : 0),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || byPinnedThenNew(a.v, b.v))
    .map((x) => x.v);
}

/**
 * 찾은 글자를 강조할 조각들.
 * ⚠️ 원문에 대소문자만 무시하고 그대로 들어 있을 때만 강조한다.
 *    띄어쓰기가 달라 찾아진 경우(스플릿스텝 → 스플릿 스텝)는 강조 없이
 *    보여 준다 — 어디를 칠할지 억지로 맞추면 엉뚱한 곳이 칠해진다.
 */
export function highlightParts(text, q) {
  const src = String(text || '');
  const key = String(q || '').trim().toLowerCase();
  if (!key) return [{ text: src, hit: false }];
  const low = src.toLowerCase();
  const out = [];
  let i = 0;
  for (;;) {
    const j = low.indexOf(key, i);
    if (j < 0) break;
    if (j > i) out.push({ text: src.slice(i, j), hit: false });
    out.push({ text: src.slice(j, j + key.length), hit: true });
    i = j + key.length;
  }
  if (i < src.length) out.push({ text: src.slice(i), hit: false });
  return out.length ? out : [{ text: src, hit: false }];
}

/** 최근 찾은 말 — 맨 앞에 넣고, 겹치면 하나만, 5개까지 */
export function addRecent(list, q) {
  const w = String(q || '').trim();
  if (!w) return list || [];
  return [w, ...(list || []).filter((x) => norm(x) !== norm(w))].slice(0, RECENT_MAX);
}

/**
 * 결과가 없을 때 눌러 볼 말.
 * 검색어에 영역 이름이 들어 있으면 그 영역을 먼저(영상이 있을 때만),
 * 그다음 최근 찾은 말 3개까지.
 */
export function suggestionsFor(q, videos, recent) {
  const k = norm(q);
  const cats = categoryCounts(videos)
    .filter((c) => k && k.includes(norm(c.category)))
    .map((c) => ({ kind: 'category', category: c.category, count: c.count }));
  const words = (recent || [])
    .filter((w) => norm(w) !== k)
    .slice(0, 3)
    .map((w) => ({ kind: 'word', word: w }));
  return [...cats, ...words];
}

/**
 * 재생 화면의 "다음 영상".
 * 같은 영역을 추천→최신 순으로 놓고 지금 영상 바로 다음 것. 끝이면 첫 영상,
 * 그게 지금 영상이면 없음. `others` = 같은 영역의 다른 영상 수.
 */
export function nextInCategory(videos, current) {
  if (!current) return { next: null, others: 0 };
  const list = inCategory(videos, catOf(current));
  const i = list.findIndex((v) => v.id === current.id);
  let next = i >= 0 ? list[i + 1] : list[0];
  if (!next) next = list[0];
  if (next && next.id === current.id) next = null;
  return { next: next || null, others: Math.max(0, list.filter((v) => v.id !== current.id).length) };
}

/**
 * 등록 시트 검사.
 * @returns {{ videoId, urlError, dup, ok }}
 *   urlError  주소가 적혔는데 유튜브 주소가 아님
 *   dup       같은 영상이 이미 있음(수정 중인 자기 자신은 빼고) → 그 영상
 */
export function checkDraft(draft, videos, editingId = null) {
  const url = String((draft && draft.url) || '').trim();
  const videoId = parseYouTubeId(url);
  const urlError = !!url && !videoId;
  const dup = videoId
    ? (videos || []).find((v) => v.id !== editingId && videoIdOf(v) === videoId) || null
    : null;
  const ok = !!videoId && !dup && CATEGORIES.includes(draft && draft.category);
  return { videoId, urlError, dup, ok };
}

/** 저장할 문서. 비어 있는 선택 항목은 아예 적지 않는다(예전 영상과 모양을 맞춤).
    ⚠️ 제목은 적지 않는다 — 원본 제목을 화면에서 oEmbed 로 받아 쓴다(위 「저작권 표기」). */
export function tipDoc(draft, videoId) {
  const out = {
    category: draft.category,
    url: String(draft.url || '').trim(),
    note: String(draft.note || '').trim(),
    videoId,
    pinned: !!draft.pinned,
  };
  if (LEVELS.some((l) => l.key === draft.level)) out.level = draft.level;
  return out;
}

/** 화면 읽기 프로그램이 읽을 한 줄 — "제목, 채널, 영역, 수준, 봤어요" */
export function a11yLabel(v, watched) {
  return [v.title, v.channel ? sourceLabel(v.channel) : '', catOf(v), levelLabel(v.level), watched ? '봤어요' : '']
    .filter(Boolean).join(', ');
}

export default {
  CATEGORIES, LEVELS, levelLabel, parseYouTubeId, thumbUrl, videoIdOf, oembedUrl,
  parseStartAt, formatClock, formatStart, catOf, ms, byPinnedThenNew, inCategory,
  categoryCounts, buildShelves, norm, searchVideos, highlightParts, addRecent,
  suggestionsFor, nextInCategory, checkDraft, tipDoc, a11yLabel, canManage, canPin, canUpload, legacyMoves,
  sourceLabel, ONEPOINT_NOTICE, detailNotice, takedownMailto, withMeta, isVertical, playerBox, visibleTo, canHide,
};
