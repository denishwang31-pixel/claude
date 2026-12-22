/* ============================================================
   오늘 날짜 'YYYY-MM-DD' — 휴대폰의 현지 날짜(한국이면 한국 날짜)

   ⚠️ 예전에는 곳곳에서 new Date().toISOString().slice(0, 10) 을 썼다.
      toISOString 은 **세계 표준시(UTC)** 라서 한국 새벽 0시~9시에는 "어제"가 나온다.
      그래서 아침 일찍 일정 탭을 열면 이미 지난 어제 모임이 맨 위에 남아 있었다
      (앱 주인: "지난 일정이 사라지고 나면 임의의 날짜 일정이 보인다").
      날짜가 필요한 곳은 전부 이것을 쓴다.
   ============================================================ */
const pad = (n) => String(n).padStart(2, '0');

/** 기기 현지 시각 기준 오늘 */
export function todayYmd(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * 모임 날짜를 'YYYY-MM-DD' 로 맞춘다 (2026-12-22).
 * 앱이 쓰는 형식은 'YYYY-MM-DD' 하나인데, 다른 길로 들어온 모임(엑셀·외부 도구·손으로 고친 값)에
 * '20261218'·'2026.12.18'·'2026/12/18'·'2026-1-8' 이나 시각(Timestamp)이 섞이면
 * 홈 카드가 「81월 0일()」처럼 깨지고, 문자열 비교로 늘 '오늘 이후'로 잡혀 맨 위에 붙어 있었다.
 * 알아볼 수 없는 값은 그대로 돌려준다(화면이 원래 글자를 보여 준다).
 */
export function normYmd(v) {
  if (v == null || v === '') return v;
  if (typeof v === 'object') {
    const d = typeof v.toDate === 'function' ? v.toDate()
      : (typeof v.seconds === 'number' ? new Date(v.seconds * 1000) : (v instanceof Date ? v : null));
    return d && !Number.isNaN(d.getTime()) ? todayYmd(d) : v;
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  let m = s.match(/^(\d{4})(\d{2})(\d{2})$/) || s.match(/^(\d{4})[.\/-]\s?(\d{1,2})[.\/-]\s?(\d{1,2})\.?$/)
    || s.match(/^(\d{4})-(\d{2})-(\d{2})[T ]/);
  if (!m) return s;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return s;
  return `${y}-${pad(mo)}-${pad(d)}`;
}
export const isYmd = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export default todayYmd;
