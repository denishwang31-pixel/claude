/* ============================================================
   모임 종류 · 정원 · 대기자 (2026-12-24)

   ── 모임 종류 ──
     tennis  테니스(기본) — 면수·타임·점수·대진·랭킹·출석률·게스트·우천 알림 전부
     dinner  회식         — 제목·일시·장소·1인 예상 금액·정원·메모만
     general 일반 모임     — 회식과 같은 칸
     kind 가 없는 예전 모임은 전부 테니스다(kindOf).
     테니스가 아닌 모임도 참석 투표·투표 요청·새 모임 알림은 그대로 쓴다.
     코트장을 고르지 않은 모임은 클럽 전체가 투표 대상이다(scheduleView.membersForMeeting 이 이미 그렇다).

   ── 정원과 대기자 ──
     정원(capacity)이 비어 있으면 무제한. 테니스는 「면수 × 4」를 제안만 한다(자동으로 넣지 않는다).

     저장: 참석 투표 값(rsvp[회원])에 그대로 담는다 — 'yes' / 'no' / 'wait@<누른 시각 ms>'.
       왜 따로 칸을 안 만들었나: 보안 규칙상 일반 회원은 rsvp·rsvpBy 의 **자기 칸만** 쓸 수 있다.
       대기 순번용 칸을 새로 만들면 규칙을 바꿔 서버에 배포해야 하는데, 테스터가 쓰는 중이라
       이번엔 규칙을 건드리지 않는다. 대기 시각을 값에 넣으면 자기 칸만으로 순번이 정해진다.

     세부 규칙(앱 주인이 맡긴 판단)
       1) [참석]을 누를 때 참석자(본인 제외)가 정원보다 적으면 바로 참석, 꽉 찼으면 대기(누른 시각 순).
       2) 참석자가 취소해 자리가 나면 대기 1번부터 자동으로 참석으로 올라간다(승격).
          · 누가 따로 누르지 않아도 화면에는 바로 「참석 확정」으로 보인다(effectiveState — 계산).
          · 저장값은 운영진 앱이나 본인 앱이 열릴 때, 그리고 서버 함수가 'yes' 로 바꿔 적는다.
          · 승격된 사람과 운영진에게 알림을 보내는 것은 서버 함수(functions/index.js onMeetingUpdated) —
            서버 배포 전에는 화면 표시만 되고 알림은 안 간다.
       3) 대기 중에 [불참]을 누르면 대기에서 빠진다. 다시 [참석]을 누르면 맨 뒤로 선다.
       4) 운영진이 이름을 눌러 「참석」으로 바꾸는 것은 정원을 넘겨도 허용한다(현장 판단).
       5) 정원을 늘리면 늘어난 만큼 대기자가 순서대로 올라가고, 줄여도 이미 참석인 사람은 내리지 않는다.
       6) 게스트도 정원에 센다(대진에 들어가는 사람 수가 곧 코트 수용 인원이라서).
   ============================================================ */

export const KIND = { TENNIS: 'tennis', DINNER: 'dinner', GENERAL: 'general' };

export const MEETING_KINDS = [
  { key: KIND.TENNIS, label: '테니스', icon: '🎾', color: '#0E6B4F', bg: '#E8F8F2' },
  { key: KIND.DINNER, label: '회식', icon: '🍻', color: '#B45309', bg: '#FFFBEB' },
  { key: KIND.GENERAL, label: '일반 모임', icon: '📌', color: '#2563EB', bg: '#EFF6FF' },
];

/** kind 가 없거나 모르는 값이면 테니스 */
export const kindOf = (m) => (MEETING_KINDS.some((k) => k.key === m?.kind) ? m.kind : KIND.TENNIS);
export const isTennis = (m) => kindOf(m) === KIND.TENNIS;
export const kindInfo = (m) => MEETING_KINDS.find((k) => k.key === kindOf(m)) || MEETING_KINDS[0];

/** 테니스만 — 대진·랭킹·출석률·게스트 부족·우천 알림이 쓰는 목록 */
export const tennisOnly = (list) => (list || []).filter(isTennis);

/** 테니스 정원 제안 — 면수 × 4 */
export const suggestCapacity = (courts) => {
  const n = Math.round(Number(courts) || 0);
  return n > 0 ? n * 4 : null;
};

/** 정원 — 비었거나 0 이하면 무제한(null) */
export const capOf = (m) => {
  const n = Math.round(Number(m?.capacity));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/* ---------- 대기 값 ---------- */
const WAIT = 'wait@';
export const waitValue = (ms) => `${WAIT}${Math.round(Number(ms) || 0)}`;
export const isWaitValue = (v) => typeof v === 'string' && v.startsWith(WAIT);
export const waitAt = (v) => (isWaitValue(v) ? Number(v.slice(WAIT.length)) || 0 : null);

/**
 * 지금 이 모임의 참석·대기 상태(저장값 + 자동 승격 계산).
 * @returns {{
 *   cap: number|null, yes: string[], waiting: {id, at}[], promoted: string[],
 *   going: number, free: number|null, full: boolean, no: string[]
 * }}
 *   yes       저장값이 참석
 *   promoted  저장값은 대기지만 자리가 나서 참석으로 보는 사람(순서대로)
 *   waiting   아직 대기 중인 사람(순번 순)
 *   going     참석(게스트 포함) = yes + promoted + 게스트
 */
export function effectiveState(meeting) {
  const rsvp = meeting?.rsvp || {};
  const cap = capOf(meeting);
  const guests = (meeting?.guests || []).length;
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

/** 한 사람의 상태 — 'yes' | 'promoted' | 'wait' | 'no' | 'none', 대기면 순번(1부터) */
export function myStatus(meeting, id) {
  const st = effectiveState(meeting);
  if (st.yes.includes(id)) return { status: 'yes' };
  if (st.promoted.includes(id)) return { status: 'promoted' };
  const i = st.waiting.findIndex((w) => w.id === id);
  if (i >= 0) return { status: 'wait', order: i + 1, of: st.waiting.length };
  if (st.no.includes(id)) return { status: 'no' };
  return { status: 'none' };
}

/** 참석으로 셀 사람인가(저장 참석 + 자동 승격) */
export const isGoing = (meeting, id) => {
  const s = myStatus(meeting, id).status;
  return s === 'yes' || s === 'promoted';
};

/**
 * 회원이 [참석]을 눌렀을 때 저장할 값.
 * 이미 참석(또는 승격)이면 'yes', 자리가 있으면 'yes', 꽉 찼으면 대기(지금 시각).
 * 이미 대기 중이면 순번을 지키려고 원래 값을 그대로 둔다.
 */
export function joinValue(meeting, id, now = Date.now()) {
  const cur = meeting?.rsvp?.[id];
  if (cur === 'yes') return 'yes';
  const st = effectiveState(meeting);
  if (st.promoted.includes(id)) return 'yes';
  if (isWaitValue(cur)) return cur;
  if (st.cap == null) return 'yes';
  /* 대기자가 이미 있으면 새로 온 사람은 그 뒤 — 빈자리가 있어도 대기자가 먼저 */
  if (st.waiting.length === 0 && st.going < st.cap) return 'yes';
  return waitValue(now);
}

/**
 * 자동 승격을 저장값에 반영할 쓰기.
 * @param who  'admin'(전부 바꿀 수 있음) | 회원 id(자기 것만 — 규칙상 남의 칸은 못 씀)
 * @returns {{ [memberId]: 'yes' }}  비어 있으면 쓸 것 없음
 */
export function promotionPatch(meeting, who) {
  const { promoted } = effectiveState(meeting);
  const ids = who === 'admin' ? promoted : promoted.filter((id) => id === who);
  const out = {};
  ids.forEach((id) => { out[id] = 'yes'; });
  return out;
}

/* ---------- 정산 만들기 ---------- */

/** 모임 뒤 정산 초안 — 참석자(승격 포함, 게스트 제외) 1/N. 총액은 1인 예상 금액 × 인원을 제안 */
export function settlementDraft(meeting, nameOfFn = () => '') {
  const st = effectiveState(meeting);
  const participants = [...st.yes, ...st.promoted];
  const per = Math.max(0, Math.round(Number(meeting?.costPerHead) || 0));
  const info = kindInfo(meeting);
  const title = String(meeting?.title || '').trim()
    || `${String(meeting?.date || '').slice(5).replace('-', '/')} ${info.label}`;
  return {
    title,
    category: kindOf(meeting) === KIND.DINNER ? '회식' : '기타',
    date: meeting?.date || '',
    splitMode: 'equal',
    total: per * participants.length,
    participants,
    names: participants.map((id) => nameOfFn(id) || ''),
    meetingId: meeting?.id || '',
  };
}

export default {
  KIND, MEETING_KINDS, kindOf, isTennis, kindInfo, tennisOnly, suggestCapacity, capOf,
  waitValue, isWaitValue, waitAt, effectiveState, myStatus, isGoing, joinValue, promotionPatch,
  settlementDraft,
};
