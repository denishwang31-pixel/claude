/* ============================================================
   코트 예약 오픈 알림 (2026-12-24)

   공공 코트는 예약이 정해진 때 한꺼번에 열린다 — 「매월 1일 10시」나 「이용일 7일 전 10시」.
   그 순간을 놓치면 한 달 운동이 날아간다. 운영진이 코트장마다 오픈 일정을 적어 두면
   오픈 전에 운영진·코트장 담당에게 알림을 보낸다(서버 함수 bookingOpenReminder).
   예약을 대신 해 주지는 않는다 — 예약 페이지 주소가 있으면 알림·화면에 링크만 단다.

   저장: venues/{id}.bookingOpen = { mode, day, daysBefore, time, url, lead }
     mode   'monthly' 매월 day일 time / 'before' 이용일 daysBefore일 전 time
     lead   몇 분 전에 알릴지(기본 30)
   'before' 는 이용일이 정해져 있어야 계산된다 — 그 코트장의 다가오는 **테니스 모임** 날짜로 계산한다
   (모임이 없는 날까지 매일 알리면 알림이 쌓여 아무도 안 본다).

   시각은 전부 한국 시각(KST) 문자열로 다룬다. 서버(UTC)도 같은 함수를 쓴다 — 서버 사본 functions/bookingOpen.js.
   ============================================================ */

export const MODES = [
  { key: 'monthly', label: '매월 정해진 날' },
  { key: 'before', label: '이용일 며칠 전' },
];
export const LEADS = [10, 30, 60, 1440];
export const leadLabel = (m) => (m >= 1440 ? '하루 전' : m >= 60 ? `${m / 60}시간 전` : `${m}분 전`);

const pad = (n) => String(n).padStart(2, '0');
const okTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || ''));
const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/** 입력값을 저장 모양으로. 쓸 수 없으면 null(= 알림 없음) */
export function normalizeBooking(d) {
  if (!d || !MODES.some((m) => m.key === d.mode)) return null;
  const time = okTime(d.time) ? d.time : null;
  if (!time) return null;
  const url = String(d.url || '').trim();
  return {
    mode: d.mode,
    day: d.mode === 'monthly' ? clampInt(d.day, 1, 31, 1) : null,
    daysBefore: d.mode === 'before' ? clampInt(d.daysBefore, 1, 90, 7) : null,
    time,
    url: /^https?:\/\//i.test(url) ? url : '',
    lead: LEADS.includes(Number(d.lead)) ? Number(d.lead) : 30,
  };
}

/** 한 줄 설명 — 「매월 1일 10:00 오픈」 */
export function describeBooking(b) {
  const r = normalizeBooking(b);
  if (!r) return '';
  const when = r.mode === 'monthly' ? `매월 ${r.day}일 ${r.time}` : `이용일 ${r.daysBefore}일 전 ${r.time}`;
  return `${when} 오픈 · ${leadLabel(r.lead)} 알림`;
}

/* ---------- 날짜 계산 (문자열 YYYY-MM-DD, 시각 HH:MM, 모두 한국 시각) ---------- */
const toUtc = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUtc = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const addDays = (ymd, n) => fromUtc(toUtc(ymd) + n * 86400000);
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();   // m = 1..12
const minutesOf = (t) => { const [h, mm] = String(t).split(':').map(Number); return h * 60 + mm; };

/** 'YYYY-MM-DD HH:MM' 을 분 단위 숫자로(비교·빼기용) */
export const stamp = (ymd, time) => Math.round(toUtc(ymd) / 60000) + minutesOf(time);
export const fromStamp = (s) => {
  const day = Math.floor(s / 1440);
  const min = s - day * 1440;
  return { ymd: fromUtc(day * 86400000), time: `${pad(Math.floor(min / 60))}:${pad(min % 60)}` };
};

/** 지금 한국 시각 [ymd, HH:MM] */
export function kstNowParts(now = Date.now()) {
  const d = new Date(now + 9 * 3600000);
  return [`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`];
}

/**
 * 다가오는 오픈 — 지금부터 days 일 안.
 * @param meetings 이 코트장의 모임('before' 계산용) — 취소·테니스 아님·지난 것은 빼고 넘겨도, 안 빼고 넘겨도 된다
 * @returns {{ ymd, time, forDate: string|null, at: number }[]} 이른 순
 */
export function upcomingOpens(booking, nowYmd, nowTime, meetings = [], days = 40) {
  const r = normalizeBooking(booking);
  if (!r) return [];
  const now = stamp(nowYmd, nowTime);
  const until = now + days * 1440;
  const out = [];
  if (r.mode === 'monthly') {
    let [y, m] = nowYmd.split('-').map(Number);
    for (let i = 0; i < 3; i += 1) {
      const d = Math.min(r.day, lastDay(y, m));
      const ymd = `${y}-${pad(m)}-${pad(d)}`;
      const at = stamp(ymd, r.time);
      if (at >= now && at <= until) out.push({ ymd, time: r.time, forDate: null, at });
      m += 1; if (m > 12) { m = 1; y += 1; }
    }
  } else {
    const seen = new Set();
    (meetings || [])
      .filter((mt) => mt && !mt.canceled && (!mt.kind || mt.kind === 'tennis') && /^\d{4}-\d{2}-\d{2}$/.test(String(mt.date || '')))
      .forEach((mt) => {
        if (seen.has(mt.date)) return;
        seen.add(mt.date);
        const ymd = addDays(mt.date, -r.daysBefore);
        const at = stamp(ymd, r.time);
        if (at >= now && at <= until) out.push({ ymd, time: r.time, forDate: mt.date, at });
      });
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * 서버가 지금 보낼 알림 — 알림 시각(오픈 − lead)이 (from, to] 사이에 든 오픈.
 * 서버는 10분마다 돌며 from = 지난 실행, to = 지금으로 부른다.
 */
export function dueReminders(booking, fromStampMin, toStampMin, meetings = []) {
  const r = normalizeBooking(booking);
  if (!r) return [];
  const start = fromStamp(fromStampMin);
  /* 알림 시각이 창 안 = 오픈이 (from+lead, to+lead] — 그 범위의 오픈을 넉넉히 구해 거른다 */
  return upcomingOpens(r, start.ymd, start.time, meetings, 3 + Math.ceil(r.lead / 1440))
    .filter((o) => o.at - r.lead > fromStampMin && o.at - r.lead <= toStampMin)
    .map((o) => ({ ...o, key: `${o.ymd}_${o.time}_${o.forDate || 'm'}` }));
}

/** 알림 문구 */
export function reminderText(venueName, o, booking) {
  const r = normalizeBooking(booking) || {};
  const md = (ymd) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
  const forTxt = o.forDate ? `${md(o.forDate)} 이용분 ` : '';
  return {
    title: `🎾 코트 예약 오픈 ${leadLabel(r.lead || 30)}`,
    body: `${venueName || '코트장'} ${forTxt}예약이 ${md(o.ymd)} ${o.time}에 열립니다.${r.url ? ' 알림을 누르면 예약 페이지로 갑니다.' : ''}`,
  };
}

/** 알림을 받을 사람 — 그 코트장 담당(leadId)과 그 코트장을 맡은 운영진(전체 담당 포함) */
export function reminderTargets(members, venue, isStaff) {
  return (members || []).filter((m) => m && (
    m.id === venue?.leadId
    || (isStaff(m) && (!Array.isArray(m.staffVenueIds) || !m.staffVenueIds.length || m.staffVenueIds.includes(venue?.id)))
  ));
}

export default {
  MODES, LEADS, leadLabel, normalizeBooking, describeBooking, addDays, stamp, fromStamp, kstNowParts,
  upcomingOpens, dueReminders, reminderText, reminderTargets,
};
