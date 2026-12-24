/* ============================================================
   모임 종류 · 정원 · 대기자 — 서버 사본 (2026-12-24)

   src/lib/meetingKind.js 의 판단을 서버(Cloud Functions)가 쓰려고 옮긴 것.
   서버는 CommonJS 라 앱 파일을 그대로 불러올 수 없다. 두 파일이 같은 답을 내는지는
   scripts/test-meetingkind.mjs 가 같은 입력으로 비교한다 — 한쪽만 고치면 검사가 깨진다.
   ============================================================ */
const KINDS = ['tennis', 'dinner', 'general'];
const KIND_LABEL = { tennis: '테니스', dinner: '회식', general: '일반 모임' };
const KIND_ICON = { tennis: '🎾', dinner: '🍻', general: '📌' };

const kindOf = (m) => (KINDS.includes(m && m.kind) ? m.kind : 'tennis');
const isTennis = (m) => kindOf(m) === 'tennis';

const capOf = (m) => {
  const n = Math.round(Number(m && m.capacity));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const WAIT = 'wait@';
const isWaitValue = (v) => typeof v === 'string' && v.startsWith(WAIT);
const waitAt = (v) => (isWaitValue(v) ? Number(v.slice(WAIT.length)) || 0 : null);

function effectiveState(meeting) {
  const rsvp = (meeting && meeting.rsvp) || {};
  const cap = capOf(meeting);
  const guests = ((meeting && meeting.guests) || []).length;
  const yes = []; const no = []; const waits = [];
  Object.keys(rsvp).forEach((id) => {
    const v = rsvp[id];
    if (v === 'yes') yes.push(id);
    else if (v === 'no') no.push(id);
    else if (isWaitValue(v)) waits.push({ id, at: waitAt(v) });
  });
  waits.sort((a, b) => a.at - b.at || String(a.id).localeCompare(String(b.id)));
  const taken = yes.length + guests;
  const room = cap == null ? waits.length : Math.max(0, cap - taken);
  const promoted = waits.slice(0, room).map((w) => w.id);
  const waiting = waits.slice(room);
  const going = taken + promoted.length;
  return {
    cap, yes, no, promoted, waiting, going,
    free: cap == null ? null : Math.max(0, cap - going),
    full: cap != null && going >= cap,
  };
}

/** 저장값에 반영할 승격 — 서버는 전부 바꿀 수 있다 */
function promotionPatch(meeting) {
  const out = {};
  effectiveState(meeting).promoted.forEach((id) => { out[id] = 'yes'; });
  return out;
}

/** 대기 → 참석으로 바뀐 사람(직전·직후 저장값 비교) — 이 사람들에게 알림 */
function promotedBetween(before, after) {
  const b = (before && before.rsvp) || {};
  const a = (after && after.rsvp) || {};
  return Object.keys(a).filter((id) => a[id] === 'yes' && isWaitValue(b[id]));
}

/** 새 모임 알림 문구 */
function newMeetingText(mt) {
  const k = kindOf(mt);
  if (k === 'tennis') {
    return { title: '📅 새 모임 등록', body: `${mt.date} ${mt.time || ''} · ${mt.place || ''} — 참석 여부를 알려주세요!` };
  }
  const name = String(mt.title || '').trim() || KIND_LABEL[k];
  return {
    title: `${KIND_ICON[k]} 새 ${KIND_LABEL[k]}`,
    body: `${name} · ${mt.date} ${mt.time || ''}${mt.place ? ` · ${mt.place}` : ''} — 참석 여부를 알려주세요!`,
  };
}

module.exports = {
  KINDS, kindOf, isTennis, capOf, isWaitValue, waitAt, effectiveState, promotionPatch, promotedBetween,
  newMeetingText, KIND_LABEL, KIND_ICON,
};
