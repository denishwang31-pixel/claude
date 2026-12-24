/* ============================================================
   「송금하셨나요?」 팝업용 기억 (2026-12-24, src/lib/payReport.js 흐름 1)

   회원이 [토스로 보내기]·[카카오페이로 보내기]·[계좌번호 복사]를 누르면 그 회비를 이 기기에 적어 둔다.
   앱에 다시 들어오면 한 번 묻는다. 같은 회비(클럽+달)에는 한 번만 — 물어본 회비를 따로 적어 둔다.
   푸시는 보내지 않는다(앱 주인 결정). 7일이 지난 기억은 묻지 않고 버린다.
   ============================================================ */
import { getJSON, setJSON } from './deviceStore';

const PENDING = 'pay.pending';
const ASKED = 'pay.asked';
const TTL = 7 * 86400000;

/** 송금 버튼을 눌렀다 — { clubId, key, method, amount } */
export async function rememberPay(p) {
  if (!p?.clubId || !p?.key) return;
  await setJSON(PENDING, { ...p, at: Date.now() });
}

/** 방금 송금하러 간 달(공유 신고가 어느 달인지 고를 때) */
export async function pendingKey(clubId) {
  const p = await getJSON(PENDING, null);
  return p && p.clubId === clubId && Date.now() - (p.at || 0) < TTL ? p.key : null;
}

/** 지금 물어볼 것이 있나 — 있으면 그 기억, 없으면 null */
export async function promptDue(clubId, now = Date.now()) {
  const p = await getJSON(PENDING, null);
  if (!p || p.clubId !== clubId) return null;
  if (now - (p.at || 0) > TTL) return null;
  const asked = await getJSON(ASKED, {});
  if (asked[`${p.clubId}_${p.key}`]) return null;
  return p;
}

/** 물어봤다 — 같은 회비에는 다시 묻지 않는다 */
export async function markAsked(p) {
  if (!p?.clubId || !p?.key) return;
  const asked = await getJSON(ASKED, {});
  asked[`${p.clubId}_${p.key}`] = Date.now();
  /* 오래된 표시는 버린다(기기 저장 크기) */
  Object.keys(asked).forEach((k) => { if (Date.now() - asked[k] > 400 * 86400000) delete asked[k]; });
  await setJSON(ASKED, asked);
}

export default { rememberPay, pendingKey, promptDue, markAsked };
