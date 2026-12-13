/* 날짜 도우미 — 순수 함수 (휴대폰·서버·검사 공통). 날짜는 'YYYY-MM-DD' 문자열로 다룬다(시간대 혼동 방지) */
export const pad2 = (n) => String(n).padStart(2, '0');

/** 기기 시각 기준 오늘 'YYYY-MM-DD' */
export function today(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** 연도 없는 날짜(MM/DD) → 오늘보다 미래면 작년으로 (연말·연초 경계) */
export function resolveYearlessDate(mm, dd, now = new Date()) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let y = base.getFullYear();
  if (new Date(y, mm - 1, dd).getTime() > base.getTime()) y -= 1;
  return `${y}-${pad2(mm)}-${pad2(dd)}`;
}

/** 'YYYY-MM' */
export const ym = (date) => String(date || '').slice(0, 7);

/** 'YYYY-MM' 에 n 달 더하기 */
export function addMonths(yearMonth, n) {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/** 그 달의 첫날·마지막날 */
export function monthRange(yearMonth) {
  const [y, m] = yearMonth.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${yearMonth}-01`, to: `${yearMonth}-${pad2(last)}` };
}

/** 엑셀 날짜 일련번호(1900 체계) → 'YYYY-MM-DD' / 소수부 → 'HH:MM:SS' */
export function excelSerialDate(n) {
  const ms = Math.round((Number(n) - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}
export function excelSerialTime(n) {
  const frac = Number(n) - Math.floor(Number(n));
  let s = Math.round(frac * 86400);
  if (s >= 86400) s = 86399;
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`;
}

/** 다양한 날짜 표기 → 'YYYY-MM-DD' (모르면 '') */
export function normalizeDate(v, now = new Date()) {
  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 80000) return excelSerialDate(v);
  const s = String(v ?? '').trim();
  let m = s.match(/(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
  if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (m) return `20${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  m = s.match(/^(\d{1,2})[.\-/](\d{1,2})$/);
  if (m) return resolveYearlessDate(Number(m[1]), Number(m[2]), now);
  return '';
}

/** 시간 표기 → 'HH:MM:SS' (모르면 '') */
export function extractTime(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1) return excelSerialTime(v);
  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v % 1 !== 0) return excelSerialTime(v);
  const m = String(v ?? '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  return m ? `${pad2(m[1])}:${m[2]}:${m[3] ?? '00'}` : '';
}
