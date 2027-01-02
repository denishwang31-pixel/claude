/* ============================================================
   일정 보기 테스트 — 200명 · 코트장 여러 곳 · 일정 100건

   지켜야 할 것
     · 이번 달만 먼저 보인다. 접힌 개수를 알려 준다
     · 코트장이 지정된 모임은 그 코트 사람만 대상이다
     · 아직 코트 배정이 안 된 사람을 조용히 빼지 않는다
     · 운영진도 자기가 속하지 않은 코트에는 참석 체크를 못 한다
   ============================================================ */
import {
  monthKey, monthLabel, shiftMonth, MONTH_STEP, windowEnd, visibleMeetings,
  groupByMonth, belongsToVenue, membersForMeeting, canRsvpSelf, unassignedForMeeting,
  AUDIENCE, meetingAudience, inAudience, allowsOutside, audienceVenueOf, filterByName,
  rsvpBlockReason, rsvpSummary, rsvpGroups, nextRsvp, meetingTie,
  splitMine, splitByTie, groupByDate, groupByVenue, meetingSlot, duplicateMeetings, clashingDates,
} from '../src/lib/scheduleView.js';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => {
  if (c) { pass += 1; return; }
  fail += 1;
  console.error(`  ✗ ${m}${extra ? `\n      ${extra}` : ''}`);
};
const eq = (name, got, want) => ok(
  JSON.stringify(got) === JSON.stringify(want), name,
  `기대 ${JSON.stringify(want)} / 실제 ${JSON.stringify(got)}`,
);
const section = (s) => console.log(`\n[${s}]`);

/* ---------- 달 계산 ---------- */
section('달 계산');
eq('날짜에서 달 뽑기', monthKey('2026-08-18'), '2026-08');
eq('빈 값', monthKey(''), '');
eq('달 이름', monthLabel('2026-08'), '2026년 8월');
eq('망가진 값은 빈 문자열', monthLabel('없음'), '');
eq('한 달 뒤', shiftMonth('2026-08', 1), '2026-09');
eq('연말 넘김', shiftMonth('2026-12', 1), '2027-01');
eq('연초 역행', shiftMonth('2026-01', -1), '2025-12');
eq('3개월 뒤', shiftMonth('2026-11', 3), '2027-02');
eq('12개월 뒤', shiftMonth('2026-08', 12), '2027-08');
eq('더보기 단위는 3개월', MONTH_STEP, 3);
eq('이번 달만이면 다음 달 시작이 끝', windowEnd('2026-08', 1), '2026-09');
eq('4개월치면', windowEnd('2026-08', 4), '2026-12');
eq('0을 넣어도 최소 1개월', windowEnd('2026-08', 0), '2026-09');

/* ---------- 창 자르기 ---------- */
section('보여줄 범위 — 이번 달부터');
const TODAY = '2026-08-18';
/* 8월 3건, 9월 2건, 10월 2건, 11월 1건 + 지난 것 1건 */
const MEET = [
  { id: 'p1', date: '2026-08-01', venueId: 'v1' },      // 지났다
  { id: 'a1', date: '2026-08-20', venueId: 'v1' },
  { id: 'a2', date: '2026-08-25', venueId: 'v2' },
  { id: 'a3', date: '2026-08-27', venueId: 'v1' },
  { id: 'b1', date: '2026-09-03', venueId: 'v1' },
  { id: 'b2', date: '2026-09-10', venueId: 'v2' },
  { id: 'c1', date: '2026-10-05', venueId: 'v1' },
  { id: 'c2', date: '2026-10-12', venueId: 'v1' },
  { id: 'd1', date: '2026-11-02', venueId: 'v2' },
];

{
  const r = visibleMeetings(MEET, { today: TODAY, months: 1 });
  /* 이번 달 3건 + 가장 가까운 4건을 채우려고 9월 첫 모임까지 */
  eq('이번 달 + 가까운 4건', r.items.map((m) => m.id), ['a1', 'a2', 'a3', 'b1']);
  eq('지난 모임은 아예 제외', r.total, 8);
  eq('접힌 건수', r.hidden, 4);
  ok(r.hasMore, '더 있다고 알려준다');
}
{
  /* 월말(9/28)에 이번 달 모임이 없어도 다음 달 첫 모임(10/4)은 바로 보인다 — 앱 주인 제보 */
  const END = [
    { id: 'o1', date: '2026-10-04' }, { id: 'o2', date: '2026-10-11' },
    { id: 'o3', date: '2026-10-18' }, { id: 'o4', date: '2026-10-25' },
    { id: 'o5', date: '2026-11-01' }, { id: 'o6', date: '2026-11-08' },
  ];
  const r = visibleMeetings(END, { today: '2026-09-28', months: 1 });
  eq('월말에도 다가오는 모임이 먼저', r.items.map((m) => m.id), ['o1', 'o2', 'o3', 'o4']);
  eq('나머지는 접힌다', r.hidden, 2);
}
{
  /* 2주 안의 모임은 4건을 넘어도 다 보인다 */
  const many = Array.from({ length: 6 }, (_, i) => ({ id: `w${i}`, date: `2026-09-${String(29 + (i % 2)).padStart(2, '0')}`, time: `0${i}:00` }))
    .concat([{ id: 'x1', date: '2026-10-10' }, { id: 'x2', date: '2026-10-13' }]);
  const r = visibleMeetings(many, { today: '2026-09-28', months: 1 });
  eq('이번 달 6건 + 2주 안(10/10)', r.items.length, 7);
  eq('2주 넘은 10/13은 접힌다', r.items.some((m) => m.id === 'x2'), false);
}
{
  /* 이번 달(8월) + 3개월 = 8·9·10·11월 */
  const r = visibleMeetings(MEET, { today: TODAY, months: 1 + MONTH_STEP });
  eq('더보기 한 번 = 8~11월', r.items.length, 8);
  ok(r.items.some((m) => m.id === 'd1'), '11월도 들어온다');
}
{
  /* 12월 모임을 하나 더 두면, 4개월치에는 아직 안 들어온다 */
  const withDec = [...MEET, { id: 'e1', date: '2026-12-05', venueId: 'v1' }];
  const r = visibleMeetings(withDec, { today: TODAY, months: 1 + MONTH_STEP });
  eq('12월은 아직 접혀 있다', r.items.some((m) => m.id === 'e1'), false);
  eq('접힌 건수', r.hidden, 1);
}
{
  const r = visibleMeetings(MEET, { today: TODAY, months: 12 });
  eq('넉넉히 열면 전부', r.items.length, 8);
  eq('더 없음', r.hidden, 0);
  ok(!r.hasMore, '더보기 버튼이 사라진다');
}
{
  const r = visibleMeetings(MEET, { today: TODAY, months: 12, venueId: 'v2' });
  eq('코트장 필터', r.items.map((m) => m.id), ['a2', 'b2', 'd1']);
}
{
  const r = visibleMeetings(MEET, { today: TODAY, months: 12, scopeIds: ['v1'] });
  eq('내 범위 밖 코트장 제외', r.items.every((m) => m.venueId === 'v1'), true);
}
{
  const withNull = [...MEET, { id: 'n1', date: '2026-08-22', venueId: null }];
  const r = visibleMeetings(withNull, { today: TODAY, months: 1, scopeIds: ['v1'] });
  ok(r.items.some((m) => m.id === 'n1'), '코트장 미지정 모임은 범위와 무관하게 보인다');
}
eq('날짜 없는 모임은 버린다',
  visibleMeetings([{ id: 'x' }], { today: TODAY, months: 12 }).items.length, 0);
eq('빈 입력', visibleMeetings(null, { today: TODAY }).items.length, 0);
{
  const r = visibleMeetings(MEET, { today: TODAY, months: 12 });
  const dates = r.items.map((m) => m.date);
  eq('날짜 오름차순', dates, [...dates].sort());
}

section('월별 묶기');
{
  const r = visibleMeetings(MEET, { today: TODAY, months: 12 });
  const g = groupByMonth(r.items);
  eq('4개 달', g.map((x) => x.key), ['2026-08', '2026-09', '2026-10', '2026-11']);
  eq('8월에 3건', g[0].items.length, 3);
  eq('달 이름이 붙는다', g[0].label, '2026년 8월');
  eq('총합 보존', g.reduce((s, x) => s + x.items.length, 0), r.items.length);
}
eq('빈 목록', groupByMonth([]), []);

/* ---------- 코트장으로 사람 거르기 ---------- */
section('코트장별 대상');
const MEMBERS = [
  { id: 'm1', name: '염곡만', venueIds: ['v1'], status: '활동' },
  { id: 'm2', name: '수도만', venueIds: ['v2'], status: '활동' },
  { id: 'm3', name: '둘다', venueIds: ['v1', 'v2'], status: '활동' },
  { id: 'm4', name: '미배정', status: '활동' },
  { id: 'm5', name: '빈배열', venueIds: [], status: '활동' },
  { id: 'm6', name: '휴면', venueIds: ['v1'], status: '휴면' },
];

ok(belongsToVenue(MEMBERS[0], 'v1'), '자기 코트장');
ok(!belongsToVenue(MEMBERS[0], 'v2'), '남의 코트장');
ok(belongsToVenue(MEMBERS[2], 'v1') && belongsToVenue(MEMBERS[2], 'v2'), '두 곳 소속');
ok(!belongsToVenue(MEMBERS[3], 'v1'), '미배정은 코트장 모임 대상이 아니다(2026-12-31)');
ok(!belongsToVenue(MEMBERS[4], 'v1'), '빈 배열도 대상이 아니다');
ok(belongsToVenue(MEMBERS[3], null), '미배정도 코트장 미지정 모임은 대상');
ok(belongsToVenue(MEMBERS[0], null), '코트장 미지정 모임은 전원 대상');

eq('v1 모임 대상',
  membersForMeeting(MEMBERS, { venueId: 'v1' }).map((m) => m.id),
  ['m1', 'm3']);
eq('v2 모임 대상',
  membersForMeeting(MEMBERS, { venueId: 'v2' }).map((m) => m.id),
  ['m2', 'm3']);
eq('코트장 미지정 모임은 활동 회원 전원',
  membersForMeeting(MEMBERS, {}).map((m) => m.id),
  ['m1', 'm2', 'm3', 'm4', 'm5']);
ok(!membersForMeeting(MEMBERS, { venueId: 'v1' }).some((m) => m.id === 'm6'),
  '휴면 회원은 어느 경우에도 대상이 아니다');
eq('빈 입력', membersForMeeting(null, { venueId: 'v1' }), []);

/* ---------- 본인 참석 체크 권한 ---------- */
section('참석 체크는 자기 코트에서만');
ok(canRsvpSelf(MEMBERS[0], { venueId: 'v1' }), '자기 코트 모임은 누른다');
ok(!canRsvpSelf(MEMBERS[0], { venueId: 'v2' }), '남의 코트 모임은 못 누른다');
ok(!canRsvpSelf(MEMBERS[3], { venueId: 'v1' }), '미배정은 코트장 모임에 참석 체크를 못 한다');
ok(rsvpBlockReason(MEMBERS[3], { venueId: 'v1' }, '수도공고').includes('배정'), '미배정은 배정 안내를 본다');
eq('v1 모임 미배정 수', unassignedForMeeting(MEMBERS, { venueId: 'v1' }), 2);
eq('코트장 미지정 모임은 미배정 안내 없음', unassignedForMeeting(MEMBERS, {}), 0);
ok(membersForMeeting([{ id: 'x', status: '활동' }], { venueId: 'v9' }).length === 0, '배정된 사람이 없으면 클럽 전체로 대신하지 않는다');
ok(canRsvpSelf(MEMBERS[0], { venueId: null }), '코트장 미지정 모임은 누구나');
ok(!canRsvpSelf(MEMBERS[0], { venueId: 'v1', canceled: true }), '취소된 모임은 못 누른다');
ok(!canRsvpSelf(null, { venueId: 'v1' }), '내 정보가 없으면 못 누른다');

/* 회장이라도 안 나가는 코트에는 자기 참석을 못 넣는다 —
   넣으면 그 코트 대진에 잡히고, 당일에 사람이 안 나타난다 */
const PRESIDENT = { id: 'boss', name: '회장', role: '회장', venueIds: ['v1'], status: '활동' };
ok(canRsvpSelf(PRESIDENT, { venueId: 'v1' }), '회장도 자기 코트는 누른다');
ok(!canRsvpSelf(PRESIDENT, { venueId: 'v2' }), '회장도 남의 코트는 못 누른다');
ok(rsvpBlockReason(PRESIDENT, { venueId: 'v2' }, '수도공고').includes('수도공고'),
  '왜 못 누르는지 코트장 이름과 함께 알려준다');
eq('누를 수 있으면 설명 없음', rsvpBlockReason(PRESIDENT, { venueId: 'v1' }, '염곡'), '');

/* ---------- 내 코트 / 다른 코트 구분 ---------- */
section('전체 일정 — 내 코트와 다른 코트를 구분 (앱 주인 제보)');
eq('내가 나가는 코트', meetingTie(MEMBERS[0], { venueId: 'v1' }, 2), 'mine');
eq('같은 클럽 다른 코트', meetingTie(MEMBERS[0], { venueId: 'v2' }, 2), 'other');
eq('운영진도 안 나가는 코트는 다른 코트', meetingTie(PRESIDENT, { venueId: 'v2' }, 3), 'other');
eq('코트장 미지정 모임은 구분 없음', meetingTie(MEMBERS[0], { venueId: null }, 2), 'plain');
eq('코트장이 하나뿐인 클럽은 구분 없음', meetingTie(MEMBERS[0], { venueId: 'v2' }, 1), 'plain');
eq('취소된 모임은 구분 없음', meetingTie(MEMBERS[0], { venueId: 'v1', canceled: true }, 2), 'plain');
eq('내 정보를 아직 못 읽었으면 구분 없음', meetingTie(null, { venueId: 'v2' }, 2), 'plain');
eq('미배정 회원은 구분 없음(어느 코트 모임 대상도 아니다)', meetingTie(MEMBERS[3], { venueId: 'v2' }, 2), 'plain');

section('코트장 드롭다운 — 내 코트를 맨 위로');
{
  const VV = [{ id: 'v1', name: '염곡' }, { id: 'v2', name: '수도공고' }, { id: 'v3', name: '장충' }];
  const r = splitMine(VV, ['v3', 'v2']);
  eq('내 코트(원래 순서)', r.mine.map((v) => v.id), ['v2', 'v3']);
  eq('나머지', r.others.map((v) => v.id), ['v1']);
  eq('내 코트가 없으면 전부 나머지', splitMine(VV, undefined).others.length, 3);
  eq('빈 목록', splitMine(null, ['v1']).mine.length, 0);
}

section('일정 목록 — 내 코트 먼저, 다른 코트장은 따로');
{
  const list = [
    { id: 'x1', date: '2026-10-04', venueId: 'v1' }, { id: 'x2', date: '2026-10-04', venueId: 'v2' },
    { id: 'x3', date: '2026-10-05', venueId: null }, { id: 'x4', date: '2026-10-06', venueId: 'v2', canceled: true },
  ];
  const r = splitByTie(list, MEMBERS[0], 2);
  eq('내 코트 + 전체 모임 + 취소된 모임', r.mine.map((m) => m.id), ['x1', 'x3', 'x4']);
  eq('다른 코트장', r.other.map((m) => m.id), ['x2']);
  eq('코트장이 하나면 나누지 않는다', splitByTie(list, MEMBERS[0], 1).other.length, 0);
}

section('대진 선택 줄 — 날짜 먼저, 그날 시간은 그다음');
{
  const g = groupByDate([
    { id: 'b', date: '2026-10-11', time: '08:00' }, { id: 'a', date: '2026-10-11', time: '06:00' },
    { id: 'c', date: '2026-10-04', time: '06:00' }, { id: 'x' },
  ]);
  eq('날짜 오름차순', g.map((d) => d.date), ['2026-10-04', '2026-10-11']);
  eq('같은 날은 한 칸, 시간순', g[1].items.map((m) => m.id), ['a', 'b']);
  eq('빈 입력', groupByDate(null), []);
}

section('다른 코트장 — 코트장별로 세로 목록');
{
  const VV = [{ id: 'v2', name: '염곡' }, { id: 'v3', name: '장충' }];
  const g = groupByVenue([
    { id: 'c', date: '2026-10-09', venueId: 'v3' }, { id: 'a2', date: '2026-10-08', venueId: 'v2' },
    { id: 'a1', date: '2026-10-02', venueId: 'v2' }, { id: 'n', date: '2026-10-02', venueId: null },
  ], VV);
  eq('코트장 목록 순서', g.map((x) => x.name), ['염곡', '장충']);
  eq('코트장 안은 날짜순', g[0].items.map((m) => m.id), ['a1', 'a2']);
  eq('코트장 미지정은 빠진다', g.some((x) => x.items.some((m) => m.id === 'n')), false);
  eq('모르는 코트장은 이름 대신 코트장', groupByVenue([{ id: 'z', date: '2026-10-02', venueId: 'vx' }], VV)[0].name, '코트장');
}

section('같은 모임이 두 번 — 하나만 남기기 (앱 주인 제보: 10/11 06:00 두 장)');
{
  const A = { id: 'a', date: '2026-10-11', time: '06:00', venueId: 'v1', rsvp: {} };
  const B = { id: 'b', date: '2026-10-11', time: '06:00', venueId: 'v1', rsvp: { m1: 'yes' } };
  const C2 = { id: 'c', date: '2026-10-11', time: '08:00', venueId: 'v1', rsvp: {} };
  const D = { id: 'd', date: '2026-10-11', time: '06:00', venueId: 'v2', rsvp: {} };
  eq('열쇠 = 날짜·시간·코트장', meetingSlot(A), meetingSlot(B));
  ok(meetingSlot(A) !== meetingSlot(C2), '시간이 다르면 다른 모임');
  ok(meetingSlot(A) !== meetingSlot(D), '코트장이 다르면 다른 모임');
  const r = duplicateMeetings([A, B, C2, D], { from: '2026-09-28' });
  eq('참석 기록이 있는 쪽을 남기고 빈 쪽을 지운다', r.remove, ['a']);
  eq('중복 묶음 수', r.groups, 1);
  const M1 = { ...A, id: 'm1', matches: [{}] };
  eq('대진이 있는 쪽은 남긴다', duplicateMeetings([B, M1]).remove, ['b']);
  eq('취소된 쪽을 지운다', duplicateMeetings([{ ...B, canceled: true }, A]).remove, ['b']);
  eq('지난 모임은 건드리지 않는다', duplicateMeetings([A, B], { from: '2026-10-12' }).remove, []);
  eq('셋이면 둘을 지운다', duplicateMeetings([A, B, { ...A, id: 'a2' }]).remove.length, 2);
  eq('장소 이름만 있는 모임도 잡는다',
    duplicateMeetings([{ id: 'p1', date: '2026-10-11', time: '07:00', place: '올팍 ' }, { id: 'p2', date: '2026-10-11', time: '07:00', place: '올팍' }]).remove.length, 1);
}
{
  const have = [{ id: 'a', date: '2026-10-11', time: '06:00', venueId: 'v1' }, { id: 'z', date: '2026-10-25', time: '06:00', venueId: 'v1', canceled: true }];
  const base = { time: '06:00', venueId: 'v1' };
  eq('이미 있는 날짜만 골라낸다', clashingDates(have, base, ['2026-10-04', '2026-10-11', '2026-10-18']), ['2026-10-11']);
  eq('취소된 모임 자리는 다시 만들 수 있다', clashingDates(have, base, ['2026-10-25']), []);
  eq('시간이 다르면 겹치지 않는다', clashingDates(have, { ...base, time: '08:00' }, ['2026-10-11']), []);
}

section('모집 대상 — 우리 클럽 전체 / 코트장 회원 / 외부 포함 (2027-01-02)');
eq('예전 모임: 코트장 있으면 코트장 회원', meetingAudience({ venueId: 'v1' }), 'venue');
eq('예전 모임: 코트장 없으면 클럽 전체', meetingAudience({}), 'club');
eq('코트장 회원인데 코트장이 없으면 클럽 전체', meetingAudience({ audience: 'venue' }), 'club');
eq('클럽 전체 모임은 코트장이 있어도 전원 대상',
  membersForMeeting(MEMBERS, { venueId: 'v1', audience: 'club' }).map((m) => m.id), ['m1', 'm2', 'm3', 'm4', 'm5']);
eq('외부 포함 모임도 클럽 회원은 전원 대상',
  membersForMeeting(MEMBERS, { venueId: 'v1', audience: 'open' }).map((m) => m.id), ['m1', 'm2', 'm3', 'm4', 'm5']);
eq('코트장 회원 모임은 그 코트장 배정 회원만',
  membersForMeeting(MEMBERS, { venueId: 'v1', audience: 'venue' }).map((m) => m.id), ['m1', 'm3']);
ok(canRsvpSelf(MEMBERS[3], { venueId: 'v1', audience: 'club' }), '미배정 회원도 클럽 전체 모임엔 참석 체크');
ok(!canRsvpSelf(MEMBERS[3], { venueId: 'v1', audience: 'venue' }), '미배정 회원은 코트장 회원 모임엔 못 한다');
eq('클럽 전체 모임은 배정 안내 없음', unassignedForMeeting(MEMBERS, { venueId: 'v1', audience: 'club' }), 0);
eq('클럽 전체 모임은 내 코트/다른 코트 구분 없음', meetingTie(MEMBERS[1], { venueId: 'v1', audience: 'club' }, 2), 'plain');
section('이름으로 좁히기(참석 체크 검색)');
{
  const L = [{ name: '김 가나' }, { name: 'Tom Lee' }, { name: '다라' }];
  eq('띄어쓰기 무시', filterByName(L, '김가').map((m) => m.name), ['김 가나']);
  eq('대소문자 무시', filterByName(L, 'tomle').map((m) => m.name), ['Tom Lee']);
  eq('빈 검색어면 그대로', filterByName(L, '  ').length, 3);
  eq('없으면 빈 목록', filterByName(L, '없음'), []);
}
section('모집 대상 그룹 — 코트장과 따로 고른 그룹(audienceVenueId)');
eq('그룹 대상 회식(코트장 없음)은 그 그룹 회원만',
  membersForMeeting(MEMBERS, { kind: 'dinner', audience: 'venue', audienceVenueId: 'v1' }).map((m) => m.id), ['m1', 'm3']);
eq('코트장 v2 모임이라도 그룹 v1 을 고르면 v1 회원',
  membersForMeeting(MEMBERS, { venueId: 'v2', audience: 'venue', audienceVenueId: 'v1' }).map((m) => m.id), ['m1', 'm3']);
ok(canRsvpSelf(MEMBERS[0], { venueId: 'v2', audience: 'venue', audienceVenueId: 'v1' }), 'v1 회원은 참석 체크');
eq('그룹 없이 venue 면 클럽 전체', meetingAudience({ audience: 'venue' }), 'club');
ok(allowsOutside({ audience: 'open' }) && !allowsOutside({ audience: 'club' }) && !allowsOutside({ venueId: 'v1' }), '외부 참가자는 외부 포함 모임에서만');
{
  const g = rsvpGroups(MEMBERS, { audience: 'open', rsvp: { m1: 'yes' }, guests: [{ name: '외부1', ext: true }] });
  eq('외부 참가자는 참석 무리에 게스트로', [g.yes.map((x) => x.id), g.guests.map((x) => x.name)], [['m1'], ['외부1']]);
  eq('현황에 외부 참가자 수가 들어간다', rsvpSummary(MEMBERS, { audience: 'open', rsvp: { m1: 'yes' }, guests: [{ name: '외부1' }] }).going, 2);
}

/* m4·m5 를 v1 에 배정한 명단 — 명단·요약 셈 검사용 */
const MEMBERS_V1 = MEMBERS.map((m) => (m.id === 'm4' || m.id === 'm5' ? { ...m, venueIds: ['v1'] } : m));

/* ---------- 명단 나누기 ---------- */
section('명단 — 참석 · 불참 · 미응답을 따로 (헷갈리지 않게)');
{
  const mt = { venueId: 'v1', rsvp: { m1: 'yes', m3: 'no', m4: 'maybe', m2: 'yes' }, guests: [{ name: '게스트1' }] };
  const g = rsvpGroups(MEMBERS_V1, mt);
  eq('참석', g.yes.map((x) => x.id), ['m1']);
  eq('불참', g.no.map((x) => x.id), ['m3']);
  eq('미응답 — 예전 미정 포함, 이름순', g.none.map((x) => x.name), ['미배정', '빈배열']);
  eq('게스트는 따로', g.guests.map((x) => x.name), ['게스트1']);
  eq('남의 코트 사람(m2)은 어디에도 안 들어간다', [...g.yes, ...g.no, ...g.none].some((x) => x.id === 'm2'), false);
  eq('휴면 회원은 빠진다', [...g.yes, ...g.no, ...g.none].some((x) => x.id === 'm6'), false);
  const s = rsvpSummary(MEMBERS_V1, mt);
  eq('숫자가 현황 한 줄과 같다', [g.yes.length, g.no.length, g.none.length, g.yes.length + g.guests.length],
    [s.yes, s.no, s.none, s.going]);
  eq('빈 모임도 버틴다', rsvpGroups([], null), { yes: [], no: [], none: [], guests: [], wait: [] });
  const gm = rsvpGroups([{ id: 'f1', name: '기쁨', gender: 'F' }, { id: 'm1', name: '준형', gender: 'M' }], { rsvp: { f1: 'yes' } });
  eq('여성 표시가 명단까지 전달된다(이름 색)', [gm.yes[0].gender, gm.none[0].gender], ['F', 'M']);
}

section('운영진 대신 처리 — 미응답으로도 되돌린다');
eq('미응답 → 참석', nextRsvp(undefined), 'yes');
eq('참석 → 불참', nextRsvp('yes'), 'no');
eq('불참 → 미응답(지우기)', nextRsvp('no'), null);
eq('예전 미정 → 참석', nextRsvp('maybe'), 'yes');
eq('미응답에서 세 번 누르면 다시 미응답', nextRsvp(nextRsvp(nextRsvp(undefined))), null);

/* ---------- 요약 ---------- */
section('현황 요약 — 명단을 안 그려도 상태를 안다');
{
  const mt = {
    venueId: 'v1',
    rsvp: { m1: 'yes', m3: 'no', m4: 'maybe' },
    guests: [{ name: '게스트1' }],
  };
  const s = rsvpSummary(MEMBERS_V1, mt);
  eq('대상 인원', s.target, 4);          // m1 m3 m4 m5 (m4·m5 를 v1 에 배정한 명단)
  eq('참석', s.yes, 1);
  eq('불참', s.no, 1);
  /* ⚠️ '미정'은 고를 수 없게 됐다. 예전에 저장된 값은 **미응답에 포함**해
     센다 — 답이 아니기 때문이다. maybe 는 그 안의 부분집합이라 따로도
     세어 둔다("예전 미정이 몇 명 남았나"를 알아야 다시 물어본다).
     그래서 none 은 m4(미정) + m5(무응답) = 2 이고, answered 는 참석·불참뿐이다.
     ⚠️ 미정을 그냥 빼 버리면 그 사람은 참석·불참·미응답 어디에도 안
        들어가 명단에서 조용히 사라진다. 인원을 세는 화면에서 사람이
        사라지는 것은 대진이 어긋나는 일이다. */
  eq('예전 미정은 따로도 센다', s.maybe, 1);
  eq('미응답 — 예전 미정을 포함한다', s.none, 2);
  eq('응답 수 — 참석·불참만', s.answered, 2);
  eq('게스트', s.guests, 1);
  eq('실제 인원 = 참석 + 게스트', s.going, 2);
}
{
  const s = rsvpSummary(MEMBERS, { venueId: 'v2' });
  eq('아무도 안 답하면 전원 미응답', [s.target, s.none, s.answered], [2, 2, 0]);   // m2 m3 — 미배정 m4·m5 는 빠진다
}
{
  /* 다른 코트 사람의 응답이 섞여 있어도 이 모임 집계에는 안 들어간다 */
  const s = rsvpSummary(MEMBERS, { venueId: 'v1', rsvp: { m2: 'yes' } });
  eq('남의 코트 응답은 안 센다', s.yes, 0);
  eq('대상은 그대로', s.target, 2);   // m1 m3
}
eq('빈 입력에도 죽지 않는다', rsvpSummary(null, null).target, 0);

/* ---------- 규모 ---------- */
section('규모 — 200명 · 100건');
{
  const many = Array.from({ length: 100 }, (_, i) => ({
    id: `x${i}`,
    date: `2026-${String(8 + Math.floor(i / 20)).padStart(2, '0')}-${String((i % 20) + 1).padStart(2, '0')}`,
    venueId: i % 2 ? 'v1' : 'v2',
  }));
  const r = visibleMeetings(many, { today: '2026-08-01', months: 1 });
  ok(r.items.length <= 20, '이번 달만 열면 20건 이하', `${r.items.length}건`);
  ok(r.hidden >= 60, '나머지는 접혀 있다', `접힘 ${r.hidden}건`);

  const members200 = Array.from({ length: 200 }, (_, i) => ({
    id: `p${i}`, name: `회원${i}`, venueIds: [i % 2 ? 'v1' : 'v2'], status: '활동',
  }));
  const s = rsvpSummary(members200, r.items[0]);
  ok(s.target === 100, '코트장으로 절반만 대상', `${s.target}명`);
}

console.log(`\n일정 보기 테스트: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
