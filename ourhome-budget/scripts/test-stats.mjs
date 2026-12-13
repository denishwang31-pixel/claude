/* 통계 검사 — 합계·월별·카테고리·예산 알림·구독 찾기·결제수단 */
import assert from 'node:assert/strict';
import {
  prepare, totals, monthlySeries, categoryBreakdown, budgetProgress, newAlerts, detectSubscriptions, accountBreakdown, withoutHidden, inRange,
} from '../src/lib/stats.js';

let n = 0;
const t = (name, fn) => { fn(); n += 1; };
const tx = (date, content, amount, extra = {}) => ({ date, content, amount, ...extra });

const base = prepare([
  tx('2026-01-25', '급여', 3000000, { autoCategory: '근로소득' }),
  tx('2026-01-05', '넷플릭스', -13500, { autoCategory: '구독비', paymentMethod: '현대카드' }),
  tx('2026-01-10', '이마트', -80000, { autoCategory: '식비', paymentMethod: '삼성카드' }),
  tx('2026-01-11', '배민', -20000, { autoCategory: '외식&배달', paymentMethod: '삼성카드' }),
  tx('2026-01-12', '이마트 환불', 10000, { autoCategory: '식비', customCategory: '식비', paymentMethod: '삼성카드' }),
  tx('2026-01-15', '적금', -500000, { autoCategory: '적금' }),
  tx('2026-01-20', '카드대금', -400000, { autoCategory: '기타_기타', excluded: true }),
  tx('2025-12-05', '넷플릭스', -13500, { autoCategory: '구독비' }),
  tx('2025-11-05', '넷플릭스', -13500, { autoCategory: '구독비' }),
  tx('2025-12-01', '이마트', -60000, { autoCategory: '식비' }),
]);

t('합계: 제외 거래 빼고, 저축은 따로, 환불(+)은 수입으로', () => {
  const jan = totals(inRange(base, '2026-01-01', '2026-01-31'));
  assert.equal(jan.expense, 113500);       // 13,500 + 80,000 + 20,000 (카드대금 제외)
  assert.equal(jan.savings, 500000);
  assert.equal(jan.income, 3010000);       // 급여 + 환불 1만(들어온 돈)
  assert.equal(jan.net, 3010000 - 113500 - 500000);
});
t('월별 합계: 빈 달도 0 으로 채운다', () => {
  const s = monthlySeries(base, '2026-01', 4);
  assert.deepEqual(s.map((x) => x.month), ['2025-10', '2025-11', '2025-12', '2026-01']);
  assert.equal(s[0].expense, 0);
  assert.equal(s[2].expense, 73500);
});
t('카테고리별: 대분류 묶음, 큰 것부터, 비율 합 1', () => {
  const b = categoryBreakdown(inRange(base, '2026-01-01', '2026-01-31'));
  assert.equal(b[0].l2, '생활비');
  assert.equal(b[0].total, 100000);
  assert.equal(Math.round(b.reduce((s, g) => s + g.ratio, 0) * 1000), 1000);
});
t('예산 진행과 알림(80%·100%), 같은 카테고리는 높은 것 하나만', () => {
  const p = budgetProgress(base, { 식비: 90000, 외식배달없음: 0, '외식&배달': 25000 }, '2026-01');
  const food = p.find((x) => x.category === '식비');
  assert.equal(food.spent, 80000);
  const { alerts, keys } = newAlerts(p, '2026-01', {});
  assert.deepEqual(alerts.map((a) => [a.category, a.threshold]).sort(), [['식비', 0.8], ['외식&배달', 0.8]]);
  const again = newAlerts(p, '2026-01', Object.fromEntries(keys.map((k) => [k, true])));
  assert.equal(again.alerts.length, 0);   // 이미 알린 문턱은 다시 안 알린다
  const over = newAlerts(budgetProgress(base, { 식비: 50000 }, '2026-01'), '2026-01', {});
  assert.deepEqual(over.alerts.map((a) => a.threshold), [1]);
});
t('구독 찾기: 3달 넘게 같은 금액', () => {
  const s = detectSubscriptions(base, '2026-01');
  assert.equal(s.length, 1);
  assert.equal(s[0].content, '넷플릭스');
  assert.equal(s[0].monthly, 13500);
  assert.equal(s[0].day, 5);
});
t('결제수단별·숨긴 계좌', () => {
  const a = accountBreakdown(base, ['현대카드']);
  const sam = a.find((x) => x.name === '삼성카드');
  assert.equal(sam.expense, 100000);   // 80,000 + 20,000 (환불은 합계와 같게 '들어온 돈'으로 센다)
  assert.equal(sam.income, 10000);
  assert.equal(a.find((x) => x.name === '현대카드').hidden, true);
  assert.equal(withoutHidden(base, ['현대카드']).some((x) => x.paymentMethod === '현대카드'), false);
});

console.log(`✓ test-stats: ${n}개 통과`);
