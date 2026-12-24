/* ============================================================
   코트 예약 오픈 알림 — 서버 사본 (2026-12-24)
   src/lib/bookingOpen.js 와 같은 계산(서버는 CommonJS 라 그대로 못 불러온다).
   scripts/test-bookingopen.mjs 가 두 파일이 같은 답을 내는지 비교한다 — 한쪽만 고치면 깨진다.
   ============================================================ */
const MODES = [
  { key: 'monthly', label: '매월 정해진 날' },
  { key: 'before', label: '이용일 며칠 전' },
];
const LEADS = [10, 30, 60, 1440];
const leadLabel = (m) => (m >= 1440 ? '하루 전' : m >= 60 ? `${m / 60}시간 전` : `${m}분 전`);

const pad = (n) => String(n).padStart(2, '0');
const okTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || ''));
const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/** 입력값을 저장 모양으로. 쓸 수 없으면 null(= 알림 없음) */
function normalizeBooking(d) {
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
function describeBooking(b) {
  const r = normalizeBooking(b);
  if (!r) return '';
  const when = r.mode === 'monthly' ? `매월 ${r.day}일 ${r.time}` : `이용일 ${r.daysBefore}일 전 ${r.time}`;
  return `${when} 오픈 · ${leadLabel(r.lead)} 알림`;
}

/* ---------- 날짜 계산 (문자열 YYYY-MM-DD, 시각 HH:MM, 모두 한국 시각) ---------- */
const toUtc = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUtc = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const addDays = (ymd, n) => fromUtc(toUtc(ymd) + n * 86400000);
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();   // m = 1..12
const minutesOf = (t) => { const [h, mm] = String(t).split(':').map(Number); return h * 60 + mm; };

/** 'YYYY-MM-DD HH:MM' 을 분 단위 숫자로(비교·빼기용) */
const stamp = (ymd, time) => Math.round(toUtc(ymd) / 60000) + minutesOf(time);
const fromStamp = (s) => {
  const day = Math.floor(s / 1440);
  const min = s - day * 1440;
  return { ymd: fromUtc(day * 86400000), time: `${pad(Math.floor(min / 60))}:${pad(min % 60)}` };
};

/** 지금 한국 시각 [ymd, HH:MM] */
function kstNowParts(now = Date.now()) {
  const d = new Date(now + 9 * 3600000);
  return [`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`];
}

/**
 * 다가오는 오픈 — 지금부터 days 일 안.
 * @param meetings 이 코트장의 모임('before' 계산용) — 취소·테니스 아님·지난 것은 빼고 넘겨도, 안 빼고 넘겨도 된다
 * @returns {{ ymd, time, forDate: string|null, at: number }[]} 이른 순
 */
function upcomingOpens(booking, nowYmd, nowTime, meetings = [], days = 40) {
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
function dueReminders(booking, fromStampMin, toStampMin, meetings = []) {
  const r = normalizeBooking(booking);
  if (!r) return [];
  const start = fromStamp(fromStampMin);
  /* 알림 시각이 창 안 = 오픈이 (from+lead, to+lead] — 그 범위의 오픈을 넉넉히 구해 거른다 */
  return upcomingOpens(r, start.ymd, start.time, meetings, 3 + Math.ceil(r.lead / 1440))
    .filter((o) => o.at - r.lead > fromStampMin && o.at - r.lead <= toStampMin)
    .map((o) => ({ ...o, key: `${o.ymd}_${o.time}_${o.forDate || 'm'}` }));
}

/** 알림 문구 */
function reminderText(venueName, o, booking) {
  const r = normalizeBooking(booking) || {};
  const md = (ymd) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
  const forTxt = o.forDate ? `${md(o.forDate)} 이용분 ` : '';
  return {
    title: `🎾 코트 예약 오픈 ${leadLabel(r.lead || 30)}`,
    body: `${venueName || '코트장'} ${forTxt}예약이 ${md(o.ymd)} ${o.time}에 열립니다.${r.url ? ' 알림을 누르면 예약 페이지로 갑니다.' : ''}`,
  };
}

/** 알림을 받을 사람 — 그 코트장 담당(leadId)과 그 코트장을 맡은 운영진(전체 담당 포함) */
function reminderTargets(members, venue, isStaff) {
  return (members || []).filter((m) => m && (
    m.id === venue?.leadId
    || (isStaff(m) && (!Array.isArray(m.staffVenueIds) || !m.staffVenueIds.length || m.staffVenueIds.includes(venue?.id)))
  ));
}

module.exports = { MODES, LEADS, leadLabel, normalizeBooking, describeBooking, addDays, stamp, fromStamp, kstNowParts, upcomingOpens, dueReminders, reminderText, reminderTargets };
