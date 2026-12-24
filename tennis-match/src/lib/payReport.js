/* ============================================================
   송금 뒤 「납부 신고」 — 송금 완료 문구에서 금액·시각 읽기 (2026-12-24)

   지금 빌드로 되는 범위(새 스토어 빌드 없이, OTA)
     회원이 [토스로 보내기]·[카카오페이로 보내기]로 송금 앱에 다녀오면, 그 달 카드에
     「송금하셨나요? [납부 신고]」가 뜬다. 송금 완료 화면의 [복사]·[공유 → 복사] 로
     문구를 복사해 두었다면 [붙여넣기]로 금액·시각을 자동으로 채운다.
     신고는 기존 「확인 요청」(memberFees.claims)에 수단·금액·시각·증거 문구를 더해 남기고,
     총무가 [회비 관리 › 미납 관리]에서 확인·납부 처리한다(회원이 스스로 납부로 바꾸지는 못한다).

   다음 빌드로 미룬 것(PRE-LAUNCH.md 0-4f)
     · 공유 대상으로 Court 를 고르면 바로 신고(안드로이드 공유 대상 등록 / 아이폰 공유 확장) — 새 빌드 필요
     · 송금 완료 화면 이미지 저장 — 사진 저장소(Storage)·사진 고르기 모듈이 필요
     · 총무 폰 입금 알림 읽기 — 안드로이드 알림 접근 권한(플레이 심사 고지 필요)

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

/** 송금 완료 문구 → 신고 초안 */
export function reportFromText(text, refYmd, fallbackMethod = '') {
  const evidence = String(text || '').replace(/\s+\n/g, '\n').trim().slice(0, 500);
  return {
    amount: parseAmount(evidence),
    paidAt: parseWhen(evidence, refYmd),
    method: guessMethod(evidence) || fallbackMethod || '',
    evidence,
  };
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

export default { parseAmount, parseWhen, guessMethod, reportFromText, reportNote, amountMismatch, METHOD_NAME };
