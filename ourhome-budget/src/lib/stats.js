/* ============================================================
   통계 — 순수 함수 (휴대폰에서 거래 목록으로 바로 계산한다. scripts/test-stats.mjs)

   기존 웹 앱은 서버 SQL 로 집계했다. 가정 하나의 거래는 많아야 한 해 수천 건이라
   휴대폰에서 계산해도 충분히 빠르고, 서버 비용도 없다.

   공통 규칙
     · excluded(집계 제외 — 이체·카드대금 등) 거래는 모든 합계에서 뺀다
     · 금액: 지출 음수, 수입 양수. 화면에는 지출을 양수로 보여 준다
     · 저축/투자 카테고리는 지출이 아니라 '저축'으로 따로 센다
   ============================================================ */
import { effectiveCategory, txL1, getL2 } from './categories.js';
import { addMonths, ym } from './dates.js';

/** 거래에 최종 카테고리·L1 을 붙인다 (한 번만 계산해 화면들이 같이 쓴다) */
export function prepare(txs, rules = []) {
  return (txs || []).map((t) => {
    const cat = effectiveCategory(t, rules);
    return { ...t, cat, l1: txL1(t, cat), l2: getL2(cat) };
  });
}

const counted = (t) => !t.excluded;
const abs = (n) => Math.abs(Number(n) || 0);

/** 기간 안의 거래 */
export const inRange = (txs, from, to) => txs.filter((t) => (!from || t.date >= from) && (!to || t.date <= to));

/** 합계 { income, expense, savings, net } — net = 수입 − 지출 − 저축 */
export function totals(prepared) {
  let income = 0; let expense = 0; let savings = 0;
  prepared.filter(counted).forEach((t) => {
    if (t.l1 === 'income') income += abs(t.amount);
    else if (t.l1 === 'savings') savings += -Number(t.amount || 0);   // 저축은 나간 돈(+), 해지는 들어온 돈(−)
    else expense += -Number(t.amount || 0);                          // 환불(+)은 지출을 줄인다
  });
  return { income, expense, savings, net: income - expense - savings };
}

/** 월별 합계 — 최근 n 달(이번 달 포함, 오래된 달부터) */
export function monthlySeries(prepared, endMonth, n = 6) {
  const months = Array.from({ length: n }, (_, i) => addMonths(endMonth, i - (n - 1)));
  const by = Object.fromEntries(months.map((m) => [m, []]));
  prepared.forEach((t) => { const m = ym(t.date); if (by[m]) by[m].push(t); });
  return months.map((m) => ({ month: m, ...totals(by[m]) }));
}

/** 카테고리별 지출(또는 수입) — 대분류(L2) 묶음 + 소분류. 큰 것부터 */
export function categoryBreakdown(prepared, l1 = 'expense') {
  const groups = {};
  prepared.filter((t) => counted(t) && t.l1 === l1).forEach((t) => {
    const v = l1 === 'income' ? abs(t.amount) : -Number(t.amount || 0);
    const g = (groups[t.l2] = groups[t.l2] || { l2: t.l2, total: 0, items: {} });
    g.total += v;
    g.items[t.cat] = (g.items[t.cat] || 0) + v;
  });
  const total = Object.values(groups).reduce((s, g) => s + g.total, 0);
  return Object.values(groups)
    .map((g) => ({
      l2: g.l2,
      total: g.total,
      ratio: total > 0 ? g.total / total : 0,
      items: Object.entries(g.items).map(([cat, v]) => ({ cat, total: v })).sort((a, b) => b.total - a.total),
    }))
    .filter((g) => g.total > 0)
    .sort((a, b) => b.total - a.total);
}

/** 예산 진행 — budgets: { [카테고리]: 금액 }. 이번 달 그 카테고리 지출과 비교 */
export function budgetProgress(prepared, budgets, month) {
  const spent = {};
  prepared.filter((t) => counted(t) && t.l1 === 'expense' && ym(t.date) === month).forEach((t) => {
    spent[t.cat] = (spent[t.cat] || 0) - Number(t.amount || 0);
  });
  return Object.entries(budgets || {})
    .filter(([, amt]) => Number(amt) > 0)
    .map(([cat, amt]) => {
      const s = Math.max(0, spent[cat] || 0);
      return { category: cat, budget: Number(amt), spent: s, ratio: s / Number(amt) };
    })
    .sort((a, b) => b.ratio - a.ratio);
}

export const ALERT_THRESHOLDS = [0.8, 1];

/** 이번에 새로 넘은 알림 문턱 — notified: { '카테고리|YYYY-MM|0.8': true } (기기에 저장) */
export function newAlerts(progress, month, notified = {}) {
  const out = [];
  progress.forEach((p) => {
    ALERT_THRESHOLDS.forEach((th) => {
      const key = `${p.category}|${month}|${th}`;
      if (p.ratio >= th && !notified[key]) out.push({ key, category: p.category, threshold: th, spent: p.spent, budget: p.budget });
    });
  });
  /* 같은 카테고리가 80%·100% 를 한꺼번에 넘었으면 100% 하나만 알린다 */
  const top = {};
  out.forEach((a) => { if (!top[a.category] || a.threshold > top[a.category].threshold) top[a.category] = a; });
  return { alerts: Object.values(top), keys: out.map((a) => a.key) };
}

/** 정기 결제(구독) 찾기 — 같은 가맹점이 최근 4달 중 3달 이상, 금액이 거의 같게(±10%) 나간 것 */
export function detectSubscriptions(prepared, endMonth) {
  const months = [0, 1, 2, 3].map((i) => addMonths(endMonth, -i));
  const by = {};
  prepared.filter((t) => counted(t) && t.l1 === 'expense').forEach((t) => {
    const m = ym(t.date);
    if (!months.includes(m)) return;
    const key = String(t.content || '').replace(/\s+/g, '').toLowerCase();
    if (!key) return;
    (by[key] = by[key] || []).push(t);
  });
  const out = [];
  Object.values(by).forEach((list) => {
    const perMonth = {};
    list.forEach((t) => { const m = ym(t.date); perMonth[m] = (perMonth[m] || 0) - Number(t.amount || 0); });
    const amounts = Object.values(perMonth);
    if (amounts.length < 3) return;
    const avg = amounts.reduce((s, v) => s + v, 0) / amounts.length;
    if (avg <= 0 || amounts.some((a) => Math.abs(a - avg) > avg * 0.1)) return;
    const last = list.reduce((a, b) => (a.date > b.date ? a : b));
    out.push({ content: last.content, monthly: Math.round(avg), months: amounts.length, lastDate: last.date, day: Number(last.date.slice(8, 10)), cat: last.cat });
  });
  return out.sort((a, b) => b.monthly - a.monthly);
}

/** 결제수단(카드·계좌)별 지출 — hidden: 숨긴 결제수단 목록 */
export function accountBreakdown(prepared, hidden = []) {
  const by = {};
  prepared.filter(counted).forEach((t) => {
    const k = t.paymentMethod || '(결제수단 없음)';
    const a = (by[k] = by[k] || { name: k, expense: 0, income: 0, count: 0, hidden: hidden.includes(k) });
    if (t.l1 === 'income') a.income += abs(t.amount); else a.expense += -Number(t.amount || 0);
    a.count += 1;
  });
  return Object.values(by).sort((a, b) => b.expense - a.expense);
}

/** 숨긴 결제수단의 거래를 뺀다 (모든 화면 공통) */
export const withoutHidden = (txs, hidden = []) => (hidden.length ? txs.filter((t) => !hidden.includes(t.paymentMethod)) : txs);
