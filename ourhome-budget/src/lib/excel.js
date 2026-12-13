/* ============================================================
   엑셀 가져오기·내보내기 — 기존 웹 앱 parseExcel.ts 를 Court 의 xlsxLite(fflate) 위로 옮김

   가져오기
     · 뱅크샐러드 내보내기(「가계부 내역」 시트) — 날짜·시간·타입·대분류·소분류·내용·금액·결제수단·메모
     · 그 밖의 카드사·은행 내역 — 머리줄을 찾아 열 이름으로 맞춘다(날짜·내용·금액 또는 입금/출금)
     · 이 앱에서 내려받은 엑셀(「거래내역」 시트) — 그대로 다시 올릴 수 있다
   ⚠️ .xls(예전 형식)·CSV 는 못 읽는다 — 엑셀에서 「Excel 통합 문서(.xlsx)」로 저장해 올린다.
   ⚠️ 파일은 휴대폰 안에서만 읽는다. 원본은 서버로 보내지 않는다(개인정보처리방침 1항).

   결과 행 모양 (거래 문서와 같은 이름)
     { date, time, txType, category, subCategory, content, amount, paymentMethod, memo }
     amount: 지출은 음수, 수입은 양수
   ============================================================ */
import { readXlsx, writeXlsx } from './xlsxLite.js';
import { normalizeDate, extractTime } from './dates.js';
import { categoryLabel, getL2, L1_LABEL, txL1 } from './categories.js';

const toNumber = (v) => {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/[^0-9.\-]/g, '');
  return s ? parseFloat(s) : 0;
};
const str = (v) => String(v ?? '').trim();

const FIELD_ALIASES = {
  date: ['날짜', '거래일시', '거래일자', '거래일', '이용일', '이용일자', '이용일시', '승인일시', '승인일자', '매출일자', '사용일', '거래 일자', 'date'],
  time: ['시간', '거래시각', '승인시간', 'time'],
  content: ['내용', '가맹점', '가맹점명', '적요', '이용하신곳', '사용처', '거래내용', '이용내역', '내역', '상호', '가맹점정보', '이용가맹점', '받는분/보내는분', 'content'],
  amount: ['금액', '이용금액', '승인금액', '거래금액', '결제금액', '사용금액', 'amount'],
  outAmount: ['출금', '출금액', '출금금액', '지급', '보내신금액', '출금(원)'],
  inAmount: ['입금', '입금액', '입금금액', '맡기신금액', '입금(원)'],
  type: ['타입', '구분', '입출금구분', '거래구분', '유형', 'type'],
  category: ['대분류', '카테고리', '분류'],
  subCategory: ['소분류'],
  paymentMethod: ['결제수단', '카드', '카드명', '카드종류', '결제방법', '계좌', '은행', '카드구분'],
  memo: ['메모', '비고', 'note', 'memo'],
  owner: ['누가', '사용자'],
  excluded: ['집계제외'],
};

export function matchField(header) {
  const h = str(header).replace(/\s+/g, '');
  if (!h) return null;
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    if (aliases.some((a) => h === a.replace(/\s+/g, ''))) return field;
  }
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    if (aliases.some((a) => { const c = a.replace(/\s+/g, ''); return c.length >= 2 && h.includes(c); })) return field;
  }
  return null;
}

function buildRow(get, hasInOut, now) {
  const date = normalizeDate(get('date'), now);
  const content = str(get('content'));
  if (!date || !content) return null;
  let amount;
  let txType;
  if (hasInOut) {
    const inc = toNumber(get('inAmount'));
    const out = toNumber(get('outAmount'));
    amount = inc - out;
    txType = inc > 0 ? '수입' : '지출';
  } else {
    const a = toNumber(get('amount'));
    const t = str(get('type'));
    if (/이체/.test(t)) { amount = a; txType = '이체'; }
    else if (/입금|수입/.test(t)) { amount = Math.abs(a); txType = '수입'; }
    else if (/출금|지출|승인|결제|사용/.test(t)) { amount = -Math.abs(a); txType = '지출'; }
    else { amount = a < 0 ? a : -Math.abs(a); txType = amount < 0 ? '지출' : '수입'; }   // 부호 없는 카드 내역은 지출
  }
  if (!amount) return null;
  return {
    date,
    time: extractTime(get('time')) || extractTime(get('date')),
    txType,
    category: str(get('category')),
    subCategory: str(get('subCategory')),
    content,
    amount,
    paymentMethod: str(get('paymentMethod')),
    memo: str(get('memo')),
    owner: str(get('owner')),
    excluded: /^(y|yes|o|예|제외|true|1)$/i.test(str(get('excluded'))),
  };
}

/** 머리줄을 찾아(앞 12줄 중 열 이름이 가장 많이 맞는 줄) 거래로 바꾼다 */
export function parseSheetRows(aoa, now = new Date()) {
  let headerIdx = -1; let best = 0; let colMap = {};
  for (let i = 0; i < Math.min(aoa.length, 12); i += 1) {
    const map = {};
    let score = 0;
    (aoa[i] || []).forEach((cell, idx) => {
      const f = matchField(cell);
      if (f && !(f in map)) { map[f] = idx; score += 1; }
    });
    if (score > best) { best = score; headerIdx = i; colMap = map; }
  }
  if (headerIdx < 0 || !('date' in colMap) || !('content' in colMap)) return [];
  const hasInOut = 'inAmount' in colMap || 'outAmount' in colMap;
  if (!hasInOut && !('amount' in colMap)) return [];
  const out = [];
  for (let i = headerIdx + 1; i < aoa.length; i += 1) {
    const row = aoa[i] || [];
    const get = (f) => (f in colMap ? row[colMap[f]] : '');
    const r = buildRow(get, hasInOut, now);
    if (r) out.push(r);
  }
  return out;
}

/** .xlsx 바이트 → { rows, format } */
export function parseTransactionBytes(u8, now = new Date()) {
  const book = readXlsx(u8);
  const names = Object.keys(book);
  const pick = names.find((n) => n.includes('가계부 내역')) || names.find((n) => n.includes('거래내역'));
  const ordered = pick ? [pick, ...names.filter((n) => n !== pick)] : names;
  for (const name of ordered) {
    const rows = parseSheetRows(book[name], now);
    if (rows.length) {
      const fromApp = name.includes('거래내역') && !name.includes('가계부 내역');
      const format = name.includes('가계부 내역') ? '뱅크샐러드' : fromApp ? '우리집 가계부' : '카드사·은행(자동 맞춤)';
      /* 이 앱에서 내려받은 파일: 대분류 칸이 앱 카테고리 그대로다 — 카드사 매핑을 다시 태우면
         '식비'가 '외식&배달'로 바뀐다(뱅크샐러드 '식비' 규칙). 그래서 표시만 해 두고 그대로 쓴다. */
      return { rows: fromApp ? rows.map((r) => ({ ...r, fromApp: true })) : rows, format, sheet: name };
    }
  }
  return { rows: [], format: '인식 실패', sheet: '' };
}

/* ---------------- 내보내기 ---------------- */
export const EXPORT_HEADER = ['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '결제수단', '메모', '누가', '집계제외'];

/**
 * txs: 거래 목록, catOf: tx → 최종 카테고리, ownerName: uid → 이름
 * 다시 올리면 그대로 읽히도록 열 이름을 가져오기 별칭에 맞춘다(대분류 칸에 앱 카테고리 키).
 */
export function exportRows(txs, catOf, ownerName = (x) => x || '') {
  const rows = [EXPORT_HEADER];
  [...txs].sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`)).forEach((t) => {
    const cat = catOf(t);
    rows.push([
      t.date, t.time || '', L1_LABEL[txL1(t, cat)], cat, getL2(cat) === categoryLabel(cat) ? '' : categoryLabel(cat),
      t.content || '', Number(t.amount) || 0, t.paymentMethod || '', t.memo || '', ownerName(t.owner), t.excluded ? 'Y' : '',
    ]);
  });
  return rows;
}

/** 엑셀 파일(바이트) 만들기 — 「거래내역」 시트 하나 */
export function buildExportXlsx(txs, catOf, ownerName) {
  return writeXlsx([{
    name: '거래내역',
    header: true,
    rows: exportRows(txs, catOf, ownerName),
    widths: [11, 9, 7, 12, 10, 28, 12, 16, 20, 8, 8],
  }]);
}
