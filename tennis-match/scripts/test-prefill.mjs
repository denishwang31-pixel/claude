/* 이전 모임·대회 불러오기 검사 (src/lib/prefill.js, 2027-01-02) — 이름은 예시(실제 회원 아님) */
import { recentMeetings, meetingDraft, meetingLine, recentTournaments, tournamentDraft } from '../src/lib/prefill.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('  ✗', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)}, 실제 ${JSON.stringify(a)}`);

console.log('[이전 모임 목록]');
const weekly = (date, extra = {}) => ({ id: `w${date}`, date, time: '07:00', endTime: '10:00', venueId: 'v1', place: '코트A', courts: 2, rounds: 4, ...extra });
const ms = [
  weekly('2026-12-20'), weekly('2026-12-27'), weekly('2027-01-03'),
  { id: 'd1', date: '2026-12-30', time: '19:00', kind: 'dinner', title: '송년 회식', place: '식당' },
  { id: 'c1', date: '2026-12-31', time: '07:00', canceled: true, title: '취소됨' },
  weekly('2026-12-28', { courts: 3 }),
];
eq(recentMeetings(ms).map((m) => m.id), ['w2027-01-03', 'd1', 'w2026-12-28'], '최근순 · 같은 양식은 한 번 · 취소 모임 제외');
eq(recentMeetings(ms, 1).length, 1, '개수 제한');

console.log('[모임 양식 채우기]');
const base = { kind: 'tennis', time: '06:00', endTime: '09:00', courts: '1', rounds: '3', endScore: 6, date: '', repeat: 'none' };
const venues = [{ id: 'v1', name: '코트A' }];
const d = meetingDraft({ ...weekly('2026-12-27'), rsvp: { a: 'yes' }, matches: [1], capacity: 12, costPerHead: 5000, audience: 'club' }, base, venues);
eq([d.date, d.time, d.endTime, d.courts, d.rounds, d.venueId, d.audience, d.capacity, d.costPerHead, d.repeat],
  ['', '07:00', '10:00', '2', '4', 'v1', 'club', '12', '5000', 'none'], '날짜는 비우고 나머지 양식 칸은 그대로');
ok(!('rsvp' in d) && !('matches' in d), '참석·대진은 가져오지 않는다');
eq(meetingDraft(weekly('2026-12-27'), base, venues).audience, 'venue', '예전 코트장 모임은 코트장 회원');
const gone = meetingDraft(weekly('2026-12-27'), base, []);
eq([gone.venueId, gone.audience, gone.place], [null, 'club', '코트A'], '없어진 코트장 → 코트장 빼고 클럽 전체, 장소 이름은 남김');
eq(meetingDraft({ date: '2026-12-01', kind: 'dinner', title: '회식' }, base).time, '06:00', '빈 칸은 기본값');
{
  const g = meetingDraft({ date: '2026-12-01', kind: 'dinner', title: '회식', audience: 'venue', audienceVenueId: 'v1' }, base, venues);
  eq([g.audience, g.audienceVenueId, g.venueId], ['venue', 'v1', null], '그룹 대상 회식 — 그룹은 남기고 코트장은 없음');
  eq(meetingDraft(weekly('2026-12-27'), base, venues).audienceVenueId, 'v1', '예전 코트장 모임의 그룹 = 코트장');
  eq(meetingDraft({ ...weekly('2026-12-27'), audience: 'club' }, base, venues).audienceVenueId, null, '클럽 전체면 그룹 없음');
}
eq(meetingLine(weekly('2026-12-27'), venues, { tennis: '테니스' }), '12/27 07:00 · 테니스 · 코트A', '목록 한 줄');

console.log('[이전 대회 목록 · 양식]');
const ts = [{ id: 't1', date: '2026-10-01' }, { id: 't2', date: '2026-12-01' }, { id: 't3', date: '2026-11-01', deleted: true }];
eq(recentTournaments(ts).map((t) => t.id), ['t2', 't1'], '최근순 · 지운 대회 제외');
const members = [{ id: 'a' }, { id: 'b' }, { id: 'c', status: '탈퇴' }];
const t = {
  format: 'group_bracket', name: '봄 대회', date: '2026-04-01', courts: 3, busuLimit: '3부', stage: 'draw',
  events: ['MD', 'WD'], useGroupStage: true, advancePerGroup: 2, rules: { groupCount: 3, advance: 2, knockout: true },
  roster: [{ id: 'a' }, { id: 'c' }, { id: 'z' }, { id: 'g_1' }], guests: [{ id: 'g_1', name: '외부', club: '옆클럽' }],
  tgrades: { a: '1부', c: '2부', g_1: '3부' }, tgScheme: 'busu', entries: [1], groups: [1],
};
const td = tournamentDraft(t, members);
eq([td.format, td.name, td.courts, td.busuLimit, td.stage, td.groupCount, td.advance, td.events],
  ['group_bracket', '봄 대회', '3', '3부', 'group_ko', '3', '2', ['MD', 'WD']], '형식·정보·진행 방식');
eq(td.picked, { a: true }, '지금 활동 회원만 참가자로');
eq(td.dropped, 2, '탈퇴·없는 회원 수를 알려 준다');
eq(td.guests.map((g) => g.id), ['g_1'], '외부 참가자는 그대로');
eq(td.tgrades, { a: '1부', g_1: '3부' }, '대회 등급은 다시 고른 사람 것만');
eq(tournamentDraft({ ...t, useGroupStage: false }, members).stage, 'ko', '토너먼트만');
eq(tournamentDraft({ ...t, advancePerGroup: 0, rules: { knockout: false } }, members).stage, 'group', '조별리그만');
eq(tournamentDraft({ format: 'blue_white', stage: 'league', roster: [{ id: 'a' }] }, members).bwCount, 3, '3팀 청백전');
eq(tournamentDraft({ mode: 'skillGroups', skillGroups: [{ memberIds: ['a', 'b'] }] }, members).picked, { a: true, b: true }, '실력 그룹 대회의 참가자');

console.log(`\n${fail ? '❌' : '✅'} 불러오기 ${pass}개 통과${fail ? `, ${fail}개 실패` : ''}`);
process.exit(fail ? 1 : 0);
