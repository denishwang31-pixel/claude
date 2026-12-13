/* ============================================================
   카테고리 체계 — L1(지출/저축·투자/수입) → L2(대분류) → L3(소분류 키)
   기존 웹 앱(client/src/lib/categories.ts + 서버 bankSaladMapSQL)을 옮겼다.

   바뀐 점
     · 사람 이름이 박힌 카테고리(교육_서준·병원_혜진·용돈_동현 …)를 없앴다. 누구에게 쓴 돈인지는
       거래의 '누가'(owner — 가족 구성원) 칸으로 구분한다. 일반 사용자용 앱이라 이름을 박아 둘 수 없다.
     · 서버 SQL 로 하던 분류를 순수 함수로 — 휴대폰·서버 함수·검사(node) 모두에서 같은 결과.

   분류 우선순위 (effectiveCategory)
     직접 고른 것(customCategory) > 내 분류 규칙(rules) > 카드사 대분류 매핑 > 가맹점 키워드 > 기타
   ============================================================ */
import { classifyByKeywords } from './keywordCategories.js';

/** 지출 L2 → L3 */
export const EXPENSE_TREE = [
  { l2: '생활비', items: [
    { key: '식비', label: '식비' },
    { key: '외식&배달', label: '외식&배달' },
    { key: '카페', label: '카페' },
    { key: '쇼핑', label: '쇼핑' },
    { key: '생활비_기타', label: '기타' },
  ] },
  { l2: '교통/통신', items: [
    { key: '교통비', label: '교통비' },
    { key: '차량유지비', label: '차량유지비' },
    { key: '통신비', label: '통신비' },
    { key: '구독비', label: '구독비' },
  ] },
  { l2: '주거', items: [
    { key: '월세', label: '월세' },
    { key: '공과금', label: '공과금' },
    { key: '대출이자', label: '대출이자' },
  ] },
  { l2: '교육', items: [{ key: '교육', label: '교육' }] },
  { l2: '병원', items: [{ key: '병원', label: '병원·약국' }] },
  { l2: '보험', items: [{ key: '보험', label: '보험' }] },
  { l2: '여가/문화', items: [
    { key: '여행&문화생활', label: '여행&문화생활' },
    { key: '미용', label: '미용' },
    { key: '운동', label: '운동' },
    { key: '여가_기타', label: '기타' },
  ] },
  { l2: '경조사', items: [{ key: '경조사', label: '경조사' }] },
  { l2: '용돈', items: [{ key: '용돈', label: '용돈' }] },
  { l2: '기타', items: [
    { key: '세금', label: '세금' },
    { key: '기타_기타', label: '기타' },
  ] },
];

export const SAVINGS_TREE = [
  { l2: '저축', items: ['저축', '적금', '예금', '청약', 'CMA'].map((k) => ({ key: k, label: k })) },
  { l2: '투자', items: ['투자', '주식', 'ETF', '펀드', 'ISA', 'IRP'].map((k) => ({ key: k, label: k })) },
];

export const INCOME_ITEMS = [
  { key: '근로소득', label: '근로소득' },
  { key: '수당', label: '수당' },
  { key: '부가소득', label: '부가소득' },
  { key: '수입', label: '수입(미분류)' },
];

const L2_OF = {};
const LABEL_OF = {};
EXPENSE_TREE.forEach((g) => g.items.forEach((it) => { L2_OF[it.key] = g.l2; LABEL_OF[it.key] = it.label; }));
SAVINGS_TREE.forEach((g) => g.items.forEach((it) => { L2_OF[it.key] = g.l2; LABEL_OF[it.key] = it.label; }));
INCOME_ITEMS.forEach((it) => { L2_OF[it.key] = '수입'; LABEL_OF[it.key] = it.label; });

const SAVINGS_KEYS = new Set(SAVINGS_TREE.flatMap((g) => g.items.map((it) => it.key)));
const INCOME_KEYS = new Set(INCOME_ITEMS.map((it) => it.key));

/** 앱에서 쓰는 모든 카테고리 키 */
export const ALL_CATEGORIES = Object.keys(L2_OF);
export const isKnownCategory = (k) => Object.prototype.hasOwnProperty.call(L2_OF, k);

/** 예전 웹 앱 키 → 새 키 (엑셀로 옮겨 올 때) */
const LEGACY = {
  외식: '외식&배달', 배달음식: '외식&배달', 생활용품: '생활비_기타', 주거: '공과금', 교통: '교통비', 통신: '통신비',
  구독: '구독비', 문화: '여행&문화생활', 여행: '여행&문화생활', 의료: '병원', 건강: '운동', 금융: '기타_기타', 기타: '기타_기타',
  장기저축: '저축', 단기저축: '저축',
};
export function normalizeCategory(k) {
  const s = String(k || '').trim();
  if (!s) return '';
  if (isKnownCategory(s)) return s;
  if (LEGACY[s]) return LEGACY[s];
  const m = /^(교육|병원|보험|용돈)_/.exec(s);   // 교육_서준 → 교육
  if (m) return m[1];
  return '';
}

/** @returns 'income' | 'savings' | 'expense' */
export function getL1(category) {
  if (INCOME_KEYS.has(category)) return 'income';
  if (SAVINGS_KEYS.has(category)) return 'savings';
  return 'expense';
}
export const getL2 = (category) => L2_OF[category] || '기타';
export const categoryLabel = (category) => LABEL_OF[category] || category || '기타';
/** "생활비 · 기타" 처럼 같은 이름이 여러 대분류에 있을 때 구분하는 표시 */
export const categoryFull = (category) => {
  const l2 = getL2(category);
  const l3 = categoryLabel(category);
  return l2 === l3 ? l3 : `${l2} · ${l3}`;
};

export const L1_LABEL = { expense: '지출', savings: '저축/투자', income: '수입' };

/** 카테고리 고르기 목록 (L1 별) */
export function pickerGroups(l1) {
  if (l1 === 'income') return [{ l2: '수입', items: INCOME_ITEMS }];
  if (l1 === 'savings') return SAVINGS_TREE;
  return EXPENSE_TREE;
}

/* ---------------- 카드사·뱅크샐러드 대분류 → 앱 카테고리 ---------------- */
/* 이체성 원본(내 계좌 이체·카드대금·현금·미분류)은 '기타_기타' + 집계 제외(excluded) 로 들어온다 */
export const TRANSFER_SOURCE_CATS = ['내계좌이체', '이체', '카드대금', '현금', '미분류'];

/** 원본 대분류/소분류/금액 → 앱 카테고리. 모르면 null (키워드 분류로 넘어감) */
export function mapSourceCategory(category, sub, amount) {
  const c = String(category || '').trim();
  const s = String(sub || '').trim();
  const plus = Number(amount) > 0;
  if (!c) return null;
  if (TRANSFER_SOURCE_CATS.includes(c)) return '기타_기타';
  if (c === '생활') return ['마트', '편의점'].includes(s) ? '식비' : '생활비_기타';
  if (c === '반려동물') return '생활비_기타';
  if (c === '식비') return s === '식재료' ? '식비' : '외식&배달';
  if (c === '카페/간식') return '카페';
  if (c === '술/유흥') return '외식&배달';
  if (c === '온라인쇼핑') return ['서비스구독', '앱스토어'].includes(s) ? '구독비' : '쇼핑';
  if (c === '패션/쇼핑') return '쇼핑';
  if (c === '저축') return plus ? '수입' : '저축';
  if (c === '투자') return plus ? '수입' : '투자';
  if (c === '금융') {
    if (s === '세금/과태료') return '세금';
    if (s === '증권/투자') return plus ? '수입' : '투자';
    return '기타_기타';
  }
  if (c === '자동차') return '차량유지비';
  if (c === '교통') return '교통비';
  if (c === '문화/여가') {
    if (s === '도서') return '교육';
    if (s === '스포츠') return '운동';
    if (s === '마사지/스파') return '미용';
    return '여행&문화생활';
  }
  if (c === '여행/숙박') return '여행&문화생활';
  if (c === '뷰티/미용') return '미용';
  if (c === '교육/학습') return '교육';
  if (c === '의료/건강') return s === '건강용품' ? '생활비_기타' : '병원';
  if (c === '주거/통신') return s === '휴대폰' ? '통신비' : '공과금';
  if (c === '경조/선물') return '경조사';
  if (c === '세금') return '세금';
  if (c === '급여') return '근로소득';
  if (['금융수입', '사업수입', '기타수입'].includes(c)) return '수입';
  /* 이미 앱 카테고리 이름이면(우리 앱에서 내려받은 엑셀을 다시 올린 경우) 그대로 */
  return normalizeCategory(c) || null;
}

/** 자동 분류(저장 시점에 한 번 계산해 autoCategory 로 굳힌다) */
export function autoCategory({ category, subCategory, content, amount }) {
  const mapped = mapSourceCategory(category, subCategory, amount);
  if (mapped) return mapped;
  const kw = classifyByKeywords(content);
  if (kw) return kw;
  return Number(amount) > 0 ? '수입' : '기타_기타';
}

/** 원본이 이체성이라 집계에서 빼야 하는가 (업로드 때 excluded 를 켠다) */
export function isTransferSource({ category, txType, content }) {
  if (TRANSFER_SOURCE_CATS.includes(String(category || '').trim())) return true;
  if (String(txType || '').trim() === '이체') return true;
  return /카드대금|카드값|결제대금|내계좌|본인계좌/.test(String(content || ''));
}

/* ---------------- 내 분류 규칙 ---------------- */
/** rules: [{ keyword, category, exact, active }] — 위에서부터 먼저 걸린 것 */
export function matchRule(content, rules) {
  const c = String(content || '').toLowerCase();
  if (!c) return null;
  for (const r of rules || []) {
    if (!r || r.active === false || !r.keyword || !r.category) continue;
    const k = String(r.keyword).toLowerCase();
    if (r.exact ? c === k : c.includes(k)) return r.category;
  }
  return null;
}

/** 화면·통계에 쓰는 최종 카테고리 */
export function effectiveCategory(tx, rules) {
  return tx.customCategory || matchRule(tx.content, rules) || tx.autoCategory || autoCategory(tx);
}

/** 금액 부호까지 본 L1 — 수입 카테고리가 아니어도 들어온 돈(+)은 수입, 저축 카테고리는 저축 */
export function txL1(tx, category) {
  const cat = category || tx.category;
  const l1 = getL1(cat);
  if (l1 === 'savings') return 'savings';
  if (l1 === 'income' || Number(tx.amount) > 0) return 'income';
  return 'expense';
}

/** 대분류 색 */
export const L2_COLOR = {
  생활비: '#DC2626', '교통/통신': '#F97316', 주거: '#14B8A6', 교육: '#0EA5E9', 병원: '#FB923C', 보험: '#8B5CF6',
  '여가/문화': '#EF4444', 경조사: '#EC4899', 용돈: '#84CC16', 기타: '#94A3B8',
  저축: '#2563EB', 투자: '#1D4ED8', 수입: '#374151',
};
