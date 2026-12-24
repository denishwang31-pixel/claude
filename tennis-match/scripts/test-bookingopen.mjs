/* 코트 예약 오픈 알림 검사 (src/lib/bookingOpen.js, 2026-12-24) */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  normalizeBooking, describeBooking, upcomingOpens, dueReminders, stamp, reminderText, reminderTargets, kstNowParts, addDays,
} from '../src/lib/bookingOpen.js';

const require = createRequire(import.meta.url);
const server = require('../functions/bookingOpen.js');
const rd = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('  ✗', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — 기대 ${JSON.stringify(b)}, 실제 ${JSON.stringify(a)}`);

console.log('[입력 정리]');
eq(normalizeBooking(null), null, '없으면 알림 없음');
eq(normalizeBooking({ mode: 'monthly', time: '25:00' }), null, '시각이 틀리면 알림 없음');
eq(normalizeBooking({ mode: 'monthly', day: '40', time: '10:00', url: 'naver.com', lead: 5 }),
  { mode: 'monthly', day: 31, daysBefore: null, time: '10:00', url: '', lead: 30 }, '날짜 31로 · 주소는 http 만 · 알림 기본 30분');
eq(describeBooking({ mode: 'before', daysBefore: 7, time: '09:00', lead: 1440 }), '이용일 7일 전 09:00 오픈 · 하루 전 알림', '설명');

console.log('[다가오는 오픈]');
{
  const m = { mode: 'monthly', day: 1, time: '10:00' };
  eq(upcomingOpens(m, '2026-12-24', '12:00').map((o) => o.ymd), ['2027-01-01', '2027-02-01'], '매월 1일 — 다음 달부터');
  eq(upcomingOpens(m, '2026-12-01', '09:00', [], 40).map((o) => o.ymd)[0], '2026-12-01', '오늘 오픈 전이면 오늘');
  eq(upcomingOpens({ mode: 'monthly', day: 31, time: '10:00' }, '2027-02-01', '00:00', [], 30).map((o) => o.ymd), ['2027-02-28'], '없는 날짜는 그 달 마지막 날');
  const b = { mode: 'before', daysBefore: 7, time: '10:00' };
  const mts = [{ date: '2027-01-10' }, { date: '2027-01-10' }, { date: '2027-01-03', kind: 'dinner' }, { date: '2027-01-17', canceled: true }, { date: '2026-12-26' }];
  eq(upcomingOpens(b, '2026-12-24', '12:00', mts).map((o) => [o.ymd, o.forDate]), [['2027-01-03', '2027-01-10']], '이용일 7일 전 — 테니스·안 취소·아직 안 열린 것만, 같은 날짜 한 번');
}

console.log('[서버가 보낼 알림 — 10분 창]');
{
  const m = { mode: 'monthly', day: 1, time: '10:00', lead: 30 };
  const at = stamp('2027-01-01', '09:30');   // 알림 시각
  eq(dueReminders(m, at - 10, at).map((o) => o.key), ['2027-01-01_10:00_m'], '알림 시각이 창 안이면 보낸다');
  eq(dueReminders(m, at, at + 10), [], '창이 지나면 안 보낸다(두 번 안 감)');
  eq(dueReminders(m, at - 20, at - 10), [], '아직이면 안 보낸다');
  const day = { mode: 'monthly', day: 1, time: '10:00', lead: 1440 };
  const at2 = stamp('2026-12-31', '10:00');
  eq(dueReminders(day, at2 - 10, at2).length, 1, '하루 전 알림');
  const t = reminderText('올림픽공원', { ymd: '2027-01-01', time: '10:00', forDate: null }, { ...m, url: 'https://x.kr' });
  ok(/30분 전/.test(t.title) && /1\/1 10:00/.test(t.body) && /예약 페이지/.test(t.body), '알림 문구');
}

console.log('[받는 사람]');
{
  const isStaff = (m) => m.role === '운영진';
  const ms = [
    { id: 'lead', role: '회원' },
    { id: 's_all', role: '운영진' },
    { id: 's_v1', role: '운영진', staffVenueIds: ['v1'] },
    { id: 's_v2', role: '운영진', staffVenueIds: ['v2'] },
    { id: 'mem', role: '회원' },
  ];
  eq(reminderTargets(ms, { id: 'v1', leadId: 'lead' }, isStaff).map((m) => m.id), ['lead', 's_all', 's_v1'], '담당 + 그 코트장 운영진 + 전체 운영진');
}

console.log('[서버 사본이 같은 답]');
{
  const b = { mode: 'before', daysBefore: 3, time: '08:00', lead: 60, url: 'https://a.b' };
  const mts = [{ date: '2027-01-05' }, { date: '2027-01-09' }];
  eq(server.upcomingOpens(b, '2027-01-01', '07:00', mts), upcomingOpens(b, '2027-01-01', '07:00', mts), 'upcomingOpens 같음');
  eq(server.normalizeBooking({ mode: 'monthly', day: 5, time: '10:00' }), normalizeBooking({ mode: 'monthly', day: 5, time: '10:00' }), 'normalizeBooking 같음');
  eq(server.dueReminders(b, stamp('2027-01-01', '06:50'), stamp('2027-01-01', '07:00'), mts), dueReminders(b, stamp('2027-01-01', '06:50'), stamp('2027-01-01', '07:00'), mts), 'dueReminders 같음');
  eq(kstNowParts(Date.UTC(2026, 11, 31, 15, 30)), ['2027-01-01', '00:30'], '한국 시각(UTC+9)');
  eq(addDays('2027-03-01', -1), '2027-02-28', '날짜 빼기');
}

console.log('[연결]');
{
  const fn = rd('functions/index.js');
  ok(/exports\.bookingOpenReminder = onSchedule/.test(fn) && /every 10 minutes/.test(fn), '서버: 10분마다 예약 오픈 알림');
  ok(/meta'\)\.doc\('bookingReminders'\)/.test(fn), '서버: 같은 알림 두 번 안 보냄');
  ok(/bookingOpen: normalizeBooking\(d\.bookingOpen\)/.test(rd('src/components/VenuesScreen.jsx')), '코트장 화면에서 입력·저장');
  ok(/realStaff && bookingSoon\.length > 0/.test(rd('app/(tabs)/index.jsx')), '홈: 운영진에게 곧 열리는 예약');
  ok(/data\.type === 'bookingOpen'/.test(rd('app/(tabs)/_layout.jsx')), '알림을 누르면 예약 페이지');
}

console.log(`\n예약 오픈 알림 테스트: ${pass} 통과 / ${fail} 실패`);
if (fail) process.exit(1);
