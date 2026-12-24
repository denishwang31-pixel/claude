/* ============================================================
   송금 뒤 「납부 신고」 — 송금 완료 문구에서 금액·시각 읽기 (2026-12-24)

   흐름 (2026-12-24 앱 주인 결정 — 복사·붙여넣기는 쓰지 않는다)
     1) 회원이 [토스로 보내기]·[카카오페이로 보내기]·[계좌번호 복사]를 누르면 그 회비를 기억해 둔다.
        앱에 다시 들어오면 팝업 「송금하셨나요? [예] [아니오]」(같은 회비에 한 번만, 푸시는 안 보냄).
        [예] = 납부 신고 + "송금 완료 화면에서 [공유] → Court" 안내. [아니오] = 닫기. — OTA 로 된다
     2) 안드로이드: 송금 완료 화면 [공유] → Court → 로그인한 회원 본인의 그 달 회비 납부 신고로 자동 등록,
        공유 문구는 증거로 저장. 금액·일시·받은 계좌 끝 4자리를 회비·클럽 계좌와 대조해 다르면 총무 화면에 경고.
        — 공유 대상 등록(expo-share-intent)이라 **새 빌드부터** 된다
     신고는 기존 「확인 요청」(memberFees.claims)에 더해 남기고, 총무가 [회비 관리 › 미납 관리]에서
     확인·납부 처리한다(회원이 스스로 납부로 바꾸지는 못한다).

   출시 뒤로 미룬 것(PRE-LAUNCH.md 0-4f): 아이폰 공유 확장 · 이미지 증거 · 총무 폰 입금 알림 읽기

   문구 형식은 앱마다·업데이트마다 바뀐다. 못 읽으면 비워 두고 회원이 손으로 적는다 —
   억지로 맞추면 엉뚱한 금액이 들어간다.
   ============================================================ */

/** 금액 — 「30,000원」 「30000 원」 「3만원」 「3만 5천원」 */
export function parseAmount(text) {
  const s = String(text || '');
  const won = s.match(/(\d{1,3}(?:,\d{3})+|\d+)\s*원/);
  if (won) return Number(won[1].replace(/,/g, '')) || null;
  const man = s.match(/(\d+)\s*만\s*(?:(\d+)\s*천)?\s*원/);
  if (man) return Number(man[1]) * 10000 + (man[2] ? Number(man[2]) * 1000 : 0);
  return null;
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * 시각 — 'YYYY-MM-DD HH:MM'(못 읽으면 null). 연도가 없으면 기준 날짜의 연도.
 * 「2026.12.24 15:20」 「2026-12-24 15:20」 「12월 24일 오후 3:20」 「12.24 15:20」
 */
export function parseWhen(text, refYmd) {
  const s = String(text || '');
  const ref = /^\d{4}-\d{2}-\d{2}$/.test(String(refYmd || '')) ? refYmd : null;
  let y = ref ? Number(ref.slice(0, 4)) : null;
  let mo = null; let d = null;
  let m = s.match(/(\d{4})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})/);
  if (m) { y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]); }
  else {
    m = s.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/) || s.match(/(?:^|\s)(\d{1,2})[./](\d{1,2})(?=\s|$|\()/);
    if (m) { mo = Number(m[1]); d = Number(m[2]); }
  }
  if (!y || !mo || !d || mo > 12 || d > 31) return null;
  let hh = null; let mm = null;
  const t = s.match(/(오전|오후)?\s*(\d{1,2}):(\d{2})/);
  if (t) {
    hh = Number(t[2]); mm = Number(t[3]);
    if (t[1] === '오후' && hh < 12) hh += 12;
    if (t[1] === '오전' && hh === 12) hh = 0;
    if (hh > 23 || mm > 59) { hh = null; mm = null; }
  }
  return `${y}-${pad(mo)}-${pad(d)}${hh != null ? ` ${pad(hh)}:${pad(mm)}` : ''}`;
}

/** 어떤 앱 문구인지(표시용) */
export function guessMethod(text) {
  const s = String(text || '');
  if (/토스|toss/i.test(s)) return 'toss';
  if (/카카오\s*페이|kakao\s*pay/i.test(s)) return 'kakaopay';
  if (/네이버\s*페이|naver\s*pay/i.test(s)) return 'naverpay';
  return '';
}

export const METHOD_NAME = { toss: '토스', kakaopay: '카카오페이', naverpay: '네이버페이', copy: '계좌 이체' };

/**
 * 입금 계좌(받는 계좌) — 은행 이름과 끝 4자리. 카카오페이 「입금계좌: 국민 4105」,
 * 토스 등은 형식을 몰라 「계좌」 근처의 4자리만 넓게 찾는다. 못 읽으면 null.
 */
export function parseAccount(text) {
  const s = String(text || '');
  const m = s.match(/(?:입금\s*계좌|받는\s*계좌|계좌)\s*[:：]?\s*([가-힣A-Za-z]+(?:은행|뱅크)?)?\s*[*\d-]*?(\d{4})(?!\d)/);
  if (!m) return null;
  return { bank: (m[1] || '').replace(/은행$/, ''), last4: m[2] };
}

/** 송금 완료 문구 → 신고 초안 */
export function reportFromText(text, refYmd, fallbackMethod = '') {
  const evidence = String(text || '').replace(/\s+\n/g, '\n').trim().slice(0, 500);
  const acct = parseAccount(evidence);
  return {
    amount: parseAmount(evidence),
    paidAt: parseWhen(evidence, refYmd),
    method: guessMethod(evidence) || fallbackMethod || '',
    acctBank: acct?.bank || '',
    acctLast4: acct?.last4 || '',
    evidence,
  };
}

/* ---------- 공유로 바로 신고 (안드로이드, 2026-12-24) ----------
   송금 완료 화면 [공유] → Court. 신원은 **공유한 계정**(로그인한 회원 본인)으로 정한다 —
   문구 속 이름은 가려져 오므로(황*현) 이름으로 맞추지 않는다. */

/**
 * 어느 달 회비 신고로 올릴지.
 *   1) 방금 [납부하기]로 송금 앱에 다녀온 달(pendingKey)이 아직 미납이면 그 달
 *   2) 아니면 금액이 같은 미납 달 중 가장 오래된 달
 *   3) 아니면 가장 오래된 미납 달
 *   4) 미납이 없으면 null(신고할 곳 없음 — 화면이 알린다)
 * @param periods memberFees.periods — { 'YYYY-MM': { paid, amount } }
 */
export function pickPeriod(periods, amount, pendingKey = null) {
  const unpaid = Object.entries(periods || {})
    .filter(([, v]) => v && !v.paid)
    .map(([key, v]) => ({ key, amount: Number(v.amount) || 0 }))
    .sort((a, b) => a.key.localeCompare(b.key));
  if (!unpaid.length) return null;
  if (pendingKey && unpaid.some((u) => u.key === pendingKey)) return pendingKey;
  const same = amount ? unpaid.find((u) => u.amount === Number(amount)) : null;
  return (same || unpaid[0]).key;
}

const digitsOnly = (x) => String(x || '').replace(/[^0-9]/g, '');

/**
 * 총무 화면 경고 — 신고 내용이 회비·클럽 계좌와 맞지 않는 것들.
 * @param claim  { amount, paidAt, acctLast4, acctBank }
 * @param due    그 달 회비
 * @param account 클럽 계좌 { bank, number }
 * @param todayStr 'YYYY-MM-DD'
 * @returns string[]  (비면 이상 없음)
 */
export function claimWarnings(claim, due, account, todayStr) {
  const out = [];
  if (!claim) return out;
  if (claim.amount && due && Number(claim.amount) !== Number(due)) {
    out.push(`금액 ${Number(claim.amount).toLocaleString()}원 · 회비 ${Number(due).toLocaleString()}원과 다름`);
  }
  const clubLast4 = digitsOnly(account?.number).slice(-4);
  if (claim.acctLast4 && clubLast4 && claim.acctLast4 !== clubLast4) {
    out.push(`받은 계좌 끝자리 ${claim.acctLast4} · 클럽 계좌(${clubLast4})와 다름`);
  }
  if (claim.acctBank && account?.bank && !String(account.bank).includes(claim.acctBank) && !String(claim.acctBank).includes(account.bank)) {
    out.push(`받은 은행 ${claim.acctBank} · 클럽 계좌 은행(${account.bank})과 다름`);
  }
  const day = String(claim.paidAt || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day) && /^\d{4}-\d{2}-\d{2}$/.test(String(todayStr || ''))) {
    if (day > todayStr) out.push(`송금 일시 ${day}가 오늘보다 뒤`);
    else {
      const diff = (Date.parse(todayStr) - Date.parse(day)) / 86400000;
      if (diff > 45) out.push(`송금 일시 ${day} — ${Math.round(diff)}일 전 송금`);
    }
  }
  return out;
}

/** 총무에게 보일 한 줄 */
export function reportNote(r) {
  if (!r) return '';
  return [
    r.method ? `${METHOD_NAME[r.method] || r.method}로` : '',
    r.amount ? `${Number(r.amount).toLocaleString()}원` : '',
    r.paidAt ? `${r.paidAt.slice(5).replace('-', '/')}` : '',
    '송금했습니다',
  ].filter(Boolean).join(' ');
}

/** 신고 금액이 그 달 회비와 다른가(총무 화면 경고) */
export const amountMismatch = (claim, due) =>
  !!claim?.amount && !!due && Number(claim.amount) !== Number(due);

export default {
  parseAmount, parseWhen, guessMethod, parseAccount, reportFromText, reportNote, amountMismatch, METHOD_NAME,
  pickPeriod, claimWarnings,
};
