/* 예산 알림 — 이번 달 예산의 80%·100% 를 새로 넘으면 휴대폰 알림 (기존 웹 앱의 예산 알림을 옮김)
   · 한 문턱은 한 번만 알린다(기기에 기록 — deviceStore). 가족 각자의 휴대폰에서 각자 한 번씩
   · 알림 권한이 없으면 조용히 넘어간다. 서버 푸시가 아니라 로컬 알림이라 앱이 데이터를 받을 때 확인한다
   · expo-notifications 는 부를 때 불러온다(Court 원칙: 네이티브 모듈은 쓸 때) */
import { budgetProgress, newAlerts } from './stats.js';
import { today } from './dates.js';
import { categoryLabel } from './categories.js';
import { getJSON, setJSON } from './deviceStore';

const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;

export async function checkBudgetAlerts(householdId, prepared, budgets) {
  const month = today().slice(0, 7);
  const key = `budgetAlerts_${householdId}`;
  const notified = (await getJSON(key, {})) || {};
  const { alerts, keys } = newAlerts(budgetProgress(prepared, budgets, month), month, notified);
  if (!keys.length) return [];
  /* 지난달 기록은 치운다 */
  const next = Object.fromEntries(Object.entries(notified).filter(([k]) => k.includes(`|${month}|`)));
  keys.forEach((k) => { next[k] = true; });
  await setJSON(key, next);
  try {
    const N = await import('expo-notifications');
    const perm = await N.getPermissionsAsync();
    if (!perm.granted) return alerts;
    for (const a of alerts) {
      await N.scheduleNotificationAsync({
        content: {
          title: a.threshold >= 1 ? `'${categoryLabel(a.category)}' 예산을 넘었어요` : `'${categoryLabel(a.category)}' 예산의 80%를 썼어요`,
          body: `이번 달 ${won(a.spent)} / 예산 ${won(a.budget)}`,
        },
        trigger: null,
      });
    }
  } catch (e) { /* 알림을 못 띄워도 앱은 계속 */ }
  return alerts;
}

export async function askNotificationPermission() {
  try {
    const N = await import('expo-notifications');
    const cur = await N.getPermissionsAsync();
    if (cur.granted) return true;
    const r = await N.requestPermissionsAsync();
    return !!r.granted;
  } catch (e) { return false; }
}
