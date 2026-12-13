/* 화면 표기 도우미 — 순수 함수 */
export const won = (n) => `${Math.round(Number(n) || 0).toLocaleString('ko-KR')}원`;
/** 부호를 붙인 금액(수입 +, 지출 −) */
export const signedWon = (n) => `${Number(n) > 0 ? '+' : Number(n) < 0 ? '−' : ''}${won(Math.abs(Number(n) || 0))}`;
/** 큰 금액 짧게: 1,234,000 → 123.4만 */
export function shortWon(n) {
  const v = Math.abs(Number(n) || 0);
  const s = Number(n) < 0 ? '−' : '';
  if (v >= 1e8) return `${s}${(v / 1e8).toFixed(v >= 1e9 ? 0 : 1)}억`;
  if (v >= 1e4) return `${s}${(v / 1e4).toFixed(v >= 1e6 ? 0 : 1).replace(/\.0$/, '')}만`;
  return `${s}${Math.round(v).toLocaleString('ko-KR')}`;
}
export const pct = (r) => `${Math.round((Number(r) || 0) * 100)}%`;
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
/** '2026-01-05' → '1월 5일 (월)' */
export function dayLabel(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y) return '';
  return `${m}월 ${d}일 (${DOW[new Date(y, m - 1, d).getDay()]})`;
}
export const monthLabel = (ym) => { const [y, m] = String(ym).split('-').map(Number); return `${y}년 ${m}월`; };
/** 금액 입력칸 글자 → 숫자 (쉼표·원 무시) */
export const parseAmount = (s) => Number(String(s || '').replace(/[^0-9]/g, '')) || 0;
