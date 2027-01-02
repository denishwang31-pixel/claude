/* ============================================================
   이전 모임·대회 불러오기 (2027-01-02, 앱 주인)

   일정에서 모임이나 대회를 새로 만들 때 예전 것을 골라 양식을 채운다.
   바꿀 것만 고쳐서 바로 등록하게 하려는 것이다.

   ⚠️ 날짜·참석·대진·점수는 가져오지 않는다. 가져오는 것은 "양식 칸"뿐이다.
      - 모임: 날짜는 비운다(지난 날짜로 잘못 등록하지 않게 — 사용자가 고른다).
      - 대회: 날짜는 오늘. 참가자는 지금도 클럽에 있는 회원만 다시 고른다.
   ============================================================ */

/** 같은 양식으로 보이는 것끼리 묶는 열쇠 — 매주 같은 정기 모임이 목록을 채우지 않게 */
const meetingKey = (m) => [
  m.kind || 'tennis', String(m.title || '').trim(), m.venueId || '', String(m.place || '').trim(),
  m.time || '', m.endTime || '', m.courts ?? '', m.rounds ?? '', m.audience || '', m.audienceVenueId || '',
].join('|');

/**
 * 불러오기 목록에 보일 예전 모임 — 최근 것부터, 같은 양식은 한 번만.
 * 취소된 모임은 뺀다(양식 자체가 틀렸을 수 있어서가 아니라, 고를 이유가 적다).
 */
export function recentMeetings(meetings = [], limit = 15) {
  const sorted = [...(meetings || [])]
    .filter((m) => m && m.date && !m.canceled)
    .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const seen = new Set();
  const out = [];
  for (const m of sorted) {
    const k = meetingKey(m);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * 예전 모임 → 모임 양식(schedule.jsx 의 nd). base 는 빈 양식(blank()).
 * 날짜는 비우고 반복은 끈다. 모집 대상은 코트장이 없어졌으면 클럽 전체로.
 */
export function meetingDraft(mt, base = {}, venues = []) {
  if (!mt) return { ...base };
  const has = (id) => !!id && (venues || []).some((v) => v.id === id);
  const venueOk = has(mt.venueId);
  /* 모집 대상 그룹 — 따로 고른 그룹, 없으면 모임 코트장. 없어진 그룹이면 클럽 전체로 */
  const groupId = mt.audienceVenueId || mt.venueId || null;
  const audience = mt.audience === 'club' || mt.audience === 'open'
    ? mt.audience
    : (has(groupId) ? 'venue' : 'club');
  const pick = (v, d) => (v === undefined || v === null || v === '' ? d : v);
  return {
    ...base,
    kind: mt.kind || base.kind,
    title: mt.title || '',
    costPerHead: mt.costPerHead ? String(mt.costPerHead) : '',
    capacity: Number(mt.capacity) > 0 ? String(mt.capacity) : '',
    memo: mt.memo || '',
    date: '',
    time: pick(mt.time, base.time),
    endTime: pick(mt.endTime, base.endTime),
    place: mt.place || '',
    courts: mt.courts != null ? String(mt.courts) : base.courts,
    rounds: mt.rounds != null ? String(mt.rounds) : base.rounds,
    venueId: venueOk ? mt.venueId : null,
    audience,
    audienceVenueId: audience === 'venue' ? groupId : null,
    surface: mt.surface || '',
    endScore: mt.endScore || base.endScore || 6,
    ranked: mt.ranked !== false,
    rsvpDeadlineDays: mt.rsvpDeadlineDays ?? null,
    repeat: 'none',
    until: '',
  };
}

/** 불러오기 목록 한 줄 — "12/28(토) 07:00 · 정기 모임 · 한강코트" */
export function meetingLine(mt, venues = [], kindLabel = {}) {
  const v = (venues || []).find((x) => x.id === mt.venueId);
  const what = String(mt.title || '').trim() || kindLabel[mt.kind || 'tennis'] || '모임';
  const where = v?.name || String(mt.place || '').trim();
  return [`${mt.date.slice(5).replace('-', '/')} ${mt.time || ''}`.trim(), what, where].filter(Boolean).join(' · ');
}

/** 불러오기 목록에 보일 예전 대회 — 최근 것부터(지운 대회는 뺀다) */
export function recentTournaments(tournaments = [], limit = 15) {
  return [...(tournaments || [])]
    .filter((t) => t && !t.deleted && !t.deletedAt)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, limit);
}

/**
 * 예전 대회 → 대회 개설 양식(TournamentScreen 의 CreateTournament 상태).
 * members 는 지금 클럽 회원 — 그 중에 있는 사람만 참가자로 다시 고른다.
 * 돌려주는 값: 양식 칸 + dropped(지금 명단에 없어 빠진 회원 수)
 */
export function tournamentDraft(t, members = []) {
  if (!t) return null;
  const alive = new Set((members || []).filter((m) => m && m.id && (!m.status || m.status === '활동')).map((m) => m.id));
  const guestIds = new Set((t.guests || []).map((g) => g.id));

  let ids = [];
  if (t.mode === 'skillGroups') ids = (t.skillGroups || []).flatMap((g) => g.memberIds || []);
  else ids = (t.roster || []).map((p) => p && p.id).filter((id) => id && !guestIds.has(id));
  ids = [...new Set(ids)];
  const kept = ids.filter((id) => alive.has(id));

  const rules = t.rules || {};
  const stage = t.stage === 'draw' || t.useGroupStage !== undefined
    ? (t.useGroupStage === false ? 'ko' : (rules.knockout === false || t.advancePerGroup === 0 ? 'group' : 'group_ko'))
    : 'group_ko';
  const bwCount = t.format === 'blue_white' && t.stage === 'league' ? 3 : 2;
  /* 대회 등급 — 다시 고른 사람 것만 */
  const keepIds = new Set([...kept, ...(t.guests || []).map((g) => g.id)]);
  const tgrades = Object.fromEntries(Object.entries(t.tgrades || {}).filter(([id]) => keepIds.has(id)));

  return {
    format: t.format || null,
    bwCount,
    name: String(t.name || ''),
    courts: String(Math.max(1, Number(t.courts) || 2)),
    busuLimit: t.busuLimit || '',
    stage,
    groupCount: String(rules.groupCount ?? 4),
    advance: String(rules.advance ?? t.advancePerGroup ?? 2),
    events: Array.isArray(t.events) && t.events.length ? t.events : ['OD'],
    picked: Object.fromEntries(kept.map((id) => [id, true])),
    guests: (t.guests || []).map((g) => ({ ...g })),
    tgrades,
    tgScheme: t.tgScheme || 'busu',
    useSkillGroups: t.mode === 'skillGroups',
    dropped: ids.length - kept.length,
  };
}
