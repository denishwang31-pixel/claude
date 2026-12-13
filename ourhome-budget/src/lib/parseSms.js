/* ============================================================
   결제 문자(카드 승인·은행 입출금) 붙여넣기 → 거래 — 기존 웹 앱 parseSms.ts 를 옮김
   ⚠️ 앱은 문자 수신 권한을 받지 않는다(READ_SMS 막아 둠 — app.json). 이용자가 복사해 붙인 글만 읽는다.
   ============================================================ */
import { resolveYearlessDate, today } from './dates.js';
const ISSUERS = [
  "신한카드",
  "삼성카드",
  "현대카드",
  "국민카드",
  "KB국민",
  "롯데카드",
  "우리카드",
  "하나카드",
  "농협카드",
  "비씨카드",
  "BC카드",
  "씨티카드",
  "카카오뱅크",
  "카카오페이",
  "토스",
  "네이버페이",
  "페이코",
  "신한은행",
  "국민은행",
  "우리은행",
  "하나은행",
  "농협은행",
  "기업은행",
  "새마을",
  "케이뱅크"
];
function pad2(n) {
  return String(n).padStart(2, "0");
}
function parsePaymentSms(text, now = new Date()) {
  const raw = (text ?? "").trim();
  if (!raw)
    return null;
  const flat = raw.replace(/\s+/g, " ");
  const amounts = [...flat.matchAll(/([\d]{1,3}(?:,\d{3})+|\d+)\s*원/g)].map((m2) => Number(m2[1].replace(/,/g, "")));
  if (amounts.length === 0)
    return null;
  const amount = amounts[0];
  if (!amount || amount <= 0)
    return null;
  const isCancel = /취소/.test(flat);
  const isIncome = /입금|급여|이체입금/.test(flat) && !/출금/.test(flat);
  const txType = isIncome ? "수입" : "지출";
  let txDate = "";
  let m = flat.match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/) || flat.match(/(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (m) {
    const y = m[1].length === 2 ? `20${m[1]}` : m[1];
    txDate = `${y}-${pad2(m[2])}-${pad2(m[3])}`;
  } else if (m = flat.match(/(\d{1,2})[.\-/월\s]+(\d{1,2})\s*일?/)) {
    txDate = resolveYearlessDate(Number(m[1]), Number(m[2]), now);
  } else {
    txDate = today(now);
  }
  const tm = flat.match(/(\d{1,2}):(\d{2})/);
  const txTime = tm ? `${pad2(tm[1])}:${tm[2]}` : "";
  const issuer = ISSUERS.find((i) => flat.includes(i)) ?? "";
  const cleaned = flat.replace(/\[.*?\]/g, " ").replace(/\(\d+\)/g, " ").replace(/\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2}/g, " ").replace(/\d{2}[.\-/]\d{1,2}[.\-/]\d{1,2}/g, " ").replace(/\d{1,2}[.\-/]\d{1,2}/g, " ").replace(/\d{1,2}[:.]\d{2}/g, " ").replace(/[\d,]+\s*원/g, " ").replace(/(잔액|누적|할부|일시불|승인|출금|입금|사용|이체|취소)/g, " ").trim();
  const toks = cleaned.split(/\s+/).map((t) => t.replace(/님$/, "")).filter((t) => t && !/^\d+$/.test(t) && t.length > 1 && !ISSUERS.some((i) => i.includes(t) || t.includes(i)));
  let content = toks[toks.length - 1] ?? "";
  if (!content)
    content = issuer || "문자입력";
  if (isCancel)
    content = `[취소] ${content}`;
  return { txDate, txTime, amount, txType, content, issuer, raw };
}
/** 붙여 넣은 글을 문자 단위로 나눈다 — 빈 줄 또는 [Web발신] 기준 */
function splitMessages(text) {
  return String(text || '').split(/\n\s*\n|(?=\[Web발신\])/).map((s) => s.trim()).filter(Boolean);
}
export {
  parsePaymentSms,
  splitMessages
};
