/* ============================================================
   모임(정기 모임 포함) 대진표 웹 공유 (2027-01-02, 앱 주인)

   대회의 외부 공개와 같은 페이지·같은 모양으로 본다: /live?c=클럽&m=모임
   (web/live.html — 가로 코트 · 세로 타임 대진표, 내 경기 찾기, 진행 막대).
   앱 대진 화면의 「외부 공개 링크」(대회와 같은 카드)를 켜면 publicView:true.
   서버 함수 liveTournament(/api/live?c=&m=)가 이 파일의 meetingLiveView 로 고른 것만 돌려준다.
   모양은 대회 팀 대항(shared/teamLive.js 의 kind 'teams')과 같은 rounds/matches — 팀·순위만 없다.

   ⚠️ 내보내는 것: 모임 날짜·시간·장소·제목, 타임별 시각, 코트 이름, 선수 이름, 점수, 참석 인원 수.
      회원 id·전화·참석 명단(불참·미응답)·회비는 내보내지 않는다.
   ⚠️ 서버에서도 쓴다(functions/shared 로 복사) — 상대 경로 가져오기에는 .js 를 붙인다.
   ============================================================ */
import { roundTimes } from './schedule.js';
import { courtLabel } from './courtNames.js';

/** 이 모임 대진표를 웹으로 볼 주소 */
export const meetingLiveUrl = (projectId, clubId, meetingId) =>
  `https://${projectId}.web.app/live?c=${encodeURIComponent(clubId)}&m=${encodeURIComponent(meetingId)}`;

/** 대진에 나온 회원 id(게스트 g:… 는 뺀다) — 서버가 이름만 읽어 오는 데 쓴다 */
export function memberIdsInMatches(matches = []) {
  const ids = new Set();
  (matches || []).forEach((m) => [...(m?.teamA || []), ...(m?.teamB || [])].forEach((id) => {
    if (id && !String(id).startsWith('g:')) ids.add(String(id));
  }));
  return [...ids];
}

/**
 * 웹에 보낼 모임 대진표.
 * @param meeting 모임 문서
 * @param names   { [회원 id]: 이름 } — 대진에 나온 회원만
 * @param opts    { club, venue, roundMinutes }
 */
export function meetingLiveView(meeting, names = {}, opts = {}) {
  const mt = meeting || {};
  const guestName = {};
  (mt.guests || []).forEach((g) => {
    const key = g?.uid || g?.name;
    if (key) guestName[key] = String(g.name || '게스트');
  });
  const nameOf = (id) => {
    const s = String(id || '');
    if (s.startsWith('g:')) return `${guestName[s.slice(2)] || s.slice(2) || '게스트'}(G)`;
    return String(names[s] || '?');
  };
  const venue = opts.venue || null;
  const times = roundTimes(
    venue ? { ...venue, startTime: mt.time || venue.startTime } : { startTime: mt.time, roundMinutes: Number(opts.roundMinutes) || 40 },
    Number(mt.rounds) || undefined,
  );
  const timeOf = Object.fromEntries(times.map((t) => [t.round, t]));

  const byRound = new Map();
  const types = {};
  (mt.matches || []).forEach((m) => {
    if (!m) return;
    const r = Number(m.round) || 1;
    if (!byRound.has(r)) byRound.set(r, []);
    const sc = m.score && Number.isFinite(Number(m.score.a)) && Number.isFinite(Number(m.score.b))
      ? { a: Number(m.score.a), b: Number(m.score.b), ...(m.score.tb ? { tb: { a: Number(m.score.tb.a), b: Number(m.score.tb.b) } } : {}) }
      : null;
    const type = String(m.type || '');
    if (type) types[type] = (types[type] || 0) + 1;
    byRound.get(r).push({
      c: Number(m.court) || 0,
      court: courtLabel(venue, m.court),
      type,
      a: (m.teamA || []).map(nameOf).join('·'),
      b: (m.teamB || []).map(nameOf).join('·'),
      score: sc,
    });
  });
  const rounds = [...byRound.keys()].sort((x, y) => x - y).map((r) => ({
    round: r,
    time: timeOf[r]?.start || '',
    end: timeOf[r]?.end || '',
    matches: byRound.get(r).sort((x, y) => x.c - y.c),
  }));

  const going = Object.values(mt.rsvp || {}).filter((v) => v === 'yes').length + (mt.guests || []).length;
  const total = rounds.reduce((n, r) => n + r.matches.length, 0);
  const done = rounds.reduce((n, r) => n + r.matches.filter((g) => g.score).length, 0);
  const lastRound = rounds.reduce((n, r) => (r.matches.some((g) => g.score) ? r.round : n), 0);
  return {
    kind: 'meeting',
    club: String(opts.club || ''),
    name: String(mt.title || '').trim() || (mt.recurring ? '정기 모임' : '모임'),
    date: String(mt.date || ''),
    time: String(mt.time || ''),
    endTime: String(mt.endTime || ''),
    place: String(venue?.name || mt.place || ''),
    canceled: !!mt.canceled,
    going,
    done,
    total,
    types,
    progress: { done, total, lastRound },
    teams: [],
    standings: [],
    rounds,
  };
}
