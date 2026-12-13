/* ============================================================
   가계부 데이터 — 화면 전체가 같이 쓰는 구독 한 벌

   · 거래: 처음엔 최근 13개월만 구독한다(그보다 오래된 건 내역 화면의 [더 불러오기]).
     한 가정의 1년 거래는 많아야 수천 건이라 휴대폰에서 통계를 바로 계산한다(stats.js).
   · 규칙·예산·설정(숨긴 계좌)·가계부(구성원) 문서도 여기서 구독한다.
   · 누가(구성원) 보기 필터 — 모든 화면 공통
   · 예산 알림: 데이터가 바뀔 때 이번 달 예산 80%·100% 를 새로 넘은 것만 로컬 알림(budgetAlerts.js)
   ============================================================ */
import React, { useEffect, useMemo, useState } from 'react';
import { BudgetCtx, useApp } from './AppCtx';
import { subHousehold, subTransactions, subRules, subBudgets, subSettings } from '../lib/store';
import { prepare, withoutHidden } from '../lib/stats';
import { addMonths, today } from '../lib/dates';
import { checkBudgetAlerts } from '../lib/budgetAlerts';

export function BudgetProvider({ children }) {
  const { householdId } = useApp();
  const [household, setHousehold] = useState(null);
  const [txs, setTxs] = useState(null);
  const [rules, setRules] = useState([]);
  const [budgets, setBudgets] = useState({});
  const [settings, setSettings] = useState({});
  const [error, setError] = useState('');
  const [owner, setOwner] = useState('');           // '' = 전체, 아니면 구성원 uid
  const [monthsBack, setMonthsBack] = useState(13); // 구독 범위

  const from = useMemo(() => `${addMonths(today().slice(0, 7), -(monthsBack - 1))}-01`, [monthsBack]);

  useEffect(() => {
    if (!householdId) return undefined;
    const onErr = (e) => setError(String(e?.code || e?.message || e));
    const unsubs = [
      subHousehold(householdId, setHousehold, onErr),
      subTransactions(householdId, from, setTxs, onErr),
      subRules(householdId, setRules, onErr),
      subBudgets(householdId, setBudgets, onErr),
      subSettings(householdId, setSettings, onErr),
    ];
    return () => unsubs.forEach((u) => u && u());
  }, [householdId, from]);

  const hidden = settings?.hiddenAccounts || [];
  /* 모든 화면이 쓰는 최종 거래: 숨긴 계좌 빼고 → 누가 필터 → 카테고리 계산 */
  const prepared = useMemo(() => {
    if (!txs) return [];
    const visible = withoutHidden(txs, hidden).filter((t) => !owner || t.owner === owner);
    return prepare(visible, rules);
  }, [txs, rules, hidden, owner]);
  /* 예산 알림은 누가 필터와 상관없이 가계부 전체로 본다 */
  const preparedAll = useMemo(() => (txs ? prepare(withoutHidden(txs, hidden), rules) : []), [txs, rules, hidden]);

  useEffect(() => {
    if (txs && Object.keys(budgets).length) checkBudgetAlerts(householdId, preparedAll, budgets).catch(() => {});
  }, [preparedAll, budgets, householdId, txs]);

  const members = useMemo(() => {
    const m = household?.members || {};
    return (household?.memberUids || []).map((uid) => ({ uid, name: m[uid]?.name || '이름 없음', role: m[uid]?.role || 'member', joinedAt: m[uid]?.joinedAt || 0 }))
      .sort((a, b) => a.joinedAt - b.joinedAt);
  }, [household]);
  const nameOf = (uid) => members.find((m) => m.uid === uid)?.name || '';

  const value = {
    household, members, nameOf, txs, prepared, rules, budgets, settings, hidden, error,
    loading: txs === null, owner, setOwner, from, monthsBack, loadMore: () => setMonthsBack((n) => n + 12),
  };
  return <BudgetCtx.Provider value={value}>{children}</BudgetCtx.Provider>;
}

export default BudgetProvider;
