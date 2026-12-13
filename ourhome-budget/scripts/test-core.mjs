/* 가계부 핵심 로직 검사 — 분류·문자·엑셀·해시·날짜 (기존 웹 앱 vitest 를 옮기고 늘림) */
import assert from 'node:assert/strict';
import {
  autoCategory, mapSourceCategory, effectiveCategory, normalizeCategory, isKnownCategory, getL1, txL1, isTransferSource,
} from '../src/lib/categories.js';
import { KEYWORD_CATEGORY_RULES, classifyByKeywords } from '../src/lib/keywordCategories.js';
import { parsePaymentSms, splitMessages } from '../src/lib/parseSms.js';
import { parseTransactionBytes, parseSheetRows, buildExportXlsx } from '../src/lib/excel.js';
import { writeXlsx } from '../src/lib/xlsxLite.js';
import { txFingerprint } from '../src/lib/hash.js';
import { buildDemoRows, DEMO_BUDGETS } from '../src/lib/demoData.js';
import { normalizeDate, resolveYearlessDate, excelSerialDate, extractTime, addMonths, monthRange } from '../src/lib/dates.js';

let n = 0;
const t = (name, fn) => { fn(); n += 1; };

t('키워드 사전의 카테고리는 모두 앱 카테고리', () => {
  for (const r of KEYWORD_CATEGORY_RULES) assert.ok(isKnownCategory(r.category), r.category);
});
t('키워드 분류', () => {
  assert.equal(classifyByKeywords('스타벅스 강남점'), '카페');
  assert.equal(classifyByKeywords('넷플릭스'), '구독비');
  assert.equal(classifyByKeywords('연세내과의원'), '병원');
  assert.equal(classifyByKeywords('알 수 없는 가게'), null);
});
t('카드사 대분류 매핑', () => {
  assert.equal(mapSourceCategory('식비', '배달', -1), '외식&배달');
  assert.equal(mapSourceCategory('식비', '식재료', -1), '식비');
  assert.equal(mapSourceCategory('생활', '마트', -1), '식비');
  assert.equal(mapSourceCategory('저축', '', 1000), '수입');
  assert.equal(mapSourceCategory('저축', '', -1000), '저축');
  assert.equal(mapSourceCategory('카드대금', '', -1), '기타_기타');
  assert.equal(mapSourceCategory('급여', '', 1), '근로소득');
  assert.equal(mapSourceCategory('', '', -1), null);
});
t('자동 분류 우선순위: 대분류 > 키워드 > 기타/수입', () => {
  assert.equal(autoCategory({ category: '카페/간식', content: '넷플릭스', amount: -1 }), '카페');
  assert.equal(autoCategory({ category: '', content: '넷플릭스', amount: -1 }), '구독비');
  assert.equal(autoCategory({ category: '', content: '뭔지 모름', amount: -1 }), '기타_기타');
  assert.equal(autoCategory({ category: '', content: '뭔지 모름', amount: 500 }), '수입');
});
t('최종 카테고리: 직접 지정 > 규칙 > 자동', () => {
  const rules = [{ keyword: '스타벅스', category: '외식&배달' }, { keyword: '꺼진규칙', category: '쇼핑', active: false }];
  assert.equal(effectiveCategory({ content: '스타벅스', autoCategory: '카페' }, rules), '외식&배달');
  assert.equal(effectiveCategory({ content: '스타벅스', customCategory: '식비', autoCategory: '카페' }, rules), '식비');
  assert.equal(effectiveCategory({ content: '꺼진규칙', autoCategory: '카페' }, rules), '카페');
  assert.equal(effectiveCategory({ content: 'x', autoCategory: '', amount: -1, category: '' }, []), '기타_기타');
});
t('예전 사람별 카테고리 → 일반 카테고리', () => {
  assert.equal(normalizeCategory('교육_서준'), '교육');
  assert.equal(normalizeCategory('병원_미지정'), '병원');
  assert.equal(normalizeCategory('외식'), '외식&배달');
  assert.equal(normalizeCategory('없는것'), '');
});
t('L1: 저축은 저축, 들어온 돈은 수입', () => {
  assert.equal(getL1('적금'), 'savings');
  assert.equal(txL1({ amount: -1000 }, '적금'), 'savings');
  assert.equal(txL1({ amount: 3000 }, '쇼핑'), 'income');
  assert.equal(txL1({ amount: -3000 }, '쇼핑'), 'expense');
});
t('이체성 원본 판별', () => {
  assert.ok(isTransferSource({ category: '내계좌이체' }));
  assert.ok(isTransferSource({ txType: '이체' }));
  assert.ok(isTransferSource({ content: '신한카드 카드대금' }));
  assert.ok(!isTransferSource({ category: '식비', content: '김밥' }));
});

const NOW = new Date(2026, 0, 5);   // 2026-01-05
t('연도 없는 날짜: 오늘보다 미래면 작년', () => {
  assert.equal(resolveYearlessDate(12, 30, NOW), '2025-12-30');
  assert.equal(resolveYearlessDate(1, 3, NOW), '2026-01-03');
  assert.equal(normalizeDate('12/31', NOW), '2025-12-31');
});
t('날짜 표기 여러 가지', () => {
  assert.equal(normalizeDate('2026.03.04'), '2026-03-04');
  assert.equal(normalizeDate('2026년 3월 4일'), '2026-03-04');
  assert.equal(normalizeDate('20260304'), '2026-03-04');
  assert.equal(normalizeDate('26/03/04'), '2026-03-04');
  assert.equal(excelSerialDate(46085), '2026-03-04');
  assert.equal(normalizeDate(46085), '2026-03-04');
  assert.equal(extractTime(0.5), '12:00:00');
  assert.equal(extractTime('9:05'), '09:05:00');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.deepEqual(monthRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
});

t('결제 문자: 카드 승인', () => {
  const r = parsePaymentSms('[Web발신]\n신한카드(1234)승인 홍*동 12,500원 일시불 03/04 12:30 스타벅스강남 누적1,234,000원', NOW);
  assert.equal(r.amount, 12500);
  assert.equal(r.txType, '지출');
  assert.equal(r.issuer, '신한카드');
  assert.equal(r.txTime, '12:30');
  assert.equal(r.txDate, '2025-03-04');
  assert.ok(r.content.includes('스타벅스'));
});
t('결제 문자: 입금·취소·실패', () => {
  assert.equal(parsePaymentSms('국민은행 입금 3,000,000원 급여 (주)회사', NOW).txType, '수입');
  assert.ok(parsePaymentSms('현대카드 승인취소 5,000원 쿠팡', NOW).content.startsWith('[취소]'));
  assert.equal(parsePaymentSms('안녕하세요', NOW), null);
});

t('결제 문자: 여러 건 나누기', () => {
  const s = splitMessages('[Web발신]\n신한카드 승인 1,000원 A\n[Web발신]\n현대카드 승인 2,000원 B\n\n국민은행 입금 3,000원 C');
  assert.equal(s.length, 3);
  assert.equal(splitMessages('  \n\n ').length, 0);
});
t('해시: 같은 거래는 같은 값, 다르면 다른 값', () => {
  const a = txFingerprint({ date: '2026-01-01', time: '10:00:00', content: '스타벅스', amount: -5000 });
  assert.equal(a, txFingerprint({ date: '2026-01-01', time: '10:00:00', content: ' 스타벅스 ', amount: -5000 }));
  assert.notEqual(a, txFingerprint({ date: '2026-01-01', time: '10:00:00', content: '스타벅스', amount: -5001 }));
  assert.match(a, /^t[0-9a-f]{25}$/);
});

t('엑셀: 뱅크샐러드 형식(날짜 일련번호·시간 소수)', () => {
  const u8 = writeXlsx([{ name: '가계부 내역', rows: [
    ['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '화폐', '결제수단', '메모'],
    [46085, 0.5, '지출', '식비', '배달', '배달의민족', -23000, 'KRW', '현대카드', ''],
    [46086, 0.375, '수입', '급여', '', '(주)회사 급여', 3000000, 'KRW', '국민은행', '1월'],
  ] }, { name: '요약', rows: [['x']] }]);
  const { rows, format } = parseTransactionBytes(u8);
  assert.equal(format, '뱅크샐러드');
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].date, rows[0].time, rows[0].amount, rows[0].category, rows[0].subCategory], ['2026-03-04', '12:00:00', -23000, '식비', '배달']);
  assert.equal(rows[1].txType, '수입');
  assert.equal(rows[1].memo, '1월');
});
t('엑셀: 은행 입출금 형식(머리줄이 셋째 줄)', () => {
  const rows = parseSheetRows([
    ['○○은행 거래내역'], ['조회기간 2026.01.01~2026.01.31'],
    ['거래일자', '적요', '출금(원)', '입금(원)', '잔액'],
    ['2026.01.02', '관리비', '180,000', '', '1,000,000'],
    ['2026.01.25', '급여', '', '3,200,000', '4,020,000'],
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].amount, rows[0].txType], [-180000, '지출']);
  assert.deepEqual([rows[1].amount, rows[1].txType], [3200000, '수입']);
});
t('엑셀: 부호 없는 카드 내역은 지출', () => {
  const rows = parseSheetRows([['이용일', '이용하신곳', '이용금액'], ['2026-01-03', 'GS25', '3,500']]);
  assert.equal(rows[0].amount, -3500);
});
t('엑셀: 내보내기 → 다시 올리면 카테고리·제외가 그대로', () => {
  const txs = [
    { date: '2026-01-03', time: '10:00:00', content: '이마트', amount: -50000, paymentMethod: '삼성카드', memo: '', owner: 'u1', customCategory: '식비' },
    { date: '2026-01-04', time: '', content: '카드대금', amount: -400000, excluded: true, autoCategory: '기타_기타' },
  ];
  const u8 = buildExportXlsx(txs, (x) => effectiveCategory(x, []), (uid) => (uid === 'u1' ? '엄마' : ''));
  const { rows, format } = parseTransactionBytes(u8);
  assert.equal(format, '우리집 가계부');
  assert.equal(rows[0].fromApp, true);
  assert.equal(rows[0].category, '식비');        // '식비' 가 '외식&배달' 로 바뀌지 않는다
  assert.equal(rows[0].owner, '엄마');
  assert.equal(rows[1].excluded, true);
});
t('엑셀: .xls·엉뚱한 파일은 알아듣는 말로 거절', () => {
  assert.throws(() => parseTransactionBytes(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0])), /예전 엑셀 형식/);
  assert.throws(() => parseTransactionBytes(new Uint8Array([1, 2, 3, 4])), /엑셀\(\.xlsx\) 파일이 아닙니다/);
});

t('데모 데이터: 오늘까지 3개월, 늘 같은 모양, 분류가 기타로 몰리지 않는다', () => {
  const a = buildDemoRows(new Date(2026, 11, 12));
  assert.deepEqual(a, buildDemoRows(new Date(2026, 11, 12)));
  assert.ok(a.length > 100);
  assert.ok(a.every((r) => r.date >= '2026-10-01' && r.date <= '2026-12-12'));
  const cats = a.map((r) => autoCategory(r));
  assert.ok(cats.filter((c) => c === '기타_기타').length / cats.length < 0.05);
  for (const k of Object.keys(DEMO_BUDGETS)) assert.ok(isKnownCategory(k), k);
});

console.log(`✓ test-core: ${n}개 통과`);
