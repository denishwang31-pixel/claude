/* 모임 대진표 웹 공유 검사 (src/lib/meetingLive.js, 2027-01-02) — 이름은 예시(실제 회원 아님) */
import { meetingLiveView, memberIdsInMatches, meetingLiveUrl } from '../src/lib/meetingLive.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('  ✗', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)}, 실제 ${JSON.stringify(a)}`);

const mt = {
  date: '2027-01-09', time: '07:00', endTime: '09:00', rounds: 3, recurring: true, place: '직접 입력 장소',
  rsvp: { a: 'yes', b: 'yes', c: 'yes', d: 'no', e: 'yes' },
  guests: [{ uid: 'u9', name: '손님' }],
  phone: '010-0000-0000',
  matches: [
    { round: 2, court: 1, type: '남복', teamA: ['a', 'b'], teamB: ['c', 'g:u9'], score: null },
    { round: 1, court: 2, type: '혼복', teamA: ['a', 'c'], teamB: ['b', 'e'], score: { a: 6, b: 4 } },
    { round: 1, court: 1, type: '남복', teamA: ['e', 'b'], teamB: ['x', 'a'], score: { a: 6, b: 6, tb: { a: 7, b: 5 } } },
  ],
};
const names = { a: '가나', b: '다라', c: '마바', e: '사아' };
eq(memberIdsInMatches(mt.matches).sort(), ['a', 'b', 'c', 'e', 'x'], '대진에 나온 회원 id(게스트 제외)');
const v = meetingLiveView(mt, names, { club: '예시클럽', roundMinutes: 40 });
eq([v.kind, v.club, v.name, v.place, v.going, v.done, v.total], ['meeting', '예시클럽', '정기 모임', '직접 입력 장소', 5, 2, 3], '머리 정보·인원·진행');
eq([v.progress, v.types, v.teams, v.standings], [{ done: 2, total: 3, lastRound: 1 }, { 남복: 2, 혼복: 1 }, [], []], '대회 웹 페이지(팀 대항 모양)와 같은 칸');
eq(v.rounds.map((r) => [r.round, r.time, r.end]), [[1, '07:00', '07:40'], [2, '07:40', '08:20']], '타임순 · 시각');
eq(v.rounds[0].matches.map((g) => [g.c, g.court]), [[1, '1'], [2, '2']], '코트순');
eq(v.rounds[0].matches[0].b, '?·가나', '이름 모르는 회원은 ?');
eq(v.rounds[1].matches[0].b, '마바·손님(G)', '게스트 이름');
eq(v.rounds[0].matches[0].score, { a: 6, b: 6, tb: { a: 7, b: 5 } }, '타이브레이크 점수');
const json = JSON.stringify(v);
ok(!json.includes('010-') && !json.includes('"a":"yes"') && !json.includes('"d"'), '전화·참석 명단·회원 id 를 내보내지 않는다');
ok(!/"(teamA|teamB|rsvp|guests)"/.test(json), '원본 칸 이름이 그대로 나가지 않는다');

const venue = { name: '예시코트', startTime: '06:00', roundMinutes: 30, courts: 2, courtNames: ['A', 'B'] };
const vv = meetingLiveView(mt, names, { venue });
eq([vv.place, vv.rounds[0].time, vv.rounds[0].matches.map((g) => g.court)], ['예시코트', '07:00', ['A', 'B']], '코트장 이름·타임 길이·코트 이름');
eq(meetingLiveView({ title: '송년 대진', matches: [] }).rounds, [], '대진이 없으면 빈 목록');
eq(meetingLiveView({ title: ' 번개 ' }).name, '번개', '제목');
eq(meetingLiveUrl('p', 'c 1', 'm/2'), 'https://p.web.app/live?c=c%201&m=m%2F2', '대회와 같은 /live 주소');

console.log(`\n${fail ? '❌' : '✅'} 모임 대진 웹 공유 ${pass}개 통과${fail ? `, ${fail}개 실패` : ''}`);
process.exit(fail ? 1 : 0);
